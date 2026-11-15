import * as THREE from 'three';

// Shared by the live mocap page (motion.js) and the walking simulation
// (motion-sim.js) so both always exercise the same pipeline settings.
export const RETARGET_OPTIONS = {
    // Match the mirrored selfie preview: screen-left/screen-right motion on
    // the camera should read the same on the deity model.
    mirror: true,
    screenSpaceMirror: true,
    flipX: false,
    flipY: true,
    // MediaPipe depth is opposite to the avatar stage depth in this scene:
    // a hand reaching toward the camera needs to become a forward reach.
    flipZ: true,
    humanForward: new THREE.Vector3(0, 0, 1),
    // After avatarStage rotates this GLB for display, +Z is the deity face
    // direction. This is the model's front axis for retargeting.
    avatarForward: new THREE.Vector3(0, 0, 1),
    // MediaPipe z is noisy; damp it so arms don't flip front/back.
    depthScale: 0.6,
    motion: {
        smoothingTime: 0.07, // seconds; higher = smoother, more lag
        maxAngularSpeed: { spine: 160, head: 220, arms: 520, legs: 360 }, // deg/s
        maxAngularAcceleration: 3600, // deg/s²
    },
    // Tǎgǔ torso + robe collision volume (anti clipping).
    collision: {
        enabled: true,
        torsoWidthScale: 0.95,
        torsoDepthRatio: 0.9,
        robeFlare: 0.06,
    },
    drive: {
        arms: true,
        legs: true,
        spine: true,
        head: true,
    },
};

// Approximation of the pipeline before the anti-jitter / anti-clipping work:
// raw landmarks, near-instant per-frame slerp, no speed caps, no collision.
export const LEGACY_RETARGET_OPTIONS = {
    ...RETARGET_OPTIONS,
    depthScale: 1,
    motion: {
        smoothingTime: 0.017,
        maxAngularSpeed: { spine: 1e5, head: 1e5, arms: 1e5, legs: 1e5 },
        maxAngularAcceleration: 1e7,
    },
    collision: { ...RETARGET_OPTIONS.collision, enabled: false },
};
