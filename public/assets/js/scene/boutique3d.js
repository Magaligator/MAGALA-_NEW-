// MAGALAÏ — la boutique en 3D : on s'y promène en faisant défiler, chaque pièce se présente de face dans une niche en arche.
// Rendu à la demande (aucune animation ambiante) : le moteur ne dessine que lorsque la visiteuse bouge, survole ou charge une image.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';

// ------------------------------------------------------------------ constantes du lieu (en mètres)
const HALL_W = 6.6, HALF = HALL_W / 2, SPRING = 3.2, VAULT_H = 1.7, EYE = 1.6;
const NICHE = { w: 1.3, y0: 0.85, straight: 1.3, depth: 0.45, slab: 1.8 };   // largeur, bas, hauteur droite, profondeur, largeur de la dalle
const SPACING = 1.8, R_FOCUS = 0.9;                                            // écart entre pièces, rayon d'attraction du regard
const PIECE_H = 0.95, PIECE_MAXW = 1.06, PIECE_Y = 1.78;
const COLORS = { bordeaux: '#6E1423', bordeauxDeep: '#3D0A13', or: '#F1D682', orDeep: '#B8923A', ivoire: '#F8F2E8' };
const WALL_TINTS = { essentielles: '#F6F0E6', eclatantes: '#F7EBE6', precieuses: '#F4ECDB', nomades: '#F2E3D3', audacieuses: '#F3E0D6' };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smoother = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
const lerp = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ textures procédurales
function canvasTex(w, h, draw, { repeat = false, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

const plasterTex = (base) => canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5200; i++) { g.fillStyle = `rgba(${rnd() > .5 ? '255,255,255' : '120,90,60'},${rnd() * 0.05})`; const r = rnd() * 2.2 + .4; g.beginPath(); g.arc(rnd() * w, rnd() * h, r, 0, 6.3); g.fill(); }
  for (let i = 0; i < 26; i++) { const x = rnd() * w, y = rnd() * h, rr = 40 + rnd() * 110; const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, `rgba(120,90,60,${rnd() * .035})`); gr.addColorStop(1, 'rgba(120,90,60,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
}, { repeat: true });

const travertineTex = () => canvasTex(1024, 1024, (g, w, h) => {
  g.fillStyle = '#EFE6D6'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 160; i++) { const y = rnd() * h; g.strokeStyle = `rgba(${150 + rnd() * 40},${125 + rnd() * 30},${95 + rnd() * 25},${.03 + rnd() * .09})`; g.lineWidth = .6 + rnd() * 3; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 64) g.lineTo(x, y + (rnd() - .5) * 7); g.stroke(); }
  for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(110,85,60,${rnd() * .08})`; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, rnd() * 5 + 1, rnd() * 1.6 + .4, 0, 0, 6.3); g.fill(); }
  g.strokeStyle = 'rgba(120,95,65,.16)'; g.lineWidth = 2; for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(0, (i * h) / 2); g.lineTo(w, (i * h) / 2); g.stroke(); g.beginPath(); g.moveTo((i * w) / 2, 0); g.lineTo((i * w) / 2, h); g.stroke(); }
}, { repeat: true });

const runnerTex = () => canvasTex(256, 512, (g, w, h) => {
  g.fillStyle = COLORS.bordeaux; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${rnd() > .5 ? '255,200,200' : '20,0,5'},${rnd() * .07})`; g.fillRect(rnd() * w, rnd() * h, 1.2, 2.2); }
  const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(0,0,0,.35)'); gr.addColorStop(.12, 'rgba(0,0,0,0)'); gr.addColorStop(.88, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = COLORS.or; g.fillRect(w * .055, 0, 2.5, h); g.fillRect(w * .945 - 2.5, 0, 2.5, h); g.globalAlpha = .6; g.fillRect(w * .085, 0, 1, h); g.fillRect(w * .915, 0, 1, h);
}, { repeat: true });

