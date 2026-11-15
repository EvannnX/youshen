import * as THREE from 'three';

// Different exporters leave figures facing ±X or ±Z. Feet are the most
// reliable cue in a T-pose rig: heel/ankle → toe points the way the figure
// faces. Returns the Y rotation that turns the avatar to face +Z (the viewer).

const MIN_HORIZONTAL = 1e-4;

function tipOf(bone) {
    const children = bone?.children.filter((child) => child.isBone) ?? [];
    return children.find((child) => /toe/i.test(child.name)) ?? children[0] ?? null;
}

function footForward(foot) {
    const toe = tipOf(foot);
    if (!foot || !toe) return null;
    const direction = toe.getWorldPosition(new THREE.Vector3()).sub(foot.getWorldPosition(new THREE.Vector3()));
    direction.y = 0;
    return direction.lengthSq() > MIN_HORIZONTAL ? direction.normalize() : null;
}

/**
 * Fallback when feet carry no direction: the body's left→right shoulder
 * axis, assuming the rig follows the usual convention that the character's
 * left side is named "left". Facing = up × (right − left)… rotated so that
 * left ends up on the viewer's right.
 */
function shoulderForward(boneNameMap) {
    const left = boneNameMap.leftUpperArm;
    const right = boneNameMap.rightUpperArm;
    if (!left || !right) return null;
    const leftToRight = right.getWorldPosition(new THREE.Vector3()).sub(left.getWorldPosition(new THREE.Vector3()));
    leftToRight.y = 0;
    if (leftToRight.lengthSq() < MIN_HORIZONTAL) return null;
    // Facing +Z, the character's left is +X, so left→right is −X; forward = up × (left→right).
    return new THREE.Vector3(0, 1, 0).cross(leftToRight).normalize();
}

/**
 * @param {THREE.Object3D} avatarRoot avatar root, not yet rotated for display
 * @param {Record<string, THREE.Bone|null>} boneNameMap resolved role → bone map
 * @returns {number} yaw (radians) to apply to the avatar's parent group
 */
export function computeFacingYaw(avatarRoot, boneNameMap) {
    avatarRoot.updateMatrixWorld(true);
    const feet = [footForward(boneNameMap.leftFoot), footForward(boneNameMap.rightFoot)].filter(Boolean);
    const forward = feet.length
        ? feet.reduce((sum, dir) => sum.add(dir), new THREE.Vector3()).normalize()
        : shoulderForward(boneNameMap);
    if (!forward || forward.lengthSq() < MIN_HORIZONTAL) return 0;

    // Rotation about Y taking `forward` onto +Z.
    return Math.atan2(-forward.x, forward.z);
}
