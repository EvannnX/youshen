import * as THREE from 'three';
import { createControllerModel, createRay, createTeleportArc } from './temple-vr-controllers.js?v=20261219-warm';
import { createImmersiveLight } from './temple-vr-light.js?v=20261219-warm';
import { createPanel, paintDeityCard, paintIndex, paintWristMenu } from './temple-vr-ui.js?v=20261219-warm';

// The hall in a headset (WebXR, built around Meta Quest's Touch controllers).
//
//   right thumbstick forward   aim a teleport arc; release to land
//   either thumbstick sideways snap-turn
//   trigger                    press what the ray points at: a figure, or a panel button
//   left wrist                 a small menu: index, altar, leave
//
// A card floats beside the figure being visited; an index of all the figures
// opens in front of the visitor. The same panels, rays and controllers can be
// shown on an ordinary screen ("preview"), aimed with the mouse.

const REAL_EYE_HEIGHT = 1.6; // metres; the hall is built for a taller eye, so the visitor is scaled up to it
const CARD = { width: 3.6, height: 2.1, pixels: 1300, toAisle: 4.4, aside: 3.3, y: 3.2, altarToAisle: 9, altarAside: 6.2, altarY: 3.6, viewDistance: 8.5 };
const INDEX = { width: 3.6, height: 2.3, pixels: 1400, distance: 4.2 };
const WRIST = { width: .105, height: .08, pixels: 420, position: [0, .07, -.01], tilt: -.9 };
const STICK = { aim: -.55, release: -.25, turn: .6, recentre: .3 };
const SNAP_TURN = Math.PI / 6;
const PREVIEW = { fov: 92, right: [.2, -.19, -.42], left: [-.21, -.17, -.44], leftTurn: [.35, .45, .1], gripTilt: .62, gripOffset: [0, -.03, .05], aimDistance: 12 };
const LIGHT_REFRESH_SECONDS = 2;
const FORWARD = new THREE.Vector3(0, 0, -1), UP = new THREE.Vector3(0, 1, 0);

/**
 * @param {object} context
 * @param {THREE.WebGLRenderer} context.renderer
 * @param {THREE.Scene} context.scene
 * @param {THREE.PerspectiveCamera} context.camera
 * @param {object[]} context.stations the hall's figures: { root, isAltar }
 * @param {THREE.Object3D[]} context.pickTargets objects whose userData.index names a figure
 * @param {{ minX: number, maxX: number, minZ: number, maxZ: number, floorY: number, eyeHeight: number }} context.walk
 * @param {(zh: string, en: string) => string} context.ui
 * @param {(index: number) => { stage: string, name: string, role: string, description: string }} context.describe
 * @param {() => number} context.selected index of the figure being visited, or -1
 * @param {(index: number) => void} context.select visit a figure (the page's own navigation)
 * @param {() => void} context.onEnter called before a session starts
 * @param {(pose: { position: THREE.Vector3, yaw: number }) => void} context.onExit called when a session ends
 */
