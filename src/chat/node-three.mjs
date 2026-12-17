// For tests under Node: resolve 'three' the way the page's import map does, to the vendored build.
//   node --import ./src/chat/node-three.mjs --test src/chat/
import { register } from 'node:module';

const vendor = new URL('../../assets/vendor/three/', import.meta.url).href;
register(`data:text/javascript,${encodeURIComponent(`
export async function resolve(specifier, context, next) {
  if (specifier === 'three') return { url: '${vendor}three.module.js', shortCircuit: true };
  if (specifier.startsWith('three/addons/')) return { url: '${vendor}addons/' + specifier.slice(13), shortCircuit: true };
  return next(specifier, context);
}`)}`);
