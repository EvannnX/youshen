// Temporal stabilisation for MediaPipe pose landmarks.
//
// Three layers, applied per landmark and per axis:
// 1. One Euro filter: strong smoothing when the body is still (kills jitter),
//    light smoothing when it moves fast (keeps latency low).
// 2. Teleport rejection: a landmark that jumps faster than a human limb can
//    move is treated as a detector glitch and held at its previous value.
// 3. Confidence hysteresis: a landmark must be confident for a few frames to
//    become valid, and unconfident for a few frames to become invalid, so
//    bones do not snap on/off when visibility hovers around the threshold.

const TWO_PI = Math.PI * 2;
const MIN_DT_SECONDS = 1 / 240;
const MAX_DT_SECONDS = 0.25;

export const DEFAULT_LANDMARK_FILTER_OPTIONS = {
    minCutoff: 1.2, // Hz. Lower = steadier at rest, more lag.
    beta: 0.9, // Speed coefficient. Higher = less lag on fast moves.
    derivativeCutoff: 1.0,
    depthCutoffScale: 0.5, // z is the noisiest MediaPipe axis; smooth it harder.
    maxSpeed: 8, // units per second; world landmarks are metres.
    maxRejectedFrames: 4, // after this many rejections, accept the new position.
    enterVisibility: 0.55,
    exitVisibility: 0.3,
    enterFrames: 2,
    exitFrames: 4,
};

function smoothingFactor(dt, cutoff) {
    const r = TWO_PI * cutoff * dt;
    return r / (r + 1);
}

export class OneEuroFilter {
    constructor({ minCutoff, beta, derivativeCutoff }) {
        this.minCutoff = minCutoff;
        this.beta = beta;
        this.derivativeCutoff = derivativeCutoff;
        this.reset();
    }

    reset() {
        this.value = null;
        this.derivative = 0;
    }

    filter(raw, dt) {
        if (this.value === null) {
            this.value = raw;
            return raw;
        }

        const rawDerivative = (raw - this.value) / dt;
        const derivativeAlpha = smoothingFactor(dt, this.derivativeCutoff);
        this.derivative += derivativeAlpha * (rawDerivative - this.derivative);

        const cutoff = this.minCutoff + this.beta * Math.abs(this.derivative);
        this.value += smoothingFactor(dt, cutoff) * (raw - this.value);
        return this.value;
    }
}

function createAxisFilters(options) {
    const base = {
        minCutoff: options.minCutoff,
        beta: options.beta,
        derivativeCutoff: options.derivativeCutoff,
    };
    return {
        x: new OneEuroFilter(base),
        y: new OneEuroFilter(base),
        z: new OneEuroFilter({ ...base, minCutoff: options.minCutoff * options.depthCutoffScale }),
    };
}

function confidenceOf(landmark) {
    const visibility = landmark.visibility ?? 1;
    const presence = landmark.presence ?? 1;
    return Math.min(visibility, presence);
}

class LandmarkChannel {
    constructor(options) {
        this.options = options;
        this.axes = createAxisFilters(options);
        this.position = null;
        this.rejectedFrames = 0;
        this.isValid = false;
        this.streak = 0;
    }

    reset() {
        Object.values(this.axes).forEach((axisFilter) => axisFilter.reset());
        this.position = null;
        this.rejectedFrames = 0;
        this.isValid = false;
        this.streak = 0;
    }

    update(landmark, dt) {
        this.updateValidity(confidenceOf(landmark));
        const raw = { x: landmark.x, y: landmark.y, z: landmark.z ?? 0 };

        if (this.isTeleport(raw, dt)) {
            this.rejectedFrames += 1;
            return { ...landmark, ...this.position, isFiltered: true };
        }

        this.rejectedFrames = 0;
        this.position = {
            x: this.axes.x.filter(raw.x, dt),
            y: this.axes.y.filter(raw.y, dt),
            z: this.axes.z.filter(raw.z, dt),
        };
        return { ...landmark, ...this.position, isFiltered: true };
    }

    isTeleport(raw, dt) {
        if (!this.position) return false;
        if (this.rejectedFrames >= this.options.maxRejectedFrames) return false;
        const dx = raw.x - this.position.x;
        const dy = raw.y - this.position.y;
        const dz = raw.z - this.position.z;
        const speed = Math.sqrt(dx * dx + dy * dy + dz * dz) / dt;
        return speed > this.options.maxSpeed;
    }

    updateValidity(confidence) {
        const { enterVisibility, exitVisibility, enterFrames, exitFrames } = this.options;
        const wantsFlip = this.isValid ? confidence < exitVisibility : confidence >= enterVisibility;
        this.streak = wantsFlip ? this.streak + 1 : 0;

        const needed = this.isValid ? exitFrames : enterFrames;
        if (this.streak >= needed) {
            this.isValid = !this.isValid;
            this.streak = 0;
        }
    }
}

export class LandmarkFilter {
    constructor(options = {}) {
        this.options = { ...DEFAULT_LANDMARK_FILTER_OPTIONS, ...options };
        this.channels = [];
        this.lastTimestamp = null;
    }

    reset() {
        this.channels.forEach((channel) => channel.reset());
        this.lastTimestamp = null;
    }

    /**
     * @param {Array<{x:number,y:number,z:number,visibility?:number}>|null} landmarks
     * @param {number} timestampMs
     * @returns {{ landmarks: Array|null, valid: Record<number, boolean> }}
     */
    apply(landmarks, timestampMs) {
        if (!landmarks) {
            this.reset();
            return { landmarks: null, valid: {} };
        }

        const dt = this.consumeDeltaSeconds(timestampMs);
        const filtered = landmarks.map((landmark, index) => this.channelAt(index).update(landmark, dt));
        const valid = {};
        filtered.forEach((_, index) => {
            valid[index] = this.channels[index].isValid;
        });
        return { landmarks: filtered, valid };
    }

    channelAt(index) {
        if (!this.channels[index]) this.channels[index] = new LandmarkChannel(this.options);
        return this.channels[index];
    }

    consumeDeltaSeconds(timestampMs) {
        const previous = this.lastTimestamp;
        this.lastTimestamp = timestampMs;
        if (previous === null) return 1 / 30;
        const dt = (timestampMs - previous) / 1000;
        return Math.min(Math.max(dt, MIN_DT_SECONDS), MAX_DT_SECONDS);
    }
}
