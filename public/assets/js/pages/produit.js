// Fiche produit : galerie multi-angles + zoom, prénom en Brown Sugar, stock, « me prévenir », livraison, recommandations
import { initLayout, openCart } from '../layout.js';
import * as S from '../store.js';
import { asset, demanderRetour } from '../api.js';
import { icon } from '../icons.js';
import { esc, $, $$, nom, money, urlPage, urlProduit, urlCollection, urlBoutique, toast, reveal, carte } from '../ui.js';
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
document.title = `${p.nom} — boucles d’oreilles ${p.matiere ? '· ' + p.matiere : ''} | MAGALAÏ`;
document.querySelector('meta[name="description"]')?.setAttribute('content', `${p.description} ${p.personnalite}`);

// ---- galerie : toutes les vues + l'écrin
const vues = [...(p.images || []).map((im) => ({ src: asset(im.src), label: im.label }))];
let cur = 0;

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
    <div class="galerie">
      <div class="vignettes" role="tablist" aria-label="Vues de ${esc(p.nom)}">${vues.map((v, i) => `<button class="vignette-btn" role="tab" data-v="${i}" aria-current="${i === 0}" aria-label="${esc(v.label)}"><img src="${v.src}" alt="" loading="lazy"><span>${esc(v.label.replace('Vue d\'ensemble', 'Ensemble'))}</span></button>`).join('')}</div>
      <div class="scene" id="scene" aria-live="polite"><img id="img-main" src="${vues[0].src}" alt="Boucles d’oreilles ${esc(p.nom)} — ${esc(vues[0].label)}" width="900" height="900"><div class="zoom" aria-hidden="true"></div>
        <span class="indic"><span class="deux-points"><i></i><i></i></span><span id="indic-txt">${esc(vues[0].label)}</span> · ${vues.length} vues</span></div>
    </div>
    <div class="infos">
      <a class="kicker" href="${urlCollection(p.collection)}">${esc(col?.nom || '')}</a>
      <h1 class="nom-xl">${nom(p, 'clamp(3rem,6.4vw,5.2rem)')}<span class="sr-only"> — boucles d’oreilles${p.matiere ? ' ' + esc(String(p.matiere).split(',')[0].toLowerCase()) : ''}</span></h1>
      <p class="prix-xl">${money(p.prix)} <small style="font-size:.7rem;letter-spacing:.14em;color:var(--gris);font-weight:400">TVA incluse</small></p>
      <p class="desc">${esc(p.description)}</p>
      <p class="personnalite">« ${esc(p.personnalite)} »</p>
      <div class="attributs">${p.matiere ? `<span>${esc(p.matiere)}</span>` : ''}${pierreDistincte ? `<span>${esc(p.pierre)}</span>` : ''}<span>${esc(S.collection(p.collection)?.accroche || '')}</span></div>
      <div class="stock-ligne ${epuise ? 'epuise' : bas ? 'bas' : ''}"><i></i>${epuise ? 'Épuisée pour le moment' : bas ? `Plus que ${p.stock} exemplaire${p.stock > 1 ? 's' : ''}` : 'En stock — prête à partir'}</div>
      ${epuise ? `<div class="prevenir" id="prevenir"><h3>Prévenez-moi de son retour</h3><p>Laissez votre e-mail : nous vous écrivons dès que ${esc(p.nom)} est de nouveau disponible.</p>
        <form id="form-prevenir" novalidate><div class="champ" style="margin:0"><label for="pv-mail">Votre e-mail</label><input id="pv-mail" type="email" autocomplete="email" required placeholder="prenom@exemple.ch"><span class="err" id="pv-err"></span></div><button class="btn plein" type="submit" style="margin-top:.8rem">Me prévenir</button></form></div>`
      : `<div class="achat"><div class="qte" id="qte"><button type="button" data-d="-1" aria-label="Moins">${icon('minus')}</button><span id="qte-val" aria-live="polite">1</span><button type="button" data-d="1" aria-label="Plus">${icon('plus')}</button></div>
         <button class="btn" id="btn-ajout" type="button">Ajouter au panier</button></div>
         <p class="aide" id="aide-stock" style="margin:.6rem 0 0">${S.inCart(p.slug) ? `${S.inCart(p.slug)} déjà dans votre panier.` : ''}</p>`}
      <div class="mini-livraison" aria-label="Livraison">
        <div class="mini-liv vedette">${icon('bolt')}<div><b>EXPRESS · ${esc(li('express')?.delai || 'le jour même')}</b><small>${esc(e.express)} · à la maison ou au bureau</small></div><span>${money(li('express')?.prix || 15)}</span></div>
        <div class="mini-liv">${icon('clock')}<div><b>RAPIDE · ${esc(li('rapide')?.delai || '1 à 2 jours')}</b><small>Reçue ${esc(e.rapide)}</small></div><span>${money(li('rapide')?.prix || 4.9)}</span></div>
        <div class="mini-liv">${icon('truck')}<div><b>STANDARD · ${esc(li('standard')?.delai || '3 à 5 jours')}</b><small>Reçue ${esc(e.standard)}${li('standard')?.gratuitDes ? ' · offerte dès CHF ' + Number(li('standard').gratuitDes).toFixed(2) : ''}</small></div><span>${money(li('standard')?.prix || 3.9)}</span></div>
      </div>
      <p class="aide" style="display:flex;gap:.6rem;align-items:center">${icon('gift')} Écrin cadeau en option : CHF 2.90 — à ajouter dans le panier, avec message personnel possible.</p>
      <div class="accordeon">
        <details open><summary>Détails</summary><div class="contenu"><dl><dt>Collection</dt><dd>${esc(col?.nom || '')}</dd>${p.matiere ? `<dt>Matière</dt><dd>${esc(p.matiere)}</dd>` : ''}${p.finition ? `<dt>Finition</dt><dd>${esc(p.finition)}</dd>` : ''}${pierreDistincte ? `<dt>Pierre</dt><dd>${esc(p.pierre)}</dd>` : ''}${(p.couleurs || []).length ? `<dt>Couleurs</dt><dd>${esc(p.couleurs.map((c) => LABELS.couleur[c] || c).join(', '))}</dd>` : ''}${p.dimensions ? `<dt>Dimensions</dt><dd>${esc(p.dimensions)}</dd>` : ''}${p.poids ? `<dt>Poids</dt><dd>${esc(p.poids)}</dd>` : ''}${p.details ? `<dt>Forme et détails</dt><dd>${esc(p.details)}</dd>` : ''}<dt>Référence</dt><dd>${esc(p.ref)}</dd></dl></div></details>
        <details><summary>Entretien</summary><div class="contenu">Rangez vos boucles d’oreilles dans leur pochette, à l’abri de l’humidité. Évitez le contact avec les parfums, les crèmes et l’eau de mer ou de piscine ; essuyez-les d’un chiffon doux après le port.</div></details>
        <details><summary>Livraison &amp; retours</summary><div class="contenu">Trois vitesses au choix : Express le jour même, Rapide en 1 à 2 jours, Standard en 3 à 5 jours (offerte dès CHF ${Number(li('standard')?.gratuitDes ?? 49.9).toFixed(2)}). Échanges acceptés sous 3 jours. <a class="lien" href="${urlPage('livraison')}" style="display:inline-flex;margin-top:.5rem">Tout savoir</a></div></details>
      </div>
      <a class="lien-3d" href="${urlPage('index')}#piece=${p.slug}">${icon('cube')} La voir dans la boutique 3D</a>
    </div>
  </div>`;
  bindGallery(); bindBuy();
  $('#barre-achat').innerHTML = `<span class="prix">${money(p.prix)}</span>${epuise ? `<a class="btn" href="#prevenir">Me prévenir</a>` : `<button class="btn" id="btn-ajout-m">Ajouter au panier</button>`}`;
  const bar = $('#barre-achat'); const target = $('.achat, .prevenir');
  if (target && 'IntersectionObserver' in window) new IntersectionObserver(([en]) => bar.classList.toggle('on', !en.isIntersecting && en.boundingClientRect.top < 0), { threshold: 0 }).observe(target);
}

function show(i) {
  cur = (i + vues.length) % vues.length; const v = vues[cur];
  const im = $('#img-main'); im.style.opacity = 0;
  setTimeout(() => { im.src = v.src; im.alt = `Boucles d’oreilles ${p.nom} — ${v.label}`; im.classList.toggle('ecrin', !!v.ecrin); im.style.opacity = 1; }, 140);
  $('.scene .zoom').style.backgroundImage = v.ecrin ? 'none' : `url(${v.src})`; $('#indic-txt').textContent = v.label;
  $$('.vignette-btn').forEach((b, k) => b.setAttribute('aria-current', k === cur));
}
function bindGallery() {
  const scene = $('#scene'); const zoom = $('.scene .zoom');
  zoom.style.backgroundImage = `url(${vues[0].src})`; zoom.style.backgroundSize = 'auto 170%';
  $$('.vignette-btn').forEach((b) => b.addEventListener('click', () => show(Number(b.dataset.v))));
  scene.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || vues[cur].ecrin) return;
    const r = scene.getBoundingClientRect(); zoom.style.backgroundPosition = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`; scene.classList.add('zoom-on');
  });
  scene.addEventListener('pointerleave', () => scene.classList.remove('zoom-on'));
  // glisser pour changer de vue (tactile) + flèches clavier
  let x0 = null; scene.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
  scene.addEventListener('pointerup', (e) => { if (x0 != null && e.pointerType !== 'mouse' && Math.abs(e.clientX - x0) > 40) show(cur + (e.clientX < x0 ? 1 : -1)); x0 = null; });
  scene.setAttribute('tabindex', '0'); scene.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') show(cur + 1); if (e.key === 'ArrowLeft') show(cur - 1); });
}
function bindBuy() {
  let qty = 1; const dispo = S.resteDispo(p.slug);
  $('#qte')?.addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (!b) return; qty = Math.max(1, Math.min(Math.max(1, dispo), qty + Number(b.dataset.d))); $('#qte-val').textContent = qty; });
  const add = () => {
    const r = S.addToCart(p.slug, qty);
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
