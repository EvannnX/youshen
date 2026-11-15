// Procedural walking-in-place pose, emitted as MediaPipe Pose *world*
// landmarks (33 points, metres, origin at hip centre, +x = subject's left,
// +y = down, -z = towards the camera). Lets the retargeting pipeline be
// tested without a camera.
//
// Gait model (sagittal angles in degrees, phase φ ∈ [0, 2π) per stride):
//   hip flexion   ≈ 22·sin φ               (+ = thigh forward)
//   knee flexion  ≈ 6 + 52·swingBump(φ)    (large only during swing)
//   arm swing     ≈ −16·sin φ              (opposite to same-side leg)
//   elbow flexion ≈ 18 + 10·(1 − sin φ)/2
//   pelvis: vertical bob 2·φ, lateral sway, ±5° yaw; shoulders counter-rotate.

import { POSE_LANDMARKS as P } from '../pose/PoseTracker.js';

const DEG = Math.PI / 180;
const LANDMARK_COUNT = 33;

export const DEFAULT_BODY = {
    shoulderHalfWidth: 0.18,
    hipHalfWidth: 0.1,
    torsoLength: 0.5,
    neckLength: 0.1,
    headRadius: 0.1,
    upperArm: 0.28,
    forearm: 0.25,
    hand: 0.08,
    thigh: 0.43,
    shin: 0.42,
    footLength: 0.2,
    heelBack: 0.05,
    ankleHeight: 0.07,
};

export const DEFAULT_GAIT = {
    strideHz: 0.9, // full gait cycles per second (≈1.8 steps/s, normal walk)
    hipAmplitude: 22,
    kneeSwing: 52,
    kneeStance: 6,
    armSwing: 16,
    elbowBase: 18,
    elbowSwing: 10,
    armAbduction: 9,
    pelvisYaw: 5,
    shoulderCounterYaw: 4,
    bob: 0.02,
    sway: 0.02,
};

// Smooth bump that peaks during swing phase of the leg (φ ≈ π/2 → hip moving forward).
function swingBump(phase) {
    const v = Math.max(0, Math.cos(phase - 0.35 * Math.PI));
    return v * v;
}

const vec = (x, y, z) => ({ x, y, z });
const add = (a, b) => vec(a.x + b.x, a.y + b.y, a.z + b.z);
const scale = (a, s) => vec(a.x * s, a.y * s, a.z * s);

