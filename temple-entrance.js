import * as THREE from 'three';
import { hall } from './temple-layout.js?v=20261219-warm';
import { narration } from './temple-narration.js';
import { agedTempleMaterial } from './temple-materials.js?v=20261219-warm';
import { buildFacade } from './temple-facade.js?v=20261219-warm';

const GATE_Z = 11.8;
const BUILT_DOORWAY = { z: 12.45, half: 3.9, height: 8 }; // the modelled temple's door opening
const LEAF = { width: 3.48, height: 6.4, thickness: .24 };
const STUD_ROWS = [1.15, 2.0, 3.7, 4.55, 5.4]; // heights of the door-nail rows
const STUDS_PER_ROW = 6;
const STUD_RADIUS = .085;
const RAIL_HEIGHTS = [.35, 6.05];
const PULL_HEIGHT = 2.85;
const OPEN_ANGLE = Math.PI * .48;
// Prologue camera: begin far enough back to take in the whole front, drift
// toward the doors while the narration plays, then pass through as they open.
// Arrival: the globe shot hands over to a crane down out of the night sky.
// It passes under the memorial gateway and settles on the plaza below the stair.
const CAMERA_ARRIVAL = { y: 14, z: 122, pitch: -.05, seconds: 10 };
const CAMERA_START = { y: -1.0, z: 58, pitch: .2 };
const CAMERA_APPROACH = { distance: 14, seconds: 30, drop: 0 };
// Doors swing in DOOR_SECONDS; the walk up the stair and through takes longer.
const DOOR_SECONDS = 5;
const PASSAGE_SECONDS = 10;
const CLIMB_PORTION = .45; // share of the passage spent rising to hall level
export const EXTERIOR_FOG = .0032; // thin night air outside; the hall's own haze returns indoors
const CAMERA_INSIDE = { y: 2.5, z: 3.8, pitch: -.04 };

/** One door leaf: lacquered boards, rows of gilt door nails, a ring pull. */
function buildLeaf(hinge, side, box) {
  const lacquer = agedTempleMaterial('vermilion', 'local');
  const bronze = agedTempleMaterial('gold', 'local');
  const centre = -side * LEAF.width / 2;
  box(hinge, centre, LEAF.height / 2, 0, LEAF.width, LEAF.height, LEAF.thickness, lacquer);
  for (const y of RAIL_HEIGHTS) for (const face of [-1, 1]) {
    box(hinge, centre, y, face * (LEAF.thickness / 2 + .03), LEAF.width - .08, .16, .06, bronze);
  }
  const stud = new THREE.SphereGeometry(STUD_RADIUS, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  stud.rotateX(Math.PI / 2); // dome faces the forecourt
  const studs = new THREE.InstancedMesh(stud, bronze, STUD_ROWS.length * STUDS_PER_ROW);
  const matrix = new THREE.Matrix4();
  STUD_ROWS.forEach((y, row) => {
    for (let i = 0; i < STUDS_PER_ROW; i++) {
      const x = -side * (LEAF.width * (i + .5) / STUDS_PER_ROW);
      studs.setMatrixAt(row * STUDS_PER_ROW + i, matrix.makeTranslation(x, y, LEAF.thickness / 2));
    }
  });
  hinge.add(studs);
  for (const face of [-1, 1]) {
    const z = face * (LEAF.thickness / 2 + .02);
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(.2, .23, .05, 24), bronze);
    boss.rotation.x = Math.PI / 2; boss.position.set(-side * (LEAF.width - .5), PULL_HEIGHT, z);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.19, .032, 8, 28), bronze);
    ring.position.set(-side * (LEAF.width - .5), PULL_HEIGHT - .17, z + face * .05);
    hinge.add(boss, ring);
  }
}

