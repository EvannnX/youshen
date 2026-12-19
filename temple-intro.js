import * as THREE from 'three';

// Opening shot: the Earth at night, city lights as embers. The camera descends
// in stages — the globe, China, Fujian, then Fuzhou on the Min River — naming
// each as it arrives. A mark lights up where the temple stands and the view
// dives into it; the temple scene takes over from black.
//
// Data: NASA Black Marble 2016 (public domain) and Natural Earth coastlines
// and rivers (public domain), preprocessed into assets/intro/.

const ASSETS = { night: 'assets/intro/earth-night.jpg', geo: 'assets/intro/geo.json' };
// Sharper night imagery laid over the globe as the camera descends. Each tier
// fades in while the one beneath it is still crisp on screen, so the picture
// gains detail steadily instead of snapping from blurred to sharp.
// `fadeIn`: camera altitudes (Earth radii) between which the tier appears.
const TIERS = [
  { url: 'assets/intro/china-night.jpg', west: 72, east: 136, south: 14, north: 54, fadeIn: [2.6, 1.1], lift: 1.0001 },
  { url: 'assets/intro/fujian-night.jpg', west: 112.5, east: 125.5, south: 20.5, north: 31.5, fadeIn: [.75, .3], lift: 1.0002 },
];
const FUZHOU = { lon: 119.30, lat: 26.07 };
const FOV = 35;
// The journey: where the camera looks and how high it is (Earth radii), with a
// short pause at each named stage. `label` is anchored to a dark patch of map.
const STAGES = [
  { lon: 72, lat: 6, altitude: 3.7, travel: 0, pause: 1.2 },
  { lon: 105, lat: 34, altitude: .82, travel: 4.8, pause: 1.9, label: { zh: '中国', en: 'China', sub: 'CHINA', lon: 97, lat: 37.5 } },
  { lon: 118.3, lat: 26, altitude: .2, travel: 4.4, pause: 1.9, label: { zh: '福建', en: 'Fujian', sub: 'FUJIAN', lon: 122.2, lat: 27.6 } },
  { lon: FUZHOU.lon, lat: FUZHOU.lat, altitude: .066, travel: 3.6, pause: 3.8 },
];
const PAUSE_CREEP = .9; // the camera keeps easing in during a pause, never fully still
const DIVE = { seconds: 1.9, altitude: .0025 };
// Open sea east of the city: the Fuzhou label sits there, joined to the mark by a line.
const FUZHOU_LABEL_LON = 120.25;
const LABEL_FADE = .6; // seconds
const LINE_LIFT = 1.0004; // lines float just above the sphere
const COLORS = { coast: '#c0392b', river: '#d4af37', mark: '#ffffff', glow: '#c0392b' };
const EMBER_GAIN = 1.7;
const TIER_EMBER_GAIN = 1.3;
// Camera altitudes between which the detailed Fujian coastline and rivers replace the world outline.
const LOCAL_LINES = [.16, .09];
const STAR_COUNT = 1400;
const MARK_RADIUS = .0011;
const PROMPT_DELAY = .5; // seconds of silence-locked waiting before asking for a touch
const IDLE_TURN = .012; // rad/s while waiting
const LOAD_TIMEOUT_MS = 45000; // a hosted site on a slow line still gets its opening shot