function rotateY(p, angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return vec(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
}

// Unit direction for a limb hanging down (−Y), pitched forward by `pitch`
// (towards +Z) and tilted sideways by `roll` (towards ±X). Body frame: Y up.
function limbDirection(pitch, roll = 0) {
    const down = Math.cos(pitch);
    return vec(Math.sin(roll) * down, -Math.cos(roll) * down, Math.sin(pitch));
}

function legPoints(side, phase, body, gait, hip) {
    const hipFlex = gait.hipAmplitude * Math.sin(phase) * DEG;
    const kneeFlex = (gait.kneeStance + gait.kneeSwing * swingBump(phase)) * DEG;
    const knee = add(hip, scale(limbDirection(hipFlex, side * 2 * DEG), body.thigh));
    const shinPitch = hipFlex - kneeFlex;
    const ankle = add(knee, scale(limbDirection(shinPitch), body.shin));
    // Foot stays roughly level, toes up a little at heel strike.
    const footPitch = (8 * Math.sin(phase + 0.5 * Math.PI)) * DEG;
    const toeDir = vec(0, Math.sin(footPitch), Math.cos(footPitch));
    const heel = add(ankle, vec(0, -body.ankleHeight, -body.heelBack));
    const toe = add(add(ankle, vec(0, -body.ankleHeight, 0)), scale(toeDir, body.footLength - body.heelBack));
    return { knee, ankle, heel, toe };
}

function armPoints(side, phase, body, gait, shoulder) {
    // Arm swings opposite to the same-side leg.
    const swing = -gait.armSwing * Math.sin(phase) * DEG;
    const elbowFlex = (gait.elbowBase + gait.elbowSwing * (1 - Math.sin(phase)) / 2) * DEG;
    const roll = side * gait.armAbduction * DEG;
    const elbow = add(shoulder, scale(limbDirection(swing, roll), body.upperArm));
    const wrist = add(elbow, scale(limbDirection(swing + elbowFlex, roll), body.forearm));
    const handDir = limbDirection(swing + elbowFlex * 1.1, roll);
    return {
        elbow,
        wrist,
        index: add(wrist, scale(handDir, body.hand)),
        pinky: add(wrist, add(scale(handDir, body.hand * 0.85), vec(side * 0.02, 0, 0))),
        thumb: add(wrist, add(scale(handDir, body.hand * 0.5), vec(-side * 0.02, 0, 0.02))),
    };
}

/**
 * Body-frame pose (Y up, +X subject's left, +Z towards camera) at time t.
 * @returns {Record<number, {x,y,z}>}
 */
export function walkingBodyPose(timeSeconds, body = DEFAULT_BODY, gait = DEFAULT_GAIT) {
    const phase = 2 * Math.PI * gait.strideHz * timeSeconds;
    const pelvisYaw = gait.pelvisYaw * Math.sin(phase) * DEG;
    const chestYaw = -gait.shoulderCounterYaw * Math.sin(phase) * DEG;
    const bob = gait.bob * Math.cos(2 * phase);
    const sway = gait.sway * Math.sin(phase);
    const pelvis = vec(sway, bob, 0);

    const points = {};
    const place = (index, local, yaw, origin) => {
        points[index] = add(origin, rotateY(local, yaw));
    };

    // Left side = +X. Left leg leads with phase φ, right leg with φ + π.
    const sides = [
        { side: 1, phase, hip: P.leftHip, shoulder: P.leftShoulder, ids: 'left' },
        { side: -1, phase: phase + Math.PI, hip: P.rightHip, shoulder: P.rightShoulder, ids: 'right' },
    ];

    const chestOrigin = add(pelvis, vec(0, body.torsoLength, 0));
    sides.forEach(({ side, phase: legPhase, hip, shoulder, ids }) => {
        const hipLocal = vec(side * body.hipHalfWidth, 0, 0);
        place(hip, hipLocal, pelvisYaw, pelvis);
        const leg = legPoints(side, legPhase, body, gait, vec(side * body.hipHalfWidth, 0, 0));
        place(P[`${ids}Knee`], leg.knee, pelvisYaw, pelvis);
        place(P[`${ids}Ankle`], leg.ankle, pelvisYaw, pelvis);
        place(P[`${ids}Heel`], leg.heel, pelvisYaw, pelvis);
        place(P[`${ids}FootIndex`], leg.toe, pelvisYaw, pelvis);

        const shoulderLocal = vec(side * body.shoulderHalfWidth, 0, 0);
        place(shoulder, shoulderLocal, chestYaw, chestOrigin);
        const arm = armPoints(side, legPhase, body, gait, shoulderLocal);
        place(P[`${ids}Elbow`], arm.elbow, chestYaw, chestOrigin);
        place(P[`${ids}Wrist`], arm.wrist, chestYaw, chestOrigin);
        place(P[`${ids}Index`], arm.index, chestYaw, chestOrigin);
        place(P[`${ids}Pinky`], arm.pinky, chestYaw, chestOrigin);
        place(P[`${ids}Thumb`], arm.thumb, chestYaw, chestOrigin);
    });

    addFace(points, add(chestOrigin, vec(0, body.neckLength + body.headRadius, 0)), chestYaw, body);
    return points;
}

function addFace(points, headCenter, yaw, body) {
    const r = body.headRadius;
    const face = {
        [P.nose]: vec(0, 0, r),
        [P.leftEyeInner]: vec(0.015, 0.03, r * 0.9),
        [P.leftEye]: vec(0.03, 0.03, r * 0.85),
        [P.leftEyeOuter]: vec(0.045, 0.03, r * 0.8),
        [P.rightEyeInner]: vec(-0.015, 0.03, r * 0.9),
        [P.rightEye]: vec(-0.03, 0.03, r * 0.85),
        [P.rightEyeOuter]: vec(-0.045, 0.03, r * 0.8),
        [P.leftEar]: vec(r * 0.9, 0.01, 0),
        [P.rightEar]: vec(-r * 0.9, 0.01, 0),
        [P.mouthLeft]: vec(0.025, -0.035, r * 0.85),
        [P.mouthRight]: vec(-0.025, -0.035, r * 0.85),
    };
    Object.entries(face).forEach(([index, local]) => {
        points[index] = add(headCenter, rotateY(local, yaw));
    });
}

/** Body frame → MediaPipe world landmark convention, centred on the hips. */
export function toMediaPipeWorld(points) {
    const leftHip = points[P.leftHip];
    const rightHip = points[P.rightHip];
    const cx = (leftHip.x + rightHip.x) / 2;
    const cy = (leftHip.y + rightHip.y) / 2;
    const cz = (leftHip.z + rightHip.z) / 2;
    return Array.from({ length: LANDMARK_COUNT }, (_, index) => {
        const p = points[index];
        return { x: p.x - cx, y: -(p.y - cy), z: -(p.z - cz), visibility: 0.97, presence: 0.97 };
    });
}

// ---------------------------------------------------------------------------
// Detector noise model, approximating pose_landmarker_lite on a webcam.

export const DEFAULT_NOISE = {
    jitterXY: 0.012, // metres, per-frame gaussian
    jitterZ: 0.04, // depth is much noisier
    glitchChance: 0.01, // per landmark per frame: jumps 20–40 cm for 1 frame
    depthFlipChance: 0.02, // per limb per frame: forearm depth sign flips
    visibilityDipChance: 0.02, // per landmark per frame: confidence drops
};

function gaussian(random) {
    const u = Math.max(random(), 1e-9);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

const LIMB_TIPS = [P.leftWrist, P.rightWrist, P.leftElbow, P.rightElbow, P.leftAnkle, P.rightAnkle];

/** Returns a new noisy copy of MediaPipe world landmarks. */
export function addDetectorNoise(landmarks, noise = DEFAULT_NOISE, random = Math.random) {
    return landmarks.map((landmark, index) => {
        let { x, y, z } = landmark;
        x += gaussian(random) * noise.jitterXY;
        y += gaussian(random) * noise.jitterXY;
        z += gaussian(random) * noise.jitterZ;

        if (random() < noise.glitchChance) {
            const size = 0.2 + random() * 0.2;
            x += (random() - 0.5) * 2 * size;
            y += (random() - 0.5) * 2 * size;
        }
        if (LIMB_TIPS.includes(index) && random() < noise.depthFlipChance) z = -z - 0.15;

        const visibility = random() < noise.visibilityDipChance ? 0.2 + random() * 0.2 : landmark.visibility;
        return { ...landmark, x, y, z, visibility, presence: visibility };
    });
}
