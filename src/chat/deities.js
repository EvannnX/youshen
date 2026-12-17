// Every figure that can be asked on the deity-chat page, by the same ids as the Worker's personas
// (cloudflare/personas/index.mjs). The words come from the personas (deity-words.js): the name, what
// the silence line calls the deity (short), the origin line under the name (place), and the lines
// spoken on the first 圣杯 and on leaving.
//
// figure: how the page shows it.
//   url: the file. Built for this page in assets/deity-chat/ (blender/chat_figure.py) or, for the
//     skinned Tripo figures, the temple's own source, refined around the mouth on load.
//   height: metres, as the figure stands; forward: the way the file faces (+x scans, +z Tripo).
//   pose: relax the arms as the temple does; refine: make the mouth's triangles finer on load.
//   jaw: where the mouth is, in the file's own space (src/chat/jaw.js); without it the mouth is
//     guessed for framing and does not move. 赵世子 instead has a Jaw bone (bone: true).
//   frame: a factor on the camera's distances, for heads larger or smaller than the height implies.

import { DEITY_RIGS } from './deity-rigs.js';
import { DEITY_WORDS } from './deity-words.js';

const STANDING = 2.45; // a carried 塔骨
const CHILD = 1.6;
const SEATED = 2.0;

const tripo = (name, height = STANDING) => ({ url: `assets/神殿模型/${name}.glb`, height, forward: '+z', pose: true, refine: true });
// Until a figure's face is fitted and built (deity-rigs.js), the temple's reduced copy stands in.
const scan = (name, height = STANDING) => ({ url: `assets/temple-models/${name}.glb`, height, forward: '+x' });
const seated = (name) => ({ url: `assets/temple-models/${name}.glb`, height: SEATED, forward: '+z' });

const FIGURES = {
  'zhao-shizi': {
    url: 'assets/deity-chat/zhao-shizi.glb', height: STANDING, forward: '+x', bone: true,
    mouth: [0.09, 0.2695, -0.012], halfWidth: 0.0128,
    // his nostrils sit just over a thin upper lip: the lips' shapes stop short of them (jaw.js LIP_REACH)
    lips: { bandUp: [0.25, 0.6], liftBand: [0.12, 0.6], proud: [0.5, 1.2] },
    // his lips again at four times the texture's resolution, laid over their patch of it (lip-decal.js)
    decal: { url: 'assets/deity-chat/zhao-shizi-lips.webp', rect: [0.837402, 0.625, 0.048828, 0.053711] },
  },
  'zhang-da-shizi': scan('张大世子'),
  'zhang-er-shizi': scan('张二世子'),
  'huaguang-da-shizi': tripo('华光大世子'),
  'jinlong-taizi': tripo('金龙太子'),
  'zhang-junzhu': tripo('长郡主'),
  'haier-di': tripo('孩儿弟', CHILD),
  nezha: tripo('哪吒'),
  'xiao-taizi': tripo('小太子', CHILD),
  'wen-zhuangyuan': tripo('文状元'),
  'qi-ye': scan('七爷'),
  'ba-ye': tripo('八爷'),
  'ma-yuanshuai': tripo('马元帅'),
  'wen-yuanshuai': tripo('温元帅'),
  'kang-yuanshuai': tripo('康元帅'),
  guandi: seated('关帝'),
  'baima-zunwang': seated('白马尊王'),
  'fuzhou-chenghuang': seated('福州城隍'),
  'wufu-dadi': { ...seated('五福大帝群像'), height: 1.8 },
  'baozhang-gong': scan('保长公'),
  mafu: scan('马夫'),
};

/**
 * Each deity's words (from its persona, cloudflare/deity-words.mjs) with how the page shows it:
 * the figure above, with its fitted mouth and built file where there is one (blender/chat_rigs.mjs).
 */
// Figures trying the livelier face: lips that take the shape of the sound, and a figure that leans,
// nods and turns with its own speech (lips.js, bearing.js). The rest keep the jaw alone for now.
export const LIVELY = new Set(['zhao-shizi', 'guandi']);
// Their mouths' own adjustments: 关帝's parting closes gradually into the corners, not in a step.
const LIVELY_JAW = { guandi: { taper: [0.1, 0.85] } };
const livelyJaw = (id, jaw) => (jaw && LIVELY_JAW[id] ? { ...jaw, ...LIVELY_JAW[id] } : jaw);

export const DEITIES = Object.fromEntries(
  Object.entries(FIGURES).map(([id, figure]) => [id, {
    ...DEITY_WORDS[id],
    figure: { ...figure, ...DEITY_RIGS[id], jaw: livelyJaw(id, DEITY_RIGS[id]?.jaw ?? figure.jaw), lively: LIVELY.has(id) },
  }]),
);

export const DEFAULT_DEITY = 'zhao-shizi';

/** The chat id of the figure with this name (the temple's own names), or null. */
export function chatIdFor(name) {
  return Object.keys(DEITIES).find((id) => DEITIES[id].name === name) ?? null;
}

/** The address of the chat with the figure of this name, or null if it cannot be asked. */
export function chatAddressFor(name) {
  const id = chatIdFor(name);
  return id ? `deity-chat.html?deity=${id}` : null;
}

/** The figure asked for in the address (?deity=), or 赵世子. */
export function deityFromAddress(search) {
  const id = new URLSearchParams(search).get('deity');
  return id && Object.hasOwn(DEITIES, id) ? id : DEFAULT_DEITY;
}
