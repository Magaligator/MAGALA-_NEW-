// Fiche produit : galerie multi-angles + zoom, prénom en Brown Sugar, stock, « me prévenir », livraison, recommandations
import { initLayout, openCart } from '../layout.js';
import * as S from '../store.js';
import { asset, demanderRetour, LANG } from '../api.js';
import { icon } from '../icons.js';
import { esc, $, $$, nom, money, urlPage, urlProduit, urlCollection, urlBoutique, toast, reveal, carte, teintes, pastillesFiche, petite, altPhoto } from '../ui.js';
import { img } from '../store.js';
import { similaires, recemmentVues } from '../reco.js';
import { LABELS } from '../search.js';

await initLayout({ active: 'boutique' });

const slug = /\/produit\/([a-z0-9-]+)/.exec(location.pathname)?.[1] || new URLSearchParams(location.search).get('p');
const p = S.bySlug(slug);
const wrap = $('#fiche-wrap');
if (!p) {
  wrap.innerHTML = `<div class="aucun"><span class="italique">Cette pièce est introuvable</span><p>Elle a peut-être changé de nom.</p><a class="btn" href="${urlPage('boutique')}">Retour à la boutique</a></div>`;
  throw new Error('produit introuvable');
}
S.pushSeen(p.slug);
const col = S.collection(p.collection);
const pierreDistincte = p.pierre && !String(p.matiere || '').toLowerCase().includes(String(p.pierre).toLowerCase());   // « Zircon » ne s'affiche pas deux fois (matière + pierre)
if (LANG === 'fr') {   // en /en et /de, le serveur a déjà posé le titre et la description dans la langue
  document.title = `${p.nom} — boucles d’oreilles ${p.matiere ? '· ' + p.matiere : ''} | MAGALAÏ`;
  document.querySelector('meta[name="description"]')?.setAttribute('content', `${p.description} ${p.personnalite || ''}`.trim());
}

// ---- galerie : les vues de la pièce, puis les photos portées (mannequin) quand elles existent
//  · photos sur fond ivoire et photos portées : pleine image ; photos détourées : posées sur le même fond ivoire
const estPortee = (im) => /^porte/.test(im.id || '');
const vues = [...(p.images || []).filter((im) => !estPortee(im)), ...(p.images || []).filter(estPortee)]
  .map((im) => ({ src: asset(im.src), label: estPortee(im) ? (im.label || 'Portée') : im.label, portee: estPortee(im), plein: estPortee(im) || /\/ivoire\/|magalai-bijoux/.test(im.src) }));
let cur = 0;
// ---- couleurs (10/12/2026) : pastilles ; un clic montre la boucle d'oreilles de cette couleur (lien des cartes : #couleur=<clé>)
const T = teintes(p);
const photosEpuisees = new Set(T.filter((t) => t.epuisee).flatMap((t) => [...t.vues, t.porte].filter(Boolean).map((im) => asset(im.src))));   // photos d'une couleur épuisée : visibles, marquées « Épuisée »
vues.forEach((v) => { v.epuisee = photosEpuisees.has(v.src); });
const vueDe = (t) => Math.max(0, vues.findIndex((v) => v.src === asset((t.vues[0] || t.porte).src)));
// ---- finitions : les pièces du même prénom (ex. Daniela dorée / argentée) — chacune garde ses photos et son stock
const finitions = S.produits().filter((x) => x.nom.toLowerCase() === p.nom.toLowerCase() && x.finition).sort((a, b) => a.ordre - b.ordre || a.ref.localeCompare(b.ref));
const libFinition = (x) => String(x.finition || '').replace(/^Doré$/i, 'Dorée').replace(/^Argenté$/i, 'Argentée');

// ---- dates de livraison estimées
const CUTOFF = 12;   // Express : commande avant midi
const jours = (d, n) => { const x = new Date(d); let k = 0; while (k < n) { x.setDate(x.getDate() + 1); if (x.getDay() !== 0 && x.getDay() !== 6) k++; } return x; };
const f = (d) => d.toLocaleDateString('fr-CH', { weekday: 'short', day: 'numeric', month: 'short' });
function estimations() {
  const now = new Date(); const ouvre = now.getDay() !== 0 && now.getDay() !== 6;
  let express;
  if (ouvre && now.getHours() < CUTOFF) { const left = new Date(now); left.setHours(CUTOFF, 0, 0, 0); const mn = Math.round((left - now) / 60000); express = `Aujourd’hui — commandez dans les ${Math.floor(mn / 60)} h ${String(mn % 60).padStart(2, '0')}`; } else express = `Demain, ${f(jours(now, 1))} (ouvrés)`;
  return { express, rapide: `${f(jours(now, 1))} – ${f(jours(now, 2))}`, standard: `${f(jours(now, 3))} – ${f(jours(now, 5))}` };
}

