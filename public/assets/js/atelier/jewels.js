// Les cinq bijoux emblèmes : une forme 3D procédurale par collection (perle, étoile de zircon, créole pavée, corne sculptée, éventail plissé).
// Ce sont des emblèmes artistiques (monde thématique), pas la reproduction exacte d'une pièce : les vraies pièces sont les photos de la galerie.
import * as THREE from 'three';
const { Group, Mesh, Vector2, Vector3 } = THREE;

export function makeMats({ high = true } = {}) {
  const phys = (o) => new THREE.MeshPhysicalMaterial(o);
  const crystalLite = new THREE.MeshStandardMaterial({ color: 0xdbe6ff, metalness: 0.85, roughness: 0.07, flatShading: true, envMapIntensity: 3.4 });
  return {
    gold: phys({ color: 0xe8c36a, metalness: 1, roughness: 0.2, clearcoat: 0.35, clearcoatRoughness: 0.2, envMapIntensity: 1.7 }),
    roseGold: phys({ color: 0xe7a898, metalness: 1, roughness: 0.22, clearcoat: 0.3, envMapIntensity: 1.6 }),
    silver: phys({ color: 0xe9ebf2, metalness: 1, roughness: 0.14, envMapIntensity: 1.8 }),
    bronze: new THREE.MeshStandardMaterial({ color: 0xb4732b, metalness: 1, roughness: 0.34, envMapIntensity: 1.5 }),
    black: new THREE.MeshStandardMaterial({ color: 0x0b0608, metalness: 0.5, roughness: 0.32, envMapIntensity: 0.8, side: THREE.DoubleSide }),
    goldD: phys({ color: 0xe8c36a, metalness: 1, roughness: 0.24, envMapIntensity: 1.6, side: THREE.DoubleSide }),
    pearl: phys({ color: 0xf5eee4, roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 1, sheenColor: new THREE.Color(0xffd6e0), sheenRoughness: 0.3, iridescence: 0.5, iridescenceIOR: 1.35, envMapIntensity: 1.3 }),
    crystal: high ? phys({ color: 0xffffff, metalness: 0, roughness: 0.02, transmission: 1, thickness: 0.9, ior: 2.1, dispersion: 1.4, attenuationColor: new THREE.Color(0xcfe0ff), attenuationDistance: 3, envMapIntensity: 3, specularIntensity: 1 }) : crystalLite,
    crystalLite,
    ember: new THREE.MeshBasicMaterial({ color: 0xff7a4a }),
  };
}

function taperedTube(curve, segs = 220, radial = 22, r0 = 0.26, r1 = 0.012, pow = 0.85) {
  const frames = curve.computeFrenetFrames(segs, false); const pos = []; const idx = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs; const p = curve.getPointAt(u); const N = frames.normals[i]; const B = frames.binormals[i]; const r = r1 + (r0 - r1) * Math.pow(1 - u, pow);
    for (let j = 0; j <= radial; j++) { const a = (j / radial) * Math.PI * 2; const c = Math.cos(a); const s = Math.sin(a); pos.push(p.x + (N.x * c + B.x * s) * r, p.y + (N.y * c + B.y * s) * r, p.z + (N.z * c + B.z * s) * r); }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) { const a = i * (radial + 1) + j; const b = a + radial + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/** I · Les Essentielles — deux puces de perle sur coupelle dorée, perles en orbite */
function perles(M) {
  const g = new Group(); const studs = new Group(); g.add(studs);
  for (const s of [-1, 1]) {
    const e = new Group();
    const pearl = new Mesh(new THREE.SphereGeometry(0.52, 56, 40), M.pearl); pearl.position.y = 0.16; e.add(pearl);
    const cup = new Mesh(new THREE.LatheGeometry([[0.0, -0.6], [0.2, -0.56], [0.36, -0.4], [0.47, -0.16], [0.42, 0.04], [0.34, 0.1]].map(([x, y]) => new Vector2(x, y)), 48), M.gold); e.add(cup);
    const post = new Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 14), M.gold); post.rotation.x = Math.PI / 2; post.position.z = -0.62; e.add(post);
    e.position.x = s * 1.05; e.rotation.y = -s * 0.55; studs.add(e);
  }
  const orbit = new THREE.InstancedMesh(new THREE.SphereGeometry(0.085, 24, 16), M.pearl, 22); const m4 = new THREE.Matrix4(); const seeds = Array.from({ length: 22 }, (_, i) => ({ a: (i / 22) * Math.PI * 2, r: 1.7 + (i % 5) * 0.16, y: ((i * 37) % 11) / 11 - 0.5, sp: 0.18 + (i % 4) * 0.05, s: 0.7 + ((i * 13) % 7) / 10 })); g.add(orbit);
  return { group: g, update(t) { studs.rotation.y = Math.sin(t * 0.4) * 0.35; studs.position.y = Math.sin(t * 0.8) * 0.06; seeds.forEach((o, i) => { const a = o.a + t * o.sp; m4.makeScale(o.s, o.s, o.s); m4.setPosition(Math.cos(a) * o.r, o.y * 1.6 + Math.sin(t * 0.7 + i) * 0.08, Math.sin(a) * o.r * 0.7); orbit.setMatrixAt(i, m4); }); orbit.instanceMatrix.needsUpdate = true; } };
}

