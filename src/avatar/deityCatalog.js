// Rigged T-pose deities that can be driven by motion capture.
// Shared by motion.js (live camera) and motion-sim.js (walking simulation).
//
// Static (unrigged) temple models — 保长公, 关帝, 白马尊王, 福州城隍, 张大世子,
// 张二世子, 赵世子, 马夫, 五福大帝群像 — need a skeleton before they can be added.
//
// Each figure's portrait for the 顶塔骨 picker is rendered from its model by
// blender/motion_previews.py, which reads this list; run it after adding a figure,
// and change PREVIEW_VERSION whenever the portraits are rendered again, as they are
// cached for a day.

const TEMPLE = 'assets/temple-models';
const PREVIEWS = 'assets/motion-previews';
const PREVIEW_VERSION = '20261217-heads';

export const MOTION_DEITIES = [
    { name: '七爷', nameEn: 'Seventh Lord', modelUrl: 'assets/实时渲染模型/七爷动作.glb' },
    { name: '八爷', nameEn: 'Eighth Lord', modelUrl: `${TEMPLE}/八爷.glb` },
    { name: '武判官', nameEn: 'Martial Judge', modelUrl: 'assets/实时渲染模型/武判官动作.glb' },
    { name: '马元帅', nameEn: 'Marshal Ma', modelUrl: `${TEMPLE}/马元帅.glb` },
    { name: '温元帅', nameEn: 'Marshal Wen', modelUrl: `${TEMPLE}/温元帅.glb` },
    { name: '康元帅', nameEn: 'Marshal Kang', modelUrl: `${TEMPLE}/康元帅.glb` },
    { name: '文状元', nameEn: 'Civil Scholar', modelUrl: `${TEMPLE}/文状元.glb` },
    { name: '孩儿弟', nameEn: 'Child Deity', modelUrl: `${TEMPLE}/孩儿弟.glb` },
    { name: '华光大世子', nameEn: 'Prince Huaguang', modelUrl: `${TEMPLE}/华光大世子.glb` },
    { name: '金龙太子', nameEn: 'Golden Dragon Prince', modelUrl: `${TEMPLE}/金龙太子.glb` },
    { name: '小太子', nameEn: 'Little Prince', modelUrl: `${TEMPLE}/小太子.glb` },
    { name: '哪吒', nameEn: 'Nezha', modelUrl: `${TEMPLE}/哪吒.glb` },
    { name: '长郡主', nameEn: 'Princess Zhang', modelUrl: `${TEMPLE}/长郡主.glb` },
].map((deity) => ({ ...deity, previewUrl: `${PREVIEWS}/${deity.name}.webp?v=${PREVIEW_VERSION}` }));
