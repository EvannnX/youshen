import * as THREE from 'three';
import { POSE_LANDMARKS } from '../pose/PoseTracker.js';
import { RETARGET_ROLES } from './AvatarLoader.js';
import {
    BodyCollider,
    DEFAULT_COLLISION_OPTIONS,
    DEFAULT_MOTION_OPTIONS,
    keepLegOnSide,
    resolveArmChain,
    stepRotation,
} from './MotionConstraints.js';
import { HandRetargeter, palmFrame } from './HandRetargeter.js';

const EPSILON = 1e-6;
const DEFAULT_DEPTH_SCALE = 0.6;
const AXIAL_ROLES = new Set(['hips', 'spine', 'chest', 'neck', 'head']);
const SIDE_SWAP_MARGIN = 0.035; // metres; hysteresis for left/right pairing
const MISSING_FRAMES_BEFORE_RELAX = 10;
const RELAX_SMOOTHING_TIME = 0.8;
const RELAX_MAX_SPEED_DEGREES = 60;
const FALLBACK_DT = 1 / 30;
const MAX_DT = 0.1;

const ROLE_GROUP = {
    hips: 'spine',
    spine: 'spine',
    chest: 'spine',
    neck: 'head',
    head: 'head',
    leftUpperArm: 'arms',
    leftForearm: 'arms',
    rightUpperArm: 'arms',
    rightForearm: 'arms',
    leftThigh: 'legs',
    leftShin: 'legs',
    rightThigh: 'legs',
    rightShin: 'legs',
    leftFoot: 'legs',
    rightFoot: 'legs',
};

const ROLE_LIMITS_DEGREES = {
    hips: 28,
    spine: 36,
    chest: 36,
    neck: 42,
    head: 52,
    leftUpperArm: 130,
    rightUpperArm: 130,
    leftForearm: 145,
    rightForearm: 145,
    leftThigh: 95,
    rightThigh: 95,
    leftShin: 130,
    rightShin: 130,
    leftFoot: 65,
    rightFoot: 65,
};

const END_ROLE_BY_ROLE = {
    hips: 'spine',
    spine: 'chest',
    chest: 'neck',
    neck: 'head',
    leftUpperArm: 'leftForearm',
    rightUpperArm: 'rightForearm',
    leftThigh: 'leftShin',
    rightThigh: 'rightShin',
    leftShin: 'leftFoot',
    rightShin: 'rightFoot',
};

export class HumanoidRetargeter {
    constructor(options = {}) {
        this.avatarRoot = options.avatarRoot ?? null;
        this.boneNameMap = options.boneNameMap ?? {};
        this.options = {
            mirror: options.mirror ?? false,
            screenSpaceMirror: options.screenSpaceMirror ?? true,
            flipX: options.flipX ?? false,
            flipY: options.flipY ?? true,
            flipZ: options.flipZ ?? true,
            humanForward: normalizeOptionVector(options.humanForward, new THREE.Vector3(0, 0, 1)),
            avatarForward: normalizeOptionVector(options.avatarForward, new THREE.Vector3(0, 0, 1)),
            // MediaPipe depth is far noisier than x/y. Damping it stops arms
            // flipping between "in front of" and "behind" the body.
            depthScale: options.depthScale ?? DEFAULT_DEPTH_SCALE,
            motion: mergeMotionOptions(options.motion),
            collision: { ...DEFAULT_COLLISION_OPTIONS, ...options.collision },
            drive: {
                arms: true,
                legs: true,
                spine: true,
                head: true,
                ...options.drive,
            },
        };

        this.restPose = new Map();
        this.missingFrames = new Map();
        this.boneSpeeds = new Map();
        this.smoothedDirections = new Map();
        this.sidePairing = new Map();
        this.lastUpdateTime = null;
        this.avatarRestBasis = new THREE.Quaternion();
        this.avatarRestOrigin = new THREE.Vector3();
        this.collider = new BodyCollider(this.options.collision);
        this.hands = new HandRetargeter(options.hands);
        this.lastUpdateStats = { driven: [], skipped: [] };

        if (this.avatarRoot && this.boneNameMap) {
            this.initialize(this.avatarRoot, this.boneNameMap);
        }
    }