/** II · Les Éclatantes — étoiles de zircon suspendues à de petites créoles d'argent (cristal à dispersion) */
function etoiles(M) {
  const g = new Group(); const n = 8; const shape = new THREE.Shape();
  for (let i = 0; i < n * 2; i++) { const a = (i * Math.PI) / n - Math.PI / 2; const rad = i % 2 === 0 ? 1 : 0.34; const x = Math.cos(a) * rad; const y = Math.sin(a) * rad; i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y); }
  shape.closePath();
  let geo = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.17, bevelSize: 0.11, bevelSegments: 2 }); geo.center(); geo = geo.toNonIndexed(); geo.computeVertexNormals();
  const items = [];
  for (const s of [-1, 1]) {
    const e = new Group(); const star = new Mesh(geo, M.crystal); star.scale.setScalar(0.78); star.position.y = -0.82; e.add(star);
    const hoop = new Mesh(new THREE.TorusGeometry(0.34, 0.045, 16, 64), M.silver); hoop.position.y = 0.42; e.add(hoop);
    const link = new Mesh(new THREE.TorusGeometry(0.15, 0.035, 12, 40), M.silver); link.position.y = -0.02; link.rotation.y = Math.PI / 2; e.add(link);
    const stones = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.055, 0), M.crystalLite, 9); const m4 = new THREE.Matrix4();
    for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI * 2; const r = i === 8 ? 0 : 0.16; m4.makeTranslation(Math.cos(a) * r, -0.82 + Math.sin(a) * r, 0.34); stones.setMatrixAt(i, m4); } e.add(stones);
    e.position.x = s * 1.15; items.push(e); g.add(e);
  }
  const spark = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.05, 0), M.crystalLite, 26); const m4 = new THREE.Matrix4(); const rs = Array.from({ length: 26 }, (_, i) => ({ a: i * 2.399, r: 1.5 + (i % 6) * 0.22, y: ((i * 53) % 17) / 17 * 3 - 1.6, s: 0.6 + (i % 5) * 0.25 })); g.add(spark);
  return { group: g, update(t) { items.forEach((e, i) => { e.rotation.y = t * (0.55 + i * 0.12); e.rotation.z = Math.sin(t * 0.9 + i) * 0.06; }); rs.forEach((o, i) => { const a = o.a + t * 0.12; const sc = o.s * (0.6 + 0.4 * Math.sin(t * 2 + i * 3)); m4.makeRotationFromEuler(new THREE.Euler(t + i, t * 0.6, 0)); m4.scale(new Vector3(sc, sc, sc)); m4.setPosition(Math.cos(a) * o.r, o.y, Math.sin(a) * o.r * 0.6); spark.setMatrixAt(i, m4); }); spark.instanceMatrix.needsUpdate = true; } };
}

/** III · Les Précieuses — créole d'or pavée de zircons, anneau rose accroché */
function creoles(M) {
  const g = new Group(); const items = [];
  for (const s of [-1, 1]) {
    const e = new Group();
    const ring = new Mesh(new THREE.TorusGeometry(0.98, 0.095, 30, 180, Math.PI * 1.86), M.gold); ring.rotation.z = Math.PI / 2 + 0.2; e.add(ring);
    const pave = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.052, 0), M.crystalLite, 40); const m4 = new THREE.Matrix4();
    for (let i = 0; i < 40; i++) { const a = Math.PI * 0.12 + (i / 39) * Math.PI * 1.62; m4.makeTranslation(Math.cos(a) * 0.98, Math.sin(a) * 0.98, 0.095); pave.setMatrixAt(i, m4); } pave.rotation.z = 0; e.add(pave);
    const small = new Mesh(new THREE.TorusGeometry(0.46, 0.07, 22, 120), M.roseGold); small.position.set(0, -0.92, 0); small.rotation.y = Math.PI / 2; e.add(small);
    e.position.x = s * 1.25; e.rotation.y = -s * 0.3; items.push(e); g.add(e);
  }
  return { group: g, update(t) { items.forEach((e, i) => { e.rotation.y = (i ? 1 : -1) * 0.3 + Math.sin(t * 0.6 + i * 2) * 0.5; e.position.y = Math.sin(t * 0.9 + i) * 0.07; }); } };
}

