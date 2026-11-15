import * as THREE from 'three';

// Hand orientation (palm vs back of hand) on top of the arm retargeting.
//
// Arm bones are posed by swing only (setFromUnitVectors), which can never
// turn the palm over. Here each hand gets a full orientation:
//   1. twist τ about the forearm axis, so the palm faces where the visitor's
//      palm faces (pronation / supination),
//   2. a small, clamped wrist bend toward the visitor's hand direction.
// The twist is spread along the forearm (or its twist bones) so the wrist
// mesh doesn't wring like a candy wrapper.

const EPSILON = 1e-6;
const SIDES = ['left', 'right'];
const DEG = Math.PI / 180;

export const DEFAULT_HAND_OPTIONS = {
    enabled: true,
    smoothingTime: 0.1, // seconds; palm points are noisier than the arm joints
    relaxSmoothingTime: 0.6,
    maxTwistSpeed: 540 * DEG, // rad/s
    maxTwist: 165 * DEG, // from the rest (T-pose, palm down) orientation
    maxBend: 50 * DEG, // wrist flexion / deviation
    // A palm whose index→pinky span is almost collinear with the wrist gives
    // no usable normal; below this sin(angle) the twist is held.
    minPalmSpread: 0.2,
    // Share of the twist carried by the forearm when the rig has no twist bones.
    forearmTwistShare: 0.45,
    missingFramesBeforeRelax: 8,
};

/**
 * Human palm frame from MediaPipe points already converted to three.js space.
 * `chirality` is +1 for a geometrically right hand, -1 for a left hand.
 * @returns {{ direction: THREE.Vector3, palm: THREE.Vector3, spread: number } | null}
 */
export function palmFrame(wrist, index, pinky, chirality) {
    const toIndex = index.clone().sub(wrist);
    const toPinky = pinky.clone().sub(wrist);
    const span = toIndex.length() * toPinky.length();
    if (span < EPSILON) return null;

    const normal = toIndex.clone().cross(toPinky).multiplyScalar(chirality);
    const spread = normal.length() / span;
    const direction = toIndex.add(toPinky).normalize();
    const palm = normal.sub(direction.clone().multiplyScalar(normal.dot(direction)));
    if (palm.lengthSq() < EPSILON) return null;
    return { direction, palm: palm.normalize(), spread };
}

/** Signed angle (rad) rotating `from` onto `to` about unit `axis`, both projected ⊥ axis. */
export function signedAngleAbout(from, to, axis) {
    const a = from.clone().sub(axis.clone().multiplyScalar(from.dot(axis)));
    const b = to.clone().sub(axis.clone().multiplyScalar(to.dot(axis)));
    if (a.lengthSq() < EPSILON || b.lengthSq() < EPSILON) return null;
    a.normalize();
    b.normalize();
    return Math.atan2(a.clone().cross(b).dot(axis), THREE.MathUtils.clamp(a.dot(b), -1, 1));
}

/** Choose the 2π-equivalent of `angle` closest to `reference` (no ±180° flips). */
export function unwrapNear(angle, reference) {
    const turns = Math.round((reference - angle) / (2 * Math.PI));
    return angle + turns * 2 * Math.PI;
}

function findChild(bone, pattern) {
    return bone?.children.find((child) => child.isBone && pattern.test(child.name)) ?? null;
}

function twistChain(forearm) {
    const chain = [];
    let bone = findChild(forearm, /twist/i);
    while (bone) {
        chain.push({ bone, restLocalQuaternion: bone.quaternion.clone() });
        bone = findChild(bone, /twist/i);
    }
    return chain;
}

const worldPosition = (object) => object.getWorldPosition(new THREE.Vector3());
const worldQuaternion = (object) => object.getWorldQuaternion(new THREE.Quaternion());

function setWorldQuaternion(bone, world) {
    const parentWorld = bone.parent ? worldQuaternion(bone.parent) : new THREE.Quaternion();
    bone.quaternion.copy(parentWorld.invert().multiply(world).normalize());
    bone.updateMatrixWorld(true);
}

