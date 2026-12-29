// MAGALAÏ — maquette 2 « Les Alcôves » : chef d'orchestre.
// Chargement narratif → prologue (logo en or) → hall des cinq alcôves (défilement = on tourne autour de la rotonde) → alcôve (monde 3D par collection, galerie des vraies pièces)
// → histoire (la rotonde vue du ciel) → écrin (le coffret s'ouvre) → vente privée (si l'événement existe) → pied de page.
import * as S from '../store.js';
import { esc, $, $$, colNom } from '../ui.js';
import { eventInfo, jourLong, heureDes } from '../layout.js';
import { createUI } from './ui.js';
import { createAudio } from './audio.js';
import { styleOf } from './hall.js';
import { createWorld } from './world.js';
import { createDust } from './dust.js';
import { createLogo3D } from './logo3d.js';
import { makeMats } from './jewels.js';
import { createHall } from './hall.js';
import { createAlcove } from './alcove.js';
import { createGift } from './gift.js';

const params = new URLSearchParams(location.search);
const html = document.documentElement;
const gsap = window.gsap;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || params.get('mouvement') === 'reduit';
const coarse = matchMedia('(pointer: coarse)').matches;
const QUALITY = ['low', 'mid', 'high'].includes(params.get('fx')) ? params.get('fx') : (coarse || innerWidth < 760 ? 'mid' : 'high');
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const TAU = Math.PI * 2;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const smr = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * t * (t * (t * 6 - 15) + 10); };
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const ringPos = (a, r, y) => [-Math.sin(a) * r, y, Math.cos(a) * r];
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function webglOK() { try { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); } catch { return false; } }

// ====================================================================== chargement : une micro-histoire, pas un spinner
const loader = (() => {
  const el = $('#loader'); const line = $('#ld-line'); const bar = $('#ld-prog'); const pct = $('#ld-pct');
  const LINES = ['Chaque boucle d’oreilles porte un prénom.', 'Chaque prénom raconte une histoire.', 'Entrez dans l’alcôve qui vous ressemble.'];
  let target = 0; let shown = 0; const t0 = performance.now(); let alive = true; const minMs = reduced ? 500 : (params.has('vite') ? 400 : 3300);
  (function tick() { if (!alive) return; shown += (target - shown) * 0.08; if (target - shown < 0.002) shown = target; bar.style.transform = `scaleX(${shown})`; pct.textContent = String(Math.round(shown * 100)).padStart(2, '0'); requestAnimationFrame(tick); })();
  const drawLogo = () => { if (gsap) gsap.to('#ld-logo path', { strokeDashoffset: 0, duration: reduced ? 0.1 : 2.6, ease: 'power2.inOut', delay: 0.1 }); };
  if (gsap) {
    const tl = gsap.timeline({ repeat: -1 }); LINES.forEach((t, i) => { tl.call(() => { line.textContent = t; }).fromTo(line, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }).to(line, { opacity: 0, duration: 0.45, delay: 0.7 }); });
    el.__tl = tl;
  } else { line.textContent = LINES[0]; line.style.opacity = 1; }
  return {
    el, drawLogo, set(v) { target = Math.max(target, v); },
    async finish() {
      target = 1; while (shown < 0.995 || performance.now() - t0 < minMs) await wait(60);
      el.classList.add('fini'); el.__tl?.kill(); alive = false; line.textContent = 'Bienvenue.'; if (gsap) gsap.to(line, { opacity: 1, y: 0, duration: 0.5 }); await wait(reduced ? 80 : 650);
    },
  };
})();

// ====================================================================== état global
const Z = { mode: 'scroll', busy: false, focus: 0, alcoveIdx: -1, hallLive: false, intro: { z: 0, y: 0, fov: 0 }, gl: false, pointerDown: null };
const P = { prologue: 0, hallIn: 0, hall: 0, story: 0, gift: 0 };
let world; let M; let Mhall; let hall; let alcove; let gift; let logo; let dust; let lenis; let ui; let hallST; let cols = [];
const audio = createAudio();