/** IV · Les Audacieuses — corne sculptée en spirale, métal brossé */
function cornes(M) {
  const g = new Group(); const items = [];
  const pts = []; for (let i = 0; i <= 64; i++) { const t = i / 64; const a = t * 1.45 * Math.PI * 2 + 0.5; const r = 1.08 * (1 - 0.8 * t) + 0.1; pts.push(new Vector3(Math.cos(a) * r, Math.sin(a) * r, (t - 0.5) * 0.45)); }
  const geo = taperedTube(new THREE.CatmullRomCurve3(pts), 240, 24, 0.27, 0.012, 0.8);
  for (const s of [-1, 1]) { const e = new Group(); const h = new Mesh(geo, M.bronze); e.add(h); const cap = new Mesh(new THREE.SphereGeometry(0.275, 24, 18), M.bronze); cap.position.copy(pts[0]); e.add(cap); e.position.x = s * 1.2; e.scale.x = s; items.push(e); g.add(e); }
  const embers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 8, 6), M.ember, 34); const m4 = new THREE.Matrix4(); const rs = Array.from({ length: 34 }, (_, i) => ({ x: ((i * 29) % 19) / 19 * 3.4 - 1.7, z: ((i * 17) % 13) / 13 * 2 - 1, p: (i * 0.37) % 1, s: 0.6 + (i % 4) * 0.3 })); g.add(embers);
  return { group: g, update(t) { items.forEach((e, i) => { e.rotation.y = (i ? 1 : -1) * 0.5 + Math.sin(t * 0.5 + i) * 0.5; e.rotation.z = Math.sin(t * 0.4 + i * 2) * 0.12; }); rs.forEach((o, i) => { const u = (o.p + t * 0.12 * o.s) % 1; m4.makeScale(1 - u, 1 - u, 1 - u); m4.setPosition(o.x + Math.sin(t + i) * 0.12, -1.3 + u * 3.2, o.z); embers.setMatrixAt(i, m4); }); embers.instanceMatrix.needsUpdate = true; } };
}

/** V · Les Nomades — éventail plissé or et noir */
function eventails(M) {
  const g = new Group(); const items = [];
  const N = 16; const spread = 2.2; const R = 1.5; const r0 = 0.14; const fold = 0.16; const even = []; const odd = [];
  const P = (k, r) => { const th = -spread / 2 + (k / N) * spread; const f = (k % 2 ? 1 : -1) * fold * (r / R); return new Vector3(Math.sin(th) * r, Math.cos(th) * r - r0 - 0.9, f); };
  for (let k = 0; k < N; k++) { const a = P(k, r0); const b = P(k, R); const c = P(k + 1, R); const d = P(k + 1, r0); (k % 2 ? odd : even).push(a, b, c, a, c, d); }
  const pos = []; for (const v of [...even, ...odd]) pos.push(v.x, v.y, v.z);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.addGroup(0, even.length, 0); geo.addGroup(even.length, odd.length, 1); geo.computeVertexNormals();
  for (const s of [-1, 1]) {
    const e = new Group(); const fan = new Mesh(geo, [M.goldD, M.black]); e.add(fan);
    const rimPts = []; for (let i = 0; i <= 40; i++) { const th = -spread / 2 + (i / 40) * spread; rimPts.push(new Vector3(Math.sin(th) * R, Math.cos(th) * R - r0 - 0.9, 0)); }
    const rim = new Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts), 80, 0.035, 10, false), M.gold); e.add(rim);
    const hinge = new Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.34, 20), M.gold); hinge.rotation.x = Math.PI / 2; hinge.position.set(0, -r0 - 0.9, 0); e.add(hinge);
    e.position.x = s * 1.25; e.position.y = 0.55; e.rotation.z = s * 0.28; items.push(e); g.add(e);
  }
  return { group: g, update(t) { items.forEach((e, i) => { e.rotation.y = (i ? 1 : -1) * 0.45 + Math.sin(t * 0.55 + i * 1.7) * 0.6; }); } };
}

export const JEWELS = { essentielles: perles, eclatantes: etoiles, precieuses: creoles, audacieuses: cornes, nomades: eventails };
export const jewelFor = (id, M) => (JEWELS[id] || perles)(M);
