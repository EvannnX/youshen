import { POSE_LANDMARKS as P } from '../pose/PoseTracker.js';
import { DEFAULT_GAIT, toMediaPipeWorld, walkingBodyPose } from './WalkingPoseGenerator.js';

// A short looping performance for the 顶塔骨 page: a standing figure greets,
// raises both arms, opens them wide and salutes with cupped hands. It produces
// the same MediaPipe-style landmarks a webcam would, so the page can show a
// visitor what their own body is about to do to the deity.

const UPPER_ARM = .3;
const FOREARM = .26;
const HAND = .08;
// Arm directions are written for the left arm as [outward, up, toward camera];
// the right arm mirrors them.
const REST = { upper: [.14, -1, .04], fore: [.1, -1, .18] };
const RAISED = { upper: [.9, .35, .12], fore: [.25, 1, .15] };
const WAVE_IN = { upper: [.9, .35, .12], fore: [-.15, 1, .15] };
const WAVE_OUT = { upper: [.9, .35, .12], fore: [.6, 1, .15] };
const HIGH = { upper: [.55, .85, .1], fore: [.2, 1, .1] };
const WIDE = { upper: [1, .02, .05], fore: [1, .05, .1] };
const SALUTE = { upper: [.35, -.55, .75], fore: [-.75, .3, .55] };

/** The performance: [seconds, left arm, right arm]. Loops back to the first pose. */
const SCORE = [
    [0, REST, REST],
    [1.2, REST, REST],
    [2.2, REST, RAISED],
    [2.7, REST, WAVE_IN],
    [3.2, REST, WAVE_OUT],
    [3.7, REST, WAVE_IN],
    [4.2, REST, WAVE_OUT],
    [5.2, REST, REST],
    [6.4, HIGH, HIGH],
    [7.6, HIGH, HIGH],
    [8.8, WIDE, WIDE],
    [10, WIDE, WIDE],
    [11.2, SALUTE, SALUTE],
    [12.8, SALUTE, SALUTE],
    [14, REST, REST],
];
export const DEMO_SECONDS = SCORE.at(-1)[0];

const smooth = (t) => t * t * (3 - 2 * t);

function blend(a, b, t) {
    const mixed = a.map((value, i) => value + (b[i] - value) * t);
    const length = Math.hypot(...mixed) || 1;
    return mixed.map((value) => value / length);
}

function armAt(time, column) {
    const next = Math.max(1, SCORE.findIndex(([at]) => at >= time));
    const [fromTime, ...from] = SCORE[next - 1];
    const [toTime, ...to] = SCORE[next];
    const t = smooth(Math.min(1, Math.max(0, (time - fromTime) / (toTime - fromTime))));
    return { upper: blend(from[column].upper, to[column].upper, t), fore: blend(from[column].fore, to[column].fore, t) };
}

const along = (origin, [x, y, z], side, length) => ({ x: origin.x + x * side * length, y: origin.y + y * length, z: origin.z + z * length });

function placeArm(points, side, ids, arm) {
    const elbow = along(points[ids.shoulder], arm.upper, side, UPPER_ARM);
    const wrist = along(elbow, arm.fore, side, FOREARM);
    const tip = along(wrist, arm.fore, side, HAND);
    // Hand points fan out sideways from the fingertip so a palm can be read.
    const spread = { x: -arm.fore[1] * side * .025, y: arm.fore[0] * .025, z: 0 };
    return {
        ...points,
        [ids.elbow]: elbow,
        [ids.wrist]: wrist,
        [ids.index]: { x: tip.x - spread.x, y: tip.y - spread.y, z: tip.z },
        [ids.pinky]: { x: tip.x + spread.x, y: tip.y + spread.y, z: tip.z },
        [ids.thumb]: along(wrist, arm.fore, side, HAND * .5),
    };
}

const LEFT = { shoulder: P.leftShoulder, elbow: P.leftElbow, wrist: P.leftWrist, index: P.leftIndex, pinky: P.leftPinky, thumb: P.leftThumb };
const RIGHT = { shoulder: P.rightShoulder, elbow: P.rightElbow, wrist: P.rightWrist, index: P.rightIndex, pinky: P.rightPinky, thumb: P.rightThumb };

/**
 * MediaPipe-style world landmarks for the demo at `timeSeconds` (loops).
 * @returns {Array<{x: number, y: number, z: number, visibility: number}>}
 */
export function demoLandmarks(timeSeconds) {
    const time = timeSeconds % DEMO_SECONDS;
    // Phase 0 of the walk bends the leading knee more than the other (kneeSwing), which left the
    // figure standing with one foot ahead of the other. With no swing both legs are the same.
    const standing = walkingBodyPose(0, undefined, { ...DEFAULT_GAIT, armSwing: 0, kneeSwing: 0 });
    const withLeft = placeArm(standing, 1, LEFT, armAt(time, 0));
    return toMediaPipeWorld(placeArm(withLeft, -1, RIGHT, armAt(time, 1)));
}
