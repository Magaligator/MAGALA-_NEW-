// Le monde : rendu WebGL, éclairage cinématographique, post-traitement (lueur, grain, iris), caméra pilotée, qualité adaptative.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FinalShader } from './fx.js';

/** Environnement de reflets (studio chaud) fabriqué à partir de panneaux lumineux : c'est lui qui donne vie à l'or et aux cristaux. */
export function buildEnv(renderer, panels, base = '#120509') {
  const s = new THREE.Scene(); s.background = new THREE.Color(base);
  s.add(new THREE.Mesh(new THREE.BoxGeometry(40, 24, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(base), side: THREE.BackSide })));
  for (const p of panels) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color).multiplyScalar(p.i ?? 1), side: THREE.DoubleSide }));
    m.position.set(...p.pos); m.lookAt(0, 0, 0); s.add(m);
  }
  const pm = new THREE.PMREMGenerator(renderer); const tex = pm.fromScene(s, 0.03).texture; pm.dispose(); s.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return tex;
}
export const ENVS = {
  studio: [{ color: '#fff1dc', i: 8, w: 14, h: 6, pos: [0, 12, 3] }, { color: '#ffd27a', i: 5, w: 3, h: 12, pos: [-12, 3, 2] }, { color: '#ffb48a', i: 2.6, w: 5, h: 10, pos: [12, 3, -3] }, { color: '#ffffff', i: 16, w: 1.6, h: 1.6, pos: [4, 7, 11] }, { color: '#8a6226', i: 2.6, w: 18, h: 6, pos: [0, -1, -14] }, { color: '#ffe9c8', i: 3.4, w: 10, h: 3, pos: [0, -5, 10] }, { color: '#ffd9a0', i: 4, w: 6, h: 5, pos: [-9, 4, 9] }],
  perle: [{ color: '#fff4e6', i: 9, w: 14, h: 6, pos: [0, 12, 3] }, { color: '#ffe0cc', i: 4, w: 3, h: 12, pos: [-12, 3, 2] }, { color: '#ffd0dd', i: 3, w: 5, h: 10, pos: [12, 3, -3] }, { color: '#ffffff', i: 18, w: 1.6, h: 1.6, pos: [4, 7, 11] }, { color: '#caa58a', i: 2, w: 18, h: 6, pos: [0, -1, -14] }],
  glace: [{ color: '#eaf3ff', i: 12, w: 14, h: 6, pos: [0, 12, 3] }, { color: '#9cc4ff', i: 7, w: 3, h: 12, pos: [-12, 3, 2] }, { color: '#d6b8ff', i: 5, w: 5, h: 10, pos: [12, 3, -3] }, { color: '#ffffff', i: 26, w: 1.8, h: 1.8, pos: [4, 7, 11] }, { color: '#ffffff', i: 18, w: 1.6, h: 1.6, pos: [-6, 4, -9] }, { color: '#4a64b0', i: 3.4, w: 18, h: 6, pos: [0, -1, -14] }, { color: '#cfe0ff', i: 6, w: 8, h: 4, pos: [-8, 2, 10] }],
  or: [{ color: '#fff0c8', i: 9, w: 14, h: 6, pos: [0, 12, 3] }, { color: '#ffc864', i: 6, w: 3, h: 12, pos: [-12, 3, 2] }, { color: '#ffb48a', i: 4, w: 5, h: 10, pos: [12, 3, -3] }, { color: '#ffffff', i: 16, w: 1.6, h: 1.6, pos: [4, 7, 11] }, { color: '#8a5a1a', i: 2.6, w: 18, h: 6, pos: [0, -1, -14] }],
  braise: [{ color: '#ffd9b8', i: 6, w: 14, h: 6, pos: [0, 12, 3] }, { color: '#ff5a3c', i: 6, w: 3, h: 12, pos: [-12, 3, 2] }, { color: '#ff2a4a', i: 4.6, w: 5, h: 10, pos: [12, 3, -3] }, { color: '#fff0e0', i: 14, w: 1.6, h: 1.6, pos: [4, 7, 11] }, { color: '#5a0a14', i: 3, w: 18, h: 6, pos: [0, -1, -14] }],
  ocre: [{ color: '#ffe8c0', i: 8, w: 14, h: 6, pos: [0, 12, 3] }, { color: '#e59a52', i: 6, w: 3, h: 12, pos: [-12, 3, 2] }, { color: '#ffb070', i: 3.4, w: 5, h: 10, pos: [12, 3, -3] }, { color: '#ffffff', i: 16, w: 1.6, h: 1.6, pos: [4, 7, 11] }, { color: '#6a3a14', i: 2.6, w: 18, h: 6, pos: [0, -1, -14] }],
};

