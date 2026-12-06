// The Shark Tank screen's background: the 3D shark from the Shark Tank page, slowly circling behind the clock,
// swimming round a wide loop that brings it near and far. One see-through canvas. If the laptop cannot keep up in
// the first seconds, onSlow hands over to the Shark Tank art. The model is "Animated Swimming Great White Shark
// Loop" by LasquetiSpice (CC BY 4.0), credited on the Terms page.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export function createStageShark(
  host: HTMLElement,
  opts: { url: string; onReady: () => void; onSlow: () => void; onFail: () => void },
): () => void {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  // A background does not need every pixel of a 4K screen: this keeps the laptop cool.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.setAttribute("aria-hidden", "true");
  renderer.domElement.style.cssText = "display:block;width:100%;height:100%";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xdfeeff, 0x1a2233, 1.2));
  const key = new THREE.DirectionalLight(0xfff4e6, 2.4);
  key.position.set(-6, 10, 14);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fc4ff, 1.8);
  rim.position.set(8, 4, -10);
  scene.add(rim);
  const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.1, 400);
  camera.position.set(0, 3, 46);
  camera.lookAt(0, 0, 0);

  const size = () => {
    const w = host.clientWidth || window.innerWidth;
    const h = host.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  size();
  window.addEventListener("resize", size);

  const shark = new THREE.Group();
  scene.add(shark);
  let mixer: THREE.AnimationMixer | null = null;
  let ready = false;
  let disposed = false;
  new GLTFLoader().load(
    opts.url,
    (gltf) => {
      if (disposed) return;
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const s = box.getSize(new THREE.Vector3());
      model.position.sub(box.getCenter(new THREE.Vector3()));
      const inner = new THREE.Group();
      inner.add(model);
      inner.scale.setScalar(13 / Math.max(s.x, s.y, s.z));
      shark.add(inner);
      model.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.frustumCulled = false;
      });
      mixer = new THREE.AnimationMixer(model);
      const swim =
        gltf.animations.find((a) => a.name.toLowerCase().includes("swim")) ?? gltf.animations[0];
      if (swim) mixer.clipAction(swim).play();
      ready = true;
      opts.onReady();
    },
    undefined,
    () => !disposed && opts.onFail(),
  );

  // The loop: wide from side to side, near and far, with a slow rise and fall.
  const at = (a: number, out: THREE.Vector3) =>
    out.set(Math.cos(a) * 24, Math.sin(a * 2) * 2.2 - 1, Math.sin(a) * 14 - 6);
  const pos = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const t0 = performance.now();
  let last = t0;
  let frames = 0;
  let frameTime = 0;
  let checked = false;
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const raw = (now - last) / 1000;
    last = now;
    if (!ready || document.hidden) return;
    // Watch seconds 1 to 5 once the shark swims: under about 24 frames a second, use the picture instead.
    const since = (now - t0) / 1000;
    if (!checked && since > 1 && since < 5) {
      frames++;
      frameTime += raw;
    } else if (!checked && since >= 5 && frames > 0) {
      checked = true;
      if (frameTime / frames > 1 / 24) opts.onSlow();
    }
    const a = (now / 1000) * 0.16;
    at(a, pos);
    at(a + 0.05, ahead);
    shark.position.copy(pos);
    shark.lookAt(ahead);
    // lean into the turn
    shark.rotateZ(-Math.cos(a) * 0.35);
    mixer?.update(Math.min(raw, 0.05));
    renderer.render(scene, camera);
  });

  return () => {
    disposed = true;
    renderer.setAnimationLoop(null);
    window.removeEventListener("resize", size);
    pmrem.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}