// The doors share the hall's scene, so the camera crosses a real threshold.
export function createEntrance({ scene, camera, box, cylinder, prop, surfaces, exterior, ui, reducedMotion, readiness, templeReady = Promise.resolve(), onPitch, onDoorsOpen, onComplete }) {
  const timber = agedTempleMaterial('timber');
  const gold = agedTempleMaterial('gold');
  const gate = new THREE.Group(); scene.add(gate);
  gate.position.z = GATE_Z;
  // `exterior` is a temple that brings its own walls, doorway and lights:
  // only the door leaves are hung here, sized to its opening.
  if (exterior) {
    gate.position.z = BUILT_DOORWAY.z;
    gate.scale.set(BUILT_DOORWAY.half / 3.5, BUILT_DOORWAY.height / LEAF.height, 1);
  } else {
    for (const side of [-1, 1]) {
      box(gate, side * (hall.wallX + 3.5) / 2, 4, 0, hall.wallX - 3.5, 8, .65, surfaces.wall);
      box(gate, side * 3.65, 3.3, 0, .25, 6.6, .7, timber);
      box(gate, side * 3.65, 3.3, -.38, .07, 6.6, .07, gold);
    }
    box(gate, 0, 7.25, 0, 7.5, 1.5, .8, timber);
    box(gate, 0, 6.6, .48, 7.5, .12, .14, gold);
    box(gate, 0, .11, 0, 7.05, .22, .5, surfaces.stone); // threshold sill
  }
  const facade = exterior ?? buildFacade({ scene, box, cylinder, prop, surfaces });
  const hallFog = scene.fog.density;
  const setOutdoors = (amount) => {
    facade.setExterior(amount);
    scene.fog.density = hallFog + (EXTERIOR_FOG - hallFog) * amount;
  };
  setOutdoors(1);
  const leaves = [-1, 1].map((side) => {
    const hinge = new THREE.Group(); hinge.position.x = side * 3.5; gate.add(hinge);
    buildLeaf(hinge, side, box);
    return hinge;
  });
  const overlay = document.createElement('section');
  overlay.className = 'entrance'; overlay.setAttribute('aria-label', ui('入殿序章', 'Temple prologue'));
  overlay.innerHTML = `<div class="entrance-copy"><p aria-live="polite"></p><small role="status"></small></div><div class="entrance-actions"><button class="entrance-voice"></button><button class="entrance-skip">${ui('跳过序章，直接入殿 ↗', 'Skip prologue ↗')}</button></div>`;
  document.body.append(overlay); document.body.classList.add('entering');
  const controls = [...document.querySelectorAll('.dock,.move-pad,.location,#scene')];
  controls.forEach(el => el.inert = true);
  const cues = narration[ui('zh', 'en')];
  const paragraphs = cues.map(cue => cue.text);
  const tracks = cues.map(cue => {
    const track = new Audio(cue.src); track.preload = 'auto'; track.volume = .95;
    track.className = 'entrance-track'; track.hidden = true; overlay.append(track);
    return track;
  });
  let closing = 0;
  let elapsed = 0, chapterAge = 0, opening = 0, finished = false, chapter = -1, voice = true;
  let playing = null, pending = false, playToken = 0, needsGesture = false;
  const music = document.getElementById('templeAudio');
  const musicVolume = music.volume;
  const voiceButton = overlay.querySelector('.entrance-voice');
  const syncVoice = () => {
    voiceButton.textContent = voice ? ui('关闭讲解', 'Narration off') : ui('开启语音讲解', 'Narration on');
    voiceButton.setAttribute('aria-pressed', String(voice));
  };
  syncVoice();
  function stopNarration() {
    playToken++; pending = false;
    tracks.forEach(track => track.pause()); playing = null; music.volume = musicVolume;
  }
  function narrate() {
    stopNarration();
    if (!voice || finished) return;
    const token = playToken;
    playing = tracks[Math.max(0, chapter)]; playing.currentTime = 0;
    pending = true; music.volume = Math.min(musicVolume, .1);
    playing.play().then(() => { if (token === playToken) pending = false; }).catch(error => {
      if (token !== playToken || finished) return;
      if (error.name === 'NotAllowedError') {
        pending = false; needsGesture = true; music.volume = musicVolume;
        voiceButton.textContent = ui('点击开启声音', 'Tap to enable audio'); return;
      }
      voice = false; stopNarration(); syncVoice();
      voiceButton.textContent = ui('配音暂不可用，重试', 'Retry narration');
    });
  }
  tracks.forEach(track => track.addEventListener('ended', () => { music.volume = musicVolume; }));
  voiceButton.onclick = () => {
    if (needsGesture) { needsGesture = false; chapterAge = 0; narrate(); syncVoice(); return; }
    voice = !voice; chapterAge = 0; syncVoice();
    if (voice) narrate(); else stopNarration();
  };
  function visibilityChanged() {
    if (document.hidden) playing?.pause();
    else if (voice && playing && !playing.ended) playing.play().catch(() => { voice = false; stopNarration(); syncVoice(); });
  }
  function unlockNarration(e) {
    if (!needsGesture || !voice || finished || e.target.closest?.('button,a')) return;
    needsGesture = false; chapterAge = 0; narrate(); syncVoice();
  }
  document.addEventListener('pointerdown', unlockNarration);
  document.addEventListener('keydown', unlockNarration);
  document.addEventListener('visibilitychange', visibilityChanged);
  function finish() {
    if (finished) return;
    finished = true; stopNarration(); document.removeEventListener('pointerdown', unlockNarration); document.removeEventListener('keydown', unlockNarration); document.removeEventListener('visibilitychange', visibilityChanged);
    leaves[0].rotation.y = OPEN_ANGLE; leaves[1].rotation.y = -OPEN_ANGLE; overlay.remove(); document.body.classList.remove('entering');
    controls.forEach(el => el.inert = false);
    camera.position.set(0, CAMERA_INSIDE.y, CAMERA_INSIDE.z); onPitch(CAMERA_INSIDE.pitch); setOutdoors(0); onComplete();
  }
  // Skipping before the hall is ready waits for it, rather than opening onto unfinished walls.
  const skipButton = overlay.querySelector('.entrance-skip');
  skipButton.onclick = () => {
    skipButton.disabled = true; skipButton.textContent = ui('正在点灯，即将入殿', 'Lighting the hall');
    templeReady.then(finish);
  };
  const arrivalSeconds = reducedMotion ? 0 : CAMERA_ARRIVAL.seconds;
  camera.position.set(0, CAMERA_START.y, CAMERA_START.z); onPitch(CAMERA_START.pitch);
  return {
    get active() { return !finished; },
    /** Straight into the hall, ready or not. */
    finish,
    update(dt) {
      if (finished) {
        closing = Math.min(1, closing + dt / (reducedMotion ? .1 : 4));
        const remaining = 1 - closing * closing * (3 - 2 * closing);
        leaves[0].rotation.y = remaining * OPEN_ANGLE;
        leaves[1].rotation.y = -remaining * OPEN_ANGLE;
        return;
      }
      // Waiting for a tap to allow sound: the camera still arrives, the story holds.
      elapsed += dt; if (!needsGesture) chapterAge += dt;
      const { ready, settled, total, propsReady } = readiness();
      const canOpen = (settled === total && propsReady) || elapsed >= 45;
      const narrationDone = !needsGesture && (!voice || (!pending && (!playing || playing.ended || playing.error)) || chapterAge > cues[Math.max(0, chapter)].duration + 10);
      const wasClosed = opening === 0;
      if (chapter >= 2 && chapterAge >= 4 && narrationDone && canOpen && elapsed >= arrivalSeconds) opening += dt;
      // Once the door starts moving it must continue across chapter changes.
      else if (opening > 0) opening += dt;
      if (wasClosed && opening > 0) onDoorsOpen();
      const next = opening > (reducedMotion ? 0 : 2) ? 3 : chapter < 0 ? 0 : chapter < 2 && chapterAge >= 4 && narrationDone ? chapter + 1 : chapter;
      if (next !== chapter) {
        chapter = next; chapterAge = 0;
        const caption = overlay.querySelector('p');
        caption.replaceChildren();
        const clauses = ui('zh', 'en') === 'zh' ? paragraphs[chapter].match(/[^，。！？]+[，。！？]?/g) : [paragraphs[chapter]];
        for (const clause of clauses) {
          const line = document.createElement('span'); line.className = 'caption-clause'; line.textContent = clause; caption.append(line);
        }
        narrate();
      }
      overlay.querySelector('small').textContent = ready === total && propsReady
        ? ui('门庭神像已就位，静候入殿', 'Entrance figures are ready')
        : ui(`正在迎请门庭神像 ${ready} / ${total}`, `Preparing entrance figures ${ready} / ${total}`);
      const t = Math.min(1, opening / (reducedMotion ? .5 : PASSAGE_SECONDS));
      const ease = t * t * (3 - 2 * t);
      const swing = Math.min(1, opening / (reducedMotion ? .5 : DOOR_SECONDS));
      const open = swing * swing * (3 - 2 * swing);
      leaves[0].rotation.y = open * OPEN_ANGLE;
      leaves[1].rotation.y = -open * OPEN_ANGLE;
      setOutdoors(1 - ease);
      if (!reducedMotion) {
        // Ease-out drift toward the doors, then a single move through them.
        const arriving = Math.min(elapsed / CAMERA_ARRIVAL.seconds, 1);
        const arrived = arriving * arriving * (3 - 2 * arriving);
        const startY = CAMERA_ARRIVAL.y + (CAMERA_START.y - CAMERA_ARRIVAL.y) * arrived;
        const startZ = CAMERA_ARRIVAL.z + (CAMERA_START.z - CAMERA_ARRIVAL.z) * arrived;
        const startPitch = CAMERA_ARRIVAL.pitch + (CAMERA_START.pitch - CAMERA_ARRIVAL.pitch) * arrived;
        // The drift begins before the crane settles, so the camera never stops.
        const driftTime = Math.max(0, elapsed - CAMERA_ARRIVAL.seconds * .75);
        const drift = 1 - (1 - Math.min(driftTime / CAMERA_APPROACH.seconds, 1)) ** 2;
        const nearZ = CAMERA_START.z - CAMERA_APPROACH.distance, nearY = CAMERA_START.y - CAMERA_APPROACH.drop;
        camera.position.z = startZ - drift * CAMERA_APPROACH.distance - ease * (nearZ - CAMERA_INSIDE.z);
        // Climb the stair early in the passage, then walk level through the doors.
        const climb = Math.min(ease / CLIMB_PORTION, 1);
        camera.position.y = startY - drift * CAMERA_APPROACH.drop - climb * climb * (3 - 2 * climb) * (nearY - CAMERA_INSIDE.y);
        const levelling = Math.max(drift * .6, ease);
        onPitch(startPitch + (CAMERA_INSIDE.pitch - CAMERA_START.pitch) * levelling);
      }
      if (t === 1 && chapter === 3 && narrationDone && chapterAge >= (voice ? .5 : 4)) finish();
    }
  };
}