const nicheBackTex = (tint) => canvasTex(256, 384, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h * .52, 6, w / 2, h * .52, h * .72); gr.addColorStop(0, '#EFE0C8'); gr.addColorStop(.5, '#DCC6A4'); gr.addColorStop(1, '#A98A62'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const v = g.createLinearGradient(0, 0, 0, h); v.addColorStop(0, 'rgba(90,60,30,.22)'); v.addColorStop(.3, 'rgba(90,60,30,0)'); v.addColorStop(.85, 'rgba(90,60,30,0)'); v.addColorStop(1, 'rgba(90,60,30,.25)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
});
const glowTex = (inner = 'rgba(255,244,214,.95)', outer = 'rgba(255,244,214,0)') => canvasTex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, inner); gr.addColorStop(1, outer); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
const shadowTex = () => glowTex('rgba(60,25,15,.34)', 'rgba(60,25,15,0)');

/** Dessine un tracé SVG (prénom Brown Sugar) en or / bordeaux sur un canvas */
function drawPath(g, d, vbW, vbH, x, y, w, h, fill) {
  g.save(); g.translate(x, y); g.scale(w / vbW, h / vbH); g.fillStyle = fill; g.fill(new Path2D(d)); g.restore();
}
const goldGrad = (g, x0, y0, x1, y1) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, '#F8E8AE'); gr.addColorStop(.45, '#E2BE62'); gr.addColorStop(.7, '#F5DC8C'); gr.addColorStop(1, '#C9A044'); return gr; };

function signTex(name, { w = 1400, h = 360, logo = false, sub = '' } = {}) {
  return canvasTex(w, h, (g) => {
    g.clearRect(0, 0, w, h);
    if (!name?.d) return;
    const maxW = w * .86, maxH = h * (sub ? .56 : .74);
    let sc = Math.min(maxW / name.w, maxH / name.h); const tw = name.w * sc, th = name.h * sc;
    const x = (w - tw) / 2, y = (sub ? h * .12 : (h - th) / 2);
    g.shadowColor = 'rgba(60,20,10,.35)'; g.shadowBlur = 8; g.shadowOffsetY = 3;
    drawPath(g, name.d, name.w, name.h, x, y, tw, th, goldGrad(g, x, y, x + tw, y + th));
    g.shadowColor = 'transparent';
    if (sub) { g.font = `600 ${Math.round(h * .085)}px "Josefin Slab", serif`; g.letterSpacing = `${Math.round(h * .03)}px`; g.fillStyle = goldGrad(g, 0, 0, w, 0); g.textAlign = 'center'; g.fillText(sub.toUpperCase(), w / 2, h * .9); }
  });
}
function plaqueTex(p, price) {
  const w = 512, h = 160;
  return canvasTex(w, h, (g) => {
    const rr = (x, y, ww, hh, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + ww, y, x + ww, y + hh, r); g.arcTo(x + ww, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + ww, y, r); g.closePath(); };
    g.fillStyle = '#FBF6EC'; rr(4, 4, w - 8, h - 8, 10); g.fill(); g.strokeStyle = COLORS.orDeep; g.lineWidth = 2; rr(10, 10, w - 20, h - 20, 6); g.stroke();
    const n = p.nomSvg;
    if (n?.d && !(n.missing && n.missing.length)) { const th = 62, tw = (n.w / n.h) * th; const k = Math.min(1, (w - 70) / tw); drawPath(g, n.d, n.w, n.h, (w - tw * k) / 2, 22, tw * k, th * k, COLORS.bordeaux); }
    else { g.fillStyle = COLORS.bordeaux; g.font = '400 54px Italiana, serif'; g.textAlign = 'center'; g.fillText(p.nom.toUpperCase(), w / 2, 78); }
    g.fillStyle = '#6E6163'; g.font = '600 26px "Josefin Slab", serif'; g.textAlign = 'center'; g.letterSpacing = '4px'; g.fillText(price, w / 2, 134);
  });
}

