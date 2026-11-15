import * as THREE from 'three';

// Quality metrics + debug geometry for the gait simulation page.

const WINDOW_SECONDS = 5;
// Skip the intended snap from T-pose into the first tracked pose after load.
const WARMUP_SECONDS = 1.5;
const HUMAN_HEIGHT_CM = 175;
const ARM_SIDES = ['left', 'right'];

// Same preference as the retargeter: the hand, not a twist bone at the elbow.
function boneTip(bone) {
    const children = bone?.children.filter((child) => child.isBone) ?? [];
    return children.find((child) => /hand/i.test(child.name))
        ?? children.find((child) => !/twist/i.test(child.name))
        ?? children[0]
        ?? null;
}

/** World positions of points along both arms, used for penetration checks. */
function armSamplePoints(retargeter) {
    const points = [];
    ARM_SIDES.forEach((side) => {
        const upper = retargeter.restPose.get(`${side}UpperArm`)?.bone;
        const lower = retargeter.restPose.get(`${side}Forearm`)?.bone;
        const hand = boneTip(lower);
        if (!upper || !lower || !hand) return;
        const shoulder = upper.getWorldPosition(new THREE.Vector3());
        const elbow = lower.getWorldPosition(new THREE.Vector3());
        const wrist = hand.getWorldPosition(new THREE.Vector3());
        points.push(shoulder.clone().lerp(elbow, 0.5), elbow, elbow.clone().lerp(wrist, 0.5), wrist);
    });
    return points;
}

function handPositions(retargeter) {
    return ARM_SIDES.map((side) => boneTip(retargeter.restPose.get(`${side}Forearm`)?.bone))
        .map((hand) => hand?.getWorldPosition(new THREE.Vector3()) ?? null);
}

/**
 * Rolling-window metrics for one avatar:
 *  - penetration: share of frames where an arm is inside the body volume
 *  - maxJump: largest single-frame hand displacement (human-equivalent cm)
 *  - jitter: mean hand acceleration magnitude per frame (human-equivalent mm),
 *    i.e. second difference of position; smooth motion keeps this low.
 */
export class AvatarMetrics {
    constructor(retargeter, avatarHeight) {
        this.retargeter = retargeter;
        this.toHumanCm = HUMAN_HEIGHT_CM / avatarHeight;
        this.samples = [];
        this.history = [null, null];
        this.startTime = null;
    }

    sample(timeSeconds) {
        this.startTime ??= timeSeconds;
        const isWarmingUp = timeSeconds - this.startTime < WARMUP_SECONDS;
        const collider = this.retargeter.collider;
        const isPenetrating = collider.ready && armSamplePoints(this.retargeter)
            .map((p) => this.retargeter.toBodyPoint(p))
            .some((p) => collider.pushOut(p, 1) !== p);

        const hands = handPositions(this.retargeter);
        let jump = 0;
        let accel = 0;
        hands.forEach((hand, i) => {
            if (!hand) return;
            const [prev, prevPrev] = this.history[i] ?? [];
            if (prev) jump = Math.max(jump, hand.distanceTo(prev));
            if (prev && prevPrev) {
                accel = Math.max(accel, hand.clone().sub(prev).sub(prev.clone().sub(prevPrev)).length());
            }
            this.history[i] = [hand, prev];
        });

        if (isWarmingUp) return;
        this.samples.push({ t: timeSeconds, isPenetrating, jump, accel });
        while (this.samples.length && this.samples[0].t < timeSeconds - WINDOW_SECONDS) this.samples.shift();
    }

    summary() {
        const n = this.samples.length || 1;
        const penetrating = this.samples.filter((s) => s.isPenetrating).length;
        const maxJump = Math.max(0, ...this.samples.map((s) => s.jump));
        const meanAccel = this.samples.reduce((sum, s) => sum + s.accel, 0) / n;
        return {
            penetration: `${((penetrating / n) * 100).toFixed(0)}%`,
            maxJump: `${(maxJump * this.toHumanCm).toFixed(1)} cm`,
            jitter: `${(meanAccel * this.toHumanCm * 10).toFixed(1)} mm`,
        };
    }

    reset() {
        this.samples = [];
        this.history = [null, null];
        this.startTime = null;
    }
}

/** Wireframe rings showing the retargeter's body collision volume. */
export function buildColliderHelper(retargeter, color = 0x4caf7d) {
    const collider = retargeter.collider;
    const group = new THREE.Group();
    if (!collider.ready) return group;

    const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.7 });
    const top = collider.shoulderY + collider.options.headroom * collider.torsoLength;
    const bottom = collider.shoulderY - 1.8 * collider.torsoLength;
    const rings = 9;
    const segments = 48;

    for (let r = 0; r < rings; r += 1) {
        const y = top + (bottom - top) * (r / (rings - 1));
        const { rx, rz } = collider.radiiAt(y);
        const points = [];
        for (let s = 0; s < segments; s += 1) {
            const a = (s / segments) * Math.PI * 2;
            const local = new THREE.Vector3(collider.axisX + Math.cos(a) * rx, y, collider.axisZ + Math.sin(a) * rz);
            points.push(local.applyQuaternion(retargeter.avatarRestBasis).add(retargeter.avatarRestOrigin));
        }
        group.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), material));
    }
    return group;
}