    initialize(avatarRoot, boneNameMap) {
        this.avatarRoot = avatarRoot;
        this.boneNameMap = boneNameMap;
        this.captureRestPose();
    }

    setOptions(options = {}) {
        if ('mirror' in options) this.options.mirror = options.mirror;
        if ('screenSpaceMirror' in options) this.options.screenSpaceMirror = options.screenSpaceMirror;
        if ('flipX' in options) this.options.flipX = options.flipX;
        if ('flipY' in options) this.options.flipY = options.flipY;
        if ('flipZ' in options) this.options.flipZ = options.flipZ;
        if ('humanForward' in options) this.options.humanForward = normalizeOptionVector(options.humanForward, this.options.humanForward);
        if ('avatarForward' in options) this.options.avatarForward = normalizeOptionVector(options.avatarForward, this.options.avatarForward);
        if ('depthScale' in options) this.options.depthScale = options.depthScale;
        if (options.motion) this.options.motion = mergeMotionOptions({ ...this.options.motion, ...options.motion });
        if (options.collision) {
            this.options.collision = { ...this.options.collision, ...options.collision };
            this.collider = new BodyCollider(this.options.collision);
            this.configureCollider();
        }
        if (options.drive) this.options.drive = { ...this.options.drive, ...options.drive };
    }

    captureRestPose() {
        this.restPose.clear();
        this.avatarRoot?.updateMatrixWorld(true);

        RETARGET_ROLES.forEach((role) => {
            const bone = this.boneNameMap[role];
            if (!bone) return;

            const restWorldQuaternion = new THREE.Quaternion();
            bone.getWorldQuaternion(restWorldQuaternion);
            const restWorldPosition = bone.getWorldPosition(new THREE.Vector3());
            const restEnd = this.computeAvatarRestEnd(role, bone);
            if (!restEnd) return;
            const restDirection = safeDirection(restWorldPosition, restEnd);
            if (!restDirection) return;

            this.restPose.set(role, {
                bone,
                restLocalQuaternion: bone.quaternion.clone(),
                restWorldQuaternion,
                restWorldPosition,
                restDirection,
                restLength: restWorldPosition.distanceTo(restEnd),
            });
        });

        this.avatarRestBasis = this.computeAvatarBodyBasis();
        this.avatarRestOrigin = this.computeAvatarRestOrigin();
        this.configureCollider();
        this.hands.capture(this.restPose, this.avatarRestBasis);
        console.table(this.getActiveMappingRows());
    }

    resetToRest(alpha = 1) {
        this.restPose.forEach((rest) => {
            rest.bone.quaternion.slerp(rest.restLocalQuaternion, alpha);
        });
        this.smoothedDirections.clear();
        this.boneSpeeds.clear();
        this.missingFrames.clear();
        this.hands.restoreRest();
        this.avatarRoot?.updateMatrixWorld(true);
    }

