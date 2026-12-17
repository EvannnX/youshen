// A portfolio recording of the deity chat: the blocks are cast, a question is typed, and the
// deity answers aloud. Picture comes from Chrome's screencast, sound from the page's own audio
// graph (his voice and the hall's music, mixed as a visitor hears them), so the two line up.
// Needs the local Worker (npm run dev in cloudflare/, port 8799) for the chat and voice.
// Usage (from shot-tool/):  node chat-film.mjs <out dir> [deity id] [question] [extra query, e.g. still]
import { chromium } from 'playwright';
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const SITE = 'http://localhost:8799';
const VIEWPORT = { width: 1600, height: 900 };
const SETTLE_MS = 9000;          // the camera eases onto the figure
const TYPE_DELAY_MS = 75;        // one key at a time, as a person types
const AFTER_ANSWER_MS = 2500;    // the caption fades before the clip ends
const CASTS_PER_DAY = 3;         // after three casts the page closes for the day
const VISITS = 6;
const RATE = 30;

const [outArg, deityId = 'zhao-shizi', question = 'Am I gonna get into Media Lab?', extraQuery = ''] = process.argv.slice(2);
if (!outArg) throw new Error('usage: node chat-film.mjs <out dir> [deity id] [question]');
const out = path.resolve(outArg);
const framesDir = path.join(out, 'frames');
fs.rmSync(framesDir, { recursive: true, force: true });
fs.mkdirSync(framesDir, { recursive: true });

// Everything the page sends to its speakers is also sent to a recorder.
const TAP_AUDIO = () => {
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function tapped(target, ...rest) {
    const result = connect.call(this, target, ...rest);
    if (target instanceof AudioDestinationNode) {
      const context = target.context;
      if (!context.tap) {
        context.tap = context.createMediaStreamDestination();
        const chunks = [];
        const recorder = new MediaRecorder(context.tap.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 192000 });
        recorder.ondataavailable = (event) => chunks.push(event.data);
        recorder.onstart = () => { window.audioTap.startedAt = performance.timeOrigin + performance.now(); };
        window.audioTap = { recorder, chunks, startedAt: 0 };
        recorder.start(250);
      }
      connect.call(this, context.tap);
    }
    return result;
  };
};

const STOP_AUDIO = async () => {
  const { recorder, chunks, startedAt } = window.audioTap;
  await new Promise((resolve) => { recorder.onstop = resolve; recorder.stop(); });
  const bytes = new Uint8Array(await new Blob(chunks, { type: 'audio/webm' }).arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { base64: btoa(binary), startedAt };
};

const browser = await chromium.launch({
  channel: 'chrome', headless: false,
  args: ['--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
await page.addInitScript(TAP_AUDIO);

const frames = [];
const cdp = await page.context().newCDPSession(page);
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  frames.push({ data, at: metadata.timestamp * 1000 });
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});

const marks = {};
const mark = (name) => { marks[name] = Date.now(); };
const loaded = () => page.waitForFunction(() => !document.body.classList.contains('is-loading'), null, { timeout: 120000 });

async function openVisit(first) {
  if (first) await page.goto(`${SITE}/deity-chat.html?deity=${deityId}${extraQuery ? `&${extraQuery}` : ''}`, { waitUntil: 'load', timeout: 120000 });
  else {
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'load' });
  }
  await loaded();
  await page.waitForTimeout(SETTLE_MS);
}

/** Casts until the blocks consent (圣杯); a closed day is forgotten and the visit tried again. */
async function castUntilAnswered() {
  for (let visit = 0; visit < VISITS; visit++) {
    await openVisit(visit === 0);
    mark('visit');
    for (let cast = 0; cast < CASTS_PER_DAY; cast++) {
      await page.waitForFunction(() => !document.querySelector('#cast').disabled, null, { timeout: 15000 });
      await page.waitForTimeout(1200);
      mark('cast');
      await page.click('#cast');
      await page.waitForFunction(() => document.querySelector('#castSaid').textContent !== '', null, { timeout: 15000 });
      if (await page.evaluate(() => document.querySelector('#castSaid').textContent.includes('圣杯'))) return;
    }
  }
  throw new Error(`the blocks did not consent in ${VISITS} visits`);
}

const speakingDone = () => page.waitForFunction(
  () => !document.body.classList.contains('is-speaking') && !document.body.classList.contains('is-waiting'),
  null, { timeout: 120000 });

await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: VIEWPORT.width, maxHeight: VIEWPORT.height });
await castUntilAnswered();
await page.waitForFunction(() => !document.querySelector('#ask').hidden, null, { timeout: 60000 });
await speakingDone();
mark('greeted');
await page.waitForTimeout(800);
await page.click('#question');
mark('typing');
await page.type('#question', question, { delay: TYPE_DELAY_MS });
await page.waitForTimeout(600);
await page.keyboard.press('Enter');
mark('asked');
await page.waitForFunction(() => document.body.classList.contains('is-speaking'), null, { timeout: 60000 });
mark('answering');
await speakingDone();
mark('answered');
await page.waitForTimeout(AFTER_ANSWER_MS);
mark('end');
const answer = await page.evaluate(() => document.querySelector('#spoken').textContent);
const audio = await page.evaluate(STOP_AUDIO);
await cdp.send('Page.stopScreencast');
await browser.close();

// Picture: each screencast frame held until the next, then set to a steady rate.
const usable = frames.filter((frame) => frame.at >= marks.visit - 500);
const list = usable.map((frame, i) => {
  const file = path.join(framesDir, `${String(i).padStart(5, '0')}.jpg`);
  fs.writeFileSync(file, Buffer.from(frame.data, 'base64'));
  const next = usable[i + 1]?.at ?? marks.end;
  return `file '${file}'\nduration ${((next - frame.at) / 1000).toFixed(4)}`;
});
fs.writeFileSync(path.join(out, 'frames.txt'), `${list.join('\n')}\nfile '${path.join(framesDir, `${String(usable.length - 1).padStart(5, '0')}.jpg`)}'\n`);
const audioFile = path.join(out, 'audio.webm');
fs.writeFileSync(audioFile, Buffer.from(audio.base64, 'base64'));

const videoStart = usable[0].at;
const audioDelay = Math.max(0, (audio.startedAt - videoStart) / 1000);
const full = path.join(out, 'full.mp4');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error',
  '-f', 'concat', '-safe', '0', '-i', path.join(out, 'frames.txt'),
  '-itsoffset', audioDelay.toFixed(3), '-i', audioFile,
  '-map', '0:v', '-map', '1:a', '-vf', `fps=${RATE},format=yuv420p`,
  '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-c:a', 'aac', '-b:a', '192k', full]);

const seconds = (name) => ((marks[name] - videoStart) / 1000).toFixed(2);
const timeline = Object.fromEntries(Object.keys(marks).map((name) => [name, seconds(name)]));
fs.writeFileSync(path.join(out, 'timeline.json'), `${JSON.stringify({ timeline, audioDelay, answer }, null, 2)}\n`);
process.stdout.write(`${full}\n${JSON.stringify({ timeline, answer })}\n`);