// ====================================================================== caméra pilotée par le défilement
function cameraTarget() {
  const n = hall.count; const x = Math.min(1, Math.max(0, P.hall)) * (n - 1); const i = Math.min(n - 2, Math.floor(x)); const f = x - i;
  const idx = i + sm(0.27, 0.73, f); Z.idx = idx; const yaw = idx * TAU / n; const hp = hall.pose(yaw, 1.9);
  const portrait = innerWidth / innerHeight < 0.85;
  const sh = (innerWidth / innerHeight > 1.25 ? 0.85 : 0) * sm(0.15, 0.95, P.hallIn);   // à l'arrivée dans le hall, l'arche glisse à droite : la colonne de texte reste dégagée
  if (sh) { const rx = Math.cos(yaw) * sh; const rz = Math.sin(yaw) * sh; hp.pos = [hp.pos[0] - rx, hp.pos[1], hp.pos[2] - rz]; hp.look = [hp.look[0] - rx, hp.look[1], hp.look[2] - rz]; }
  if (portrait) hp.look = [hp.look[0], hp.look[1] - 2.3, hp.look[2]];
  let pos = hp.pos; let look = hp.look; let fov = portrait ? 54 : 36; let par = 1;
  const e1 = smr(0, 0.3, P.story);
  if (e1 > 0) {
    const yaw1 = (n - 1) * TAU / n; const o = Math.max(0, (P.story - 0.3) / 0.7); const a = yaw1 + o * 2.4 * Math.PI; const op = ringPos(a, 22, 19);
    pos = lerp3(hp.pos, op, e1); look = lerp3(hp.look, [0, 1.2, 0], e1); fov = lerp(portrait ? 54 : 36, 38, e1); par = 0.5;
  }
  const e2 = smr(0, 0.42, P.gift);
  if (e2 > 0) { const gx = innerWidth / innerHeight > 1.25 ? -2.1 : 0; pos = lerp3(pos, [gx, portrait ? 3.6 : 3.2, portrait ? 12.5 : 9.8], e2); look = lerp3(look, [gx, portrait ? 0.9 : 1.65, 0], e2); fov = lerp(fov, portrait ? 50 : 36, e2); par = lerp(0.5, 0.8, e2); }
  return { pos, look, fov, par };
}
function snapCamera() { const t = cameraTarget(); world.setRig({ pos: t.pos, look: t.look, fov: t.fov, par: t.par }); }

function sceneFrame(dt0, t) {
  const nowMs = performance.now(); const dt = Math.min(0.3, (nowMs - (Z.lastMs || nowMs)) / 1000) || dt0; Z.lastMs = nowMs;   // amortissement de la caméra indépendant de la cadence (même sur une machine lente)
  if (Z.mode === 'scroll') {
    const tg = cameraTarget(); const k = 1 - Math.exp(-dt * (reduced ? 30 : 6.5)); const r = world.rig; const it = Z.intro;
    r.pos.x += (tg.pos[0] - r.pos.x) * k; r.pos.y += (tg.pos[1] + it.y - r.pos.y) * k; r.pos.z += (tg.pos[2] + it.z - r.pos.z) * k;
    r.look.x += (tg.look[0] - r.look.x) * k; r.look.y += (tg.look[1] - r.look.y) * k; r.look.z += (tg.look[2] - r.look.z) * k;
    r.fov += (tg.fov + it.fov - r.fov) * k; r.par += (tg.par - r.par) * k;
    const fi = P.story > 0.05 ? -1 : Math.round(Z.idx); if (fi !== Z.focus) setFocus(fi);
    hall.setHover(Math.max(0, Math.round(Z.idx)));
    // hover des arches (curseur « Entrer »)
    let want = null; Z.overArch = -1;
    if (Z.hallLive && !Z.busy && !ui.layer && !coarse) { const h = world.pick(hall.arches.flatMap((a) => [a.portal, a.frame])); if (h) { want = 'Entrer'; Z.overArch = h.object.userData.idx; } }
    if (want !== Z.curText) { Z.curText = want; ui.cursor(want); }
  }
  // logo du prologue : il dérive vers le haut et rétrécit quand on quitte le prologue
  const p = P.prologue; const show = Z.mode === 'scroll' && p < 0.985;
  logo.group.visible = show;
  if (show) {
    const px = world.pointer.sx; const py = world.pointer.sy;
    const pt = innerWidth / innerHeight < 0.85; logo.group.position.set(0, (pt ? 3.9 : 3.55) + p * 4.2 + Math.sin(t * 0.6) * 0.06, -6 - p * 3); logo.group.scale.setScalar(lerp(1, 0.6, p) * Z.logoIn * (pt ? 0.66 : 1));
    logo.group.rotation.set(-py * 0.1 + p * 0.5, Math.sin(t * 0.35) * 0.16 + px * 0.28 + p * 1.1, 0);
  }
  const gs = Z.mode === 'scroll' ? sm(0, 0.3, P.story) : 0;                       // le coffret « apparaît » au centre quand la caméra s'élève
  gift.group.visible = gs > 0.002; gift.group.scale.setScalar(Math.max(0.001, gs));
  if (gift.group.visible) gift.set(sm(0.28, 0.9, P.gift), t);
  hall.group.visible = Z.mode === 'scroll';
}
Z.logoIn = 0;