const GLOBE_VERTEX = /* glsl */`
  varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const GLOBE_FRAGMENT = /* glsl */`
  uniform sampler2D map; uniform float emberGain; uniform float opacity;
  varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
  void main() {
    vec3 night = texture2D(map, vUv).rgb;
    // City light is warm, land is faint blue: separate them and recolour both
    // into the site's black / cinnabar / gold.
    float ember = max(night.r - night.b * .85, 0.0);
    float land = smoothstep(.004, .03, night.b);
    float rim = pow(1.0 - max(dot(vNormal, vView), 0.0), 3.0);
    vec3 colour = vec3(.012, .002, .002) + land * vec3(.045, .011, .008)
      + pow(ember, .8) * vec3(1.0, .66, .32) * emberGain + rim * vec3(.34, .06, .03);
    // Feather the edge of a partial patch into the globe beneath it.
    vec2 border = smoothstep(0.0, .07, vUv) * smoothstep(0.0, .07, 1.0 - vUv);
    gl_FragColor = vec4(colour, opacity * border.x * border.y);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const HALO_FRAGMENT = /* glsl */`
  uniform vec3 glow; uniform float strength;
  varying vec3 vNormal; varying vec3 vView;
  void main() {
    // Back faces: 0 at the halo's outer edge, rising toward the globe's limb.
    float edge = pow(clamp(-dot(vNormal, vView) * 3.2, 0.0, 1.0), 2.5);
    gl_FragColor = vec4(glow * edge * strength, 1.0);
    #include <colorspace_fragment>
  }`;

const smooth = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const easeInOut = (t) => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
// Interpolating altitude in log space gives a steady perceived rate of fall.
const logLerp = (from, to, t) => Math.exp(Math.log(from) + (Math.log(to) - Math.log(from)) * t);

/** Unit vector for a longitude/latitude, matching SphereGeometry's equirectangular UVs. */
function onGlobe(lon, lat, radius = 1) {
  const phi = THREE.MathUtils.degToRad(lon + 180), theta = THREE.MathUtils.degToRad(90 - lat);
  return new THREE.Vector3(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)).multiplyScalar(radius);
}

/** Flat [lon, lat, lon, lat…] polylines → one LineSegments object on the sphere. */
function lineLayer(polylines, color) {
  const positions = [];
  for (const line of polylines) {
    for (let i = 0; i + 3 < line.length; i += 2) {
      const a = onGlobe(line[i], line[i + 1], LINE_LIFT), b = onGlobe(line[i + 2], line[i + 3], LINE_LIFT);
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false }));
}

