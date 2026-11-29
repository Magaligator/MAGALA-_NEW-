// Visite 3D de la boutique : on s'y promène en faisant défiler (page /visite ; l'accueil de présentation est dans home.js)
import { initLayout, openCart } from '../layout.js';
import * as S from '../store.js';
import { asset } from '../api.js';
import { LOGO, ECRIN } from '../brand.js';
import { icon } from '../icons.js';
import { esc, $, $$, nom, colNom, money, urlPage, urlProduit, urlCollection, urlBoutique, reveal, carte } from '../ui.js';

await initLayout({ active: 'visite' });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TINTS = { essentielles: '#F3EBDD', eclatantes: '#F6E6E4', precieuses: '#F1E9D6', nomades: '#EFDCC8', audacieuses: '#F2E1DA' };

// ------------------------------------------------------------------ éléments propres à la visite
function logoSvg() { return `<svg viewBox="0 0 ${LOGO.w} ${LOGO.h}" aria-hidden="true"><path d="${LOGO.d}"/></svg>`; }
$('#logo-grand').innerHTML = logoSvg();
$$('a[href="boutique"]').forEach((a) => { a.href = urlPage('boutique'); });
const colSvg = colNom;

// ------------------------------------------------------------------ boutique 3D
const section = $('#boutique-3d'); const stage = $('#b3d-stage');
let scene = null; let PXM = innerWidth < 700 ? 58 : 72;