const STORY_MOOD = { a: '#2a0b16', b: '#0a0307', c: '#a0485a', light: '#ffd9a0', rim: '#ff9db0', key: '#ffe2b8', fog: '#0d0509', bloom: 0.3 };
function setFocus(i) {
  Z.focus = i; if (i < 0) { world.mood(STORY_MOOD, 1.8); audio.mood('hall'); return; }
  const st = styleOf(cols[i].id); renderHallInfo(i);
  world.mood({ a: st.bg[0], b: st.bg[1], c: st.bg[2], light: st.glow, rim: st.rim, key: st.key, fog: st.fog, bloom: st.bloom }, 1.6);
  audio.mood(cols[i].id); $$('.hl-dot').forEach((d, k) => { d.classList.toggle('on', k === i); if (k === i) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); }); $('#hl-count').textContent = `${String(i + 1).padStart(2, '0')} / ${String(cols.length).padStart(2, '0')}`;
}

// ====================================================================== hall : informations & navigation
function renderHallInfo(i) {
  const col = cols[i]; const st = styleOf(col.id); const n = S.parCollection(col.id).length; const box = $('#hl-info');
  box.innerHTML = `<span class="lbl"><i>${ROMAN[i]}</i> ${esc(col.accroche)}</span><h3 class="hl-nom">${colNom(col)}</h3><p class="hl-txt">${esc(st.poeme)}</p><p class="hl-acc">${n} création${n > 1 ? 's' : ''} · ${esc(col.matieres || '')}</p>
    <button type="button" class="btn-at" id="hl-go" data-magnet>${Z.gl ? 'Entrer dans l’alcôve' : 'Découvrir la collection'} <i></i></button>`;
  if (gsap && !reduced) gsap.fromTo(box.children, { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.8, stagger: 0.07, ease: 'power3.out', overwrite: true });
  ui?.magnet(box);
}
function buildHallDom() {
  $('#hl-dots').innerHTML = cols.map((c, i) => `<button type="button" class="hl-dot${i === 0 ? ' on' : ''}" data-i="${i}" ${i === 0 ? 'aria-current="true"' : ''}>${esc(c.nom)}</button>`).join('');
  $('#hl-count').textContent = `01 / ${String(cols.length).padStart(2, '0')}`;
  $('#hl-dots').addEventListener('click', (e) => { const b = e.target.closest('.hl-dot'); if (b) scrollToArch(+b.dataset.i); });
  $('#hl-info').addEventListener('click', (e) => { if (e.target.closest('#hl-go')) { if (Z.gl) enterAlcove(Z.focus); else location.href = `/boutique/${cols[Z.focus].id}`; } });
  renderHallInfo(0);
}
function scrollToArch(i) { if (!hallST) return; const y = hallST.start + (i / Math.max(1, cols.length - 1)) * (hallST.end - hallST.start); scrollToY(y); audio.swish(); }
function scrollToY(y, immediate = false) { if (lenis) lenis.scrollTo(y, { duration: immediate ? 0 : 1.8, immediate, easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2) }); else scrollTo({ top: y, behavior: immediate || reduced ? 'auto' : 'smooth' }); }