const BG_VERT = /* glsl */`varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const BG_FRAG = /* glsl */`
  uniform vec3 uA, uB, uC; uniform float uTime; uniform vec2 uMouse; varying vec3 vDir;
  float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * n(p); p *= 2.03; a *= 0.5; } return v; }
  void main() {
    vec3 d = normalize(vDir); float folds = fbm(vec2(d.x * 3.0 + uTime * 0.012, d.y * 2.2 - uTime * 0.008) + uMouse * 0.08);   // plis de velours
    float g = smoothstep(-0.35, 0.9, d.y + (folds - 0.5) * 0.35);
    vec3 col = mix(uB, uA, g);
    vec3 L = normalize(vec3(uMouse.x * 0.8, 0.28 + uMouse.y * -0.4, -1.0));
    col += uC * pow(max(dot(d, L), 0.0), 12.0) * 0.2;                         // halo qui suit le curseur
    col += uC * 0.05 * smoothstep(0.55, 0.95, folds) * (0.4 + 0.6 * g);       // crêtes de velours plus claires
    gl_FragColor = vec4(col, 1.0);
  }`;

export function createWorld(canvas, { quality = 'high', reduced = false } = {}) {
  const Q = { high: { dpr: 1.75, samples: 4, bloom: true }, mid: { dpr: 1.35, samples: 2, bloom: true }, low: { dpr: 1, samples: 0, bloom: false } };
  let qName = Q[quality] ? quality : 'high';
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());                 // le navigateur peut restaurer le contexte (three.js recharge alors ses ressources)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0; renderer.setClearColor(0x0d0509, 1);
  const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x0d0509, 0.027);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 260);
  const root = new THREE.Group(); scene.add(root);

  // fond : ciel de velours (dégradé, plis, halo)
  const bgMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: BG_VERT, fragmentShader: BG_FRAG,
    uniforms: { uA: { value: new THREE.Color('#2a0b16') }, uB: { value: new THREE.Color('#0a0307') }, uC: { value: new THREE.Color('#8a1d30') }, uTime: { value: 0 }, uMouse: { value: new THREE.Vector2() } } });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 40, 24), bgMat); sky.renderOrder = -10; scene.add(sky);

  // lumières : clé chaude, contre-jour, lumière qui suit le curseur
  scene.add(new THREE.HemisphereLight(0xffe2c4, 0x2a0b16, 0.35));
  const key = new THREE.DirectionalLight(0xffe2b8, 2.2); key.position.set(4, 8, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0xff9db0, 1.6); rim.position.set(-6, 3, -6); scene.add(rim);
  const cursorLight = new THREE.PointLight(0xffd9a0, 6, 15, 2); scene.add(cursorLight);

  // post-traitement
  const size = new THREE.Vector2(1, 1);
  const rt = () => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: Q[qName].samples });
  let composer = new EffectComposer(renderer, rt());
  const renderPass = new RenderPass(scene, camera); composer.addPass(renderPass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.55, 1.05); composer.addPass(bloom);
  const final = new ShaderPass(FinalShader);
  composer.addPass(new OutputPass()); composer.addPass(final);   // grain, vignette, iris et fondus agissent en espace d'affichage (sRGB), après la conversion
  const U = final.uniforms;

  // environnements (reflets) : fabriqués à la demande
  const ENV_BASE = { studio: '#120509', perle: '#1a0c0c', glace: '#070b1e', or: '#150d04', braise: '#1a0408', ocre: '#150b04' }; const ENV_FILL = { studio: '#ffd9a0', perle: '#ffd9c8', glace: '#7a9cff', or: '#ffc864', braise: '#ff6a4a', ocre: '#ffa860' };
  const envs = {}; const env = (k) => (envs[k] ||= buildEnv(renderer, [...(ENVS[k] || ENVS.studio), { color: ENV_FILL[k] || '#ffd9a0', i: 2.2, w: 18, h: 9, pos: [0, 3, 15] }], ENV_BASE[k] || '#120509'));
  scene.environment = env('studio'); scene.environmentIntensity = 1;

  // pointeur & caméra pilotée
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  addEventListener('pointermove', (e) => { pointer.x = (e.clientX / innerWidth) * 2 - 1; pointer.y = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });
  const rig = { pos: new THREE.Vector3(0, 0.6, 11), look: new THREE.Vector3(0, 0.4, 0), fov: 36, par: 1, roll: 0 };
  const look = new THREE.Vector3(); const lightPoint = new THREE.Vector3(); const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  const updaters = new Set(); let time = 0; let last = performance.now(); let frames = 0; let running = false;
  const stats = { acc: 0, n: 0, adapted: false };

  function applyRig() {
    const px = pointer.sx, py = pointer.sy; const par = reduced ? 0 : rig.par;
    camera.position.set(rig.pos.x + px * par * 0.55, rig.pos.y - py * par * 0.32, rig.pos.z);
    look.set(rig.look.x + px * par * 0.16, rig.look.y - py * par * 0.1, rig.look.z); camera.up.set(Math.sin(rig.roll), Math.cos(rig.roll), 0); camera.lookAt(look);
    if (Math.abs(camera.fov - rig.fov) > 1e-3) { camera.fov = rig.fov; camera.updateProjectionMatrix(); }
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt; frames++;
    const k = 1 - Math.exp(-dt * 3.6); pointer.sx += (pointer.x - pointer.sx) * k; pointer.sy += (pointer.y - pointer.sy) * k;
    applyRig();
    ndc.set(pointer.sx, -pointer.sy); ray.setFromCamera(ndc, camera); ray.ray.at(6.2, lightPoint); cursorLight.position.copy(lightPoint);
    bgMat.uniforms.uTime.value = time; bgMat.uniforms.uMouse.value.set(pointer.sx, -pointer.sy); U.uTime.value = time;
    for (const u of updaters) u(dt, time);
    composer.render(dt);
    // qualité adaptative : si la machine peine, on allège (sans jamais figer l'expérience)
    if (!stats.adapted && frames > 40) { stats.acc += dt; stats.n++; if (stats.n >= 70) { const avg = stats.acc / stats.n; stats.adapted = true; if (avg > 0.034 && qName === 'high') setQuality('mid'); else if (avg > 0.045 && qName === 'mid') setQuality('low'); stats.acc = 0; stats.n = 0; if (avg > 0.034 && qName !== 'low') stats.adapted = false; } }
  }
  function start() { if (running) return; running = true; last = performance.now(); renderer.setAnimationLoop(frame); }
  function stop() { running = false; renderer.setAnimationLoop(null); }
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));

  function resize() {
    const w = Math.max(2, innerWidth); const h = Math.max(2, innerHeight); const dpr = Math.min(devicePixelRatio || 1, Q[qName].dpr);
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); composer.setPixelRatio(dpr); composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix(); U.uAspect.value = w / h; size.set(w, h);
    bloom.resolution.set(w * dpr * 0.5, h * dpr * 0.5); bloom.enabled = Q[qName].bloom;
    const px = renderer.getPixelRatio(); for (const u of updaters) u.resize?.(w, h, px);
  }
  function setQuality(name) {
    if (!Q[name] || name === qName) return; qName = name;
    const old = composer; composer = new EffectComposer(renderer, rt());
    for (const p of old.passes) composer.addPass(p); old.renderTarget1.dispose(); old.renderTarget2.dispose(); resize();
    document.documentElement.dataset.qualite = name;
  }
  addEventListener('resize', resize); resize();

  // ---------- pilotes d'animation (GSAP) ----------
  const g = () => window.gsap;
  const tween = (target, vars, dur, ease = 'power3.inOut') => new Promise((res) => g().to(target, { ...vars, duration: dur, ease, overwrite: 'auto', onComplete: res, onInterrupt: res }));
  const api = {
    renderer, scene, camera, root, composer, bloom, final, rig, pointer, lightPoint, cursorLight, key, rim, env, sky, bgMat, ENVS,
    get quality() { return qName; }, get frames() { return frames; }, get time() { return time; },
    start, stop, resize, setQuality, add: (o) => root.add(o),
    onFrame(fn) { updaters.add(fn); return () => updaters.delete(fn); },
    pick(objects, p = null) { ndc.set(p ? p.x : pointer.x, p ? -p.y : -pointer.y); ray.setFromCamera(ndc, camera); return ray.intersectObjects(objects, true)[0] || null; },
    /** Caméra : glisse vers une pose (position, cible, champ) */
    rigTo(pose, dur = 1.4, ease = 'power3.inOut') {
      const jobs = [];
      if (pose.pos) jobs.push(tween(rig.pos, { x: pose.pos[0], y: pose.pos[1], z: pose.pos[2] }, dur, ease));
      if (pose.look) jobs.push(tween(rig.look, { x: pose.look[0], y: pose.look[1], z: pose.look[2] }, dur, ease));
      if (pose.fov != null) jobs.push(tween(rig, { fov: pose.fov }, dur, ease));
      if (pose.par != null) jobs.push(tween(rig, { par: pose.par }, dur, ease));
      if (pose.roll != null) jobs.push(tween(rig, { roll: pose.roll }, dur, ease));
      return Promise.all(jobs);
    },
    setRig(pose) { if (pose.pos) rig.pos.set(...pose.pos); if (pose.look) rig.look.set(...pose.look); if (pose.fov != null) rig.fov = pose.fov; if (pose.par != null) rig.par = pose.par; if (pose.roll != null) rig.roll = pose.roll; },
    /** Ambiance d'un monde : couleurs du ciel, halo, brouillard, reflets, lueur */
    mood(m, dur = 1.2) {
      const jobs = []; const c = (col, hex) => { const t = new THREE.Color(hex); return tween(col, { r: t.r, g: t.g, b: t.b }, dur, 'power2.inOut'); };
      if (m.a) jobs.push(c(bgMat.uniforms.uA.value, m.a)); if (m.b) jobs.push(c(bgMat.uniforms.uB.value, m.b)); if (m.c) jobs.push(c(bgMat.uniforms.uC.value, m.c));
      if (m.fog) { jobs.push(c(scene.fog.color, m.fog)); if (m.fogDensity != null) jobs.push(tween(scene.fog, { density: m.fogDensity }, dur)); }
      if (m.light) jobs.push(c(cursorLight.color, m.light)); if (m.key) jobs.push(c(key.color, m.key)); if (m.rim) jobs.push(c(rim.color, m.rim));
      if (m.exposure != null) jobs.push(tween(renderer, { toneMappingExposure: m.exposure }, dur)); if (m.bloom != null) jobs.push(tween(bloom, { strength: m.bloom }, dur));
      if (m.env) { scene.environment = env(m.env); }
      if (m.envIntensity != null) jobs.push(tween(scene, { environmentIntensity: m.envIntensity }, dur));
      return Promise.all(jobs);
    },
    iris(v, dur = 1, ease = 'power2.inOut') { return tween(U.uIris, { value: v }, dur, ease); },
    fade(v, dur = 0.5, ease = 'power2.inOut') { return tween(U.uFade, { value: v }, dur, ease); },
    flash(v, dur = 0.4) { return tween(U.uFlash, { value: v }, dur, 'power2.out'); },
    tween,
  };
  return api;
}