async function init3D() {
  let WebGLOK = false;
  try { const c = document.createElement('canvas'); WebGLOK = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { /* */ }
  if (!WebGLOK || !S.produits().length) { document.documentElement.classList.add('no-webgl'); return; }
  try {
    await Promise.all([document.fonts.load('600 26px "Josefin Slab"'), document.fonts.load('400 54px Italiana'), document.fonts.ready]);
    const mod = await import('../scene/boutique3d.js');
    scene = mod.createBoutique($('#b3d-canvas'), {
      collections: S.collections(), products: S.produits(), brand: { logo: LOGO, ecrin: ECRIN }, reduced,
      assets: { velours: asset('assets/img/textures/velours-1.jpg'), groupe: asset('assets/img/packaging/groupe.webp'), img: (p, k) => (k === 'ensemble' ? asset(p.images[0].src) : S.img(p, 0, 'mini')) },
    }, { onFocus, onProgress, onPick, maxPixelRatio: innerWidth < 700 ? 1.5 : 1.75 });
  } catch (err) { console.warn('Boutique 3D indisponible :', err); document.documentElement.classList.add('no-webgl'); return; }
  section.style.setProperty('--b3d-len', `${(scene.length - 3) * PXM}px`);
  buildJalons(); bindScroll(); onScrollNow();
  window.MG3D = { scene, goS: (v) => scrollTo(0, yForS(v)), get PXM() { return PXM; } };   // aide aux tests
  const m = /#piece=([a-z0-9-]+)/.exec(location.hash);
  if (m) { const i = scene.stops.findIndex((s) => s.p?.slug === m[1]); if (i >= 0) setTimeout(() => scrollToStop(i, true), 60); }
}

// ---- défilement ↔ position dans la boutique
const sectionTopAbs = () => section.getBoundingClientRect().top + scrollY;
const yForS = (s) => sectionTopAbs() + s * PXM;
const sNowFromScroll = () => clamp((scrollY - sectionTopAbs()) / PXM, 0, scene.length - 3);
let tween = null, idleT = 0;
function cancelTween() { if (tween) { cancelAnimationFrame(tween.raf); tween = null; } }
function scrollToY(y, ms = 650) {
  cancelTween();
  if (reduced || ms === 0) { scrollTo(0, y); return; }
  const y0 = scrollY, t0 = performance.now(); const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const step = (now) => { const t = clamp((now - t0) / ms, 0, 1); scrollTo(0, y0 + (y - y0) * ease(t)); if (t < 1) tween.raf = requestAnimationFrame(step); else tween = null; };
  tween = { raf: requestAnimationFrame(step) };
}
function scrollToStop(i, instant = false) { scrollToY(yForS(scene.stops[i].s), instant ? 0 : Math.min(1400, 450 + Math.abs(scene.stops[i].s - sNowFromScroll()) * 55)); }
function scheduleSnap() {
  clearTimeout(idleT);
  idleT = setTimeout(() => {
    if (!scene || tween) return;
    const raw = scrollY - sectionTopAbs();                                   // hors de la zone épinglée (avant / après la visite) : pas d'aimantation
    if (raw < 2 || raw > (scene.length - 3) * PXM + 2) return;
    const s = sNowFromScroll(); const i = scene.nearest(s); const st = scene.stops[i];
    if (Math.abs(st.s - s) > 0.04 && Math.abs(st.s - s) < 1.15 && s > 1.2) scrollToY(yForS(st.s), 420);
  }, 170);
}
function bindScroll() {
  addEventListener('scroll', onScrollNow, { passive: true });
  for (const ev of ['wheel', 'touchstart', 'pointerdown']) addEventListener(ev, cancelTween, { passive: true });
  addEventListener('resize', () => { PXM = innerWidth < 700 ? 58 : 72; section.style.setProperty('--b3d-len', `${(scene.length - 3) * PXM}px`); scene.resize(); onScrollNow(); });
  addEventListener('keydown', (e) => {
    if (!scene || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
    const top = scrollY - sectionTopAbs(); if (top < 10 || top > (scene.length - 3) * PXM - 4) return;
    const k = e.key; const cur = sNowFromScroll();
    if (['ArrowDown', 'ArrowRight', 'PageDown', ' '].includes(k)) { e.preventDefault(); go(nextIdx(cur, 1)); }
    else if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(k)) { e.preventDefault(); go(nextIdx(cur, -1)); }
    else if (k === 'Enter' && scene.focusIndex >= 0 && scene.stops[scene.focusIndex].p) location.href = urlProduit(scene.stops[scene.focusIndex].p.slug);
  });
}
const nextIdx = (s, dir) => { const st = scene.stops; if (dir > 0) { const i = st.findIndex((x) => x.s > s + 0.3); return i < 0 ? st.length - 1 : i; } let j = -1; st.forEach((x, k) => { if (x.s < s - 0.3) j = k; }); return j; };
function go(i) { if (i < 0) { scrollToY(sectionTopAbs() - 1, 700); return; } scrollToStop(i); }

// ---- HUD
const hudCarte = $('#hud-carte'); const hudCol = $('#hud-col');
function jalonsData() { return [...scene.cols.map((c, i) => ({ label: c.nom.replace(/^Les /, ''), stop: c.startStop, ci: i })), { label: 'Écrin', stop: scene.stops.length - 1, ci: scene.cols.length }]; }
function buildJalons() { $('#jalons').innerHTML = jalonsData().map((j, i) => `<button class="jalon" data-j="${j.stop}" aria-current="false">${esc(j.label)}</button>`).join(''); }
function regionAt(s) { let r = { kind: 'entree' }; for (const p of scene.portals) if (s >= p.s - 1.0) r = p; return r; }
let lastRegion = null;
function onScrollNow() {
  if (!scene) return; const s = sNowFromScroll();
  scene.setScroll(s);
  const open = clamp((s - 0.2) / 3.4, 0, 1); section.style.setProperty('--open', open.toFixed(4));
  section.style.setProperty('--intro-fade', clamp(s / 0.9, 0, 1).toFixed(3)); section.style.setProperty('--hud', s > 3.3 ? 1 : 0);
  $('#intro').style.pointerEvents = s > 0.8 ? 'none' : 'auto';
  $$('.rideau').forEach((r) => { r.style.visibility = open >= 1 ? 'hidden' : 'visible'; });
  const reg = regionAt(s); const key = reg.kind + (reg.ci ?? '');
  if (key !== lastRegion) {
    lastRegion = key;
    if (reg.kind === 'collection') hudCol.innerHTML = `${colSvg(reg.col, 'clamp(1.6rem,2.7vw,2.4rem)')}<span class="acc">${esc(reg.col.accroche)}</span>`;
    else if (reg.kind === 'salon') hudCol.innerHTML = `<span class="nom-repli" style="font-size:2.4rem">L’écrin</span><span class="acc">Offrir, c’est raconter</span>`;
    else hudCol.innerHTML = '';
    const idx = reg.kind === 'collection' ? reg.ci : reg.kind === 'salon' ? scene.cols.length : -1;
    $$('.jalon').forEach((b, i) => b.setAttribute('aria-current', i === idx));
    const J = $('#jalons'); const act = $('.jalon[aria-current="true"]');
    if (J && act) J.scrollLeft = act.offsetLeft - J.clientWidth / 2 + act.offsetWidth / 2;
  }
  scheduleSnap();
}
function onProgress() { /* le scroll pilote déjà tout */ }
function onFocus(f) {
  if (!f) { hudCarte.classList.remove('on'); return; }
  const st = f.stop;
  if (st.type === 'salon') {
    hudCarte.className = 'hud-carte salon on';
    hudCarte.innerHTML = `<span class="k">Livré avec chaque commande</span><h3 class="titre-m" style="margin:.4rem 0 .6rem">L’écrin MAGALAÏ</h3><p class="desc">Sac cadeau, écrin texturé et pochette en velours bordeaux : chaque boucle d’oreilles arrive prête à être offerte.</p><div class="rang"><a class="btn" href="${urlPage('occasions')}#cadeaux">Idées cadeaux</a><a class="btn contour" href="${urlPage('boutique')}">Boutique</a></div>`;
    $('#b3d-sr').textContent = 'L’écrin MAGALAÏ : sac cadeau, écrin et pochette en velours.'; return;
  }
  const p = st.p; const bas = p.stock > 0 && p.stock <= 3; const col = S.collection(p.collection);
  hudCarte.className = 'hud-carte on';
  hudCarte.innerHTML = `<span class="k">${esc(col?.nom || '')}</span>${nom(p)}<div class="px">${money(p.prix)}</div>
    ${p.stock === 0 ? '<div class="etat">Épuisée pour le moment</div>' : bas ? `<div class="etat">Plus que ${p.stock} exemplaire${p.stock > 1 ? 's' : ''}</div>` : ''}
    <p class="desc">${esc(p.description)}</p><p class="perso">« ${esc(p.personnalite)} »</p>
    <div class="rang">${p.stock > 0 ? `<button class="btn" data-add="${p.slug}">Ajouter au panier</button>` : `<a class="btn" href="${urlProduit(p.slug)}#prevenir">Me prévenir</a>`}<a class="btn contour" href="${urlProduit(p.slug)}" aria-label="Voir la fiche de ${esc(p.nom)}">Fiche</a></div>`;
  hudCarte.querySelector('.nom')?.style.setProperty('font-size', 'clamp(2.6rem,4vw,3.6rem)');
  $('#b3d-sr').textContent = `${p.nom}, ${col?.nom || ''}, ${p.prix} francs. ${p.description} Appuyez sur Entrée pour ouvrir la fiche.`;
  history.replaceState(null, '', `#piece=${p.slug}`);
}
function onPick({ index, stop, focused }) {
  if (stop.type === 'salon' || !stop.p) return;
  if (focused) location.href = urlProduit(stop.p.slug); else scrollToStop(index);
}

document.addEventListener('click', (e) => {
  if (e.target.closest('#btn-entrer')) { if (scene) scrollToStop(0); else scrollTo({ top: innerHeight, behavior: 'smooth' }); }
  if (e.target.closest('#btn-prec')) go(nextIdx(sNowFromScroll(), -1));
  if (e.target.closest('#btn-suiv')) go(nextIdx(sNowFromScroll(), 1));
  const j = e.target.closest('.jalon'); if (j) scrollToStop(Number(j.dataset.j));
  if (e.target.closest('#btn-passer')) location.href = urlPage('boutique');
});

// la 3D se charge après le premier affichage (performances : LCP / INP)
const start3D = () => (window.requestIdleCallback ? requestIdleCallback(init3D, { timeout: 1500 }) : setTimeout(init3D, 300));
if (document.readyState === 'complete') start3D(); else addEventListener('load', start3D, { once: true });