// ====================================================================== alcôve : entrée, sortie, changement
const alcEl = $('#alcove');
function renderAlcoveDom(i) {
  const col = cols[i]; const st = styleOf(col.id); const n = alcove.items.length;
  alcEl.style.setProperty('--c', st.c); $('#alc-pos').innerHTML = `Alcôve ${ROMAN[i]} / ${ROMAN[cols.length - 1]} · ${esc(col.nom)}`;
  $('#alc-intro').innerHTML = `<span class="alc-grand" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
    <p class="lbl"><i>${ROMAN[i]}</i> ${esc(col.accroche)}</p><h2 class="alc-nom">${colNom(col)}</h2><p class="alc-poeme">${esc(st.poeme)}</p>
    <div class="alc-meta"><span>${n} création${n > 1 ? 's' : ''}</span><span>${esc(col.matieres || '')}</span></div>
    <button type="button" class="btn-at gros" id="alc-go" data-magnet>Découvrir les pièces <i></i></button>`;
  $('#alc-gal').innerHTML = `<div class="ag-info" aria-live="polite"><span class="ag-etat" id="ag-etat"></span><h3 class="ag-nom" id="ag-nom"></h3><p class="ag-px" id="ag-px"></p></div>
    <div class="ag-ctrl"><span class="lbl ag-compte" id="ag-compte"></span><div class="ag-fleches"><button type="button" class="rond" id="ag-prec" aria-label="Pièce précédente"><svg viewBox="0 0 24 24"><path d="M19.5 12h-15M10.5 6l-6 6 6 6"/></svg></button><button type="button" class="rond" id="ag-suiv" aria-label="Pièce suivante"><svg viewBox="0 0 24 24"><path d="M4.5 12h15M13.5 6l6 6-6 6"/></svg></button></div></div>
    <div class="ag-droite"><button type="button" class="btn-at" id="ag-voir" data-magnet>Voir la pièce <i></i></button><button type="button" class="lien-at" id="ag-add">+ Ajouter au panier</button><button type="button" class="lien-at" id="ag-ouv">↑ Revenir à l’alcôve</button><p class="lbl ag-hint">Glissez · défilez · ← →</p></div>`;
  ui.magnet(alcEl);
}
function onActive(p, i, n) {
  if (!p || !$('#ag-nom')) return;
  $('#ag-nom').innerHTML = ui.nom(p, 'clamp(2.4rem, 4.4vw, 4rem)'); $('#ag-px').textContent = ui.money(p.prix); $('#ag-compte').textContent = `${String(i + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
  $('#ag-etat').textContent = p.stock === 0 ? 'Épuisée pour le moment' : p.stock <= 3 ? `Plus que ${p.stock} en stock` : p.nouveau ? 'Nouveauté' : p.vedette ? 'L’emblème de la collection' : '';
  const add = $('#ag-add'); add.disabled = p.stock === 0 || S.resteDispo(p.slug) === 0; add.textContent = p.stock === 0 ? 'Épuisée' : S.resteDispo(p.slug) === 0 ? 'Déjà dans le panier' : '+ Ajouter au panier';
  if (gsap && !reduced) gsap.fromTo('.ag-info > *', { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.5, stagger: 0.05, ease: 'power2.out', overwrite: true });
  audio.tick();
}
function setupAlcoveEvents() {
  alcEl.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b || Z.busy) return;
    if (b.id === 'alc-retour') leaveAlcove();
    else if (b.id === 'alc-prec') switchAlcove(-1); else if (b.id === 'alc-suiv') switchAlcove(1);
    else if (b.id === 'alc-go') showGallery();
    else if (b.id === 'ag-ouv') showOverture();
    else if (b.id === 'ag-prec') alcove.prev(); else if (b.id === 'ag-suiv') alcove.next();
    else if (b.id === 'ag-voir') { const p = alcove.items[alcove.index]; if (p) ui.openSpot(p); }
    else if (b.id === 'ag-add') { const p = alcove.items[alcove.index]; if (p) { const r = S.addToCart(p.slug, 1); if (r.ok) { audio.add(); ui.toast(`<b>${esc(p.nom)}</b> a rejoint votre panier`); ui.refreshBadges(); onActive(p, alcove.index, alcove.items.length); } } }
  });
  alcove.setOnBurst(() => audio.sparkle());
}
async function showGallery() {
  if (alcove.phase === 'gallery') return; audio.swish();
  if (gsap) gsap.to('#alc-intro', { opacity: 0, y: -20, duration: 0.5, ease: 'power2.in', onComplete: () => { $('#alc-intro').hidden = true; } });
  const g = $('#alc-gal'); g.hidden = false; if (gsap) gsap.fromTo(g, { opacity: 0 }, { opacity: 1, duration: 0.9, delay: 0.7, ease: 'power2.out' });
  await alcove.toGallery(!reduced); onActive(alcove.items[alcove.index], alcove.index, alcove.items.length);
}
async function showOverture() {
  if (alcove.phase === 'overture') return; audio.swish();
  if (gsap) gsap.to('#alc-gal', { opacity: 0, duration: 0.4, onComplete: () => { $('#alc-gal').hidden = true; } });
  const i = $('#alc-intro'); i.hidden = false; if (gsap) gsap.fromTo(i, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.8, delay: 0.5, ease: 'power3.out' });
  await alcove.toOverture(!reduced);
}
function hideWorlds() { hall.group.visible = false; gift.group.visible = false; logo.group.visible = false; }
async function enterAlcove(i, { instant = false } = {}) {
  if (!Z.gl || Z.busy || Z.mode === 'alcove' || !cols[i]) return; Z.busy = true; Z.mode = 'transition'; ui.cursor(null); audio.enter(); lenis?.stop();
  const col = cols[i]; const a = hall.arches[i]; const dx = Math.sin(a.th); const dz = -Math.cos(a.th);
  if (!instant) await Promise.all([world.rigTo({ pos: [dx * (hall.R - 3.4), 2.3, dz * (hall.R - 3.4)], look: [dx * hall.R, 2.55, dz * hall.R], fov: 28, par: 0 }, reduced ? 0.2 : 1.15, 'power2.in'), world.iris(0.03, reduced ? 0.2 : 1.15, 'power2.in')]);
  else world.final.uniforms.uIris.value = 0.03;
  hideWorlds(); document.body.classList.add('en-alcove'); Z.alcoveIdx = i;
  await alcove.enter(col.id); alcove.show(); renderAlcoveDom(i); alcEl.hidden = false; $('#alc-intro').hidden = false; $('#alc-gal').hidden = true; Z.mode = 'alcove';
  dust.setColor(styleOf(col.id).glow); audio.mood(col.id);
  await Promise.all([world.iris(1, reduced ? 0.2 : 1.3, 'power2.out'), world.flash(0.35, 0.05).then(() => world.flash(0, 1.1))]);
  if (gsap && !reduced) { gsap.fromTo('#alc-intro > *', { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 1, stagger: 0.09, ease: 'power3.out' }); gsap.fromTo('.alc-top', { opacity: 0 }, { opacity: 1, duration: 0.8 }); }
  $('#alc-go')?.focus({ preventScroll: true }); Z.busy = false; history.replaceState(null, '', `${location.pathname}?alcove=${col.id}${location.search.includes('fx=') ? '&' + location.search.slice(1).split('&').filter((x) => x.startsWith('fx=')).join('&') : ''}`);
}
async function leaveAlcove() {
  if (Z.busy || Z.mode !== 'alcove') return; Z.busy = true; audio.leave(); ui.cursor(null);
  await world.iris(0.03, reduced ? 0.2 : 0.85, 'power2.in');
  alcove.hide(); alcEl.hidden = true; document.body.classList.remove('en-alcove');
  const back = Z.alcoveIdx; Z.mode = 'scroll'; hall.group.visible = true; lenis?.start();
  scrollToY(hallST.start + (back / Math.max(1, cols.length - 1)) * (hallST.end - hallST.start), true); window.ScrollTrigger.update();
  await frame(); await frame(); snapCamera(); Z.focus = -9; dust.setColor('#f1d682'); audio.mood('hall');
  await world.iris(1, reduced ? 0.2 : 1.0, 'power2.out'); Z.busy = false; $('#hl-go')?.focus({ preventScroll: true }); history.replaceState(null, '', location.pathname + (QUALITY_PARAM() ? '?' + QUALITY_PARAM() : ''));
}
const QUALITY_PARAM = () => (params.get('fx') ? `fx=${params.get('fx')}` : '');
async function switchAlcove(d) {
  if (Z.busy || Z.mode !== 'alcove') return; Z.busy = true; const i = (Z.alcoveIdx + d + cols.length) % cols.length; audio.enter();
  await world.iris(0.03, reduced ? 0.2 : 0.7, 'power2.in');
  Z.alcoveIdx = i; const col = cols[i]; await alcove.enter(col.id); renderAlcoveDom(i); $('#alc-intro').hidden = false; $('#alc-gal').hidden = true; dust.setColor(styleOf(col.id).glow); audio.mood(col.id);
  await Promise.all([world.iris(1, reduced ? 0.2 : 1, 'power2.out'), world.flash(0.25, 0.05).then(() => world.flash(0, 0.9))]);
  if (gsap && !reduced) gsap.fromTo('#alc-intro > *', { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.9, stagger: 0.08, ease: 'power3.out' });
  Z.busy = false;
}

// ====================================================================== défilement : Lenis + ScrollTrigger
function setupScroll() {
  const ST = window.ScrollTrigger; if (!gsap || !ST) return; gsap.registerPlugin(ST);
  if (window.Lenis && !reduced && !coarse) {                                   // sur écran tactile, le défilement natif est meilleur (inertie du système)
    lenis = new window.Lenis({ lerp: 0.09, wheelMultiplier: 0.95, smoothWheel: true });
    lenis.on('scroll', ST.update); gsap.ticker.add((t) => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0);
  }
  ST.create({ trigger: '#prologue', start: 'top top', end: 'bottom top', onUpdate: (s) => { P.prologue = s.progress; } });
  ST.create({ trigger: '#hall', start: 'top bottom', end: 'top top', onUpdate: (s) => { P.hallIn = s.progress; } });
  hallST = ST.create({ trigger: '#hall', start: 'top top', end: 'bottom bottom', onUpdate: (s) => { P.hall = s.progress; }, onToggle: (s) => { Z.hallLive = s.isActive; } });
  ST.create({ trigger: '#histoire', start: 'top bottom', end: 'bottom bottom', onUpdate: (s) => { P.story = s.progress; storyDom(s.progress); } });
  ST.create({ trigger: '#ecrin', start: 'top bottom', end: 'bottom bottom', onUpdate: (s) => { P.gift = s.progress; giftDom(s.progress); } });
  // navigation : le chapitre en cours est souligné
  for (const id of ['hall', 'histoire', 'ecrin', 'vente-privee']) ST.create({ trigger: `#${id}`, start: 'top 55%', end: 'bottom 45%', onToggle: (s) => { $(`.hd-nav [data-nav="${id}"]`)?.classList.toggle('on', s.isActive); } });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return; const id = a.getAttribute('href').slice(1); const t = id && document.getElementById(id); if (!t) return; e.preventDefault();
    const y = id === 'hall' ? hallST.start : id === 'histoire' ? t.offsetTop + innerHeight * 0.9 : id === 'ecrin' ? t.offsetTop + innerHeight * 1.9 : t.offsetTop; scrollToY(y);
  });
  document.fonts?.ready.then(() => ST.refresh());
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => ST.refresh(), 200); });
}
function storyDom(p) {
  $('#hall-stage').style.opacity = (1 - sm(0, 0.09, p)).toFixed(3);
  const lines = $$('#st-lines p'); const n = lines.length;
  lines.forEach((l, i) => { const a = 0.34 + (i / n) * 0.56; l.style.opacity = (0.12 + 0.88 * sm(a, a + 0.1, p)).toFixed(3); });
  const fig = $('#st-fig'); fig.style.opacity = sm(0.3, 0.5, p).toFixed(3); fig.style.transform = `translateY(calc(-50% + ${(1 - sm(0.3, 0.6, p)) * 60}px)) scale(${0.92 + 0.08 * sm(0.3, 0.7, p)})`;
}
function giftDom(p) { const t = $('.gf-txt'); const v = sm(0.3, 0.5, p); t.style.opacity = v.toFixed(3); t.style.transform = `translateY(${(1 - v) * 40}px)`; }