function smoothScalar(current, target, dt, smoothingTime, maxSpeed) {
    const fraction = 1 - Math.exp(-dt / Math.max(smoothingTime, EPSILON));
    const step = (target - current) * fraction;
    const capped = Math.sign(step) * Math.min(Math.abs(step), maxSpeed * dt);
    return current + capped;
}

export class HandRetargeter {
    constructor(options = {}) {
        this.options = { ...DEFAULT_HAND_OPTIONS, ...options };
        this.sides = new Map();
    }

    /**
     * Capture the rest hand frames. Call with the avatar in its rest pose.
     * @param {Map} restPose the arm retargeter's rest pose (forearm roles)
     * @param {THREE.Quaternion} bodyBasis avatar rest body basis (for the no-finger fallback)
     */
    capture(restPose, bodyBasis) {
        this.sides.clear();
        SIDES.forEach((side) => {
            const forearmRest = restPose.get(`${side}Forearm`);
            const hand = findChild(forearmRest?.bone, /hand/i);
            if (!forearmRest || !hand) return;

            const handPosition = worldPosition(hand);
            const middle = findChild(hand, /mid|middle/i);
            const index = findChild(hand, /index/i);
            const pinky = findChild(hand, /pinky|little/i);
            const restDirection = middle
                ? worldPosition(middle).sub(handPosition).normalize()
                : forearmRest.restDirection.clone();

            // The deity's own hands live in proper (unmirrored) space.
            const chirality = side === 'right' ? 1 : -1;
            const fromFingers = index && pinky
                ? palmFrame(handPosition, worldPosition(index), worldPosition(pinky), chirality)
                : null;
            const fallbackPalm = new THREE.Vector3(0, -1, 0).applyQuaternion(bodyBasis);
            const palm = (fromFingers?.palm ?? fallbackPalm).clone();
            palm.sub(restDirection.clone().multiplyScalar(palm.dot(restDirection))).normalize();

            this.sides.set(side, {
                hand,
                restLocalQuaternion: hand.quaternion.clone(),
                restWorldQuaternion: worldQuaternion(hand),
                restDirection,
                restPalm: palm,
                forearm: forearmRest,
                twistBones: twistChain(forearmRest.bone),
                hasFingerReference: Boolean(fromFingers),
            });
        });
        this.reset();
    }

    reset() {
        this.state = new Map(SIDES.map((side) => [side, {
            twist: 0,
            localDirection: null,
            missingFrames: 0,
        }]));
    }

    restoreRest() {
        this.sides.forEach((rig) => {
            rig.hand.quaternion.copy(rig.restLocalQuaternion);
            rig.twistBones.forEach((t) => t.bone.quaternion.copy(t.restLocalQuaternion));
        });
        this.reset();
    }

    /**
     * Pose both hands. Forearm bones must already be posed for this frame.
     * @param {Record<'left'|'right', {direction: THREE.Vector3, palm: THREE.Vector3, spread: number}|null>} targets
     *        avatar-world hand frames (null when that hand isn't tracked)
     */
    update(targets, dt) {
        if (!this.options.enabled) return;
        this.sides.forEach((rig, side) => this.updateSide(rig, this.state.get(side), targets[side] ?? null, dt));
    }

    updateSide(rig, state, target, dt) {
        const forearmBone = rig.forearm.bone;
        // Forearm's swing from rest this frame (setBoneDirection is swing-only).
        const swing = worldQuaternion(forearmBone).multiply(rig.forearm.restWorldQuaternion.clone().invert()).normalize();
        const axis = rig.forearm.restDirection.clone().applyQuaternion(swing).normalize();
        const followPalm = rig.restPalm.clone().applyQuaternion(swing);
        const swingInverse = swing.clone().invert();

        const { twistTarget, localTarget, isTracked } = this.readTarget(rig, state, target, axis, followPalm, swingInverse);
        state.missingFrames = isTracked ? 0 : state.missingFrames + 1;
        const isRelaxing = state.missingFrames > this.options.missingFramesBeforeRelax;
        const smoothing = isRelaxing ? this.options.relaxSmoothingTime : this.options.smoothingTime;

        if (isTracked || isRelaxing) {
            state.twist = smoothScalar(state.twist, twistTarget, dt, smoothing, this.options.maxTwistSpeed);
            state.localDirection = this.stepDirection(state.localDirection ?? rig.restDirection.clone(), localTarget, dt, smoothing);
        }

        this.applyTwist(rig, axis, state.twist);
        this.applyHand(rig, swing, axis, state);
    }