    /**
     * Pipeline per frame:
     *   human directions → avatar targets → joint limits → temporal step
     *   (smoothing + speed/acceleration caps) → body collision → bones.
     * Collision runs on the *smoothed* pose, so in-between frames of a fast
     * move cannot sweep a limb through the torso either.
     *
     * @param {Array} worldLandmarks filtered MediaPipe world landmarks
     * @param {Record<number, boolean>} validWorldLandmarks
     * @param {number} [timestampMs] frame time; used for frame-rate independent motion
     */
    update(worldLandmarks, validWorldLandmarks = {}, timestampMs = performance.now()) {
        if (!worldLandmarks) return false;

        const dt = this.consumeDeltaSeconds(timestampMs);
        const directions = this.computeHumanDirections(worldLandmarks, validWorldLandmarks);
        const humanBasis = this.computeHumanBodyBasis(worldLandmarks);
        const humanToAvatar = this.avatarRestBasis.clone().multiply(humanBasis.invert()).normalize();
        const targets = this.applyJointLimits(this.toAvatarTargets(directions, humanToAvatar));
        Object.keys(targets).forEach((role) => this.missingFrames.set(role, 0));
        const previous = new Map(this.smoothedDirections);
        const smoothed = this.stepDirections(targets, dt);
        const constrained = this.applyBodyConstraints(smoothed, previous, dt);
        // Feed the collision-free pose back as the next frame's start point,
        // so the limb slides along the body surface instead of popping.
        Object.entries(constrained).forEach(([role, dir]) => {
            if (dir) this.smoothedDirections.set(role, dir);
        });

        const driven = [];
        const skipped = [];
        RETARGET_ROLES.forEach((role) => {
            const rest = this.restPose.get(role);
            if (!rest || !constrained[role]) {
                skipped.push(role);
                return;
            }
            this.setBoneDirection(rest, constrained[role]);
            if (targets[role]) driven.push(role);
            else skipped.push(role);
        });
        if (this.shouldDriveRole('leftForearm')) {
            this.hands.update(this.computeHandTargets(worldLandmarks, validWorldLandmarks, humanToAvatar), dt);
        }

        this.avatarRoot?.updateMatrixWorld(true);
        this.lastUpdateStats = { driven, skipped };
        return driven.length > 0;
    }

    consumeDeltaSeconds(timestampMs) {
        const previous = this.lastUpdateTime;
        this.lastUpdateTime = timestampMs;
        if (previous === null) return FALLBACK_DT;
        return THREE.MathUtils.clamp((timestampMs - previous) / 1000, EPSILON, MAX_DT);
    }

    /** Human bone directions → avatar world-space target directions (valid ones only). */
    toAvatarTargets(directions, humanToAvatar) {
        const targets = {};
        Object.entries(directions).forEach(([role, humanDirection]) => {
            if (!humanDirection?.valid) return;
            const mapped = humanDirection.vector.clone().applyQuaternion(humanToAvatar).normalize();
            targets[role] = AXIAL_ROLES.has(role) ? this.axialTarget(role, mapped) : mapped;
        });
        return targets;
    }

