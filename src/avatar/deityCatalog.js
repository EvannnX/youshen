// Rigged T-pose deities that can be driven by motion capture.
// Shared by motion.js (live camera) and motion-sim.js (walking simulation).
//
// Static (unrigged) temple models — 保长公, 关帝, 白马尊王, 福州城隍, 张大世子,
// 张二世子, 赵世子, 马夫, 五福大帝群像 — need a skeleton before they can be added.

const TEMPLE = 'assets/temple-models';

export const MOTION_DEITIES = [
    { name: '七爷', modelUrl: 'assets/实时渲染模型/七爷动作.glb' },
    { name: '八爷', modelUrl: `${TEMPLE}/八爷.glb` },
    { name: '武判官', modelUrl: 'assets/实时渲染模型/武判官动作.glb' },
    { name: '马元帅', modelUrl: `${TEMPLE}/马元帅.glb` },
    { name: '温元帅', modelUrl: `${TEMPLE}/温元帅.glb` },
    { name: '康元帅', modelUrl: `${TEMPLE}/康元帅.glb` },
    { name: '文状元', modelUrl: `${TEMPLE}/文状元.glb` },
    { name: '孩儿弟', modelUrl: `${TEMPLE}/孩儿弟.glb` },
    { name: '华光大世子', modelUrl: `${TEMPLE}/华光大世子.glb` },
    { name: '金龙太子', modelUrl: `${TEMPLE}/金龙太子.glb` },
    { name: '小太子', modelUrl: `${TEMPLE}/小太子.glb` },
    { name: '哪吒', modelUrl: `${TEMPLE}/哪吒.glb` },
    { name: '长郡主', modelUrl: `${TEMPLE}/长郡主.glb` },
];