function starField() {
  const positions = new Float32Array(STAR_COUNT * 3);
  let seed = 9173;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
  for (let i = 0; i < STAR_COUNT; i++) {
    const direction = new THREE.Vector3(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize().multiplyScalar(40);
    positions.set([direction.x, direction.y, direction.z], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({ color: '#ffffff', size: 1.3, sizeAttenuation: false, transparent: true, opacity: .45, depthWrite: false }));
}

function siteMark() {
  const mark = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color: COLORS.mark, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  mark.add(new THREE.Mesh(new THREE.RingGeometry(MARK_RADIUS * .92, MARK_RADIUS, 64), material));
  mark.add(new THREE.Mesh(new THREE.CircleGeometry(MARK_RADIUS * .16, 24), material));
  mark.position.copy(onGlobe(FUZHOU.lon, FUZHOU.lat, LINE_LIFT + .0002));
  mark.lookAt(mark.position.clone().multiplyScalar(2));
  return { mark, material };
}

function buildOverlay(ui) {
  const veil = document.createElement('div'); veil.className = 'intro-veil';
  const label = document.createElement('div'); label.className = 'intro-label'; label.setAttribute('aria-hidden', 'true');
  const text = document.createElement('div'); text.className = 'intro-label-text';
  const name = document.createElement('strong');
  const sub = document.createElement('span');
  text.append(name, sub); label.append(text);
  // Shown only when the browser withholds sound until the visitor touches the page.
  const prompt = document.createElement('p'); prompt.className = 'intro-prompt';
  prompt.textContent = ui('轻触，启程', 'Touch to begin');
  document.getElementById('scene').after(veil, label, prompt);
  return { veil, label, name, sub, prompt };
}

/** Turn STAGES into timed keyframes: arrive at each stage, then creep closer through its pause. */
function buildTimeline() {
  const keys = [];
  let time = 0;
  STAGES.forEach((stage, index) => {
    time += stage.travel;
    const direction = onGlobe(stage.lon, stage.lat);
    keys.push({ time, direction, altitude: stage.altitude, eased: true, stage: index });
    time += stage.pause;
    keys.push({ time, direction, altitude: stage.altitude * PAUSE_CREEP, eased: false, stage: index });
  });
  return { keys, end: time };
}

function sampleTimeline({ keys }, time) {
  const found = keys.findIndex((key) => key.time >= time);
  const next = found < 0 ? keys.length - 1 : Math.max(found, 1);
  const from = keys[next - 1], to = keys[next];
  const span = to.time - from.time;
  const linear = span > 0 ? clamp01((time - from.time) / span) : 1;
  const t = to.eased ? easeInOut(linear) : linear;
  const angle = from.direction.angleTo(to.direction);
  const direction = angle < 1e-6 ? to.direction.clone()
    : from.direction.clone().applyAxisAngle(from.direction.clone().cross(to.direction).normalize(), angle * t);
  return { direction, altitude: logLerp(from.altitude, to.altitude, t), stage: to.stage, isPaused: !to.eased };
}

/** 1 when `altitude` is at or below range[1], 0 at or above range[0]; even in log space. */
function arrivesBy(altitude, [high, low]) {
  return smooth(clamp01(Math.log(high / altitude) / Math.log(high / low)));
}

/**
 * @param {object} options
 * @param {THREE.WebGLRenderer} options.renderer shared with the temple scene
 * @param {(zh: string, en: string) => string} options.ui
 * @param {boolean} options.reducedMotion skips the shot entirely
 * @param {Promise<void>} options.soundReady resolves once the browser allows sound;
 *        the shot holds on the Earth until then so it never plays silent
 * @param {() => boolean} [options.canLand] false while the temple is not ready: the shot rests over Fuzhou
 * @param {() => void} [options.onLoaded] called once the map has loaded, failed, or is not needed
 * @param {(name: 'start'|'stage'|'mark'|'dive'|'arrive', beat?: object) => void} options.onCue
 */
export function createGlobeIntro({ renderer, ui, reducedMotion, soundReady, onCue, canLand = () => true, onLoaded = () => {} }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#080000');
  const camera = new THREE.PerspectiveCamera(FOV, innerWidth / innerHeight, .1, 60);
  const overlay = buildOverlay(ui);
  const { veil, label, prompt } = overlay;
  // Static first frame from the page itself; the live globe takes over beneath it.
  const poster = document.getElementById('introPoster');
  const timeline = buildTimeline();
  const beat = { travel: timeline.end, dive: DIVE.seconds };
  const target = onGlobe(FUZHOU.lon, FUZHOU.lat);
  const fuzhouStart = timeline.keys.at(-2).time;
  const state = { active: !reducedMotion, ready: false, time: 0, layers: null, mark: null, halo: null, tiers: [], textures: [],
    hasSound: false, waited: 0, cued: new Set(), labelStage: -1 };
  soundReady.then(() => { state.hasSound = true; });
  const cue = (name) => { if (!state.cued.has(name)) { state.cued.add(name); onCue(name.split(':')[0], beat); } };
  document.body.classList.toggle('globe-intro', state.active);
  if (!state.active) { veil.remove(); label.remove(); prompt.remove(); poster?.remove(); }

  function finish() {
    if (!state.active) return;
    state.active = false;
    document.body.classList.remove('globe-intro');
    label.remove(); prompt.remove(); poster?.remove();
    cue('arrive');
    // The temple rises out of the black the dive ended on.
    veil.style.opacity = 1;
    requestAnimationFrame(() => { veil.classList.add('is-lifting'); veil.style.opacity = 0; });
    veil.addEventListener('transitionend', () => veil.remove(), { once: true });
    scene.traverse((object) => { object.geometry?.dispose(); object.material?.dispose?.(); });
    state.textures.forEach((map) => map.dispose());
  }

  async function load() {
    const loadMap = async (url) => {
      const map = await new THREE.TextureLoader().loadAsync(url);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = renderer.capabilities.getMaxAnisotropy();
      return map;
    };
    const [texture, ...tierTextures] = await Promise.all([loadMap(ASSETS.night), ...TIERS.map((tier) => loadMap(tier.url))]);
    const response = await fetch(ASSETS.geo);
    if (!response.ok) throw new Error(`Intro map data failed to load: ${response.status}`);
    const geo = await response.json();
    state.textures = [texture, ...tierTextures];
    if (!state.active) { state.textures.forEach((map) => map.dispose()); return; }

    const sphere = new THREE.SphereGeometry(1, 128, 64);
    const surface = (map, emberGain, extra = {}) => new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, emberGain: { value: emberGain }, opacity: { value: 1 } },
      vertexShader: GLOBE_VERTEX, fragmentShader: GLOBE_FRAGMENT, ...extra,
    });
    scene.add(new THREE.Mesh(sphere, surface(texture, EMBER_GAIN)));
    const rad = THREE.MathUtils.degToRad;
    state.tiers = TIERS.map((tier, index) => {
      const patch = new THREE.SphereGeometry(tier.lift, 128, 96, rad(tier.west + 180), rad(tier.east - tier.west), rad(90 - tier.north), rad(tier.north - tier.south));
      const material = surface(tierTextures[index], TIER_EMBER_GAIN, { transparent: true, depthWrite: false });
      material.uniforms.opacity.value = 0;
      const mesh = new THREE.Mesh(patch, material); mesh.renderOrder = 1 + index;
      scene.add(mesh);
      return { material, fadeIn: tier.fadeIn };
    });
    state.halo = new THREE.ShaderMaterial({
      uniforms: { glow: { value: new THREE.Color(COLORS.glow) }, strength: { value: 1 } },
      vertexShader: GLOBE_VERTEX, fragmentShader: HALO_FRAGMENT,
      side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    });
    const halo = new THREE.Mesh(sphere, state.halo); halo.scale.setScalar(1.035);
    state.layers = { world: lineLayer(geo.world, COLORS.coast), coast: lineLayer(geo.coast, COLORS.coast), rivers: lineLayer(geo.rivers, COLORS.river) };
    state.mark = siteMark();
    Object.values(state.layers).forEach((layer) => { layer.renderOrder = 5; });
    state.mark.mark.traverse((part) => { part.renderOrder = 6; });
    scene.add(halo, starField(), state.layers.world, state.layers.coast, state.layers.rivers, state.mark.mark);
    state.ready = true;
  }

  if (state.active) {
    const timeout = setTimeout(() => { if (!state.ready) finish(); }, LOAD_TIMEOUT_MS);
    load().catch((error) => { console.error('Globe intro unavailable, entering the temple directly', error); finish(); })
      .finally(() => { clearTimeout(timeout); onLoaded(); });
  } else onLoaded();

  const toScreen = (point) => {
    const projected = point.clone().project(camera);
    return { x: (projected.x * .5 + .5) * innerWidth, y: (-projected.y * .5 + .5) * innerHeight };
  };

  /** Stage names (中国, 福建) sit on a dark part of the map; 福州 is led out to sea from its mark. */
  function showLabel(stageIndex, opacity) {
    const stage = STAGES[stageIndex];
    const isCity = stageIndex === STAGES.length - 1;
    if (state.labelStage !== stageIndex && opacity > 0) {
      state.labelStage = stageIndex;
      overlay.name.textContent = isCity ? ui('福州', 'Fuzhou') : ui(stage.label.zh, stage.label.en);
      overlay.sub.textContent = isCity ? `${FUZHOU.lat.toFixed(2)}°N  ${FUZHOU.lon.toFixed(2)}°E` : ui(stage.label.sub, '');
      label.classList.toggle('is-led', isCity);
    }
    label.style.opacity = opacity;
    if (!isCity && !stage.label) return;
    const anchor = toScreen(isCity ? target : onGlobe(stage.label.lon, stage.label.lat));
    if (isCity) label.style.setProperty('--lead', `${Math.max(60, toScreen(onGlobe(FUZHOU_LABEL_LON, FUZHOU.lat)).x - anchor.x)}px`);
    label.style.transform = `translate(${anchor.x}px, ${anchor.y}px)`;
  }

  function labelOpacity(time, dive) {
    for (let index = 1; index < STAGES.length; index++) {
      const arrive = timeline.keys[index * 2].time, leave = timeline.keys[index * 2 + 1].time;
      const isCity = index === STAGES.length - 1;
      const fadeIn = clamp01((time - (arrive - (isCity ? -LABEL_FADE : LABEL_FADE))) / LABEL_FADE);
      const fadeOut = isCity ? 1 - clamp01(dive * 2.5) : 1 - clamp01((time - leave) / LABEL_FADE);
      const opacity = smooth(Math.min(fadeIn, fadeOut));
      if (opacity > 0) return { index, opacity };
    }
    return { index: Math.max(state.labelStage, 1), opacity: 0 };
  }

  function update(dt) {
    if (!state.active || !state.ready) return;
    if (poster && !poster.classList.contains('is-leaving')) {
      poster.classList.add('is-leaving');
      poster.addEventListener('transitionend', () => poster.remove(), { once: true });
    }
    if (state.hasSound) { state.time = canLand() || state.time > timeline.end ? state.time + dt : Math.min(state.time + dt, timeline.end); cue('start'); }
    else state.waited += dt;
    prompt.classList.toggle('is-visible', !state.hasSound && state.waited > PROMPT_DELAY);
    const journey = sampleTimeline(timeline, Math.min(state.time, timeline.end));
    const dive = clamp01((state.time - timeline.end) / DIVE.seconds);
    const altitude = logLerp(journey.altitude, DIVE.altitude, dive * dive);
    // The idle turn while waiting for a touch unwinds as the journey gets under way.
    const idle = -state.waited * IDLE_TURN * (1 - clamp01(state.time / STAGES[1].travel));
    const direction = journey.direction.applyAxisAngle(THREE.Object3D.DEFAULT_UP, idle);
    camera.position.copy(direction).multiplyScalar(1 + altitude);
    camera.near = Math.max(altitude * .2, .0003); camera.far = altitude + 45;
    camera.lookAt(0, 0, 0); camera.updateProjectionMatrix(); camera.updateMatrixWorld();

    state.tiers.forEach(({ material, fadeIn }) => { material.uniforms.opacity.value = arrivesBy(altitude, fadeIn); });
    const local = arrivesBy(altitude, LOCAL_LINES);
    state.layers.world.material.opacity = .5 * smooth(clamp01((state.time + state.waited) / 1.6)) * (1 - local);
    state.layers.coast.material.opacity = .9 * local;
    state.layers.rivers.material.opacity = .85 * local;
    state.halo.uniforms.strength.value = 1 - arrivesBy(altitude, [1.5, .5]);

    if (journey.isPaused && journey.stage > 0 && journey.stage < STAGES.length - 1) cue(`stage:${journey.stage}`);
    const marked = smooth(clamp01((state.time - fuzhouStart - .4) / 1));
    state.mark.material.opacity = marked * (1 - dive);
    state.mark.mark.scale.setScalar(1 + .25 * Math.sin(state.time * 3.2) * marked);
    if (marked > 0) cue('mark');
    if (dive > 0) cue('dive');
    const shown = labelOpacity(state.time, dive);
    showLabel(shown.index, shown.opacity);
    veil.style.opacity = smooth(clamp01((dive - .35) / .65));
    if (dive >= 1) finish();
  }

  return {
    get active() { return state.active; },
    update,
    render() { if (state.active) renderer.render(scene, camera); },
    skip: finish,
    resize() { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); },
  };
}