// ====================================================================== vente privée (affichée seulement si l'événement existe : aucun lien mort)
function setupEvent() {
  eventInfo().then((ev) => {
    if (!ev) return; const lieu = ev.venue || 'Salle Faguillon, Cologny'; $('#vente-privee').hidden = false; $('.hd-vp').hidden = false;
    $('#vp-date').innerHTML = `${esc(jourLong(ev.startsAt))}<br>Dès ${esc(heureDes(ev.startsAt))} · ${esc(lieu)}`;
    const off = (ev.serverNow ?? Date.now()) - Date.now(); const box = $('#vp-compte'); const cell = (n, l) => `<div><b>${String(n).padStart(2, '0')}</b><span>${l}</span></div>`;
    const tick = () => { const ms = ev.startsAt - (Date.now() + off);
      if (ev.phase === 'open' || ms <= 0) { box.innerHTML = '<div class="ouverte">La vente privée est ouverte</div>'; $('#vp-bouton').firstChild.textContent = 'Entrer dans la vente privée '; return false; }
      const s = Math.floor(ms / 1000); box.innerHTML = cell(Math.floor(s / 86400), 'jours') + cell(Math.floor(s % 86400 / 3600), 'heures') + cell(Math.floor(s % 3600 / 60), 'minutes') + cell(s % 60, 'secondes'); return true; };
    if (tick()) { const t = setInterval(() => { if (!tick()) clearInterval(t); }, 1000); }
    window.ScrollTrigger?.refresh();
  });
}