function renderFiche() {
  const e = estimations(); const L = S.livraisons();
  const li = (id) => L.find((x) => x.id === id);
  const epuise = p.stock === 0; const bas = p.stock > 0 && p.stock <= 3;
  const max = Math.max(1, S.resteDispo(p.slug));
  wrap.innerHTML = `
  <nav class="fil" aria-label="Fil d’Ariane" style="justify-content:flex-start"><a href="${urlPage('index')}">Accueil</a><span>/</span><a href="${urlPage('boutique')}">Boutique</a><span>/</span><a href="${urlCollection(p.collection)}">${esc(col?.nom || '')}</a><span>/</span>${esc(p.nom)}</nav>
  <div class="fiche">
    <div class="fg${vues.length > 1 ? ' avec-vignettes' : ''}" aria-label="Photos de ${esc(p.nom)}">
      ${vues.length > 1 ? `<div class="fg-vignettes" role="tablist" aria-label="Vues de ${esc(p.nom)}">${vues.map((v, i) => `<button type="button" class="fg-vignette${v.plein ? ' plein' : ''}${v.epuisee ? ' epuisee' : ''}" role="tab" data-v="${i}" aria-selected="${i === 0}" aria-label="${esc(v.label)}"><img src="${petite(v.src)}" alt="${esc(altPhoto(p, v.label))}" loading="lazy" decoding="async" width="480" height="600"></button>`).join('')}</div>` : ''}
      ${vues.length ? `<div class="fg-piste" id="fg-piste">${vues.map((v, i) => `<figure class="fg-vue${i === 0 ? ' premiere actif' : ''}${v.plein ? ' plein' : ''}"><button type="button" class="fg-agrandir" data-v="${i}" aria-label="Agrandir : ${esc(v.label)}"><img src="${v.src}"${petite(v.src) !== v.src ? ` srcset="${petite(v.src)} 480w, ${v.src} 1000w" sizes="(max-width: 900px) 100vw, 46vw"` : ''} alt="${esc(altPhoto(p, v.label))}" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async" width="1000" height="1250"></button>${v.portee ? '<span class="fg-tag">Portée</span>' : ''}${v.epuisee ? '<span class="fg-tag fg-tag-ep">Épuisée</span>' : ''}</figure>`).join('')}</div>
      ${vues.length > 1 ? `<div class="fg-points" aria-hidden="true">${vues.map((_, i) => `<i${i === 0 ? ' class="on"' : ''}></i>`).join('')}</div>` : ''}`
      : '<div class="fg-vide">Photo à venir</div>'}
    </div>
    <div class="infos">
      <a class="kicker" href="${urlCollection(p.collection)}">${esc(col?.nom || '')}</a>
      <h1 class="nom-xl">${nom(p, 'clamp(3rem,6.4vw,5.2rem)')}<span class="sr-only"> — boucles d’oreilles${p.matiere ? ' ' + esc(String(p.matiere).split(',')[0].toLowerCase()) : ''}</span></h1>
      <p class="prix-xl">${money(p.prix)}</p>
      ${T.length ? `<div class="teintes-fiche"><span class="teintes-t">Couleur : <b id="teinte-nom">${esc(T[0].nom)}</b></span>${pastillesFiche(T)}</div>` : ''}
      ${finitions.length > 1 ? `<div class="finitions" role="group" aria-label="Finition"><span class="finitions-t">Finition : <b>${esc(libFinition(p))}</b></span><div class="finitions-l">${finitions.map((x) => `<a class="finition${x.slug === p.slug ? ' on' : ''}" href="${urlProduit(x.slug)}" ${x.slug === p.slug ? 'aria-current="true"' : ''}><img src="${img(x, 0, 'mini')}" alt="" width="48" height="60"><span>${esc(libFinition(x))}</span>${x.stock === 0 ? '<small>épuisée</small>' : ''}</a>`).join('')}</div></div>` : ''}
      <p class="desc">${esc(p.description)}</p>
      ${p.personnalite ? `<p class="personnalite">« ${esc(p.personnalite)} »</p>` : ''}
      <div class="attributs">${p.matiere ? `<span>${esc(p.matiere)}</span>` : ''}${pierreDistincte ? `<span>${esc(p.pierre)}</span>` : ''}<span>${esc(S.collection(p.collection)?.accroche || '')}</span></div>
      <div class="stock-ligne ${epuise ? 'epuise' : bas ? 'bas' : ''}"><i></i>${epuise ? 'Envolée, elle a déjà trouvé sa paire d’oreilles.' : bas ? `Plus que ${p.stock} exemplaire${p.stock > 1 ? 's' : ''}` : 'En stock — prête à partir'}</div>
      ${epuise ? `<div class="prevenir" id="prevenir"><h3>Prévenez-moi de son retour</h3><p>Laissez votre e-mail : nous vous écrivons dès que ${esc(p.nom)} est de nouveau disponible.</p>
        <form id="form-prevenir" novalidate><div class="champ" style="margin:0"><label for="pv-mail">Votre e-mail</label><input id="pv-mail" type="email" autocomplete="email" required placeholder="prenom@exemple.ch"><span class="err" id="pv-err"></span></div><button class="btn plein" type="submit" style="margin-top:.8rem">Me prévenir</button></form></div>`
      : `<div class="achat"><div class="qte" id="qte"><button type="button" data-d="-1" aria-label="Moins">${icon('minus')}</button><span id="qte-val" aria-live="polite">1</span><button type="button" data-d="1" aria-label="Plus">${icon('plus')}</button></div>
         <button class="btn" id="btn-ajout" type="button">Ajouter au panier</button></div>
         <p class="aide" id="aide-stock" style="margin:.6rem 0 0">${S.inCart(p.slug) ? `${S.inCart(p.slug)} déjà dans votre panier.` : ''}</p>`}
      <section class="livraison-info" aria-label="Livraison (information)">
        <h2>Livraison en Suisse</h2>
        <p>Pour information : vous choisirez votre mode de livraison au moment de régler votre commande.</p>
        <ul>
          <li><span>Express à Genève · ${esc(li('express')?.delai || 'le jour même')}</span><span>${esc(e.express)}</span><span>${money(li('express')?.prix || 15)}</span></li>
          <li><span>Rapide · ${esc(li('rapide')?.delai || '1 à 2 jours')}</span><span>Reçue ${esc(e.rapide)}</span><span>${money(li('rapide')?.prix || 4.9)}</span></li>
          <li><span>Standard · ${esc(li('standard')?.delai || '3 à 5 jours')}</span><span>Reçue ${esc(e.standard)}${li('standard')?.gratuitDes ? ' · offerte dès CHF ' + Number(li('standard').gratuitDes).toFixed(2) : ''}</span><span>${money(li('standard')?.prix || 3.9)}</span></li>
        </ul>
      </section>
      <p class="aide" style="display:flex;gap:.6rem;align-items:center">${icon('gift')} Écrin cadeau en option : CHF 2.90 — à ajouter dans le panier, avec message personnel possible.</p>
      <div class="accordeon">
        <details open><summary>Détails</summary><div class="contenu"><dl><dt>Collection</dt><dd>${esc(col?.nom || '')}</dd>${p.matiere ? `<dt>Matière</dt><dd>${esc(p.matiere)}</dd>` : ''}${p.finition ? `<dt>Finition</dt><dd>${esc(p.finition)}</dd>` : ''}${pierreDistincte ? `<dt>Pierre</dt><dd>${esc(p.pierre)}</dd>` : ''}${(p.couleurs || []).length ? `<dt>Couleurs</dt><dd>${esc(p.couleurs.map((c) => LABELS.couleur[c] || c).join(', '))}</dd>` : ''}${p.dimensions ? `<dt>Dimensions</dt><dd>${esc(p.dimensions)}</dd>` : ''}${p.poids ? `<dt>Poids</dt><dd>${esc(p.poids)}</dd>` : ''}${p.details ? `<dt>Forme et détails</dt><dd>${esc(p.details)}</dd>` : ''}<dt>Référence</dt><dd>${esc(p.ref)}</dd></dl></div></details>
        <details><summary>Entretien</summary><div class="contenu">Rangez vos boucles d’oreilles dans leur pochette, à l’abri de l’humidité. Évitez le contact avec les parfums, les crèmes et l’eau de mer ou de piscine ; essuyez-les d’un chiffon doux après le port.</div></details>
        <details><summary>Livraison &amp; retours</summary><div class="contenu">Trois vitesses au choix : Express à Genève le jour même, Rapide en 1 à 2 jours, Standard en 3 à 5 jours (offerte dès CHF ${Number(li('standard')?.gratuitDes ?? 49.9).toFixed(2)}). Échanges acceptés sous 3 jours. <a class="lien" href="${urlPage('livraison')}" style="display:inline-flex;margin-top:.5rem">Tout savoir</a></div></details>
      </div>
      <a class="lien-3d" href="${urlPage('index')}#piece=${p.slug}">${icon('cube')} La voir dans la boutique 3D</a>
    </div>
  </div>`;
  bindGallery(); bindBuy();
  $('#barre-achat').innerHTML = `<span class="prix">${money(p.prix)}</span>${epuise ? `<a class="btn" href="#prevenir">Me prévenir</a>` : `<button class="btn" id="btn-ajout-m">Ajouter au panier</button>`}`;
  const bar = $('#barre-achat'); const target = $('.achat, .prevenir');
  if (target && 'IntersectionObserver' in window) new IntersectionObserver(([en]) => bar.classList.toggle('on', !en.isIntersecting && en.boundingClientRect.top < 0), { threshold: 0 }).observe(target);
}