// ------------------------------------------------------------------ géométries
function archPath(path, cx, y0, halfW, straight, dir = 1) {
  path.moveTo(cx - halfW, y0); path.lineTo(cx - halfW, y0 + straight); path.absarc(cx, y0 + straight, halfW, Math.PI, 0, true); path.lineTo(cx + halfW, y0);
  path.lineTo(cx - halfW, y0);
}
function slabWithArch(W, H, hole, depth) {
  const s = new THREE.Shape(); s.moveTo(-W / 2, 0); s.lineTo(W / 2, 0); s.lineTo(W / 2, H); s.lineTo(-W / 2, H); s.lineTo(-W / 2, 0);
  const h = new THREE.Path(); archPath(h, 0, hole.y0, hole.w / 2, hole.straight); s.holes.push(h);
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 28 });
}
function archShapeGeo(halfW, y0, straight) {
  const s = new THREE.Shape(); archPath(s, 0, y0, halfW, straight);
  const g = new THREE.ShapeGeometry(s, 28); const uv = g.attributes.uv, pos = g.attributes.position;
  const top = y0 + straight + halfW;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + halfW) / (2 * halfW), (pos.getY(i) - y0) / (top - y0));
  return g;
}
function archTube(halfW, y0, straight, r, off = 0) {
  const pts = [];
  pts.push(new THREE.Vector3(-halfW - off, y0, 0), new THREE.Vector3(-halfW - off, y0 + straight, 0));
  for (let i = 1; i < 36; i++) { const a = Math.PI - (i / 36) * Math.PI; pts.push(new THREE.Vector3(Math.cos(a) * (halfW + off), y0 + straight + Math.sin(a) * (halfW + off), 0)); }
  pts.push(new THREE.Vector3(halfW + off, y0 + straight, 0), new THREE.Vector3(halfW + off, y0, 0));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 90, r, 6, false);
}
function vaultGeo(z0, z1, segs = 40) {
  const pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI; const x = Math.cos(a) * HALF, y = SPRING + Math.sin(a) * VAULT_H;
    const nx = -Math.cos(a) / HALF, ny = -Math.sin(a) / VAULT_H; const nl = Math.hypot(nx, ny);
    for (const z of [z0, z1]) { pos.push(x, y, z); nor.push(nx / nl, ny / nl, 0); uv.push(i / segs * 2, z * 0.25); }
  }
  for (let i = 0; i < segs; i++) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
function curtainGeo(w, h, fold = 0.11, pinch = 0.55) {
  const g = new THREE.PlaneGeometry(w, h, 60, 28); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i); const ty = (y + h / 2) / h;     // 0 bas → 1 haut
    const gather = 1 - pinch * Math.exp(-Math.pow((ty - 0.36) / 0.13, 2)); // retenue à 36 % de la hauteur
    p.setX(i, x * gather);
    p.setZ(i, Math.sin((x / w) * Math.PI * 9 + ty * 1.2) * fold * (0.55 + 0.45 * (1 - ty)) + Math.cos((x / w) * Math.PI * 4.3) * fold * .35);
  }
  g.computeVertexNormals(); return g;
}