// ====================================================================== sans WebGL : le contenu reste entièrement accessible
function fallbackDom() {
  html.classList.add('no-webgl'); Z.gl = false;
  $('#hl-hint').textContent = 'Choisissez une collection';
  $('#hl-dots').innerHTML = cols.map((c, i) => `<a class="hl-dot${i === Z.focus ? ' on' : ''}" href="/boutique/${c.id}/abidjan">${esc(c.nom)}</a>`).join('');
  const box = $('#hl-info'); box.innerHTML = cols.map((c, i) => `<a class="fb-col" href="/boutique/${c.id}/abidjan"><span class="lbl"><i>${ROMAN[i]}</i> ${esc(c.accroche)}</span>${colNom(c, '3rem')}<small>${esc(styleOf(c.id).poeme)}</small></a>`).join('');
}

// ====================================================================== construction de la scène 3D
async function build3D() {
  world = createWorld($('#gl-canvas'), { quality: QUALITY, reduced }); await frame(); loader.set(0.34);
  M = makeMats({ high: QUALITY === 'high' }); Mhall = { ...M, crystal: M.crystalLite };
  dust = createDust({ count: QUALITY === 'low' ? 900 : QUALITY === 'mid' ? 1600 : 2600 }); world.add(dust.object); if (reduced) dust.material.uniforms.uSpeed.value = 0.12;   // mouvement réduit : la poussière dérive à peine
  world.onFrame((dt, t) => dust.update(t, world.lightPoint, world.renderer.getPixelRatio()));
  logo = createLogo3D({ width: 6.3, depth: 0.45, material: M.gold }); world.add(logo.group); await frame(); loader.set(0.5);
  hall = createHall(world, cols, Mhall); world.add(hall.group); world.onFrame(hall.update); await frame(); loader.set(0.68);
  gift = createGift(QUALITY === 'high' ? M : Mhall); world.add(gift.group); await frame(); loader.set(0.78);
  alcove = createAlcove(world, M, { onActive, onPick: (p) => ui.openSpot(p), onHover: (h) => { if (Z.mode === 'alcove' && !ui.layer) ui.cursor(h ? (h.active ? 'Voir' : 'Centrer') : null); } });
  setupAlcoveEvents(); loader.set(0.88);
  world.onFrame(sceneFrame);
  world.onFrame(() => { if (world.quality === 'low' && M.crystal.transmission > 0) { M.crystal.transmission = 0; M.crystal.color.set(0xdbe6ff); M.crystal.metalness = 0.85; M.crystal.roughness = 0.07; M.crystal.needsUpdate = true; } });
  world.setRig({ ...hall.pose(0), fov: 36, par: 1 }); Z.focus = 0;
  world.final.uniforms.uFade.value = 1; world.start(); await frame(); await frame();
  Z.gl = true;
}

