// L'alcôve : un monde 3D autonome par collection. Ouverture (le bijou emblème, le poème) puis galerie : les vraies pièces, photographiées, dans des niches en arche disposées en arc autour de la visiteuse.
import * as THREE from 'three';
import { jewelFor } from './jewels.js';
import { styleOf, archShape, archPath } from './hall.js';
import { horizonFade } from './fx.js';
import { asset } from '../api.js';
import * as S from '../store.js';

const NICHE_V = /* glsl */`uniform vec2 uSize; varying vec2 vUv; void main() { vUv = vec2(position.x / uSize.x + 0.5, position.y / uSize.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const NICHE_F = /* glsl */`
  uniform vec3 uColor; uniform float uGlow, uAlpha, uTime; varying vec2 vUv;
  float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec2 p = vUv - vec2(0.5, 0.5); float r = length(p * vec2(1.0, 0.8)); float halo = smoothstep(0.78, 0.0, r);
    vec3 col = mix(vec3(0.04, 0.015, 0.03), uColor * 0.3, halo * halo) + uColor * halo * halo * uGlow * 0.32;
    vec2 g = vUv * vec2(9.0, 12.0); vec2 id = floor(g); vec2 f = fract(g) - 0.5; float rn = h(id);
    col += uColor * smoothstep(0.1, 0.0, length(f)) * step(0.93, rn) * max(0.0, sin(uTime * (0.7 + rn * 2.0) + rn * 30.0)) * 0.9;
    col *= smoothstep(1.15, 0.25, length(vUv - 0.5) * 1.5) * 0.85 + 0.15;
    gl_FragColor = vec4(col, uAlpha);
  }`;
const WALL_F = /* glsl */`
  uniform vec3 uColor; uniform float uTime, uGlow; varying vec2 vUv;
  float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec2 p = vUv - vec2(0.5, 0.42); float r = length(p * vec2(1.0, 0.7)); float halo = smoothstep(0.85, 0.0, r);
    vec3 col = uColor * (halo * halo * 0.42 * uGlow + 0.02);
    vec2 g = vUv * vec2(26.0, 32.0); vec2 id = floor(g); vec2 f = fract(g) - 0.5; float rn = h(id);
    col += uColor * smoothstep(0.12, 0.0, length(f)) * step(0.88, rn) * max(0.0, sin(uTime * (0.5 + rn * 2.0) + rn * 40.0)) * 1.6;
    col *= 0.2 + smoothstep(1.2, 0.1, length(vUv - 0.5) * 1.5);
    gl_FragColor = vec4(col, 1.0);
  }`;

const CW = 3.0; const CH = 3.9;                       // niche (arche)
const R = 11.0; const CAMZ = 10.2; const STEP = 0.34;    // arc de la galerie
const BASE_Y = 0.3;

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,236,190,.95)'); gr.addColorStop(0.35, 'rgba(255,214,140,.38)'); gr.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createAlcove(world, M, { onActive = () => {}, onPick = () => {}, onHover = () => {} } = {}) {
  const group = new THREE.Group(); group.visible = false; world.add(group);
  const st = { id: null, phase: 'overture', pos: 0, target: 0, reveal: 0, items: [], cards: [], style: styleOf('essentielles'), live: false, burst: 0, hoverIdx: -1, spinV: 0, spin: 0 };

  // ---- décor : sol, anneaux, grande arche de fond
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 96), new THREE.MeshStandardMaterial({ color: 0x0b0407, roughness: 0.4, metalness: 0.6, envMapIntensity: 0.3 })); floor.rotation.x = -Math.PI / 2; group.add(floor); group.add(horizonFade(40, 0.25));
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xf1d682, transparent: true, opacity: 0.45 });
  for (const [r0, w] of [[2.4, 0.06], [5.2, 0.05], [9, 0.07], [14, 0.05]]) { const ring = new THREE.Mesh(new THREE.RingGeometry(r0 - w, r0 + w, 160), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.012; group.add(ring); }
  const wallMat = new THREE.ShaderMaterial({ vertexShader: NICHE_V, fragmentShader: WALL_F, uniforms: { uColor: { value: new THREE.Color('#ffe7c8') }, uTime: { value: 0 }, uGlow: { value: 1 }, uSize: { value: new THREE.Vector2(15, 17) } }, depthWrite: true });
  const wall = new THREE.Mesh(new THREE.ShapeGeometry(archShape(15, 17), 48), wallMat); wall.position.set(0, -0.2, -15); group.add(wall);
  const wallFrame = (() => { const o = archShape(15.6, 17.6); o.holes.push(archPath(15, 17)); return new THREE.Mesh(new THREE.ExtrudeGeometry(o, { depth: 0.5, bevelEnabled: false, curveSegments: 48 }), M.gold.clone()); })();
  wallFrame.position.set(0, -0.2, -15.3); wallFrame.material.emissive = new THREE.Color('#ffe7c8'); wallFrame.material.emissiveIntensity = 0.15; group.add(wallFrame);

  // ---- le bijou emblème
  const holder = new THREE.Group(); group.add(holder); let jewel = null;
  const emberLight = new THREE.PointLight(0xffe0a0, 14, 14, 2); emberLight.position.set(0, 3.2, 3); holder.add(emberLight);
  const glowSprite = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.4, fog: false })); glowSprite.position.z = -1.6; holder.add(glowSprite);

  // ---- les cartes de la galerie
  const cardsGroup = new THREE.Group(); group.add(cardsGroup);
  const frameGeo = (() => { const o = archShape(CW + 0.16, CH + 0.08); o.holes.push(archPath(CW, CH)); return new THREE.ExtrudeGeometry(o, { depth: 0.16, bevelEnabled: false, curveSegments: 40 }); })();
  const nicheGeo = new THREE.ShapeGeometry(archShape(CW, CH), 40); const planeGeo = new THREE.PlaneGeometry(1, 1);
  const glowTex = glowTexture(); const texCache = new Map(); const loader = new THREE.TextureLoader();
  const loadTex = (url) => texCache.get(url) || (texCache.set(url, new Promise((res) => loader.load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; res(t); }, undefined, () => res(null)))), texCache.get(url));

  function disposeCards() { for (const c of st.cards) { cardsGroup.remove(c.group); c.niche.material.dispose(); c.photo.material.dispose(); c.frame.material.dispose(); c.halo.material.dispose(); } st.cards = []; }
  function makeCard(p, i) {
    const g = new THREE.Group(); const glow = new THREE.Color(st.style.glow); const tint = new THREE.Color(st.style.bg[2]);
    const niche = new THREE.Mesh(nicheGeo, new THREE.ShaderMaterial({ vertexShader: NICHE_V, fragmentShader: NICHE_F, transparent: true, depthWrite: false, uniforms: { uColor: { value: tint.clone() }, uGlow: { value: 0 }, uAlpha: { value: 1 }, uTime: { value: 0 }, uSize: { value: new THREE.Vector2(CW, CH) } } }));
    niche.userData.idx = i; g.add(niche);
    const frame = new THREE.Mesh(frameGeo, M.gold.clone()); frame.position.z = -0.08; frame.material.emissive = glow.clone(); frame.material.emissiveIntensity = 0.06; frame.material.transparent = true; g.add(frame);
    const halo = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ map: glowTex, color: tint, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false })); halo.scale.set(CW * 1.4, CW * 1.4, 1); halo.position.set(0, CH * 0.46, 0.1); g.add(halo);
    const photo = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0, color: 0xffffff })); photo.position.set(0, CH * 0.47, 0.5); photo.visible = false; g.add(photo);
    niche.renderOrder = 1; halo.renderOrder = 2; photo.renderOrder = 3; frame.renderOrder = 4;
    const card = { p, i, group: g, niche, frame, halo, photo, hover: 0, tex: null, tilt: { x: 0, y: 0 } };
    const src = S.img(p, 0);
    if (src) loadTex(src).then((t) => {
      if (!t || !st.cards.includes(card)) return; card.tex = t;
      const asp = t.image.width / t.image.height; const maxW = CW * 1.06; const maxH = CH * 0.64; let w = maxW; let h = w / asp; if (h > maxH) { h = maxH; w = h * asp; }
      photo.scale.set(w, h, 1); photo.material.map = t; photo.material.needsUpdate = true; photo.visible = true;
    });
    return card;
  }

  // ---- mise en page de la caméra / du bijou selon la phase et le format d'écran
  const aspect = () => innerWidth / innerHeight;
  function overturePose() { const portrait = aspect() < 0.85; return portrait ? { jew: [0, 2.9, 0], sc: 0.52, cam: { pos: [0, 1.3, 10], look: [0, 1.5, 0], fov: 44 } } : { jew: [3.5, 1.5, 0], sc: 1.4, cam: { pos: [0, 1.0, 9.2], look: [0.7, 1.25, 0], fov: 36 } }; }
  function galleryPose() { const portrait = aspect() < 0.85; return { jew: [0, 3.6, -13], sc: 0.001, cam: { pos: [0, 1.5, portrait ? CAMZ - 1.0 : CAMZ], look: [0, portrait ? 1.6 : 1.72, -0.8], fov: portrait ? 50 : 36 } }; }
  const applyJewelPose = (p, dur) => Promise.all([
    world.tween(holder.position, { x: p.jew[0], y: p.jew[1], z: p.jew[2] }, dur), world.tween(holder.scale, { x: p.sc, y: p.sc, z: p.sc }, dur),
  ]);

  // ---- API
  async function enter(id) {
    const col = S.collection(id); st.id = id; st.style = styleOf(id); const style = st.style;
    let items = S.parCollection(id).filter((p) => p.actif !== false);
    items = [...items].sort((a, b) => (b.stock > 0) - (a.stock > 0) || (b.vedette ? 1 : 0) - (a.vedette ? 1 : 0) || (b.nouveau ? 1 : 0) - (a.nouveau ? 1 : 0) || (a.ordre ?? 0) - (b.ordre ?? 0));
    st.items = items; st.pos = st.target = 0; st.reveal = 0; st.phase = 'overture'; st.hoverIdx = -1;
    if (jewel) { holder.remove(jewel.group); jewel.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); jewel = null; }
    jewel = jewelFor(id, M); holder.add(jewel.group); jewel.group.rotation.set(0, 0, 0);
    wallMat.uniforms.uColor.value.set(style.bg[2]); wallFrame.material.emissive.set(style.bg[2]); ringMat.color.set(style.glow).lerp(new THREE.Color(0xf1d682), 0.5);
    emberLight.color.set(style.glow); glowSprite.material.color.set(style.bg[2]);
    disposeCards(); items.forEach((p, i) => { const c = makeCard(p, i); st.cards.push(c); cardsGroup.add(c.group); c.group.visible = false; });
    const p = overturePose(); holder.position.set(...p.jew); holder.scale.setScalar(p.sc);
    world.setRig({ ...p.cam, par: 1 });
    await world.mood({ a: style.bg[0], b: style.bg[1], c: style.bg[2], fog: style.fog, fogDensity: 0.016, light: style.glow, key: style.key, rim: style.rim, env: style.env, exposure: 1.05, bloom: style.bloom, envIntensity: 1 }, 0.01);
    return { col, items, style };
  }
  const show = () => { group.visible = true; st.live = true; };
  const hide = () => { group.visible = false; st.live = false; st.hoverIdx = -1; };
  async function toGallery(animate = true) {
    if (st.phase === 'gallery') return; st.phase = 'gallery'; const gp = galleryPose(); const dur = animate ? 1.5 : 0.01;
    const r = { v: st.reveal }; const jobs = [world.rigTo({ pos: gp.cam.pos, look: gp.cam.look, fov: gp.cam.fov, par: 0.8 }, dur), applyJewelPose(gp, dur), world.tween(r, { v: 1 }, animate ? 1.6 : 0.01, 'power3.out')];
    const upd = () => { st.reveal = r.v; }; const un = world.onFrame(upd); await Promise.all(jobs); un(); st.reveal = 1; onActive(st.items[Math.round(st.pos)], Math.round(st.pos), st.items.length);
  }
  async function toOverture(animate = true) {
    if (st.phase === 'overture') return; st.phase = 'overture'; const op = overturePose(); const dur = animate ? 1.3 : 0.01;
    const r = { v: st.reveal }; const un = world.onFrame(() => { st.reveal = r.v; });
    await Promise.all([world.rigTo({ pos: op.cam.pos, look: op.cam.look, fov: op.cam.fov, par: 1 }, dur), applyJewelPose(op, dur), world.tween(r, { v: 0 }, dur, 'power2.inOut')]); un(); st.reveal = 0;
  }
  const clampIdx = (i) => Math.max(0, Math.min(st.items.length - 1, i));
  function goTo(i) { if (st.phase !== 'gallery') return; const n = clampIdx(i); st.target = n; onActive(st.items[n], n, st.items.length); }
  const step = (d) => goTo(Math.round(st.target) + d);

  // ---- interactions (fenêtre) : molette, glisser, touches, clic
  let acc = 0; let lastStep = 0; let down = null; let moved = 0;
  const free = (e) => st.live && !e.target.closest?.('button, a, input, textarea, .spot, .at-tiroir, .rech');
  addEventListener('wheel', (e) => {
    if (!st.live || st.phase !== 'gallery' || document.body.classList.contains('couche')) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; acc += d; const now = performance.now();
    if (Math.abs(acc) > 40 && now - lastStep > 260) { step(acc > 0 ? 1 : -1); acc = 0; lastStep = now; } if (now - lastStep > 400) acc *= 0.5;
  }, { passive: true });
  addEventListener('pointerdown', (e) => { if (!free(e) || st.phase !== 'gallery' || e.button > 0) return; down = { x: e.clientX, t: st.target, id: e.pointerId, tm: performance.now() }; moved = 0; });
  addEventListener('pointermove', (e) => { if (!down) return; moved = Math.max(moved, Math.abs(e.clientX - down.x)); if (moved > 6) st.target = Math.max(-0.35, Math.min(st.items.length - 0.65, down.t - (e.clientX - down.x) / (innerWidth * 0.2))); });
  addEventListener('pointerup', (e) => {
    if (!down) return; const was = down; down = null;
    if (moved > 6) { const v = (e.clientX - was.x) / Math.max(120, performance.now() - was.tm); const n = clampIdx(Math.round(st.target - v * 1.2)); st.target = n; onActive(st.items[n], n, st.items.length); return; }
    // clic simple : on regarde ce qui est sous le curseur
    if (st.phase !== 'gallery') return; const hit = world.pick(st.cards.filter((c) => c.group.visible).map((c) => c.niche)); if (!hit) return;
    const idx = hit.object.userData.idx; if (idx === Math.round(st.pos)) onPick(st.items[idx]); else goTo(idx);
  });
  addEventListener('keydown', (e) => {
    if (!st.live || st.phase !== 'gallery' || document.body.classList.contains('couche') || e.target.closest?.('input, textarea')) return;
    if (e.key === 'ArrowRight') { step(1); e.preventDefault(); } else if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
  });
  // geste caché : un clic sur le bijou emblème fait jaillir une gerbe d'étincelles
  function pointerOnJewel() { if (!jewel) return false; return !!world.pick([jewel.group]); }
  addEventListener('click', (e) => { if (!free(e) || st.phase !== 'overture') return; if (pointerOnJewel()) burst(); });
  let onBurst = () => {};
  function burst() { st.burst = 1; world.flash(0.2, 0.08).then(() => world.flash(0, 0.7)); world.tween(holder.scale, { x: holder.scale.x * 1.12, y: holder.scale.y * 1.12, z: holder.scale.z * 1.12 }, 0.18, 'power2.out').then(() => world.tween(holder.scale, { x: overturePose().sc, y: overturePose().sc, z: overturePose().sc }, 0.9, 'elastic.out(1,.45)')); st.spinV += 7; onBurst(); }

  // ---- animation
  const tmpV = new THREE.Vector3();
  function update(dt, t) {
    if (!st.live) return;
    wallMat.uniforms.uTime.value = t;
    if (jewel) {
      jewel.update(t); st.spin += st.spinV * dt; st.spinV *= Math.exp(-dt * 1.6);
      jewel.group.rotation.y = Math.sin(t * 0.4) * 0.35 + st.spin;
      glowSprite.material.opacity = 0.42 + Math.sin(t * 1.3) * 0.08 + st.burst * 0.4; st.burst *= Math.exp(-dt * 2.2);
    }
    if (st.phase === 'gallery' || st.reveal > 0.001) {
      const k = 1 - Math.exp(-dt * 7.5); st.pos += (st.target - st.pos) * k;
      // survol
      let hv = -1; if (st.phase === 'gallery' && !down) { const h = world.pick(st.cards.filter((c) => c.group.visible).map((c) => c.niche)); hv = h ? h.object.userData.idx : -1; }
      if (hv !== st.hoverIdx) { st.hoverIdx = hv; onHover(hv >= 0 ? { idx: hv, active: hv === Math.round(st.pos), p: st.items[hv] } : null); }
      const rv = st.reveal;
      st.cards.forEach((c, i) => {
        const d = i - st.pos; const ad = Math.abs(d); const a = d * STEP; const vis = ad < 4.6 && rv > 0.002; c.group.visible = vis; if (!vis) return;
        const focus = Math.max(0, 1 - ad); const dim = 1 - 0.58 * Math.min(1, ad * 0.9); const stagger = Math.min(1, Math.max(0, rv * 1.5 - Math.min(ad, 4) * 0.12));
        c.hover += ((st.hoverIdx === i ? 1 : 0) - c.hover) * Math.min(1, dt * 9);
        const sc = (1 - 0.06 * Math.min(ad, 3)) * (1 + c.hover * 0.035) * (0.86 + 0.14 * stagger);
        c.group.position.set(Math.sin(a) * R, BASE_Y - (1 - stagger) * 2.6 + Math.sin(t * 0.7 + i) * 0.04 * focus, CAMZ - Math.cos(a) * R); c.group.rotation.y = -a; c.group.scale.setScalar(sc);
        c.niche.material.uniforms.uTime.value = t; c.niche.material.uniforms.uGlow.value = focus + c.hover * 0.5; c.niche.material.uniforms.uAlpha.value = stagger * (0.8 + 0.2 * dim);
        c.frame.material.emissiveIntensity = 0.06 + focus * 0.4 + c.hover * 0.25; c.frame.material.opacity = stagger * (0.6 + 0.4 * dim);
        c.halo.material.opacity = (focus * 0.4 + c.hover * 0.15) * stagger;
        c.photo.material.opacity = stagger * Math.min(1, dim + 0.1); const b = 1.12 * (0.4 + 0.6 * dim); c.photo.material.color.setRGB(b, b, b);
        const tx = world.pointer.sx; const ty = world.pointer.sy; c.tilt.y += (tx * 0.34 * focus - c.tilt.y) * 0.12; c.tilt.x += (-ty * 0.16 * focus - c.tilt.x) * 0.12; c.photo.rotation.set(c.tilt.x, c.tilt.y, 0);
        c.photo.position.y = CH * 0.47 + Math.sin(t * 1.1 + i * 1.7) * 0.05 * focus; c.photo.position.x = tx * 0.12 * focus;
      });
    }
  }
  world.onFrame(update);
  addEventListener('resize', () => { if (!st.live) return; const p = st.phase === 'gallery' ? galleryPose() : overturePose(); world.setRig({ ...p.cam }); holder.position.set(...p.jew); holder.scale.setScalar(p.sc); });

  return {
    group, state: st, enter, show, hide, toGallery, toOverture, goTo, next: () => step(1), prev: () => step(-1), burst, setOnBurst(fn) { onBurst = fn; },
    get phase() { return st.phase; }, get index() { return clampIdx(Math.round(st.target)); }, get items() { return st.items; }, get id() { return st.id; },
    overturePose, galleryPose, holder,
  };
}
