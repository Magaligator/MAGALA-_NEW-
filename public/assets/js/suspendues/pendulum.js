// Maquette 4 « Suspendues » — l'arrivée : cinq paires suspendues à un fil d'or, qui se balancent.
// Un vrai pendule par boucle (gravité, frottement, brise, torsion) : le pointeur les effleure, le défilement les secoue, le survol les réveille.
// L'effet 3D est discret : la boucle pivote légèrement sur elle-même (rotateY) et projette une ombre douce sur le mur.
import * as S from '../store.js';
import { asset } from '../api.js';
import { esc, colNom, urlCollection } from '../ui.js';
import { reduit, clamp, vueUne, ROMAINS, pieces } from './common.js';

const G = 2300;                      // « gravité » en px/s² : règle la lenteur du balancement
const EMBLEMES = { essentielles: ['aliah', 'natacha'], eclatantes: ['camila', 'yara'], precieuses: ['patricia'], audacieuses: ['kathy', 'laura'], nomades: ['pascaline', 'reyhan'] };
const FRACTIONS = [0.62, 0.95, 0.38, 0.82, 0.55];

function emblem(col) {
  const liste = pieces().filter((p) => p.collection === col.id);
  const avecVue = liste.filter((p) => vueUne(p));
  for (const slug of EMBLEMES[col.id] || []) { const p = avecVue.find((x) => x.slug === slug); if (p) return { p, src: vueUne(p).src, paire: false }; }
  const p = avecVue.find((x) => x.vedette) || avecVue[0];
  if (p) return { p, src: vueUne(p).src, paire: false };
  const q = liste.find((x) => x.vedette) || liste[0];
  return q ? { p: q, src: q.images[0].src, paire: true } : null;
}

class Pendule {
  constructor(el, { far = false } = {}) {
    this.el = el; this.far = far; this.th = 0; this.w = 0; this.ph = 0; this.pw = 0; this.oy = 0; this.vy = 0; this.t0 = 0;
    this.phase = Math.random() * 6.283; this.dir = Math.random() < 0.5 ? -1 : 1; this.long = 200; this.arrive = !reduit;
  }
  pret(delai) { this.arrive = true; this.t0 = performance.now() + delai; this.oy = -(this.long + 160); this.vy = 0; this.w = this.dir * 0.9; this.lance = false; }
  step(dt, now) {
    if (this.arrive) {                                              // chute depuis le haut, avec un petit rebond
      if (now < this.t0) { this.apply(); return; }
      const a = -110 * this.oy - 12 * this.vy; this.vy += a * dt; this.oy += this.vy * dt;
      if (Math.abs(this.oy) < 0.4 && Math.abs(this.vy) < 4) { this.oy = 0; this.arrive = false; }
    }
    const w0sq = G / (this.long + 60); const t = now / 1000;
    const brise = (0.55 * Math.sin(0.6 * t + this.phase) + 0.3 * Math.sin(1.7 * t + this.phase * 1.7)) * w0sq * (this.far ? 0.03 : 0.05);
    const a = -w0sq * Math.sin(this.th) - (this.far ? 0.4 : 0.6) * this.w + brise;
    this.w += a * dt; this.th = clamp(this.th + this.w * dt, -1, 1);
    const a2 = -20 * this.ph - 2.3 * this.pw + 2.4 * this.w;       // la boucle se met à tourner légèrement quand elle se balance
    this.pw += a2 * dt; this.ph = clamp(this.ph + this.pw * dt, -1.05, 1.05);
    this.apply();
  }
  apply() { this.el.style.transform = `translate3d(0, ${this.oy.toFixed(1)}px, 0) perspective(900px) rotate(${this.th.toFixed(4)}rad) rotateY(${this.ph.toFixed(4)}rad)`; }
  pousse(v, tors = 0) { this.w = clamp(this.w + v, -5, 5); this.pw = clamp(this.pw + tors, -5, 5); }
}

const pendDom = (src, cote, far = false) => `<div class="sp-pend ${cote}${far ? ' far' : ''}"><i class="sp-thread"></i><img class="sp-sh" src="${asset(src)}" alt="" aria-hidden="true" decoding="async"><img class="sp-ear" src="${asset(src)}" alt="" decoding="async"></div>`;