// ====================================================================== interactions globales (clic sur une arche, touches, sons)
function setupGlobalEvents() {
  addEventListener('pointerdown', (e) => { Z.pointerDown = { x: e.clientX, y: e.clientY }; });
  addEventListener('pointerup', (e) => {
    const d = Z.pointerDown; Z.pointerDown = null; if (!d || Z.mode !== 'scroll' || Z.busy || ui.layer || !Z.hallLive || !Z.gl) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || e.target.closest?.('button, a, input, .hd')) return;
    const h = world.pick(hall.arches.flatMap((a) => [a.portal, a.frame])); if (h) enterAlcove(h.object.userData.idx);
  });
  addEventListener('keydown', (e) => {
    if (ui.layer || e.target.closest?.('input, textarea')) return;
    if (e.key === 'Escape' && Z.mode === 'alcove') { if (alcove.phase === 'gallery' && false) showOverture(); else leaveAlcove(); }
    if (Z.mode === 'scroll' && Z.hallLive && !Z.busy) { if (e.key === 'Enter' && document.activeElement === document.body) enterAlcove(Z.focus); }
  });
  $('#b-son').addEventListener('click', (e) => { const on = audio.toggle(); e.currentTarget.setAttribute('aria-pressed', on); e.currentTarget.setAttribute('aria-label', on ? 'Couper le son' : 'Activer le son'); audio.mood(Z.mode === 'alcove' ? cols[Z.alcoveIdx]?.id : cols[Math.max(0, Z.focus)]?.id); });
  $('#b-rech').addEventListener('click', () => ui.openSearch());
  $('#b-panier').addEventListener('click', () => ui.openCart());
  S.on('cart', () => { if (Z.mode === 'alcove' && alcove?.items[alcove.index]) onActive(alcove.items[alcove.index], alcove.index, alcove.items.length); });
}