    readTarget(rig, state, target, axis, followPalm, swingInverse) {
        const hold = { twistTarget: state.twist, localTarget: state.localDirection ?? rig.restDirection, isTracked: false };
        if (!target) return { ...hold, twistTarget: 0, localTarget: rig.restDirection };

        // Wrist bend: kept in the forearm's rest frame so it rides with the arm.
        const bentTarget = target.direction.clone().applyQuaternion(swingInverse);
        const localTarget = clampAngle(rig.restDirection, bentTarget, this.options.maxBend);

        if (target.spread < this.options.minPalmSpread) return { ...hold, localTarget, isTracked: true };
        const raw = signedAngleAbout(followPalm, target.palm, axis);
        if (raw === null) return { ...hold, localTarget, isTracked: true };

        const twistTarget = THREE.MathUtils.clamp(unwrapNear(raw, state.twist), -this.options.maxTwist, this.options.maxTwist);
        return { twistTarget, localTarget, isTracked: true };
    }

    stepDirection(current, target, dt, smoothingTime) {
        const angle = current.angleTo(target);
        if (angle < EPSILON) return target.clone();
        const fraction = 1 - Math.exp(-dt / Math.max(smoothingTime, EPSILON));
        const step = Math.min(angle * fraction, this.options.maxTwistSpeed * dt);
        const axis = current.clone().cross(target);
        if (axis.lengthSq() < EPSILON) return current.clone();
        return current.clone().applyAxisAngle(axis.normalize(), step).normalize();
    }

    /** Spread the twist along the forearm so the skin turns gradually. */
    applyTwist(rig, axis, twist) {
        if (rig.twistBones.length) {
            // Each twist bone inherits its parent's roll and adds an equal share,
            // so the turn grows evenly from elbow to wrist.
            const share = 1 / (rig.twistBones.length + 1);
            rig.twistBones.forEach((entry) => {
                entry.bone.quaternion.copy(entry.restLocalQuaternion);
                entry.bone.updateMatrixWorld(true);
                const roll = new THREE.Quaternion().setFromAxisAngle(axis, twist * share);
                setWorldQuaternion(entry.bone, roll.multiply(worldQuaternion(entry.bone)));
            });
            return;
        }
        const roll = new THREE.Quaternion().setFromAxisAngle(axis, twist * this.options.forearmTwistShare);
        setWorldQuaternion(rig.forearm.bone, roll.multiply(worldQuaternion(rig.forearm.bone)));
    }

    applyHand(rig, swing, axis, state) {
        const twist = new THREE.Quaternion().setFromAxisAngle(axis, state.twist);
        const followed = twist.clone().multiply(swing);
        const currentDirection = rig.restDirection.clone().applyQuaternion(followed);
        const wantedDirection = (state.localDirection ?? rig.restDirection).clone().applyQuaternion(swing).applyQuaternion(twist);
        const bend = new THREE.Quaternion().setFromUnitVectors(currentDirection.normalize(), wantedDirection.normalize());
        const handWorld = bend.multiply(followed).multiply(rig.restWorldQuaternion).normalize();
        setWorldQuaternion(rig.hand, handWorld);
    }

    /** Current avatar-world palm normal of a hand (for tests / debugging). */
    palmNormal(side) {
        const rig = this.sides.get(side);
        if (!rig) return null;
        const delta = worldQuaternion(rig.hand).multiply(rig.restWorldQuaternion.clone().invert());
        return rig.restPalm.clone().applyQuaternion(delta).normalize();
    }
}

function clampAngle(from, to, maxAngle) {
    const angle = from.angleTo(to);
    if (angle <= maxAngle) return to.clone();
    const axis = from.clone().cross(to);
    if (axis.lengthSq() < EPSILON) return from.clone();
    return from.clone().applyAxisAngle(axis.normalize(), maxAngle).normalize();
}