    /**
     * Spine/neck/head bones are naturally curved, so their rest directions
     * differ from the overall torso axis. Aligning each one to the torso axis
     * would straighten the spine (deity leans back, shoulders shift ~10 cm and
     * arms leave the collision volume). Instead rotate each bone's own rest
     * direction by the torso's change of orientation.
     */
    axialTarget(role, mappedTorsoDirection) {
        const rest = this.restPose.get(role);
        if (!rest) return mappedTorsoDirection;
        const restTorsoUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.avatarRestBasis);
        const torsoSwing = new THREE.Quaternion().setFromUnitVectors(restTorsoUp, mappedTorsoDirection);
        return rest.restDirection.clone().applyQuaternion(torsoSwing).normalize();
    }

    /** Limit each bone's swing away from its rest direction. */
    applyJointLimits(targets) {
        const limited = {};
        Object.entries(targets).forEach(([role, direction]) => {
            const rest = this.restPose.get(role);
            if (!rest || !this.shouldDriveRole(role)) return;
            const maxAngle = THREE.MathUtils.degToRad(ROLE_LIMITS_DEGREES[role] ?? 90);
            limited[role] = clampDirection(rest.restDirection, direction, maxAngle);
        });
        return limited;
    }

    /**
     * Advance every bone's displayed direction towards its target with
     * time-based smoothing and angular speed/acceleration caps. Bones that
     * lost tracking hold briefly, then drift slowly back to rest.
     */
    stepDirections(targets, dt) {
        const motion = this.options.motion;
        const result = {};

        this.restPose.forEach((rest, role) => {
            if (!this.shouldDriveRole(role)) return;
            const current = this.smoothedDirections.get(role) ?? rest.restDirection;
            const target = targets[role] ?? this.missingRoleTarget(role, rest);
            if (!target) {
                result[role] = this.smoothedDirections.get(role);
                return;
            }

            const isRelaxing = !targets[role];
            const group = ROLE_GROUP[role] ?? 'spine';
            const maxSpeedDegrees = isRelaxing ? RELAX_MAX_SPEED_DEGREES : (motion.maxAngularSpeed[group] ?? 360);
            const swing = new THREE.Quaternion().setFromUnitVectors(current, target);
            const step = stepRotation(new THREE.Quaternion(), swing, { speed: this.boneSpeeds.get(role) ?? 0 }, {
                dt,
                smoothingTime: isRelaxing ? RELAX_SMOOTHING_TIME : motion.smoothingTime,
                maxSpeedRad: THREE.MathUtils.degToRad(maxSpeedDegrees),
                maxAccelRad: THREE.MathUtils.degToRad(motion.maxAngularAcceleration),
            });

            const next = current.clone().applyQuaternion(step.quaternion).normalize();
            this.smoothedDirections.set(role, next);
            this.boneSpeeds.set(role, step.speed);
            result[role] = next;
        });

        return result;
    }

    /** null = hold the current pose this frame; a vector = relax towards it. */
    missingRoleTarget(role, rest) {
        const missing = (this.missingFrames.get(role) ?? 0) + 1;
        this.missingFrames.set(role, missing);
        if (!this.smoothedDirections.has(role)) return null;
        if (missing <= MISSING_FRAMES_BEFORE_RELAX) {
            this.boneSpeeds.set(role, 0);
            return null;
        }
        return rest.restDirection;
    }

    /** Resolve arm/robe penetration and leg crossing in the avatar body frame. */
    applyBodyConstraints(worldTargets, previous = new Map(), dt = FALLBACK_DT) {
        if (!this.options.collision.enabled || !this.collider.ready) return worldTargets;

        const toBody = this.avatarRestBasis.clone().invert();
        const toLocal = (dir) => dir?.clone().applyQuaternion(toBody);
        const toWorld = (dir) => dir?.clone().applyQuaternion(this.avatarRestBasis).normalize();
        const result = { ...worldTargets };

        ['left', 'right'].forEach((side) => {
            const upperRole = `${side}UpperArm`;
            const lowerRole = `${side}Forearm`;
            const upperRest = this.restPose.get(upperRole);
            const lowerRest = this.restPose.get(lowerRole);
            if (!upperRest || !worldTargets[upperRole]) return;

            const root = this.toBodyPoint(upperRest.restWorldPosition);
            const solved = resolveArmChain(this.collider, {
                root,
                upperDir: toLocal(worldTargets[upperRole]),
                upperLength: upperRest.restLength,
                lowerDir: toLocal(worldTargets[lowerRole]),
                lowerLength: lowerRest?.restLength ?? upperRest.restLength,
                previousUpperDir: toLocal(previous.get(upperRole)),
                previousLowerDir: toLocal(previous.get(lowerRole)),
                maxSlideRad: THREE.MathUtils.degToRad(this.options.motion.maxAngularSpeed.arms) * dt,
                sideSign: Math.sign(root.x) || (side === 'left' ? -1 : 1),
            });
            result[upperRole] = toWorld(solved.upperDir);
            if (worldTargets[lowerRole]) result[lowerRole] = toWorld(solved.lowerDir);
        });

        ['left', 'right'].forEach((side) => {
            const thighRest = this.restPose.get(`${side}Thigh`);
            if (!thighRest) return;
            const sideSign = Math.sign(this.toBodyPoint(thighRest.restWorldPosition).x) || (side === 'left' ? -1 : 1);
            [`${side}Thigh`, `${side}Shin`].forEach((role) => {
                if (!worldTargets[role]) return;
                const local = keepLegOnSide(toLocal(worldTargets[role]), sideSign, this.options.collision.legMinLateral);
                result[role] = toWorld(local);
            });
        });

        return result;
    }

    /** Pose a bone so its rest direction points along `worldDirection`. */
    setBoneDirection(rest, worldDirection) {
        const swing = new THREE.Quaternion().setFromUnitVectors(rest.restDirection, worldDirection);
        const targetWorld = swing.multiply(rest.restWorldQuaternion).normalize();
        const parentWorld = new THREE.Quaternion();
        rest.bone.parent?.getWorldQuaternion(parentWorld);
        rest.bone.quaternion.copy(parentWorld.invert().multiply(targetWorld).normalize());
        rest.bone.updateMatrixWorld(true);
    }

    shouldDriveRole(role) {
        const group = ROLE_GROUP[role];
        return !group || this.options.drive[group];
    }

    computeAvatarRestOrigin() {
        const leftHip = this.restPose.get('leftThigh')?.restWorldPosition;
        const rightHip = this.restPose.get('rightThigh')?.restWorldPosition;
        if (leftHip && rightHip) return midpoint(leftHip, rightHip);
        return this.restPose.get('hips')?.restWorldPosition.clone() ?? new THREE.Vector3();
    }

    toBodyPoint(worldPoint) {
        const toBody = this.avatarRestBasis.clone().invert();
        return worldPoint.clone().sub(this.avatarRestOrigin).applyQuaternion(toBody);
    }

    configureCollider() {
        const at = (role) => {
            const position = this.restPose.get(role)?.restWorldPosition;
            return position ? this.toBodyPoint(position) : null;
        };
        this.collider.configure({
            leftShoulder: at('leftUpperArm'),
            rightShoulder: at('rightUpperArm'),
            leftHip: at('leftThigh'),
            rightHip: at('rightThigh'),
        });
    }

    /** World position the bone points at in rest pose (its "tip"). */
    computeAvatarRestEnd(role, bone) {
        const start = bone.getWorldPosition(new THREE.Vector3());
        if (role === 'head') {
            // Head bones are usually leaf bones: extrapolate along neck→head.
            const neckBone = this.boneNameMap.neck ?? this.boneNameMap.chest;
            if (neckBone && neckBone !== bone) {
                const neckPosition = neckBone.getWorldPosition(new THREE.Vector3());
                return start.clone().multiplyScalar(2).sub(neckPosition);
            }
        }

        const endRole = END_ROLE_BY_ROLE[role];
        const endBone = endRole ? this.boneNameMap[endRole] : null;
        if (endBone) return endBone.getWorldPosition(new THREE.Vector3());

        const child = findBestDirectionChild(bone);
        return child ? child.getWorldPosition(new THREE.Vector3()) : null;
    }

    computeHumanDirections(worldLandmarks, validWorldLandmarks = {}) {
        const point = (index) => this.convertMediaPipeToThree(worldLandmarks[index]);
        const reliable = (...indexes) => indexes.every((index) => Boolean(worldLandmarks[index]) && validWorldLandmarks[index] !== false);

        const leftHip = point(POSE_LANDMARKS.leftHip);
        const rightHip = point(POSE_LANDMARKS.rightHip);
        const leftShoulder = point(POSE_LANDMARKS.leftShoulder);
        const rightShoulder = point(POSE_LANDMARKS.rightShoulder);
        const leftArm = {
            shoulder: leftShoulder,
            elbow: point(POSE_LANDMARKS.leftElbow),
            wrist: point(POSE_LANDMARKS.leftWrist),
            upperReliable: reliable(11, 13),
            forearmReliable: reliable(13, 15),
        };
        const rightArm = {
            shoulder: rightShoulder,
            elbow: point(POSE_LANDMARKS.rightElbow),
            wrist: point(POSE_LANDMARKS.rightWrist),
            upperReliable: reliable(12, 14),
            forearmReliable: reliable(14, 16),
        };
        const leftLeg = {
            hip: leftHip,
            knee: point(POSE_LANDMARKS.leftKnee),
            ankle: point(POSE_LANDMARKS.leftAnkle),
            heel: point(POSE_LANDMARKS.leftHeel),
            footIndex: point(POSE_LANDMARKS.leftFootIndex),
            thighReliable: reliable(23, 25),
            shinReliable: reliable(25, 27),
            footReliable: reliable(29, 31),
        };
        const rightLeg = {
            hip: rightHip,
            knee: point(POSE_LANDMARKS.rightKnee),
            ankle: point(POSE_LANDMARKS.rightAnkle),
            heel: point(POSE_LANDMARKS.rightHeel),
            footIndex: point(POSE_LANDMARKS.rightFootIndex),
            thighReliable: reliable(24, 26),
            shinReliable: reliable(26, 28),
            footReliable: reliable(30, 32),
        };
        const [screenLeftArm, screenRightArm] = this.options.screenSpaceMirror
            ? this.stablePair('arms', leftArm, rightArm, 'shoulder')
            : [leftArm, rightArm];
        const [screenLeftLeg, screenRightLeg] = this.options.screenSpaceMirror
            ? this.stablePair('legs', leftLeg, rightLeg, 'hip')
            : [leftLeg, rightLeg];
        const hipCenter = midpoint(leftHip, rightHip);
        const shoulderCenter = midpoint(leftShoulder, rightShoulder);
        const spineVector = shoulderCenter.clone().sub(hipCenter);
        const stableHeadProxy = shoulderCenter.clone().add(safeNormalize(spineVector, new THREE.Vector3(0, 1, 0)));

        return {
            hips: direction(hipCenter, shoulderCenter, reliable(23, 24, 11, 12)),
            spine: direction(hipCenter, shoulderCenter, reliable(23, 24, 11, 12)),
            chest: direction(hipCenter, shoulderCenter, reliable(23, 24, 11, 12)),
            // Keep sparse head/neck bones aligned to the torso. Raw nose depth
            // makes this deity rig lean backward even in a neutral stance.
            neck: direction(shoulderCenter, stableHeadProxy, reliable(23, 24, 11, 12)),
            head: direction(shoulderCenter, stableHeadProxy, reliable(23, 24, 11, 12)),

            // The deity faces the viewer, so its anatomical right arm appears
            // on screen-left. For a mirror effect, route screen-left input to
            // avatar right, and screen-right input to avatar left.
            leftUpperArm: direction(screenRightArm.shoulder, screenRightArm.elbow, screenRightArm.upperReliable),
            leftForearm: direction(screenRightArm.elbow, screenRightArm.wrist, screenRightArm.forearmReliable),
            rightUpperArm: direction(screenLeftArm.shoulder, screenLeftArm.elbow, screenLeftArm.upperReliable),
            rightForearm: direction(screenLeftArm.elbow, screenLeftArm.wrist, screenLeftArm.forearmReliable),

            leftThigh: direction(screenRightLeg.hip, screenRightLeg.knee, screenRightLeg.thighReliable),
            leftShin: direction(screenRightLeg.knee, screenRightLeg.ankle, screenRightLeg.shinReliable),
            rightThigh: direction(screenLeftLeg.hip, screenLeftLeg.knee, screenLeftLeg.thighReliable),
            rightShin: direction(screenLeftLeg.knee, screenLeftLeg.ankle, screenLeftLeg.shinReliable),

            leftFoot: direction(screenRightLeg.heel, screenRightLeg.footIndex, screenRightLeg.footReliable),
            rightFoot: direction(screenLeftLeg.heel, screenLeftLeg.footIndex, screenLeftLeg.footReliable),
        };
    }

    /**
     * Avatar-world palm frames for the deity's left/right hands, using the
     * same screen-side routing as the arms (avatar left ← screen-right arm).
     */
    computeHandTargets(worldLandmarks, validWorldLandmarks, humanToAvatar) {
        const point = (index) => this.convertMediaPipeToThree(worldLandmarks[index]);
        const reliable = (...indexes) => indexes.every((index) => Boolean(worldLandmarks[index]) && validWorldLandmarks[index] !== false);
        // The landmark conversion may mirror space, which turns a right hand
        // into a geometrically left one; palm normals must follow that.
        const handedness = this.conversionDeterminant();
        const humanHand = (wrist, index, pinky, anatomicalSign) => {
            if (!reliable(wrist, index, pinky)) return null;
            const frame = palmFrame(point(wrist), point(index), point(pinky), anatomicalSign * handedness);
            if (!frame) return null;
            return {
                direction: frame.direction.applyQuaternion(humanToAvatar).normalize(),
                palm: frame.palm.applyQuaternion(humanToAvatar).normalize(),
                spread: frame.spread,
            };
        };
        const L = POSE_LANDMARKS;
        const left = humanHand(L.leftWrist, L.leftIndex, L.leftPinky, -1);
        const right = humanHand(L.rightWrist, L.rightIndex, L.rightPinky, 1);
        const isSwapped = this.options.screenSpaceMirror && this.sidePairing.get('arms');
        // Not swapped: screen-left = human left arm → avatar right.
        return isSwapped ? { left, right } : { left: right, right: left };
    }

    conversionDeterminant() {
        const { mirror, flipX, flipY, flipZ } = this.options;
        return [mirror, flipX, flipY, flipZ].reduce((sign, isFlipped) => (isFlipped ? -sign : sign), 1);
    }

    /**
     * Pair limbs to screen sides with hysteresis. Without it, turning
     * side-on makes the two shoulders cross every other frame and the deity's
     * arms swap sides — the biggest single source of "teleporting" limbs.
     */
    stablePair(key, a, b, jointKey) {
        const gap = b[jointKey].x - a[jointKey].x; // > 0 means a is screen-left
        const wasSwapped = this.sidePairing.get(key) ?? gap < 0;
        let isSwapped = wasSwapped;
        if (!wasSwapped && gap < -SIDE_SWAP_MARGIN) isSwapped = true;
        if (wasSwapped && gap > SIDE_SWAP_MARGIN) isSwapped = false;
        this.sidePairing.set(key, isSwapped);
        return isSwapped ? [b, a] : [a, b];
    }

    computeHumanBodyBasis(worldLandmarks) {
        const point = (index) => this.convertMediaPipeToThree(worldLandmarks[index]);
        const leftHip = point(POSE_LANDMARKS.leftHip);
        const rightHip = point(POSE_LANDMARKS.rightHip);
        const leftShoulder = point(POSE_LANDMARKS.leftShoulder);
        const rightShoulder = point(POSE_LANDMARKS.rightShoulder);
        const hipCenter = midpoint(leftHip, rightHip);
        const shoulderCenter = midpoint(leftShoulder, rightShoulder);

        return basisFromAxes(
            rightShoulder.clone().sub(leftShoulder),
            shoulderCenter.clone().sub(hipCenter),
            this.options.humanForward
        );
    }

    computeAvatarBodyBasis() {
        const leftShoulder = this.restPose.get('leftUpperArm')?.restWorldPosition;
        const rightShoulder = this.restPose.get('rightUpperArm')?.restWorldPosition;
        const leftHip = this.restPose.get('leftThigh')?.restWorldPosition;
        const rightHip = this.restPose.get('rightThigh')?.restWorldPosition;

        if (leftShoulder && rightShoulder && leftHip && rightHip) {
            const shoulderCenter = midpoint(leftShoulder, rightShoulder);
            const hipCenter = midpoint(leftHip, rightHip);
            // Sculpted figures rarely stand perfectly square: a torso that leans a few degrees to
            // one side would tilt this frame, and every limb with it (one leg splays out, the other
            // tucks in). Take the sideways lean out of the spine so the frame stands upright.
            const across = rightShoulder.clone().sub(leftShoulder);
            const levelAcross = safeNormalize(new THREE.Vector3(across.x, 0, across.z), new THREE.Vector3(1, 0, 0));
            const spine = shoulderCenter.clone().sub(hipCenter);
            spine.sub(levelAcross.clone().multiplyScalar(spine.dot(levelAcross)));
            return basisFromAxes(across, spine, this.options.avatarForward);
        }

        const rootQuaternion = new THREE.Quaternion();
        this.avatarRoot?.getWorldQuaternion(rootQuaternion);
        return rootQuaternion;
    }

    convertMediaPipeToThree(landmark) {
        if (!landmark) return new THREE.Vector3();
        let x = landmark.x;
        let y = landmark.y;
        let z = landmark.z;

        if (this.options.mirror) x *= -1;
        if (this.options.flipX) x *= -1;
        if (this.options.flipY) y *= -1;
        if (this.options.flipZ) z *= -1;
        z *= this.options.depthScale;

        return new THREE.Vector3(x, y, z);
    }

    getActiveMappingRows() {
        return [...this.restPose.entries()].map(([role, rest]) => ({
            role,
            bone: rest.bone.name,
            restDirection: `${rest.restDirection.x.toFixed(3)}, ${rest.restDirection.y.toFixed(3)}, ${rest.restDirection.z.toFixed(3)}`,
        }));
    }
}