// ====================================================================== la grande ouverture : rideaux, caméra qui avance, titre qui se révèle
async function reveal() {
  html.classList.add('pret'); const L = loader.el;
  if (gsap && !reduced) {
    const tl = gsap.timeline();
    tl.to('.ld-in', { opacity: 0, duration: 0.5, ease: 'power2.in' }, 0)
      .to('.ld-rideau.g', { xPercent: -102, duration: 1.7, ease: 'power3.inOut' }, 0.25).to('.ld-rideau.d', { xPercent: 102, duration: 1.7, ease: 'power3.inOut' }, 0.25)
      .to(L, { opacity: 0, duration: 0.6, ease: 'power1.out', onComplete: () => { L.hidden = true; L.style.display = 'none'; } }, 1.5);
    if (Z.gl) {
      Z.intro.z = 6.5; Z.intro.y = 0.9; Z.intro.fov = 9; Z.logoIn = 0.001;
      tl.add(() => { world.fade(0, 1.4, 'power2.out'); gsap.to(Z.intro, { z: 0, y: 0, fov: 0, duration: 3.4, ease: 'power3.out' }); gsap.to(Z, { logoIn: 1, duration: 2.4, ease: 'back.out(1.25)', delay: 0.25 }); audio.mood('hall'); }, 0.45);
    }
    tl.fromTo('.pr-kicker', { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 1, ease: 'power3.out' }, 1.1)
      .fromTo('.pr-h1 .ln > *', { yPercent: 115, opacity: 1 }, { yPercent: 0, duration: 1.3, stagger: 0.16, ease: 'power4.out' }, 1.2)
      .fromTo('.pr-sub', { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 1, ease: 'power3.out' }, 1.9)
      .fromTo('.hd', { opacity: 0, y: -16 }, { opacity: 1, y: 0, duration: 1, ease: 'power2.out' }, 1.6);
    await wait(600);
  } else { L.hidden = true; L.style.display = 'none'; if (Z.gl) { Z.logoIn = 1; world.final.uniforms.uFade.value = 0; } $$('.pr-h1 .ln > *, .pr-kicker, .pr-sub').forEach((e) => { e.style.opacity = 1; }); }
  lenis?.start();
}

async function boot() {
  try { history.scrollRestoration = 'manual'; } catch { /* */ }
  if (!location.hash) scrollTo(0, 0);
  lenis = null;
  await S.init(); cols = S.collections(); loader.set(0.2);
  ui = createUI({ audio, lenis: () => lenis, onLayer: () => { if (Z.gl && Z.mode === 'alcove') ui.cursor(null); } });
  ui.fillMarquee(); ui.fillFooter(); loader.drawLogo(); ui.refreshBadges(); ui.magnet(); buildHallDom(); setupEvent();
  let gl = webglOK() && params.get('3d') !== '0';
  if (gl) { try { await build3D(); } catch (err) { console.error('[alcôves] 3D indisponible', err); gl = false; } }
  if (!gl) fallbackDom();
  loader.set(0.93);
  setupScroll(); if (gl) setupGlobalEvents(); else { $('#b-son').hidden = true; setupFallbackNav(); }
  if (lenis) lenis.stop();
  window.ATELIER = { world, hall, alcove, gift, logo, dust, P, Z, ui, audio, get lenis() { return lenis; }, get hallST() { return hallST; }, S, enterAlcove, leaveAlcove, switchAlcove, showGallery, showOverture, scrollToArch, scrollToY, quality: QUALITY };
  await loader.finish(); await reveal();
  html.classList.add('atelier-ok'); if (Z.gl) setFocus(0);
  const want = params.get('alcove'); if (gl && want) { const i = cols.findIndex((c) => c.id === want); if (i >= 0) { await enterAlcove(i, { instant: true }); if (params.get('phase') === 'gallery') await showGallery(); } }
}
function setupFallbackNav() {
  $('#b-rech').addEventListener('click', () => ui.openSearch()); $('#b-panier').addEventListener('click', () => ui.openCart());
  document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="#"]'); if (!a) return; const t = document.getElementById(a.getAttribute('href').slice(1)); if (t) { e.preventDefault(); t.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }); } });
  S.on('cart', () => ui.refreshBadges()); $('.gf-txt').style.opacity = 1; $$('#st-lines p').forEach((p) => { p.style.opacity = 1; });
}
boot().catch((err) => { console.error('[alcôves]', err); html.classList.add('no-webgl'); loader.el.style.display = 'none'; });