export function initHero({ stage, cols, back, hero, light, onPick }) {
  const collections = S.collections().filter((c) => S.parCollection(c.id).length);
  const tous = [];
  cols.innerHTML = collections.map((c, i) => {
    const e = emblem(c); const n = S.parCollection(c.id).length;
    if (!e) return '';
    const dedans = e.paire ? pendDom(e.src, 'm') : pendDom(e.src, 'l') + pendDom(e.src, 'r');
    return `<a class="sp-col${e.paire ? ' unique' : ''}" href="${urlCollection(c.id)}" data-col="${c.id}" data-i="${i}" aria-label="${esc(c.nom)} : ${n} créations, voir la sélection">
      ${dedans}
      <span class="sp-lab"><i class="sp-rom" aria-hidden="true">${ROMAINS[i]}</i>${colNom(c, '1.7rem')}<small>${esc(c.accroche)}</small><em>${n} paires</em></span></a>`;
  }).join('');

  // décor en retrait (plus petit, légèrement flou) : donne de la profondeur
  const deco = pieces().filter((p) => vueUne(p)).sort((a, b) => (a.slug < b.slug ? -1 : 1)).filter((_, i) => i % 5 === 2).slice(0, 7);
  back.innerHTML = deco.map((p, i) => `<div class="sp-backpos" style="left:${(7 + i * (86 / Math.max(1, deco.length - 1))).toFixed(1)}%">${pendDom(vueUne(p).src, 'm', true)}</div>`).join('');

  const pendules = [];
  $$all(stage, '.sp-pend').forEach((el) => { const p = new Pendule(el, { far: el.classList.contains('far') }); pendules.push(p); });
  const parCol = new Map(); $$all(cols, '.sp-col').forEach((c) => parCol.set(c, pendules.filter((p) => c.contains(p.el))));

  // longueurs de fil : propres à chaque colonne, calculées d'après la hauteur de la scène et celle des boucles
  const mesure = () => {
    const H = stage.clientHeight;
    $$all(cols, '.sp-col').forEach((col, i) => {
      const lab = col.querySelector('.sp-lab'); const pends = [...col.querySelectorAll('.sp-pend')];
      const earH = Math.max(...pends.map((p) => p.querySelector('.sp-ear').offsetHeight || 120), 60);
      const dispo = Math.max(60, H - (lab?.offsetHeight || 90) - earH - 30);
      const L0 = 28 + (dispo - 28) * FRACTIONS[i % FRACTIONS.length];
      pends.forEach((p, k) => { const L = Math.max(24, L0 + (k === 1 ? 9 : 0)); p.style.setProperty('--L', `${L.toFixed(0)}px`); const o = parCol.get(col)?.[k]; if (o) o.long = L + earH / 2; });
    });
    $$all(back, '.sp-pend').forEach((p, i) => {
      const earH = p.querySelector('.sp-ear').offsetHeight || 60; const L = 40 + ((i * 53) % 100) / 100 * Math.max(40, H * 0.34 - earH);
      p.style.setProperty('--L', `${L.toFixed(0)}px`); const o = pendules.find((q) => q.el === p); if (o) o.long = L + earH / 2;
    });
  };
  const images = [...stage.querySelectorAll('img')];
  const prets = Promise.all(images.map((im) => (im.decode ? im.decode().catch(() => {}) : Promise.resolve())));
  prets.then(() => {
    mesure();
    if (reduit) { pendules.forEach((p, i) => { p.th = (i % 2 ? 1 : -1) * 0.035; p.apply(); }); stage.classList.add('pret'); return; }
    pendules.forEach((p, i) => p.pret(120 + i * 70)); stage.classList.add('pret'); demarrer();
  });
  let tm = 0; addEventListener('resize', () => { clearTimeout(tm); tm = setTimeout(mesure, 150); });

  // -------- boucle d'animation (en pause quand la scène n'est pas visible)
  let raf = 0; let last = 0; let visible = true;
  const tick = (ts) => {
    raf = 0; if (!visible || document.hidden) return;
    const dt = Math.min(0.033, (ts - last) / 1000 || 0.016); last = ts;
    for (const p of pendules) p.step(dt, ts);
    raf = requestAnimationFrame(tick);
  };
  function demarrer() { if (reduit || raf || !visible) return; last = performance.now(); raf = requestAnimationFrame(tick); }
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) demarrer(); }, { rootMargin: '120px' }).observe(stage);
  document.addEventListener('visibilitychange', demarrer);

  // -------- le pointeur effleure les boucles (impulsion selon sa vitesse et sa distance)
  let lx = 0; let lt = 0; let vx = 0;
  stage.addEventListener('pointermove', (e) => {
    if (reduit) return;
    const now = performance.now(); const dt = Math.max(8, now - lt); const inst = (e.clientX - lx) / dt * 1000; lt = now; lx = e.clientX; vx = vx * 0.6 + inst * 0.4;
    if (Math.abs(vx) < 40) return;
    for (const p of pendules) {
      const r = p.el.querySelector('.sp-ear').getBoundingClientRect(); const cx = r.left + r.width / 2; const cy = r.top + r.height / 2;
      const rayon = r.width * 0.9 + 34; const d = Math.hypot(e.clientX - cx, e.clientY - cy); if (d > rayon) continue;
      const f = 1 - d / rayon; p.pousse(clamp(vx * 0.0014, -3.2, 3.2) * f * (p.far ? 0.5 : 1), clamp(vx * 0.0009, -2, 2) * f);
    }
  }, { passive: true });
  // survol d'une colonne : les deux boucles se réveillent
  cols.addEventListener('pointerenter', () => {}, { passive: true });
  cols.addEventListener('pointerover', (e) => {
    const c = e.target.closest('.sp-col'); if (!c || c.contains(e.relatedTarget) || reduit) return;
    (parCol.get(c) || []).forEach((p, k) => p.pousse((k ? -1 : 1) * 1.15 * (p.dir), 0.6));
  });
  // défilement : un léger remous
  let sy = scrollY; addEventListener('scroll', () => { const d = scrollY - sy; sy = scrollY; if (reduit || !visible || Math.abs(d) < 2) return; for (const p of pendules) p.pousse(clamp(d * 0.0035, -0.5, 0.5) * p.dir); }, { passive: true });

  // -------- lumière qui suit le pointeur (halo doré sur le mur)
  let lr = 0; hero.addEventListener('pointermove', (e) => {
    if (reduit || lr) return; lr = requestAnimationFrame(() => { lr = 0; const r = hero.getBoundingClientRect(); light.style.setProperty('--mx', `${((e.clientX - r.left) / r.width * 100).toFixed(1)}%`); light.style.setProperty('--my', `${((e.clientY - r.top) / r.height * 100).toFixed(1)}%`); });
  }, { passive: true });

  // -------- choix d'une famille
  cols.addEventListener('click', (e) => { const c = e.target.closest('.sp-col'); if (!c) return; e.preventDefault(); onPick?.(c.dataset.col); });
  return { pendules };
}

function $$all(root, sel) { return [...root.querySelectorAll(sel)]; }
