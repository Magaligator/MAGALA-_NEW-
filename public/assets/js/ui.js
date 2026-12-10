// Outils d'interface partagés : URLs, prix, prénoms Brown Sugar, cartes produit, toasts, apparitions
import { ROOT, asset, mode } from './api.js';
import { icon } from './icons.js';
import { collection, isFav, img } from './store.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---- URLs (le même code marche avec le serveur et en aperçu statique)
export const urlPage = (name, qs = '') => (name === 'index' ? ROOT + qs : `${ROOT}${name}${mode() === 'serveur' ? '' : '.html'}${qs}`);
export const urlProduit = (slug) => (mode() === 'serveur' ? `${ROOT}produit/${slug}` : `${ROOT}produit.html?p=${slug}`);
export const urlCollection = (id) => (mode() === 'serveur' ? `${ROOT}boutique/${id}` : `${ROOT}boutique.html?collection=${id}`);
export const urlBoutique = (params = {}) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null && v !== false)).toString();
  return urlPage('boutique', q ? '?' + q : '');
};

// ---- prix
export const money = (n) => { const v = Number(n); return `CHF ${Number.isInteger(v) ? v + '.–' : v.toFixed(2)}`; };
export const moneyExact = (n) => `CHF ${Number(n).toFixed(2)}`;

// ---- prénom en Brown Sugar : SVG « en em » (même hauteur de lettres partout) ou repli typographique
export function nom(p, size) {
  const n = p.nomSvg;
  const st = size ? ` style="font-size:${size}"` : '';
  if (n && n.d && !(n.missing && n.missing.length)) {
    const drop = (n.h - n.baseline) / 1000;
    return `<span class="nom"${st}><span class="sr-only">${esc(p.nom)}</span><svg width="${n.w / 1000}em" height="${n.h / 1000}em" viewBox="0 0 ${n.w} ${n.h}" style="vertical-align:${-drop}em" aria-hidden="true" focusable="false"><path d="${n.d}"/></svg></span>`;
  }
  return `<span class="nom-repli"${st}>${esc(p.nom)}</span>`;
}

/** Nom de collection (Brown Sugar) — même principe : texte lisible par les moteurs, dessin par-dessus */
export function colNom(c, size) {
  const n = c.nomSvg; const st = size ? ` style="font-size:${size}"` : '';
  if (n && n.d && !(n.missing && n.missing.length)) return `<span class="nom"${st}><span class="sr-only">${esc(c.nom)}</span><svg width="${n.w / 1000}em" height="${n.h / 1000}em" viewBox="0 0 ${n.w} ${n.h}" style="vertical-align:${-(n.h - n.baseline) / 1000}em" aria-hidden="true" focusable="false"><path d="${n.d}"/></svg></span>`;
  return `<span class="nom-repli"${st}>${esc(c.nom)}</span>`;
}

// ---- photos (SEO / vitesse, 10/12/2026) : version 480 px des photos studio pour les cartes et les vignettes ; grandes photos intactes
export const petite = (src) => (/\/img\/ivoire\/.+\.webp$/.test(src) && !/(mini|-480)\.webp$/.test(src) ? src.replace(/\.webp$/, '-480.webp') : src);
/** Texte alternatif descriptif : « Boucles d’oreilles Anissa, Les Essentiels — motif géométrique…, bleu » */
export function altPhoto(p, label) {
  const col = collection(p.collection)?.nom; const det = p.details ? String(p.details).replace(/\.$/, '') : '';
  const lab = label && !/^(vue d.ensemble|vue \d+)$/i.test(label) ? String(label).toLowerCase() : '';
  return `Boucles d’oreilles ${p.nom}${col ? ', ' + col : ''}${det ? ' — ' + det.charAt(0).toLowerCase() + det.slice(1) : ''}${lab ? ', ' + lab : ''}`;
}

