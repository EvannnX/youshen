import * as THREE from 'three';

// Anti-penetration constraints for the retargeted deity.
//
// Everything here works in the avatar "body frame": origin at the rest hip
// centre, +X towards the avatar's right shoulder, +Y up the spine, +Z towards
// the deity's face. Tǎgǔ figures have a wide torso and a flared robe, so the
// body is modelled as an elliptical cylinder whose radius grows towards the
// hem. Limb joints that would land inside it are pushed back to its surface
// and the bone directions are re-derived from the corrected joint positions.

export const DEFAULT_COLLISION_OPTIONS = {
    enabled: true,
    // Calibrated against the 七爷 / 武判官 GLBs: below the chest the robe is
    // ~1.0 half-span wide and 0.7–1.1 deep, with very little flare.
    torsoWidthScale: 0.95, // × half shoulder span, at shoulder height
    torsoDepthRatio: 0.9, // depth radius ÷ width radius
    robeFlare: 0.06, // extra radius per torso-length below the shoulders
    maxFlare: 0.3,
    margin: 0.04, // × half shoulder span, padding outside the surface
    headroom: 0.15, // × torso length above shoulders that still collides
    armMaxBackward: -0.45, // min z of upper-arm direction (arms behind back)
    legMinLateral: 0.04, // keep each leg on its own side, no crossing
    segmentSamples: [0.5, 1], // points checked along each arm bone
};

const EPSILON = 1e-6;

export class BodyCollider {
    constructor(options = {}) {
        this.options = { ...DEFAULT_COLLISION_OPTIONS, ...options };
        this.ready = false;
    }

    /**
     * @param {{ leftShoulder, rightShoulder, leftHip, rightHip }} restLocal body-frame Vector3s
     */
    configure(restLocal) {
        const { leftShoulder, rightShoulder, leftHip, rightHip } = restLocal;
        if (!leftShoulder || !rightShoulder || !leftHip || !rightHip) {
            this.ready = false;
            return;
        }

        const shoulderCenter = leftShoulder.clone().add(rightShoulder).multiplyScalar(0.5);
        const hipCenter = leftHip.clone().add(rightHip).multiplyScalar(0.5);
        this.halfSpan = Math.max(leftShoulder.distanceTo(rightShoulder) / 2, EPSILON);
        this.torsoLength = Math.max(shoulderCenter.y - hipCenter.y, this.halfSpan);
        this.shoulderY = shoulderCenter.y;
        this.axisX = hipCenter.x;
        this.axisZ = hipCenter.z;
        this.ready = true;
    }

    radiiAt(y) {
        const { torsoWidthScale, torsoDepthRatio, robeFlare, maxFlare, margin } = this.options;
        const below = THREE.MathUtils.clamp((this.shoulderY - y) / this.torsoLength, 0, Infinity);
        const flare = 1 + Math.min(robeFlare * below, maxFlare);
        const rx = this.halfSpan * (torsoWidthScale * flare + margin);
        return { rx, rz: rx * torsoDepthRatio };
    }

    isCollidingHeight(y) {
        return y <= this.shoulderY + this.options.headroom * this.torsoLength;
    }

    /** Returns a new point pushed to the body surface, or the same point if outside. */
    pushOut(point, sideSign) {
        if (!this.ready || !this.isCollidingHeight(point.y)) return point;

        const { rx, rz } = this.radiiAt(point.y);
        const dx = point.x - this.axisX;
        const dz = point.z - this.axisZ;
        const k = Math.sqrt((dx / rx) ** 2 + (dz / rz) ** 2);
        if (k >= 1) return point;

        // Dead centre: escape sideways towards the limb's own side.
        if (k < EPSILON) return new THREE.Vector3(this.axisX + sideSign * rx, point.y, point.z);
        return new THREE.Vector3(this.axisX + dx / k, point.y, this.axisZ + dz / k);
    }
}

const BISECTION_STEPS = 10;

function slerpDirection(from, to, t) {
    const rotation = new THREE.Quaternion().setFromUnitVectors(from, to);
    const partial = new THREE.Quaternion().slerp(rotation, t);
    return from.clone().applyQuaternion(partial).normalize();
}

function horizontalOffset(collider, point) {
    return new THREE.Vector3(point.x - collider.axisX, 0, point.z - collider.axisZ);
}

/**
 * Horizontal escape direction for a bone. Normally radial from the bone's
 * origin; when the origin sits over the body axis (elbow above the head),
 * that is degenerate, so use the radial direction of the bone tip instead.
 */
function outwardDirection(collider, origin, direction, length, sideSign) {
    const { rx } = collider.radiiAt(origin.y);
    const fromOrigin = horizontalOffset(collider, origin);
    if (fromOrigin.length() > rx * 0.5) return fromOrigin.normalize();

    const tip = origin.clone().addScaledVector(direction, length);
    const fromTip = horizontalOffset(collider, tip);
    if (fromTip.lengthSq() > EPSILON) return fromTip.normalize();
    return new THREE.Vector3(sideSign, 0, 0);
}

function segmentCollides(collider, origin, direction, length, samples, sideSign) {
    return samples.some((t) => {
        const point = origin.clone().addScaledVector(direction, length * t);
        return collider.pushOut(point, sideSign) !== point;
    });
}

