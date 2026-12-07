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

// ---- carte produit
export function carte(p, { ajout = true } = {}) {
  const bas = p.stock > 0 && p.stock <= 3;
  const b = p.images?.find((im) => /^porte/.test(im.id || '')) || p.images?.[1]; const src = img(p, 0, 'mini');   // survol : une photo portée si elle existe, sinon la 2ᵉ vue
  return `<article class="carte${p.stock === 0 ? ' epuise' : ''}" data-slug="${p.slug}">
  <a class="carte-visuel" href="${urlProduit(p.slug)}" aria-label="${esc(p.nom)}">
    ${!src ? '<span class="sans-photo">Photo<br>à venir</span>' : `<img class="a${b ? ' avec-b' : ''}" src="${src}" alt="Boucles d’oreilles ${esc(p.nom)}${p.matiere ? ' — ' + esc(String(p.matiere).split(',')[0].toLowerCase()) : ''}" loading="lazy" decoding="async" width="520" height="520">`}
    ${src && b ? `<img class="b" src="${asset(b.src)}" alt="" loading="lazy" decoding="async" aria-hidden="true">` : ''}
    <span class="pastilles">${p.stock === 0 ? '<i class="epuise">Épuisée</i>' : ''}${p.nouveau && p.stock > 0 ? '<i>Nouveau</i>' : ''}${bas ? `<i class="bas">Plus que ${p.stock}</i>` : ''}</span>
  </a>
  <button class="coeur" data-fav="${p.slug}" aria-pressed="${isFav(p.slug)}" aria-label="Ajouter ${esc(p.nom)} aux favoris">${icon('heart')}</button>
  <div class="carte-bas">
    <h3 class="carte-titre"><a href="${urlProduit(p.slug)}">${nom(p, '1.55rem')}</a></h3>
    <span class="carte-meta">${esc(collection(p.collection)?.nom || '')}${p.pierre ? ' · ' + esc(p.pierre) : ''}</span>
    <span class="carte-prix">${money(p.prix)}</span>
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