// ---- agrandissement plein écran (clic / toucher) : flèches, glisser, Échap
function lightbox(i) {
  cur = i; const box = document.createElement('div'); box.className = 'fg-lb'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', `Photos de ${p.nom}`);
  const draw = () => { const v = vues[cur]; box.innerHTML = `<button type="button" class="fg-lb-x" aria-label="Fermer">×</button>${vues.length > 1 ? '<button type="button" class="fg-lb-p" aria-label="Photo précédente">‹</button><button type="button" class="fg-lb-n" aria-label="Photo suivante">›</button>' : ''}<figure class="${v.plein ? 'plein' : ''}"><img src="${v.src}" alt="Boucles d’oreilles ${esc(p.nom)} — ${esc(v.label)}"><figcaption>${esc(v.label)} · ${cur + 1} / ${vues.length}</figcaption></figure>`; box.querySelector('.fg-lb-x').focus(); };
  const go = (d) => { cur = (cur + d + vues.length) % vues.length; draw(); };
  const fermer = () => { box.hidden = true; box.replaceWith(); document.documentElement.style.overflow = ''; document.removeEventListener('keydown', key); $$('.fg-agrandir')[cur]?.focus(); };
  const key = (e) => { if (e.key === 'Escape') fermer(); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
  box.addEventListener('click', (e) => { if (e.target.closest('.fg-lb-x') || e.target === box) fermer(); else if (e.target.closest('.fg-lb-p')) go(-1); else if (e.target.closest('.fg-lb-n')) go(1); });
  let x0 = null; box.addEventListener('pointerdown', (e) => { x0 = e.clientX; }); box.addEventListener('pointerup', (e) => { if (x0 != null && Math.abs(e.clientX - x0) > 40) go(e.clientX < x0 ? 1 : -1); x0 = null; });
  document.addEventListener('keydown', key); document.documentElement.style.overflow = 'hidden'; document.body.append(box); draw();
}
// ---- ordinateur : vignettes en colonne à gauche (mosaïque) + une grande photo ; téléphone : défilement + points
function choisir(i) {
  cur = (i + vues.length) % vues.length;
  $$('.fg-vue').forEach((f, k) => f.classList.toggle('actif', k === cur));
  $$('.fg-vignette').forEach((b, k) => b.setAttribute('aria-selected', String(k === cur)));
}
let teinteK = 0;   // couleur choisie (envoyée au panier)
function choisirTeinte(k) {
  teinteK = k;
  const t = T[k]; if (!t) return; const i = vueDe(t); choisir(i);
  const piste = $('#fg-piste'); if (piste && getComputedStyle(piste).overflowX !== 'visible') piste.scrollTo({ left: i * piste.clientWidth, behavior: 'smooth' });
  $('#teinte-nom') && ($('#teinte-nom').textContent = t.nom + (t.epuisee ? ' — épuisée' : ''));
  ['#btn-ajout', '#btn-ajout-m'].forEach((s) => { const b = $(s); if (!b) return; if (t.epuisee) { b.disabled = true; b.dataset.ep = '1'; } else if (b.dataset.ep) { b.disabled = false; delete b.dataset.ep; } });
  $$('[data-teinte-f]').forEach((x) => { const on = Number(x.dataset.teinteF) === k; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
}
function bindGallery() {
  $$('[data-teinte-f]').forEach((b) => b.addEventListener('click', () => choisirTeinte(Number(b.dataset.teinteF))));
  const voulue = (location.hash.match(/couleur=([a-z-]+)/) || [])[1]; if (voulue) { const k = T.findIndex((t) => t.cle === voulue); if (k > 0) requestAnimationFrame(() => choisirTeinte(k)); }
  $$('.fg-agrandir').forEach((b) => b.addEventListener('click', () => lightbox(Number(b.dataset.v))));
  $$('.fg-vignette').forEach((b) => { b.addEventListener('click', () => choisir(Number(b.dataset.v))); b.addEventListener('mouseenter', () => choisir(Number(b.dataset.v))); });
  $('.fg-vignettes')?.addEventListener('keydown', (e) => {
    const d = ['ArrowDown', 'ArrowRight'].includes(e.key) ? 1 : ['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : 0;
    if (d) { e.preventDefault(); choisir(cur + d); $$('.fg-vignette')[cur].focus(); }
  });
  const piste = $('#fg-piste'); const pts = $$('.fg-points i');
  if (piste && pts.length) piste.addEventListener('scroll', () => { const k = Math.round(piste.scrollLeft / piste.clientWidth); pts.forEach((x, j) => x.classList.toggle('on', j === k)); }, { passive: true });   // mobile : défilement horizontal
}
function bindBuy() {
  let qty = 1; const dispo = S.resteDispo(p.slug);
  $('#qte')?.addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (!b) return; qty = Math.max(1, Math.min(Math.max(1, dispo), qty + Number(b.dataset.d))); $('#qte-val').textContent = qty; });
  const add = () => {
    if (T[teinteK]?.epuisee) { toast('Cette couleur est épuisée : choisissez-en une autre.'); return; }
    const r = S.addToCart(p.slug, qty, T[teinteK]?.nom || '');
    if (r.ok) { setTimeout(() => openCart(), 150); $('#aide-stock') && ($('#aide-stock').textContent = `${S.inCart(p.slug)} dans votre panier.`); }
    else toast(r.raison === 'max' ? `Il ne reste que ${p.stock} exemplaire(s) — déjà dans votre panier.` : 'Cette pièce est épuisée.');
  };
  $('#btn-ajout')?.addEventListener('click', add); document.addEventListener('click', (e) => { if (e.target.closest('#btn-ajout-m')) add(); });
  $('#form-prevenir')?.addEventListener('submit', async (e) => {
    e.preventDefault(); const m = $('#pv-mail').value.trim(); const err = $('#pv-err');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m)) { err.textContent = 'Merci de vérifier votre e-mail.'; return; }
    try { await demanderRetour(p.slug, m); $('#prevenir').innerHTML = `<h3>C’est noté ✓</h3><p>Nous vous écrirons à <b>${esc(m)}</b> dès que ${esc(p.nom)} sera de retour.</p>`; } catch (er) { err.textContent = er.message || 'Une erreur est survenue.'; }
  });
}

renderFiche();
$('#similaires').innerHTML = (() => {
  const sim = similaires(p, 6); const rv = recemmentVues(8, p.slug);
  return `<div class="rev"><div class="rangee-titre"><div><span class="kicker">Dans le même esprit</span><h2 class="titre-l" style="margin-top:.5rem">Vous aimerez <em>aussi</em></h2></div><a class="lien" href="${urlCollection(p.collection)}">Toute la collection ${icon('arrow')}</a></div><div class="rangee">${sim.map((x) => carte(x)).join('')}</div></div>`
    + (rv.length ? `<div class="rev" style="margin-top:3rem"><div class="rangee-titre"><h2 class="titre-l">Récemment <em>vues</em></h2></div><div class="rangee">${rv.map((x) => carte(x)).join('')}</div></div>` : '');
})();
reveal();
if (location.hash === '#prevenir') $('#prevenir')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
S.on('cart', () => { const a = $('#aide-stock'); if (a) a.textContent = S.inCart(p.slug) ? `${S.inCart(p.slug)} dans votre panier.` : ''; });