// ---- teintes (10/12/2026) : pièces en plusieurs couleurs, déduites des libellés des photos (« Blanc », « Portée — noire », « Finition dorée »…)
//  Pastilles de couleur sur les cartes et la fiche : un clic montre la boucle d'oreilles de cette couleur.
const TEINTES = [
  ['or-rose', 'Or rose', '#E2AD96', /or rose/],
  ['argent', 'Argent', '#C9CCD3', /argent/],
  ['or', 'Doré', '#D2AE4F', /\bdor[ée]|^or\b/],
  ['blanc', 'Blanc', '#F7F3EA', /\bblanc|\bblanche/],
  ['noir', 'Noir', '#1E1B1B', /\bnoire?\b/],
  ['bleu', 'Bleu', '#3E6DB5', /\bbleue?\b/],
  ['rouge', 'Rouge', '#A3202E', /\brouge/],
  ['vert', 'Vert', '#2E6A4F', /\bverte?\b/],
  ['multi', 'Multicolore', 'conic-gradient(#d9534f, #f0ad4e, #5cb85c, #5bc0de, #7a5cc0, #d9534f)', /multicolore/],
];
export function teintes(p) {
  const groupes = new Map();
  (p.images || []).forEach((im) => {
    const l = String(im.label || '').toLowerCase(); const t = TEINTES.find((x) => x[3].test(l)); if (!t) return;
    let g = groupes.get(t[0]); if (!g) { g = { cle: t[0], nom: t[1], fond: t[2], vues: [], porte: null }; groupes.set(t[0], g); }
    if (/^porte/.test(im.id || '')) g.porte ||= im; else g.vues.push(im);
  });
  const L = [...groupes.values()].filter((g) => g.vues.length || g.porte);
  return L.length > 1 ? L : [];
}
const pastilles = (T, attrs) => `<div class="teintes" role="group" aria-label="Couleurs disponibles">${T.map((t, k) => `<button type="button" class="teinte${k === 0 ? ' on' : ''}" ${attrs(t, k)} style="--t:${t.fond}" aria-label="Couleur : ${esc(t.nom)}" aria-pressed="${k === 0}" title="${esc(t.nom)}"></button>`).join('')}</div>`;
export const pastillesFiche = (T) => pastilles(T, (t, k) => `data-teinte-f="${k}"`);
if (typeof document !== 'undefined') document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-teinte-c]'); const c = b?.closest('.carte'); if (!c) return;
  e.preventDefault(); const a = c.querySelector('img.a'); const bb = c.querySelector('img.b');
  if (a) { a.src = b.dataset.a; a.classList.toggle('avec-b', !!b.dataset.b); }
  if (bb) { if (b.dataset.b) bb.src = b.dataset.b; bb.hidden = !b.dataset.b; }
  const lien = c.querySelector('.carte-visuel'); if (lien) lien.href = lien.href.replace(/#.*$/, '') + '#couleur=' + b.dataset.teinteC;
  c.querySelectorAll('.teinte').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
});

// ---- carte produit
export function carte(p, { ajout = true } = {}) {
  const bas = p.stock > 0 && p.stock <= 3; const T = teintes(p);
  const b = p.images?.find((im) => /^porte/.test(im.id || '')) || p.images?.[1]; const src = img(p, 0, 'mini');   // survol : une photo portée si elle existe, sinon la 2ᵉ vue
  return `<article class="carte${p.stock === 0 ? ' epuise' : ''}" data-slug="${p.slug}">
  <a class="carte-visuel" href="${urlProduit(p.slug)}" aria-label="${esc(p.nom)}">
    ${!src ? '<span class="sans-photo">Photo<br>à venir</span>' : `<img class="a${b ? ' avec-b' : ''}" src="${src}" alt="${esc(altPhoto(p, p.images?.[0]?.label))}" loading="lazy" decoding="async" width="480" height="600">`}
    ${src && b ? `<img class="b" src="${petite(asset(b.src))}" alt="" loading="lazy" decoding="async" aria-hidden="true" width="480" height="600">` : ''}
    <span class="pastilles">${p.stock === 0 ? '<i class="epuise">Épuisée</i>' : ''}${p.nouveau && p.stock > 0 ? '<i>Nouveau</i>' : ''}${bas ? `<i class="bas">Plus que ${p.stock}</i>` : ''}</span>
  </a>
  <button class="coeur" data-fav="${p.slug}" aria-pressed="${isFav(p.slug)}" aria-label="Ajouter ${esc(p.nom)} aux favoris">${icon('heart')}</button>
  <div class="carte-bas">
    <h3 class="carte-titre"><a href="${urlProduit(p.slug)}">${nom(p, '1.55rem')}</a></h3>
    <span class="carte-meta">${esc(collection(p.collection)?.nom || '')}${p.pierre ? ' · ' + esc(p.pierre) : ''}</span>
    <span class="carte-prix">${money(p.prix)}</span>
    ${T.length ? pastilles(T, (t) => `data-teinte-c="${t.cle}" data-a="${petite(asset((t.vues[0] || t.porte).src))}" data-b="${(() => { const h = t.vues.length && (t.porte || t.vues[1]); return h ? petite(asset(h.src)) : ''; })()}"`) : ''}
  </div>
  ${ajout ? (p.stock > 0 ? `<button class="carte-ajout" data-add="${p.slug}">Ajouter au panier</button>` : `<a class="carte-ajout" href="${urlProduit(p.slug)}#prevenir" style="display:grid;place-items:center">Me prévenir</a>`) : ''}
</article>`;
}

// ---- toasts
export function toast(html, ms = 3800) {
  let box = $('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.append(box); }
  const t = document.createElement('div'); t.className = 'toast'; t.innerHTML = html; box.append(t);
  setTimeout(() => { t.style.transition = 'opacity .4s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 450); }, ms);
}

// ---- apparitions au défilement
let io;
export function reveal(root = document) {
  const els = $$('.rev:not(.vu)', root);
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) { els.forEach((e) => e.classList.add('vu')); return; }
  io ||= new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('vu'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  els.forEach((e) => io.observe(e));
}

export const debounce = (fn, ms = 150) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const qs = () => new URLSearchParams(location.search);
