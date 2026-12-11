// Accueil de La Maison de MAGALAÏ : slider « Pièces phares » (phares.js), collections, écrin (photo d'origine), nouveautés, histoire, occasions
import { initLayout, venteUrl } from '../layout.js';
import * as S from '../store.js';
import { asset } from '../api.js';
import { icon } from '../icons.js';
import { esc, $, $$, colNom, money, moneyExact, urlPage, urlProduit, urlCollection, urlBoutique, reveal, carte } from '../ui.js';
import { carousel } from '../slider.js';

await initLayout({ active: 'home' });
const reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TINTS = { essentielles: '#F3EBDD', eclatantes: '#F6E6E4', precieuses: '#F1E9D6', nomades: '#EFDCC8', audacieuses: '#F2E1DA' };
const FLECHES = `<div class="wrap car-foot"><div class="car-bar" aria-hidden="true"><i></i></div><div class="car-nav">
  <button class="car-btn car-prev" type="button" aria-label="Précédent"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 12h-15M10.5 6l-6 6 6 6"/></svg></button>
  <button class="car-btn car-next" type="button" aria-label="Suivant"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12h15M13.5 6l6 6-6 6"/></svg></button></div></div>`;
const unique = (list) => [...new Map(list.map((p) => [p.slug, p])).values()];

// ------------------------------------------------------------------ réassurance
const jours = S.state.cat?.retours?.jours ?? 3;
$('#reassure').innerHTML = [['bolt', 'Express', 'Commandé avant midi, livré le jour même'], ['truck', 'Livraison offerte', `Dès ${moneyExact(S.seuilGratuit() ?? 49.9)} (Standard)`], ['gift', 'Écrin cadeau', `${moneyExact(S.ecrinPrix())} l’écrin`], ['box', 'Échanges', `Acceptés sous ${jours} jours`]]
  .map(([i, t, s]) => `<div class="reassure-item">${icon(i)}<div><b>${t}</b><span>${s}</span></div></div>`).join('');

// ------------------------------------------------------------------ collections : une pièce emblème par collection
$('#grille-collections').innerHTML = S.collections().map((c) => {
  const p = S.produits().find((x) => x.collection === c.id && x.vedette) || S.parCollection(c.id)[0];
  return `<a class="col-carte" href="${urlCollection(c.id)}" style="--tint:${TINTS[c.id] || '#F6EFE2'}"><div class="arche">${p ? `<img src="${asset(p.images[0].src)}" alt="Boucles d’oreilles ${esc(p.nom)} — ${esc(c.nom)}" loading="lazy" width="520" height="520">` : ''}</div>
    <div>${colNom(c, 'clamp(1.8rem,2.6vw,2.5rem)')}<small>${esc(c.accroche)}</small></div><p>${esc(c.texte)}</p></a>`;
}).join('');

// ------------------------------------------------------------------ nouveautés
const nouveautes = unique([...S.produits().filter((p) => p.nouveau), ...S.produits().filter((p) => p.vedette), ...S.produits()]).filter((p) => p.images?.length).slice(0, 10);
$('#rangee-nouveautes').innerHTML = nouveautes.map((p) => carte(p)).join('');

// ------------------------------------------------------------------ mes créations (10/12/2026 : remplace « cadeaux, soirées, événements »)
// Une pièce par collection, portée par une mannequin différente (photo « porte-1 ») ; la carte « Pour offrir » reste.
const CREATIONS = [
  { slug: 'magali', t: 'Pour vos <em>soirées</em>', p: 'Une paire Éclatante, qui prend la lumière quand la nuit commence.' },
  { slug: 'claire', t: 'Au <em>bureau</em>', p: 'Un Essentiel : une élégance discrète pour les journées qui comptent.' },
  { offrir: true, t: 'Pour <em>offrir</em>', p: 'Écrin cadeau à 2.90 CHF et message personnel — livré le jour même, chez vous ou à votre bureau.', l: 'Idées cadeaux', href: urlBoutique({ occasion: 'cadeau' }) },
  { slug: 'mande', t: 'Pour vos <em>événements</em>', p: 'Une Audacieuse : mariage, cocktail, grande date, l’élégance qui reste dans les photos.' },
  { slug: 'nayla', t: 'Une touche <em>discrète</em>', p: 'Une Précieuse : un éclat fin, sans en faire trop.' },
];
const porte = (p) => p.images?.find((im) => im.id.startsWith('porte'));
$('#occ-track').innerHTML = CREATIONS.map((o) => {
  if (o.offrir) return `<a class="occ-carte occ-rouge" href="${o.href}"><div class="occ-ex">${icon('gift')}<span class="kicker">Idée cadeau</span><h3>${o.t}</h3><div class="ex-lieux"><span>${icon('home')}À la maison</span><span>${icon('office')}Au bureau</span></div><p>${esc(o.p)}</p><span class="lien">${esc(o.l)} ${icon('arrow')}</span></div></a>`;
  const p = S.bySlug(o.slug); const im = p && porte(p); if (!p || !im) return '';
  const col = S.collection(p.collection)?.nom || '';
  return `<a class="occ-carte" href="${urlProduit(p.slug)}"><img src="${asset(im.src)}" alt="${esc(`${p.nom}, ${col} — boucles d’oreilles portées`)}" loading="lazy" width="1000" height="1250">
  <div class="occ-txt"><span class="occ-col">${esc(col)}</span><h3>${o.t}</h3><p>${esc(o.p)}</p><span class="lien">Découvrir ${esc(p.nom)} ${icon('arrow')}</span></div></a>`;
}).join('');

// ------------------------------------------------------------------ vente privée (10/12/2026 : bouton remis sur l'accueil, même lien que l'en-tête)
document.querySelectorAll('[data-vp-accueil]').forEach((a) => { a.href = venteUrl(); });   // 11/12 : un 2ᵉ bouton sous le slider

const cars = new Map();

// ------------------------------------------------------------------ sliders
for (const root of $$('.car')) { root.insertAdjacentHTML('beforeend', FLECHES); cars.set(root.querySelector('.car-track'), carousel(root)); }

reveal();
