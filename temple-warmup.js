import * as THREE from 'three';

// Gets a model ready for the graphics card before anyone sees it. Left to itself, three.js does all
// of it in the first frame that shows the model: every picture uploaded, every shader built, every
// mesh copied, with the page frozen meanwhile; and a surface whose picture has not arrived is drawn
// black. Here the model stays out of sight until its pictures are in, and the work is spread thin.

const HIDDEN_LAYER = 30; // no camera looks here
const WARM_LAYER = 31; // only the warm-up camera does
const MESHES_PER_FRAME = 24;
const PICTURE_TIMEOUT_MS = 30000; // a picture that never comes must not hold the model back
const PICTURE_POLL_MS = 60;

const materialsOf = (mesh) => [mesh.material].flat().filter(Boolean);
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const hasArrived = (texture) => {
  const image = texture.image;
  return Boolean(image) && image.complete !== false && (image.width ?? image.naturalWidth ?? 1) > 0;
};

function collect(root) {
  const meshes = [], textures = new Set();
  root.traverse((object) => {
    if (!object.isMesh && !object.isPoints && !object.isLine) return;
    meshes.push(object);
    for (const material of materialsOf(object)) {
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  return { meshes, textures: [...textures] };
}

/**
 * @param {object} options
 * @param {THREE.WebGLRenderer} options.renderer
 * @param {THREE.Scene} options.scene the scene every warmed model is already in
 * @param {THREE.Camera} options.camera the visitor's camera
 */
export function createWarmup({ renderer, scene, camera }) {
  const frameJobs = [];
  const warmCamera = camera.clone(false);
  warmCamera.layers.set(WARM_LAYER);

  /** Do `job` in a frame of its own; frames are handed out by step(). */
  const inFrame = (job) => new Promise((resolve, reject) => { frameJobs.push({ job, resolve, reject }); });

  async function picturesOf(textures) {
    const deadline = performance.now() + PICTURE_TIMEOUT_MS;
    while (!textures.every(hasArrived) && performance.now() < deadline) await sleep(PICTURE_POLL_MS);
    const arrived = textures.filter(hasArrived);
    // Unpacked off the main thread now, rather than inside the upload.
    await Promise.all(arrived.map((texture) => texture.image.decode?.().catch(() => {})));
    return arrived;
  }

  /** Draw a few meshes into one pixel, which the frame's real picture then covers. */
  function drawUnseen(meshes) {
    scene.traverse((object) => { if (object.isLight) object.layers.enable(WARM_LAYER); });
    const culled = meshes.map((mesh) => mesh.frustumCulled);
    meshes.forEach((mesh) => { mesh.layers.set(WARM_LAYER); mesh.frustumCulled = false; });
    const wasScissored = renderer.getScissorTest(), scissor = renderer.getScissor(new THREE.Vector4());
    renderer.setScissorTest(true); renderer.setScissor(0, 0, 1, 1);
    try {
      renderer.render(scene, warmCamera);
    } finally {
      renderer.setScissor(scissor); renderer.setScissorTest(wasScissored);
      meshes.forEach((mesh, i) => { mesh.layers.set(HIDDEN_LAYER); mesh.frustumCulled = culled[i]; });
    }
  }

  return {
    /** True while nothing is being prepared. */
    get isIdle() { return frameJobs.length === 0; },
    /** Call once a frame, before the frame is drawn. */
    step() {
      const next = frameJobs.shift();
      if (!next) return;
      try { next.resolve(next.job()); } catch (error) { next.reject(error); }
    },
    /**
     * Prepare `roots`, already in the scene, then let them be seen. They are shown even if preparing fails.
     * @param {THREE.Object3D[]} roots
     */
    async reveal(roots) {
      const parts = roots.map(collect);
      const meshes = parts.flatMap((part) => part.meshes);
      const textures = [...new Set(parts.flatMap((part) => part.textures))];
      meshes.forEach((mesh) => mesh.layers.set(HIDDEN_LAYER));
      try {
        const arrived = await picturesOf(textures);
        for (const texture of arrived) await inFrame(() => renderer.initTexture(texture));
        for (const root of roots) await renderer.compileAsync(root, camera, scene);
        for (let i = 0; i < meshes.length; i += MESHES_PER_FRAME) {
          await inFrame(() => { if (!renderer.xr.isPresenting) drawUnseen(meshes.slice(i, i + MESHES_PER_FRAME)); });
        }
      } catch (error) {
        console.warn('Warm-up cut short; the model appears as it is', error);
      } finally {
        meshes.forEach((mesh) => mesh.layers.set(0));
      }
    },
  };
}