function direction(start, end, reliable) {
    const vector = end.clone().sub(start);
    const valid = reliable && vector.lengthSq() > EPSILON;
    if (!valid) return { valid: false, vector: new THREE.Vector3(0, 1, 0) };
    return { valid: true, vector: vector.normalize() };
}

function safeDirection(start, end) {
    const vector = end.clone().sub(start);
    if (vector.lengthSq() < EPSILON) return null;
    return vector.normalize();
}

function findBestDirectionChild(bone) {
    const boneChildren = bone.children.filter((child) => child.isBone);
    if (!boneChildren.length) return null;

    return boneChildren.find((child) => /hand|foot|toe/i.test(child.name))
        ?? boneChildren.find((child) => !/twist/i.test(child.name))
        ?? boneChildren[0];
}

function midpoint(a, b) {
    return a.clone().add(b).multiplyScalar(0.5);
}

function mergeMotionOptions(motion = {}) {
    return {
        ...DEFAULT_MOTION_OPTIONS,
        ...motion,
        maxAngularSpeed: { ...DEFAULT_MOTION_OPTIONS.maxAngularSpeed, ...motion.maxAngularSpeed },
    };
}

function basisFromAxes(xHint, yHint, frontHint = null) {
    const yAxis = safeNormalize(yHint, new THREE.Vector3(0, 1, 0));
    let xAxis = xHint.clone().sub(yAxis.clone().multiplyScalar(xHint.dot(yAxis)));
    xAxis = safeNormalize(xAxis, new THREE.Vector3(1, 0, 0));
    let zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis);
    zAxis = safeNormalize(zAxis, new THREE.Vector3(0, 0, 1));

    // Shoulder/up cross products can point to the character's back depending
    // on the rig's facing direction. Align the basis depth axis with the
    // explicit forward hint: MediaPipe depth for the user, deity face for GLB.
    if (frontHint && zAxis.dot(safeNormalize(frontHint, zAxis)) < 0) {
        xAxis.negate();
        zAxis.negate();
    }

    xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis).normalize();

    return new THREE.Quaternion()
        .setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis))
        .normalize();
}

function safeNormalize(vector, fallback) {
    if (!vector || vector.lengthSq() < EPSILON) return fallback.clone().normalize();
    return vector.clone().normalize();
}

function normalizeOptionVector(value, fallback) {
    if (Array.isArray(value)) {
        return safeNormalize(new THREE.Vector3(value[0] ?? 0, value[1] ?? 0, value[2] ?? 0), fallback);
    }

    if (value?.isVector3) {
        return safeNormalize(value, fallback);
    }

    return fallback.clone().normalize();
}

function clampDirection(restDirection, direction, maxAngle) {
    const angle = restDirection.angleTo(direction);
    if (angle <= maxAngle) return direction.clone();
    const swing = new THREE.Quaternion().setFromUnitVectors(restDirection, direction);
    const partial = new THREE.Quaternion().slerp(swing, maxAngle / angle);
    return restDirection.clone().applyQuaternion(partial).normalize();
}
