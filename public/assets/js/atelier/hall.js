// Le hall des alcôves : une rotonde de cinq arches dorées. Chaque arche est un portail vers un monde (alcôve) ; un bijou miniature y flotte.
import * as THREE from 'three';
import { jewelFor } from './jewels.js';
import { horizonFade } from './fx.js';

/** Identité de chaque alcôve : couleur, reflets, ciel, lumières */
export const STYLE = {
  essentielles: { c: '#f3dcc0', glow: '#ffe7c8', env: 'perle', bg: ['#3a1620', '#0e0508', '#c27a86'], key: '#fff0dc', rim: '#ffcfbf', fog: '#140709', bloom: 0.26, poeme: 'Celles de tous les jours : une perle, un éclat, et la journée commence.' },
  eclatantes: { c: '#bcd8ff', glow: '#cfe3ff', env: 'glace', bg: ['#1a2760', '#060812', '#5a82e6'], key: '#eaf2ff', rim: '#b79bff', fog: '#070a16', bloom: 0.4, poeme: 'Le zircon capte chaque reflet. Pour les soirs où l’on veut briller.' },
  precieuses: { c: '#ffd27a', glow: '#ffe0a0', env: 'or', bg: ['#4a2a0a', '#0e0704', '#e09a30'], key: '#fff0c8', rim: '#ffb48a', fog: '#120a05', bloom: 0.34, poeme: 'Argent, plaqué or : des bijoux au toucher noble, faits pour durer et pour s’offrir.' },
  audacieuses: { c: '#ff5a4e', glow: '#ff8a6a', env: 'braise', bg: ['#5a0b18', '#0f0306', '#e02a3c'], key: '#ffd9b8', rim: '#ff2a4a', fog: '#12040a', bloom: 0.36, poeme: 'Des volumes sculptés, des dorures franches : pour celles qui osent se faire remarquer.' },
  nomades: { c: '#e59a52', glow: '#ffb878', env: 'ocre', bg: ['#4a260c', '#0e0704', '#d27a30'], key: '#ffe8c0', rim: '#ffb070', fog: '#120904', bloom: 0.3, poeme: 'Des pièces d’inspiration africaine : des ajours, des plis, une histoire qui voyage.' },
};
export const styleOf = (id) => STYLE[id] || STYLE.essentielles;

export function archShape(w, h) { const s = new THREE.Shape(); const hw = w / 2; const hs = h - hw; s.moveTo(-hw, 0); s.lineTo(hw, 0); s.lineTo(hw, hs); s.absarc(0, hs, hw, 0, Math.PI, false); s.lineTo(-hw, 0); return s; }
export function archPath(w, h) { const p = new THREE.Path(); const hw = w / 2; const hs = h - hw; p.moveTo(-hw, 0.0); p.lineTo(-hw, hs); p.absarc(0, hs, hw, Math.PI, 0, true); p.lineTo(hw, 0.0); p.lineTo(-hw, 0.0); return p; }