/** Largest t in [0,1] such that slerp(from, to, t) is collision free (from must be free). */
function furthestFreeDirection(collider, origin, from, to, length, samples, sideSign) {
    let low = 0;
    let high = 1;
    for (let i = 0; i < BISECTION_STEPS; i += 1) {
        const mid = (low + high) / 2;
        const candidate = slerpDirection(from, to, mid);
        if (segmentCollides(collider, origin, candidate, length, samples, sideSign)) high = mid;
        else low = mid;
    }
    return slerpDirection(from, to, low);
}

/**
 * Make one bone (fixed origin and length) collision free.
 * Preferred: stop where the previous, already-free direction first touches
 * the body — continuous, so the limb rests on the robe instead of popping.
 * Fallback (no free previous pose): rotate the least amount towards the
 * horizontal "away from body" direction, which is always free.
 */
function resolveBone(collider, origin, direction, previous, length, sideSign, maxSlideRad) {
    const samples = collider.options.segmentSamples;
    const collides = (dir) => segmentCollides(collider, origin, dir, length, samples, sideSign);
    if (!collides(direction)) return direction;

    const escaped = escapeOutward(collider, origin, direction, length, samples, sideSign);
    if (!previous) return escaped;

    // Start from last frame's pose (nudged out if the parent bone moved it
    // into the body), stop at first contact, then slide over the surface
    // towards the escaped target with a bounded step: no popping.
    const start = collides(previous)
        ? escapeOutward(collider, origin, previous, length, samples, sideSign)
        : previous;
    const contact = furthestFreeDirection(collider, origin, start, direction, length, samples, sideSign);
    const remaining = contact.angleTo(escaped);
    if (remaining < EPSILON) return contact;
    const slideGoal = slerpDirection(contact, escaped, Math.min(1, maxSlideRad / remaining));
    return furthestFreeDirection(collider, origin, contact, slideGoal, length, samples, sideSign);
}

/** Minimal rotation of `direction` towards horizontal-outward that is collision free. */
function escapeOutward(collider, origin, direction, length, samples, sideSign) {
    const escape = outwardDirection(collider, origin, direction, length, sideSign);
    let low = 0;
    let high = 1;
    for (let i = 0; i < BISECTION_STEPS; i += 1) {
        const mid = (low + high) / 2;
        const candidate = slerpDirection(direction, escape, mid);
        if (segmentCollides(collider, origin, candidate, length, samples, sideSign)) low = mid;
        else high = mid;
    }
    return slerpDirection(direction, escape, high);
}

/**
 * Solve a two-bone limb so neither bone passes through the body.
 * Bone lengths are preserved. Directions are body-frame unit vectors;
 * `previousUpperDir` / `previousLowerDir` are last frame's solved output.
 */
export function resolveArmChain(collider, chain) {
    const { root, upperDir, upperLength, lowerDir, lowerLength, sideSign } = chain;
    if (!collider.ready || !upperDir) return { upperDir, lowerDir };

    let upper = upperDir.clone();
    if (upper.z < collider.options.armMaxBackward) {
        upper.z = collider.options.armMaxBackward;
        upper.normalize();
    }

    const maxSlide = chain.maxSlideRad ?? Math.PI;
    upper = resolveBone(collider, root, upper, chain.previousUpperDir, upperLength, sideSign, maxSlide);
    if (!lowerDir) return { upperDir: upper, lowerDir };

    const elbow = root.clone().addScaledVector(upper, upperLength);
    const lower = resolveBone(collider, elbow, lowerDir.clone().normalize(), chain.previousLowerDir, lowerLength, sideSign, maxSlide);
    return { upperDir: upper, lowerDir: lower };
}

/** Keep a leg direction on its own side of the body midline. */
export function keepLegOnSide(direction, sideSign, minLateral) {
    if (!direction) return direction;
    const lateral = direction.x * sideSign;
    if (lateral >= minLateral) return direction;
    const corrected = direction.clone();
    corrected.x = sideSign * minLateral;
    return corrected.normalize();
}

// ---------------------------------------------------------------------------
// Temporal limits on bone rotation.

export const DEFAULT_MOTION_OPTIONS = {
    // Exponential smoothing time constant (seconds). Frame-rate independent.
    smoothingTime: 0.07,
    // Peak angular speed per bone group (degrees / second). Real ceremonial
    // tǎgǔ movement is heavy; this also hides single-frame detector flips.
    maxAngularSpeed: {
        spine: 160,
        head: 220,
        arms: 520,
        legs: 360,
    },
    // Ease-in on speed: start of a movement accelerates instead of snapping.
    maxAngularAcceleration: 3600,
};

/**
 * Move `current` (local quaternion) towards `target`, limited by exponential
 * smoothing, a per-bone speed cap and an acceleration cap. Mutates nothing:
 * returns the next quaternion and the new angular speed.
 */
export function stepRotation(current, target, state, limits) {
    const { dt, smoothingTime, maxSpeedRad, maxAccelRad } = limits;
    const remaining = current.angleTo(target);
    if (remaining < EPSILON) return { quaternion: target.clone(), speed: 0 };

    const smoothFraction = 1 - Math.exp(-dt / Math.max(smoothingTime, EPSILON));
    const desiredStep = remaining * smoothFraction;
    const desiredSpeed = desiredStep / dt;
    const previousSpeed = state?.speed ?? 0;
    const acceleratedCap = previousSpeed + maxAccelRad * dt;
    const speed = Math.min(desiredSpeed, maxSpeedRad, acceleratedCap);

    const quaternion = current.clone().rotateTowards(target, speed * dt);
    return { quaternion, speed };
}
