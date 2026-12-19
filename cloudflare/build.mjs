// Builds cloudflare/site from the files git tracks. Cloudflare refuses files over 25 MiB,
// so heavy models, the home video and the ambience are compressed here, in the copy only:
// the originals in assets/ are never touched. Needs ffmpeg and macOS afconvert.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HERE);
const SITE = join(HERE, 'site');
const CACHE = join(HERE, 'cache');
const MIB = 1024 * 1024;
const MAX_FILE = 25 * MIB;
const HEAVY_MODEL = 4 * MIB;
const RECIPE = 'v1'; // Change when a recipe below changes, to discard cached results.

const PAGE_FILE = /^(en\/|src\/)?[^/]+\.(html|css|js)$|^src\/.+\.js$/;
const ASSET_FILE = /^assets\/.+\.(css|js|json|wasm|glb|jpe?g|png|webp|svg|mp3|m4a|mp4|woff2?)$/i;
// Served through worker.mjs, which needs each file's size to answer range requests.
const MEDIA_FILE = /\.(mp4|m4a|mp3)$/;
// Working sources no page loads.
const SOURCES_ONLY = /^assets\/(temple-props\/source|temple-fullres)\//;

const run = (command, args) => execFileSync(command, args, { stdio: ['ignore', 'ignore', 'pipe'], maxBuffer: 64 * MIB });
const gltf = (...args) => run('npx', ['--yes', '@gltf-transform/cli@4.5.1', ...args]);

const recipes = {
  // Every triangle is kept; only the storage of geometry and textures changes.
  '.glb': (from, to) => {
    const webp = `${to}.webp.glb`;
    gltf('webp', from, webp, '--quality', '90');
    gltf('draco', webp, to, '--quantize-position', '14');
    rmSync(webp);
  },
  '.mp4': (from, to) => run('ffmpeg', ['-y', '-i', from, '-an', '-c:v', 'libx264', '-crf', '25', '-maxrate', '1900k',
    '-bufsize', '3800k', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', to]),
  '.m4a': (from, to) => run('afconvert', ['-f', 'm4af', '-d', 'aach', '-b', '56000', from, to]),
};

/** Whether a .glb is stored with Draco already: compressing it twice would only lose precision. */
function isDraco(source) {
  const file = readFileSync(source);
  const header = file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8');
  return (JSON.parse(header).extensionsUsed ?? []).includes('KHR_draco_mesh_compression');
}

const isHeavy = (path, size, source) => {
  if (extname(path) !== '.glb') return size > MAX_FILE;
  return size > HEAVY_MODEL && (size > MAX_FILE || !isDraco(source));
};

function compressed(source, path) {
  const extension = extname(path);
  if (!recipes[extension]) throw new Error(`${path} is over the size limit and has no recipe`);
  const key = createHash('sha256').update(RECIPE).update(readFileSync(source)).digest('hex');
  const cached = join(CACHE, key + extension);
  if (existsSync(cached)) return cached;
  const working = join(CACHE, `working${extension}`);
  recipes[extension](source, working);
  renameSync(working, cached);
  return cached;
}

function publish(path) {
  const source = join(ROOT, path);
  const target = join(SITE, path);
  const size = statSync(source).size;
  const file = isHeavy(path, size, source) ? compressed(source, path) : source;
  const finalSize = statSync(file).size;
  if (finalSize > MAX_FILE) throw new Error(`${path} is still ${(finalSize / MIB).toFixed(1)} MiB after compression`);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(file, target);
  if (file !== source) process.stdout.write(`${path}  ${(size / MIB).toFixed(1)} -> ${(finalSize / MIB).toFixed(1)} MiB\n`);
  return finalSize;
}

// `--with-untracked` (npm run dev only, never deploy) also takes the files git does not track yet
// but does not ignore, so a page still in progress can be tried under `wrangler dev`.
// Their videos and audio are left out: they would need compressing first.
const WITH_UNTRACKED = process.argv.includes('--with-untracked');
const gitFiles = (...args) => execFileSync('git', ['ls-files', '-z', ...args], { cwd: ROOT, maxBuffer: 16 * MIB })
  .toString().split('\0').filter(Boolean);
const untracked = WITH_UNTRACKED ? gitFiles('--others', '--exclude-standard').filter((path) => !MEDIA_FILE.test(path)) : [];
const files = [...gitFiles(), ...untracked].filter((path) => (PAGE_FILE.test(path) || ASSET_FILE.test(path)) && !SOURCES_ONLY.test(path));
rmSync(SITE, { recursive: true, force: true });
mkdirSync(CACHE, { recursive: true });
const sizes = files.map((path) => [path, publish(path)]);
const total = sizes.reduce((sum, [, size]) => sum + size, 0);
const media = sizes.filter(([path]) => MEDIA_FILE.test(path)).map(([path, size]) => [`/${path}`, size]);
writeFileSync(join(HERE, 'media-sizes.json'), `${JSON.stringify(Object.fromEntries(media), null, 2)}\n`);
copyFileSync(join(HERE, '_headers'), join(SITE, '_headers'));
process.stdout.write(`${files.length} files, ${(total / MIB).toFixed(0)} MiB\n`);