// ------------------------------------------------------------------ la boutique
export function createBoutique(host, data, opts = {}) {
  const { collections, products, brand, assets, reduced = false } = data;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#FBF6EE');
  scene.fog = new THREE.Fog('#FBF6EE', 9, 40);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.maxPixelRatio || 1.75));
  host.appendChild(renderer.domElement); renderer.domElement.setAttribute('aria-hidden', 'true');
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.45;

  const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 80);
  const camLight = new THREE.PointLight('#FFE6BF', 7, 9, 1.6); camera.add(camLight); scene.add(camera);
  scene.add(new THREE.HemisphereLight('#FFF6E8', '#E9D8C0', 1.55));
  const sun = new THREE.DirectionalLight('#FFF0DA', 1.1); sun.position.set(2, 6, 4); scene.add(sun);

  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const loader = new THREE.TextureLoader();
  let needsRender = true, rafId = 0, disposed = false;
  const request = () => { needsRender = true; if (!rafId && !disposed) rafId = requestAnimationFrame(frame); };

  // ---------- plan : stops (pièces), portails, longueur
  const cols = collections.map((c) => ({ ...c, items: products.filter((p) => p.collection === c.id) }));
  for (const c of cols) c.items.sort((a, b) => (b.vedette - a.vedette) || (b.nouveau - a.nouveau));
  const stops = []; const portals = [];
  let s = 4.2;
  portals.push({ s: 3.4, kind: 'entree' });
  cols.forEach((c, ci) => {
    s += 1.2; portals.push({ s, kind: 'collection', col: c, ci });
    s += 3.6; c.startStop = stops.length;
    c.items.forEach((p, j) => { stops.push({ type: 'piece', p, s, side: stops.length % 2 === 0 ? -1 : 1, ci, col: c }); s += SPACING; });
    c.endStop = stops.length - 1; s += 1.4;
  });
  s += 1.0; portals.push({ s, kind: 'salon' }); s += 3.8;
  stops.push({ type: 'salon', s, side: 0, ci: cols.length });
  const LENGTH = s + 3.2;

  // ---------- matériaux
  const matWall = (hex) => { const t = plasterTex(hex); t.repeat.set(0.5, 0.5); t.anisotropy = aniso; return new THREE.MeshStandardMaterial({ map: t, roughness: .95, metalness: 0 }); };
  const wallMats = Object.fromEntries(Object.entries(WALL_TINTS).map(([k, v]) => [k, matWall(v)]));
  const gold = new THREE.MeshStandardMaterial({ color: '#E7C765', metalness: 1, roughness: .28, envMapIntensity: 1.6 });
  const plasterWhite = new THREE.MeshStandardMaterial({ color: '#F7F1E7', roughness: .9 });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: '#FBF7EF', roughness: 1, side: THREE.DoubleSide });
  const velvetMat = (map) => new THREE.MeshPhysicalMaterial({ color: '#ffffff', map, roughness: .9, metalness: 0, sheen: .7, sheenColor: new THREE.Color('#E39AA8'), sheenRoughness: .55, side: THREE.DoubleSide });
  const wallFor = (ci) => wallMats[cols[Math.min(ci, cols.length - 1)]?.id] || wallMats.essentielles;
  const wallAt = (sx) => { let ci = 0; for (const p of portals) if (p.kind === 'collection' && sx >= p.s - 0.2) ci = p.ci; return wallFor(ci); };

  // ---------- sol, tapis de velours, voûte
  const floorT = travertineTex(); floorT.repeat.set(HALL_W / 2.4, (LENGTH + 12) / 2.4); floorT.anisotropy = aniso;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALL_W + 1.2, LENGTH + 14), new THREE.MeshStandardMaterial({ map: floorT, roughness: .42, metalness: 0, envMapIntensity: .8 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -(LENGTH / 2) + 4); scene.add(floor);
  const runT = runnerTex(); runT.repeat.set(1, (LENGTH + 4) / 3.2); runT.anisotropy = aniso;
  const runner = new THREE.Mesh(new THREE.PlaneGeometry(1.5, LENGTH + 4), new THREE.MeshStandardMaterial({ map: runT, roughness: .95 }));
  runner.rotation.x = -Math.PI / 2; runner.position.set(0, 0.012, -(LENGTH / 2) + 2); scene.add(runner);
  const vault = new THREE.Mesh(vaultGeo(5, -LENGTH - 6), ceilingMat); scene.add(vault);
  // nervures de la voûte (instanciées)
  const ribPts = []; for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI; ribPts.push(new THREE.Vector3(Math.cos(a) * HALF, SPRING + Math.sin(a) * VAULT_H, 0)); }
  const ribGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribPts), 60, 0.075, 8, false);
  const ribN = Math.ceil((LENGTH + 8) / 3.6); const ribs = new THREE.InstancedMesh(ribGeo, plasterWhite, ribN); const m4 = new THREE.Matrix4();
  for (let i = 0; i < ribN; i++) { m4.makeTranslation(0, 0, 2 - i * 3.6); ribs.setMatrixAt(i, m4); } scene.add(ribs);
  const ribGold = new THREE.InstancedMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribPts.map((v) => new THREE.Vector3(v.x * .985, v.y - .02, .11))), 60, 0.012, 6, false), gold, ribN);
  for (let i = 0; i < ribN; i++) { m4.makeTranslation(0, 0, 2 - i * 3.6); ribGold.setMatrixAt(i, m4); } scene.add(ribGold);

  // ---------- murs + niches
  const wallH = SPRING;
  function wallSegment(side, z0, z1, mat) {
    if (z1 - z0 < 0.02) return;
    const g = new THREE.PlaneGeometry(z1 - z0, wallH); { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (z1 - z0), uv.getY(i) * wallH); }
    const m = new THREE.Mesh(g, mat);
    m.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2; m.position.set(side * HALF, wallH / 2, -(z0 + z1) / 2); scene.add(m);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, z1 - z0), plasterWhite); base.position.set(side * (HALF - 0.03), 0.08, -(z0 + z1) / 2); scene.add(base);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.014, z1 - z0), gold); rail.position.set(side * (HALF - 0.006), wallH - 0.16, -(z0 + z1) / 2); scene.add(rail);
  }
  const slabGeo = slabWithArch(NICHE.slab, wallH, { w: NICHE.w, y0: NICHE.y0, straight: NICHE.straight }, NICHE.depth);
  const backGeoCache = archShapeGeo(NICHE.w / 2, NICHE.y0, NICHE.straight);
  const trimGeo = archTube(NICHE.w / 2, NICHE.y0, NICHE.straight, 0.011, 0.045);
  const trimGeo2 = archTube(NICHE.w / 2, NICHE.y0, NICHE.straight, 0.006, 0.0);
  const shelfGeo = new THREE.BoxGeometry(NICHE.w + 0.1, 0.05, NICHE.depth + 0.08);
  const nicheBackMats = {}; const backMat = (id) => (nicheBackMats[id] ||= new THREE.MeshBasicMaterial({ map: nicheBackTex(WALL_TINTS[id] || '#F6F0E6'), toneMapped: false }));
  const glowT = glowTex(); const shadowT = shadowTex();
  const pieceMeshes = []; const pieceTargets = new Map();
  const sideNiches = { '-1': [], '1': [] };

  stops.forEach((st, i) => {
    if (st.type !== 'piece') return;
    const side = st.side, z = -st.s; sideNiches[side].push(st);
    const grp = new THREE.Group(); grp.position.set(side * (HALF + NICHE.depth), 0, z); grp.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    // dalle avec arche + fond lumineux + corniche + liseré or
    const slab = new THREE.Mesh(slabGeo, wallFor(st.ci)); slab.position.z = 0; grp.add(slab);
    const back = new THREE.Mesh(backGeoCache, backMat(st.col.id)); back.position.z = 0.003; grp.add(back);
    const shelf = new THREE.Mesh(shelfGeo, plasterWhite); shelf.position.set(0, NICHE.y0 - 0.025, NICHE.depth / 2); grp.add(shelf);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(NICHE.w + 0.1, 0.012, 0.012), gold); lip.position.set(0, NICHE.y0 + 0.002, NICHE.depth + 0.04); grp.add(lip);
    const trim = new THREE.Mesh(trimGeo, gold); trim.position.z = NICHE.depth + 0.004; grp.add(trim);
    const trim2 = new THREE.Mesh(trimGeo2, gold); trim2.position.z = NICHE.depth + 0.004; grp.add(trim2);
    // lueur + ombre + pièce
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.7), new THREE.MeshBasicMaterial({ map: glowT, transparent: true, opacity: .16, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    glow.position.set(0, PIECE_Y + 0.02, 0.05); grp.add(glow);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.42), new THREE.MeshBasicMaterial({ map: shadowT, transparent: true, depthWrite: false, opacity: .8 }));
    sh.rotation.x = -Math.PI / 2; sh.position.set(0, NICHE.y0 + 0.012, NICHE.depth * .55); grp.add(sh);
    const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, alphaTest: 0.01, toneMapped: false, depthWrite: true });
    const piece = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); piece.position.set(0, PIECE_Y, 0.27); piece.scale.set(PIECE_H, PIECE_H, 1); piece.userData = { stop: i, base: piece.scale.clone(), tgt: 1, cur: 1, tiltX: 0, tiltY: 0 };
    grp.add(piece); pieceMeshes.push(piece); st.mesh = piece; st.group = grp; st.glow = glow;
    // plaquette : prénom + prix
    const pq = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62 * 160 / 512), new THREE.MeshBasicMaterial({ map: plaqueTex(st.p, st.p.stock === 0 ? 'ÉPUISÉE' : `CHF ${Number(st.p.prix).toFixed(0)}`), transparent: true, toneMapped: false }));
    pq.position.set(0, 0.46, NICHE.depth + 0.012); grp.add(pq);
    scene.add(grp);
  });
  // murs pleins entre les niches (par côté)
  for (const side of [-1, 1]) {
    const occ = sideNiches[side].map((st) => [st.s - NICHE.slab / 2, st.s + NICHE.slab / 2]).sort((a, b) => a[0] - b[0]);
    let cur = -6;
    const bounds = [...portals.map((p) => p.s)];
    const cutAt = (a, b) => { // découpe aussi aux portails pour changer la teinte des murs
      const pts = [a, ...bounds.filter((x) => x > a && x < b), b]; for (let k = 0; k < pts.length - 1; k++) wallSegment(side, pts[k], pts[k + 1], wallAt((pts[k] + pts[k + 1]) / 2));
    };
    for (const [a, b] of occ) { cutAt(cur, a); cur = b; }
    cutAt(cur, LENGTH + 6);
  }

  // ---------- portails (collections, entrée, salon)
  const velvetTex = loader.load(assets.velours); velvetTex.colorSpace = THREE.SRGBColorSpace; velvetTex.wrapS = THREE.RepeatWrapping; velvetTex.anisotropy = aniso;
  const door = { w: 3.5, y0: 0, straight: 2.55 };
  const portalSlab = slabWithArch(11, 8, door, 0.35);
  const doorTrim = archTube(door.w / 2, 0, door.straight, 0.02, 0.06); const doorTrim2 = archTube(door.w / 2, 0, door.straight, 0.008, 0.0);
  for (const pt of portals) {
    const z = -pt.s; const g = new THREE.Group(); g.position.z = z;
    const ci = pt.kind === 'collection' ? pt.ci : (pt.kind === 'salon' ? cols.length - 1 : 0);
    const mat = pt.kind === 'collection' ? wallFor(pt.ci) : plasterWhite;
    const slab = new THREE.Mesh(portalSlab, mat); slab.position.set(0, 0, -0.17); g.add(slab);
    for (const [geo, rad] of [[doorTrim, 1], [doorTrim2, 1]]) { const t = new THREE.Mesh(geo, gold); t.position.z = 0.18; g.add(t); }
    // rideaux de velours (deux, ouverts sur les côtés)
    for (const sd of [-1, 1]) {
      const cg = curtainGeo(1.3, 3.5, 0.1, 0.3); const cm = new THREE.Mesh(cg, velvetMat(velvetTex)); cm.position.set(sd * (door.w / 2 - 0.35), 1.82, 0.13); g.add(cm);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.5, 8), gold); rod.rotation.z = Math.PI / 2; rod.position.set(sd * (door.w / 2 - 0.35), 3.62, 0.16); g.add(rod);
    }
    // enseigne en or
    let sign;
    if (pt.kind === 'collection') sign = signTex(pt.col.nomSvg, { sub: pt.col.accroche });
    else if (pt.kind === 'entree') sign = signTex(brand.logo, { sub: 'Every earring tells her story' });
    else sign = signTex(brand.ecrin, { sub: 'Offrir, c’est raconter' });
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6 * 360 / 1400), new THREE.MeshBasicMaterial({ map: sign, transparent: true, toneMapped: false })); sp.position.set(0, door.straight + door.w / 2 + 0.55, 0.19); g.add(sp);
    scene.add(g);
  }

  // ---------- salon cadeau (fin du parcours) : emballage dans une grande arche
  const salon = stops[stops.length - 1];
  {
    const zS = -salon.s; const g = new THREE.Group(); g.position.set(0, 0, zS - 2.4);
    const wall = new THREE.Mesh(slabWithArch(HALL_W + 1, SPRING + 1.8, { w: 3.0, y0: 0.0, straight: 1.9 }, 0.4), wallMats.precieuses); wall.position.z = -0.4; g.add(wall);
    const back = new THREE.Mesh(archShapeGeo(1.5, 0, 1.9), new THREE.MeshBasicMaterial({ map: nicheBackTex('#F3E6D2'), toneMapped: false })); back.position.z = -0.38; g.add(back);
    const t1 = new THREE.Mesh(archTube(1.5, 0, 1.9, 0.02, 0.06), gold); t1.position.z = 0.01; g.add(t1);
    scene.add(g); salon.group = g;
    loader.load(assets.groupe, (tx) => {
      tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = aniso;
      const ar = tx.image.width / tx.image.height; const h = 2.5, w = h * ar;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tx, transparent: true, toneMapped: false }));
      m.position.set(0, h / 2 + 0.1, -0.2); g.add(m); salon.mesh = m; request();
    });
    const tbl = new THREE.Mesh(new THREE.CylinderGeometry(0.0, 0.0, 0.0), plasterWhite); g.add(tbl);
  }

  // ---------- chargement paresseux des images des pièces
  const comingTex = canvasTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = COLORS.orDeep; g.lineWidth = 3; g.beginPath(); g.arc(w / 2, h * .52, w * .26, 0, 6.3); g.stroke(); g.beginPath(); g.arc(w / 2, h * .52 - w * .26 - 7, 7, 0, 6.3); g.stroke(); g.fillStyle = COLORS.orDeep; g.font = '600 15px "Josefin Slab", serif'; g.letterSpacing = '4px'; g.textAlign = 'center'; g.fillText('PHOTO À VENIR', w / 2, h * .9); });
  function loadPiece(st, hi = false) {
    if (!st.mesh || (hi ? st.hiLoaded : st.loaded)) return; if (hi) st.hiLoaded = true; else st.loaded = true;
    if (!st.p.images?.length) { const m = st.mesh; m.userData.base.set(PIECE_H, PIECE_H, 1); m.scale.set(PIECE_H, PIECE_H, 1); m.material.map = comingTex; m.material.needsUpdate = true; m.userData.fade = 0; request(); return; }
    const src = hi ? assets.img(st.p, 'ensemble') : assets.img(st.p, 'mini');
    loader.load(src, (tx) => {
      tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = aniso;
      const ar = tx.image.width / tx.image.height; let h = PIECE_H, w = h * ar; if (w > PIECE_MAXW) { w = PIECE_MAXW; h = w / ar; }
      const m = st.mesh; m.userData.base.set(w, h, 1); m.scale.set(w * m.userData.cur, h * m.userData.cur, 1);
      m.material.map = tx; m.material.needsUpdate = true; m.userData.fade = 0; request();
      if (st.p.stock === 0) { m.material.color.set('#9a8f88'); }
    });
  }
  function updateLoads(sNow) { for (const st of stops) if (st.type === 'piece' && Math.abs(st.s - sNow) < 24) loadPiece(st); }

  // ---------- caméra
  let sNow = 0, focusIdx = -1, hover = -1;
  const camState = { fov: 55 };
  function camAt(sv) {
    let x = 0, yaw = 0, foc = 0, best = -1, bw = 0;
    const aspect = camera.aspect; const fovFocus = 46;
    // distance de cadrage : la pièce doit tenir à ~66 % de la largeur de l'écran
    const hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fovFocus) / 2) * aspect);
    const D = clamp((PIECE_MAXW / 0.62) / (2 * Math.tan(hfov / 2)), 2.55, 3.6);
    for (let i = 0; i < stops.length; i++) {
      const st = stops[i]; const d = Math.abs(sv - st.s); if (d >= R_FOCUS) continue;
      const w = smoother(1 - d / R_FOCUS); foc += w * (st.type === 'salon' ? .0 : 1); if (st.type === 'piece') { x += st.side * (HALF + NICHE.depth * .2 - D) * w; yaw += -st.side * (Math.PI / 2) * w; }
      if (w > bw) { bw = w; best = i; }
    }
    camera.position.set(x, lerp(EYE, 1.74, clamp(foc, 0, 1)), -sv); camera.rotation.set(0, yaw, 0, 'YXZ');
    const fov = lerp(55, fovFocus, clamp(foc, 0, 1)); if (Math.abs(fov - camera.fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    return bw > 0.72 ? best : -1;
  }
  function setScroll(sv) {
    sNow = clamp(sv, 0, LENGTH - 3);
    const f = camAt(sNow); updateLoads(sNow);
    if (f !== focusIdx) { focusIdx = f; if (f >= 0 && stops[f].type === 'piece') loadPiece(stops[f], true); opts.onFocus?.(f >= 0 ? { index: f, stop: stops[f] } : null); }
    opts.onProgress?.(sNow, LENGTH);
    request();
  }

  // ---------- survol / clic
  const ray = new THREE.Raycaster(); const ptr = new THREE.Vector2();
  function pick(clientX, clientY) {
    const r = renderer.domElement.getBoundingClientRect(); ptr.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const targets = [...pieceMeshes.filter((m) => m.material.map), ...(salon.mesh ? [salon.mesh] : [])];
    const hit = ray.intersectObjects(targets, false)[0]; if (!hit) return -1;
    return hit.object === salon.mesh ? stops.length - 1 : hit.object.userData.stop;
  }
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const h = pick(e.clientX, e.clientY);
    if (h !== hover) { if (hover >= 0 && stops[hover]?.mesh) stops[hover].mesh.userData.tgt = 1; hover = h; if (h >= 0 && stops[h].mesh) stops[h].mesh.userData.tgt = 1.07; renderer.domElement.style.cursor = h >= 0 ? 'pointer' : ''; request(); }
    if (h >= 0 && stops[h].mesh && h === focusIdx) { const r = renderer.domElement.getBoundingClientRect(); const m = stops[h].mesh.userData; m.tiltY = ((e.clientX - r.left) / r.width - .5) * -.28 * (stops[h].side || 1); m.tiltX = ((e.clientY - r.top) / r.height - .5) * -.16; request(); }
  });
  renderer.domElement.addEventListener('pointerleave', () => { if (hover >= 0 && stops[hover]?.mesh) { stops[hover].mesh.userData.tgt = 1; stops[hover].mesh.userData.tiltX = stops[hover].mesh.userData.tiltY = 0; } hover = -1; renderer.domElement.style.cursor = ''; request(); });
  let down = null; renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  renderer.domElement.addEventListener('click', (e) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return; const h = pick(e.clientX, e.clientY); if (h >= 0) opts.onPick?.({ index: h, stop: stops[h], focused: h === focusIdx }); });

  // ---------- boucle de rendu « à la demande »
  function frame() {
    rafId = 0; if (disposed) return;
    let animating = false;
    for (const st of stops) {
      const m = st.mesh; if (!m || !m.userData.base) continue; const u = m.userData;
      if (u.fade !== undefined && u.fade < 1) { u.fade = Math.min(1, u.fade + 0.09); m.material.opacity = smoother(u.fade); animating = true; } else if (m.material.opacity < 1 && m.material.map) m.material.opacity = 1;
      if (Math.abs(u.cur - u.tgt) > .0008) { u.cur += (u.tgt - u.cur) * .18; m.scale.set(u.base.x * u.cur, u.base.y * u.cur, 1); animating = true; }
      const tx = u.tiltX * (u.tgt > 1 ? 1 : 0), ty = u.tiltY * (u.tgt > 1 ? 1 : 0);
      if (Math.abs(m.rotation.x - tx) > .002 || Math.abs(m.rotation.y - ty) > .002) { m.rotation.x += (tx - m.rotation.x) * .15; m.rotation.y += (ty - m.rotation.y) * .15; animating = true; }
    }
    renderer.render(scene, camera); needsRender = false;
    if (animating) request();
  }

  function resize() {
    const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight;
    renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%';
    camera.aspect = w / h; camera.updateProjectionMatrix(); setScroll(sNow);
  }
  addEventListener('resize', resize); resize();
  // un premier rendu dès que les polices (plaquettes / enseignes) sont prêtes
  document.fonts?.ready.then(() => request());
  setScroll(0);

  return {
    stops, portals, cols, length: LENGTH, setScroll, resize, request, get focusIndex() { return focusIdx; },
    stopS: (i) => stops[i].s, nearest(sv) { let b = 0, bd = 1e9; stops.forEach((st, i) => { const d = Math.abs(st.s - sv); if (d < bd) { bd = d; b = i; } }); return b; },
    dispose() { disposed = true; removeEventListener('resize', resize); renderer.dispose(); },
  };
}