export function createVR({ renderer, scene, camera, stations, pickTargets, walk, ui, describe, selected, select, onEnter, onExit }) {
  renderer.xr.enabled = true;
  const rig = new THREE.Group(); rig.name = 'vr-rig'; scene.add(rig);
  const raycaster = new THREE.Raycaster();
  const arc = createTeleportArc(scene);
  const card = createPanel(CARD.width, CARD.height, CARD.pixels), index = createPanel(INDEX.width, INDEX.height, INDEX.pixels), wrist = createPanel(WRIST.width, WRIST.height, WRIST.pixels);
  const panels = [card, index, wrist];
  card.visible = index.visible = false;
  scene.add(card.mesh, index.mesh);
  wrist.mesh.position.set(...WRIST.position); wrist.mesh.rotation.x = WRIST.tilt;
  const labels = {
    previous: ui('上一尊', 'Previous'), next: ui('下一尊', 'Next'), index: ui('神位索引', 'Deity index'),
    altar: ui('主坛', 'Main altar'), exit: ui('离开 VR', 'Leave VR'), close: ui('关闭', 'Close'),
  };
  wrist.paint(paintWristMenu({ labels }));

  const state = { mode: 'off', session: null, light: null, lightAge: 0, hands: [], aiming: false, landing: null, turned: false, pointer: new THREE.Vector2(.42, -.08) };
  const head = new THREE.Vector3();
  const isActive = () => state.mode !== 'off';

  function hand(name, pointer, grip) {
    const ray = createRay(); pointer.add(ray.group);
    grip.add(createControllerModel(name));
    if (name === 'left') grip.add(wrist.mesh);
    return { name, pointer, grip, ray, hover: null };
  }

  // ------------------------------------------------------------ panels
  function placeCard(station) {
    const { x, z } = station.root.position;
    // The visitor stands in the aisle facing the figure; the card hangs to their right of it.
    const facing = station.isAltar ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(Math.sign(x), 0, 0);
    const right = new THREE.Vector3(-facing.z, 0, facing.x);
    const toAisle = station.isAltar ? CARD.altarToAisle : CARD.toAisle, aside = station.isAltar ? CARD.altarAside : CARD.aside;
    card.mesh.position.set(x, 0, z).addScaledVector(facing, -toAisle).addScaledVector(right, aside).setY(station.isAltar ? CARD.altarY : CARD.y);
    card.mesh.lookAt(new THREE.Vector3(x, card.mesh.position.y, z).addScaledVector(facing, -CARD.viewDistance * (station.isAltar ? 2 : 1)));
  }

  function showCard(indexOfFigure) {
    const station = stations[indexOfFigure];
    if (!station) { card.visible = false; state.light?.aim(null); return; }
    card.paint(paintDeityCard({ ...describe(indexOfFigure), labels }));
    // The floating card belongs to the headset; on an ordinary screen the page's own label does this job.
    placeCard(station); card.visible = isActive(); index.visible = false;
    const opposite = stations.find((other) => !other.isAltar && other !== station && Math.abs(other.root.position.z - station.root.position.z) < .5);
    state.light?.aim(station, opposite);
  }

  function toggleIndex() {
    if (index.visible) { index.visible = false; return; }
    index.paint(paintIndex({ title: labels.index, names: stations.map((_, i) => describe(i).name), selected: selected(), closeLabel: labels.close }));
    const forward = FORWARD.clone().applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
    camera.getWorldPosition(head);
    index.mesh.position.copy(head).addScaledVector(forward, INDEX.distance);
    index.mesh.lookAt(head.x, index.mesh.position.y, head.z);
    index.visible = true;
  }

  // ------------------------------------------------------------ moving about
  function visit(indexOfFigure) {
    const count = stations.length, next = (indexOfFigure + count) % count;
    select(next); // the page updates its own state and calls showCard
    if (state.mode !== 'xr') return;
    const station = stations[next], { x, z } = station.root.position;
    const stand = station.isAltar ? new THREE.Vector3(0, 0, z + CARD.viewDistance * 2) : new THREE.Vector3(Math.sign(x) * Math.max(0, Math.abs(x) - CARD.viewDistance), 0, z);
    rig.position.set(stand.x, walk.floorY, stand.z);
    rig.rotation.y = Math.atan2(-(x - stand.x), -(z - stand.z));
  }

  function press(id) {
    if (id === 'previous') visit(Math.max(0, selected()) - 1);
    else if (id === 'next') visit(selected() + 1);
    else if (id === 'altar') visit(stations.length - 1);
    else if (id === 'index') toggleIndex();
    else if (id === 'close') index.visible = false;
    else if (id === 'exit') state.session?.end();
    else if (id?.startsWith('deity:')) visit(Number(id.slice(6)));
  }

  /** What a hand's ray points at: a panel button, a figure, or nothing. */
  function point(item) {
    const origin = item.pointer.getWorldPosition(new THREE.Vector3());
    const direction = FORWARD.clone().transformDirection(item.pointer.matrixWorld);
    raycaster.set(origin, direction); raycaster.far = 60;
    const visible = panels.filter((panel) => panel.visible && panel.mesh.parent);
    const hit = raycaster.intersectObjects([...visible.map((panel) => panel.mesh), ...pickTargets], false)[0];
    const panel = hit && visible.find((candidate) => candidate.mesh === hit.object);
    item.hover = !hit ? null : panel ? { panel, id: panel.hit(hit.uv) } : { figure: hit.object.userData.index };
    item.ray.setLength(hit ? hit.distance / item.pointer.getWorldScale(new THREE.Vector3()).x : null);
    return { origin, direction };
  }

  function trigger(item) {
    if (item.hover?.panel) press(item.hover.id);
    else if (Number.isInteger(item.hover?.figure)) visit(item.hover.figure);
  }

  const clampToWalk = (position) => {
    position.x = THREE.MathUtils.clamp(position.x, walk.minX, walk.maxX);
    position.z = THREE.MathUtils.clamp(position.z, walk.minZ, walk.maxZ);
  };

  /** Thumbsticks: the right one aims and lands a teleport; either one snap-turns. */
  function readSticks(aimFrom) {
    let turn = 0, forward = 0;
    for (const source of state.session.inputSources) {
      const axes = source.gamepad?.axes;
      if (!axes) continue;
      const x = axes[2] ?? axes[0] ?? 0, y = axes[3] ?? axes[1] ?? 0;
      if (Math.abs(x) > Math.abs(turn)) turn = x;
      if (source.handedness === 'right') forward = y;
    }
    camera.getWorldPosition(head);
    if (forward < STICK.aim && aimFrom) { state.aiming = true; state.landing = arc.aim(aimFrom.origin, aimFrom.direction, walk.floorY, clampToWalk); }
    else if (state.aiming && forward > STICK.release) {
      if (state.landing) { rig.position.x += state.landing.x - head.x; rig.position.z += state.landing.z - head.z; }
      state.aiming = false; state.landing = null; arc.hide();
    }
    if (Math.abs(turn) > STICK.turn && !state.turned && !state.aiming) {
      state.turned = true;
      const angle = -Math.sign(turn) * SNAP_TURN;
      // Turn about the visitor's head, not the rig's origin.
      rig.position.sub(head).applyAxisAngle(UP, angle).add(head); rig.rotation.y += angle;
    } else if (Math.abs(turn) < STICK.recentre) state.turned = false;
  }

  // ------------------------------------------------------------ light
  function startLight() {
    state.light ??= createImmersiveLight(renderer, scene);
    if (selected() >= 0) showCard(selected());
  }

  // ------------------------------------------------------------ headset session
  async function enter() {
    onEnter();
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
    renderer.xr.setReferenceSpaceType('local-floor');
    await renderer.xr.setSession(session);
    state.session = session; state.mode = 'xr';
    // Stand the visitor where the page's camera was, scaled to the hall's eye height.
    const yaw = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').y;
    rig.position.set(camera.position.x, walk.floorY, camera.position.z); rig.rotation.set(0, yaw, 0);
    rig.scale.setScalar(walk.eyeHeight / REAL_EYE_HEIGHT);
    rig.add(camera); camera.position.set(0, 0, 0); camera.rotation.set(0, 0, 0);
    state.hands = [0, 1].map((i) => {
      const pointer = renderer.xr.getController(i), grip = renderer.xr.getControllerGrip(i);
      rig.add(pointer, grip);
      const item = { name: 'right', pointer, grip, ray: createRay(), hover: null, isConnected: false };
      pointer.add(item.ray.group);
      pointer.addEventListener('connected', ({ data }) => {
        if (item.isConnected || data.targetRayMode !== 'tracked-pointer') return;
        item.isConnected = true; item.name = data.handedness === 'left' ? 'left' : 'right';
        grip.add(createControllerModel(item.name));
        if (item.name === 'left') grip.add(wrist.mesh);
      });
      pointer.addEventListener('selectstart', () => trigger(item));
      return item;
    });
    startLight();
    session.addEventListener('end', leave, { once: true });
  }

  function leave() {
    camera.getWorldPosition(head);
    const yaw = rig.rotation.y;
    state.hands.forEach(({ pointer, grip }) => { rig.remove(pointer, grip); });
    rig.remove(camera); scene.add(camera);
    state.hands = []; state.session = null; state.mode = 'off'; state.aiming = false;
    arc.hide(); card.visible = index.visible = false;
    onExit({ position: new THREE.Vector3(head.x, walk.floorY + walk.eyeHeight, head.z), yaw });
  }

  // ------------------------------------------------------------ on-screen preview
  function startPreview() {
    if (isActive()) return;
    state.mode = 'preview';
    scene.add(camera);
    camera.fov = PREVIEW.fov; camera.updateProjectionMatrix();
    const mount = (name, position) => {
      const pointer = new THREE.Group(), grip = new THREE.Group();
      pointer.position.set(...position); camera.add(pointer);
      grip.position.set(...PREVIEW.gripOffset); grip.rotation.x = PREVIEW.gripTilt; pointer.add(grip);
      return hand(name, pointer, grip);
    };
    const right = mount('right', PREVIEW.right), left = mount('left', PREVIEW.left);
    left.pointer.rotation.set(...PREVIEW.leftTurn); left.ray.group.visible = false;
    state.hands = [right, left];
    const canvas = renderer.domElement;
    canvas.addEventListener('pointermove', (event) => state.pointer.set(event.clientX / innerWidth * 2 - 1, -(event.clientY / innerHeight) * 2 + 1));
    // A click on a panel is a trigger press; it must not also start a drag or pick through the panel.
    canvas.addEventListener('pointerdown', (event) => {
      if (!right.hover?.panel) return;
      event.stopImmediatePropagation(); trigger(right);
    }, { capture: true });
    startLight();
  }

  /** Point the previewed right controller where the mouse is. */
  function aimPreview(item) {
    raycaster.setFromCamera(state.pointer, camera);
    const target = raycaster.ray.at(PREVIEW.aimDistance, new THREE.Vector3());
    const origin = item.pointer.getWorldPosition(new THREE.Vector3());
    const world = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(origin, target, UP));
    item.pointer.quaternion.copy(camera.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
    item.pointer.updateMatrixWorld(true);
  }

  // ------------------------------------------------------------ entry button
  async function addEntryButton(container) {
    if (!navigator.xr || !(await navigator.xr.isSessionSupported('immersive-vr').catch(() => false))) return;
    const button = document.createElement('button');
    button.id = 'vrEnter'; button.textContent = ui('进入 VR', 'Enter VR');
    button.addEventListener('click', () => enter().catch((error) => { console.error('VR session could not start', error); button.textContent = ui('VR 暂不可用', 'VR unavailable'); }));
    container.prepend(button);
  }

  return {
    get isActive() { return isActive(); },
    get isPresenting() { return state.mode === 'xr'; },
    /** Where the visitor's head is, in world space. */
    get viewpoint() { return camera.getWorldPosition(head); },
    addEntryButton, startPreview, showCard,
    /** For still images: show the teleport arc from the right hand to a point on the ground. */
    showTeleport(target) {
      const right = state.hands.find((item) => item.name === 'right');
      if (!right) return;
      const origin = right.pointer.getWorldPosition(new THREE.Vector3());
      const flat = target.clone().sub(origin).setY(0), reach = flat.length();
      arc.aim(origin, flat.normalize().multiplyScalar(Math.min(1, reach / 9)).setY(.55).normalize(), target.y, (landing) => landing.copy(target));
    },
    hideTeleport() { arc.hide(); },
    toggleIndex,
    update(dt) {
      if (!isActive()) return;
      scene.updateMatrixWorld();
      const right = state.hands.find((item) => item.name === 'right');
      if (state.mode === 'preview' && right) aimPreview(right);
      let aimFrom = null;
      for (const item of state.hands) {
        if (!item.ray.group.visible) continue;
        const ray = point(item);
        if (item === right) aimFrom = ray;
      }
      // One highlight per panel: whichever hand points at it, the right hand winning.
      for (const panel of panels) {
        const pointing = [right, ...state.hands].find((item) => item?.hover?.panel === panel);
        panel.hover(pointing ? pointing.hover.id : null);
      }
      if (state.mode === 'xr') readSticks(aimFrom);
      state.lightAge += dt;
      if (state.lightAge > LIGHT_REFRESH_SECONDS) { state.lightAge = 0; state.light?.refresh(); }
    },
  };
}