const PORTAL_V = /* glsl */`uniform vec2 uSize; varying vec2 vUv; void main() { vUv = vec2(position.x / uSize.x + 0.5, position.y / uSize.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const PORTAL_F = /* glsl */`
  uniform vec3 uColor; uniform float uTime, uGlow; varying vec2 vUv;
  float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec2 p = vUv - vec2(0.5, 0.46); float r = length(p * vec2(1.0, 0.82));
    float halo = smoothstep(0.78, 0.0, r);
    vec3 col = uColor * (halo * halo * uGlow * 0.95 + 0.04);
    vec2 g = vUv * vec2(13.0, 24.0); vec2 id = floor(g); vec2 f = fract(g) - 0.5;
    float rn = h(id); float tw = max(0.0, sin(uTime * (0.6 + rn * 2.0) + rn * 40.0));
    col += uColor * smoothstep(0.13, 0.0, length(f)) * step(0.9, rn) * tw * 1.4;
    col *= 0.15 + smoothstep(1.2, 0.15, length(vUv - 0.5) * 1.6);
    gl_FragColor = vec4(col, 1.0);
  }`;

export function createHall(world, collections, M) {
  const group = new THREE.Group(); const R = 10.5; const W = 3.5; const H = 5.7; const iW = 2.9; const iH = 5.1; const arches = [];
  // sol sombre et brillant, anneaux d'or
  const floor = new THREE.Mesh(new THREE.CircleGeometry(70, 96), new THREE.MeshStandardMaterial({ color: 0x0a0408, roughness: 0.92, metalness: 0.1, envMapIntensity: 0.08 })); floor.rotation.x = -Math.PI / 2; group.add(floor); group.add(horizonFade(70, 0.22));
  const gold = new THREE.MeshBasicMaterial({ color: 0xf1d682, transparent: true, opacity: 0.5 });
  for (const [r0, w] of [[R, 0.07], [3, 0.05], [R * 0.62, 0.03]]) { const ring = new THREE.Mesh(new THREE.RingGeometry(r0 - w, r0 + w, 160), gold); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.012; group.add(ring); }
  const frameGeo = (() => { const o = archShape(W, H); o.holes.push(archPath(iW, iH)); return new THREE.ExtrudeGeometry(o, { depth: 0.42, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: 2, curveSegments: 40 }); })();
  const portalGeo = new THREE.ShapeGeometry(archShape(iW + 0.02, iH + 0.02), 40);
  collections.forEach((col, i) => {
    const th = (i / collections.length) * Math.PI * 2; const st = styleOf(col.id);
    const a = new THREE.Group(); a.position.set(Math.sin(th) * R, 0, -Math.cos(th) * R); a.rotation.y = -th;
    const frame = new THREE.Mesh(frameGeo, M.gold.clone()); frame.material.color.set(0xdca83e); frame.material.emissive = new THREE.Color(st.glow); frame.material.emissiveIntensity = 0.05; frame.position.z = -0.1; a.add(frame);
    const portal = new THREE.Mesh(portalGeo, new THREE.ShaderMaterial({ vertexShader: PORTAL_V, fragmentShader: PORTAL_F, uniforms: { uColor: { value: new THREE.Color(st.glow) }, uTime: { value: 0 }, uGlow: { value: 0.55 }, uSize: { value: new THREE.Vector2(iW, iH) } } })); portal.position.z = -0.32; a.add(portal);
    const jw = jewelFor(col.id, M); jw.group.scale.setScalar(0.52); jw.group.position.set(0, 2.55, 0.2); a.add(jw.group);
    const light = new THREE.PointLight(st.glow, 4.5, 9, 2); light.position.set(0, 2.7, 2.4); a.add(light);
    // petit socle de marches devant le portail
    for (let k = 0; k < 2; k++) { const step = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5 + k * 0.5, 0.1, 0.55 + k * 0.1), new THREE.MeshStandardMaterial({ color: 0x120609, roughness: 0.35, metalness: 0.7 })); step.position.set(0, 0.05 + (1 - k) * 0.1, 0.5 + k * 0.45); a.add(step); }
    frame.userData.idx = i; portal.userData.idx = i; arches.push({ id: col.id, th, group: a, frame, portal, jewel: jw, light, hover: 0, target: 0, style: st, base: light.intensity }); group.add(a);
  });
  let hov = -1;
  return {
    group, arches, R, count: collections.length,
    /** pose de la caméra pour regarder l'arche d'angle `yaw` (continu : la caméra tourne autour du hall) */
    pose(yaw, y = 1.9) { const dx = Math.sin(yaw); const dz = -Math.cos(yaw); return { pos: [-dx * 3.4, y, -dz * 3.4], look: [dx * R, 2.55, dz * R] }; },
    setHover(i) { if (i === hov) return; hov = i; arches.forEach((a, k) => { a.target = k === i ? 1 : 0; }); },
    get hover() { return hov; },
    update(dt, t) {
      const k = 1 - Math.exp(-dt * 6);
      arches.forEach((a) => {
        a.hover += (a.target - a.hover) * k; a.portal.material.uniforms.uTime.value = t; a.portal.material.uniforms.uGlow.value = 0.3 + a.hover * 0.4;
        a.frame.material.emissiveIntensity = 0.04 + a.hover * 0.22; a.light.intensity = a.base * (1 + a.hover * 0.9);
        a.jewel.update(t * (1 + a.hover * 1.5)); a.jewel.group.position.y = 2.55 + Math.sin(t * 0.8 + a.th) * 0.08; a.jewel.group.scale.setScalar(0.52 * (1 + a.hover * 0.14));
      });
    },
  };
}
