// Structure commune : annonce, en-tête + méga-menu, panier (tiroir), recherche plein écran, menu mobile, pied de page
import { asset, envoyerContact, mode } from './api.js';
import { LOGO } from './brand.js';
import { icon } from './icons.js';
import * as S from './store.js';
import { search, parse, suggestNoms, EXEMPLES, LABELS } from './search.js';
import { initI18n, LANG, PAGE_LANG } from './i18n.js';
import { remplirContacts } from './profil.js';
import './ambiance.js';
import './assistant.js';   // assistance (bulle de discussion + bouton Appeler), même condition que l'ambiance   // ambiance « Pièces phares » (active seulement si la page charge ambiance.css)
import { esc, $, $$, money, moneyExact, nom, colNom, carte, urlPage, urlProduit, urlCollection, urlBoutique, toast, reveal, debounce } from './ui.js';
import { initNomMarque } from './nom-marque.js';

const logoSvg = () => `<svg viewBox="0 0 ${LOGO.w} ${LOGO.h}" role="img" aria-label="MAGALAÏ"><path d="${LOGO.d}"/></svg>`;

function annonce() {
  return `<div class="annonce velours" id="annonce" role="region" aria-label="Informations de la boutique"><div class="annonce-msgs">
    <a class="annonce-msg is-on" href="${urlPage('livraison')}"><span class="masque-m"><b>Express à Genève</b> · commandez avant midi, livré le jour même</span><span class="a-deux masque-d"><b>Express à Genève</b> · livré le jour même<small>Commandez avant midi</small></span><i class="sep masque-m"></i><span class="masque-m">Rapide 1 à 2 jours</span><i class="sep masque-m"></i><span class="masque-m">Standard 3 à 5 jours</span></a>
    <a class="annonce-msg" href="${urlPage('occasions')}#cadeaux"><span>Un cadeau qui ne fait jamais <b>petit</b></span><i class="sep masque-m"></i><span class="masque-m">Écrin cadeau ${moneyExact(S.ecrinPrix())}</span></a>
    <a class="annonce-msg" href="${urlPage('livraison')}"><span>Livraison Standard <b>offerte dès ${moneyExact(S.seuilGratuit() ?? 49.9)}</b></span><i class="sep masque-m"></i><span class="masque-m">Échanges acceptés sous 3 jours</span></a></div></div>`;
}
const EVENT_URL = '/event';
// Le bouton « Vente privée » est TOUJOURS visible (avant, pendant et après la soirée) : avec le serveur → l'espace de la vente privée ; en aperçu statique (GitHub Pages, sans serveur) → page d'information propre, jamais de page cassée.
export const venteUrl = () => (mode() === 'serveur' ? EVENT_URL : urlPage('vente-privee'));
let evMemo = null;
/** Vente privée annoncée sur le site : affichée seulement si le module existe et n'est pas terminé (aucun lien mort). */
export function eventInfo() {
  evMemo ||= fetch(`${EVENT_URL}/api/state`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => (j?.event && j.event.phase !== 'closed' && j.event.phase !== 'none' ? j.event : null)).catch(() => null);
  return evMemo;
}
const fmtJourLong = new Intl.DateTimeFormat('fr-CH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Zurich' });
const fmtHeure = new Intl.DateTimeFormat('fr-CH', { hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Zurich' });
export const jourLong = (ms) => fmtJourLong.format(new Date(ms));
export const heureDes = (ms) => fmtHeure.format(new Date(ms)).replace(':00', ' h').replace(':', ' h ');
function initAnnonce() {
  const bar = $('#annonce'); if (!bar) return; const msgs = () => $$('.annonce-msg:not([hidden])', bar);
  let i = 0; let t = 0; let hold = false; const reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const show = (n) => { const m = msgs(); if (!m.length) return; i = (n + m.length) % m.length; m.forEach((x, k) => x.classList.toggle('is-on', k === i)); };
  const loop = () => { clearInterval(t); if (reduit) return; t = setInterval(() => { if (!hold && !document.hidden) show(i + 1); }, 5200); };
  bar.addEventListener('mouseenter', () => { hold = true; }); bar.addEventListener('mouseleave', () => { hold = false; }); bar.addEventListener('focusin', () => { hold = true; }); bar.addEventListener('focusout', () => { hold = false; });
  // la soirée est privée : ni date ni lieu sur le site public — seulement le bouton « Vente privée » (en-tête et menu mobile), toujours visible
  loop();
}

/** Choix de la langue : la même page en français, anglais, allemand (seulement avec le serveur, qui sert /en et /de) */
const NOMS_LANGUES = { fr: 'Français', en: 'English', de: 'Deutsch' };
const langues = (cls = '') => (mode() !== 'serveur' ? '' : `<nav class="langues ${cls}" aria-label="Langue">${['fr', 'en', 'de'].map((l) => `<a href="${esc(PAGE_LANG(l))}" lang="${l}" hreflang="${l === 'fr' ? 'fr-CH' : l}" title="${NOMS_LANGUES[l]}"${l === LANG ? ' aria-current="true"' : ''}>${l.toUpperCase()}</a>`).join('<span aria-hidden="true">·</span>')}</nav>`);

// Le Journal : une seule entrée discrète, français seulement (le magazine n'existe pas en /en ni /de) et seulement avec le serveur
const journalLien = (active) => (mode() === 'serveur' ? `<a href="/journal"${active === 'journal' ? ' aria-current="page"' : ''}${LANG !== 'fr' ? ' hreflang="fr" lang="fr"' : ''}>Journal</a>` : '');
function header(active) {
  const col = S.collections();
  const vit = (c) => { const p = S.produits().find((x) => x.collection === c.id && x.vedette) || S.parCollection(c.id)[0]; return p; };
  const a = (name, label, key) => `<a href="${urlPage(name)}"${active === key ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<header class="header" id="header"><div class="wrap header-in">
  <nav class="nav" aria-label="Navigation principale">
    <div class="nav-item" id="nav-boutique">
      <a class="nav-main" href="${urlPage('boutique')}"${active === 'boutique' ? ' aria-current="page"' : ''} aria-controls="mega-boutique" aria-expanded="false">Boutique</a>
      <button type="button" class="nav-caret" aria-label="Ouvrir le menu Boutique" aria-controls="mega-boutique" aria-expanded="false"><svg viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5l5 5 5-5"/></svg></button>
      <div class="mega" id="mega-boutique" role="region" aria-label="Menu Boutique">
        <div class="mega-in">
          <div class="mega-cols"><a class="mega-t" href="${urlPage('index')}#collections">Nos univers <span aria-hidden="true">→</span></a>${col.map((c) => { const p = vit(c); return `<a class="col" href="${urlCollection(c.id)}"><span class="vitrine">${p ? `<img src="${S.img(p, 0, 'mini')}" alt="${esc(`Boucles d’oreilles ${p.nom} — ${c.nom}`)}" loading="lazy">` : ''}</span>${colNom(c, '1.2rem')}<small>${esc(c.accroche)}</small></a>`; }).join('')}</div>
          <div class="mega-listes">
            <div><b>Par occasion</b>${Object.entries(LABELS.occasion).map(([k, v]) => `<a href="${urlBoutique({ occasion: k })}">${esc(v)}</a>`).join('')}</div>
            <div><b>Par forme</b>${Object.entries(LABELS.type).map(([k, v]) => `<a href="${urlBoutique({ type: k })}">${esc(v)}</a>`).join('')}</div>
            <div><b>À découvrir</b><a href="${urlBoutique({ tri: 'nouveautes' })}">Nouveautés</a><a href="${urlBoutique({ dispo: 1 })}">En stock</a><a href="${urlBoutique({ favoris: 1 })}">Mes favoris</a></div>
          </div>
        </div>
        <a class="mega-tout" href="${urlPage('boutique')}">Voir toute la boutique <span aria-hidden="true">→</span></a>
      </div>
    </div>
    ${a('occasions', 'Occasions spéciales', 'occasions')}
    ${a('livraison', 'Livraison', 'livraison')}
  </nav>
  <button class="icon-btn burger" id="btn-menu" aria-label="Ouvrir le menu">${icon('menu')}</button>
  <a class="logo" href="${urlPage('index')}" aria-label="MAGALAÏ — accueil">${logoSvg()}</a>
  <div class="actions">
    <nav class="nav nav-droite" aria-label="Le monde MAGALAÏ">${a('histoire', 'Histoire', 'histoire')}${journalLien(active)}</nav>
    ${langues('langues-haut')}
    <button class="icon-btn" id="btn-search" aria-label="Rechercher">${icon('search')}</button>
    <a class="icon-btn" href="${urlBoutique({ favoris: 1 })}" aria-label="Mes favoris">${icon('heart')}<span class="badge-n" id="n-favs" hidden>0</span></a>
    <button class="icon-btn" id="btn-cart" aria-label="Ouvrir le panier">${icon('bag')}<span class="badge-n" id="n-cart" hidden>0</span></button>
  </div></div></header>`;
}

// 09/12/2026 : formulaire de contact en bas de page (même envoi que la page Contact : message enregistré + e-mail à info@magalai.ch)
function contactPied() {
  return `<section class="wrap pied-contact" aria-labelledby="pc-titre">
    <div class="pc-intro"><h3 id="pc-titre">Une question ? <em>Écrivez-nous</em></h3><p>Une pièce, une commande, un cadeau à préparer : nous vous répondons avec plaisir.</p><a class="pc-lien" href="${urlPage('contact')}">Toutes nos coordonnées</a></div>
    <form id="form-pied-contact" class="pc-form" novalidate>
      <div class="pc-champ" data-pc="nom"><label for="pc-nom">Nom</label><input id="pc-nom" autocomplete="name" required><span class="pc-err"></span></div>
      <div class="pc-champ" data-pc="mail"><label for="pc-mail">E-mail</label><input id="pc-mail" type="email" autocomplete="email" required><span class="pc-err"></span></div>
      <div class="pc-champ pc-large" data-pc="msg"><label for="pc-msg">Votre message</label><textarea id="pc-msg" rows="3" required></textarea><span class="pc-err"></span></div>
      <div class="pc-pied"><button class="pc-envoyer" type="submit">Envoyer</button><p class="pc-retour" id="pc-retour" role="status"></p></div>
    </form></section>`;
}
function footer() {
  const c = S.state.cat.contact || {};
  return `<footer class="pied velours"><div class="filigrane" style="top:-3%">${logoSvgFill()}</div>${document.body.dataset.page === 'contact' ? '' : contactPied()}
  <div class="wrap pied-grille">
    <div><a class="logo" href="${urlPage('index')}" aria-label="MAGALAÏ">${logoSvg()}</a><p class="tagline">Every earring tells her story</p>
      <form id="form-news" novalidate><label class="sr-only" for="news-mail">Votre e-mail</label><input id="news-mail" type="email" placeholder="Recevoir les nouveautés" autocomplete="email" required><button type="submit">S’inscrire</button></form></div>
    <div><h4>Boutique</h4><ul>${S.collections().map((x) => `<li><a href="${urlCollection(x.id)}">${esc(x.nom)}</a></li>`).join('')}<li><a href="${urlBoutique({ tri: 'nouveautes' })}">Nouveautés</a></li><li><a href="${urlPage('occasions')}">Occasions spéciales</a></li></ul></div>
    <div><h4>Aide</h4><ul><li><a href="${urlPage('livraison')}">Livraison Express, Rapide, Standard</a></li><li><a href="${urlPage('livraison')}#retours">Échanges sous 3 jours</a></li><li><a href="${urlPage('retour')}">Demande de retour</a></li><li><a href="${urlPage('contact')}">Contact</a></li><li><a href="${urlPage('infos')}">Informations légales</a></li></ul></div>
    <div><h4>MAGALAÏ</h4><ul><li><a href="${urlPage('histoire')}">Notre histoire</a></li>${mode() === 'serveur' ? '<li><a href="/journal">Le Journal</a></li>' : ''}<li><a class="pied-ct" href="mailto:${esc(c.email || 'info@magalai.ch')}">${icon('mail')}${esc(c.email || 'info@magalai.ch')}</a></li><li><a class="pied-ct" href="tel:${esc((c.tel || '').replace(/\s/g, ''))}">${icon('phone')}${esc(c.tel || '')}</a></li><li><a class="pied-ct" href="https://www.instagram.com/${esc(c.instagram || '')}" target="_blank" rel="noopener" aria-label="Instagram @${esc(c.instagram || '')}">${icon('instagram')}@${esc(c.instagram || '')}</a></li></ul></div>
  </div>
  <div class="wrap pied-bas"><span>© ${new Date().getFullYear()} MAGALAÏ — Boucles d’oreilles fantaisies et précieuses · Genève, Suisse</span><span>Paiement par TWINT · Livraison suivie · Échanges sous 3 jours</span>${langues('langues-pied')}<span class="pied-ws">Fait par <a href="https://websituation.ch" target="_blank" rel="noopener">Websituation</a> · <a href="https://websituation.ch" target="_blank" rel="noopener">websituation.ch</a></span></div></footer>`;
}
function logoSvgFill() { return `<svg viewBox="0 0 ${LOGO.w} ${LOGO.h}" aria-hidden="true"><path d="${LOGO.d}"/></svg>`; }

function tiroir() {
  return `<div class="voile" id="voile"></div>
  <aside class="tiroir" id="tiroir" aria-label="Panier" aria-hidden="true"><div class="tiroir-tete velours"><h2>Mon panier</h2><button class="icon-btn" data-close aria-label="Fermer le panier">${icon('close')}</button></div>
    <div class="tiroir-corps" id="tiroir-corps"></div><div class="tiroir-pied" id="tiroir-pied"></div></aside>
  <div class="menu-mobile" id="menu-mobile" aria-hidden="true"><div style="display:flex;justify-content:space-between;align-items:center"><a class="logo" href="${urlPage('index')}" style="width:150px">${logoSvg()}</a><button class="icon-btn" data-close-menu aria-label="Fermer le menu">${icon('close')}</button></div>
    <nav><a href="${urlPage('boutique')}">Boutique</a>${S.collections().map((c) => `<a class="mm-sub" href="${urlCollection(c.id)}">${esc(c.nom)}<small>${esc(c.accroche)}</small></a>`).join('')}<a class="mm-sub" href="${urlBoutique({ tri: 'nouveautes' })}">Nouveautés</a><a href="${urlPage('occasions')}">Occasions spéciales</a><a href="${urlPage('livraison')}">Livraison</a><a href="${urlPage('histoire')}">Histoire</a>${journalLien('')}<a href="${urlPage('contact')}">Contact</a></nav>${langues('langues-menu')}</div>
  <div class="recherche" id="recherche" aria-hidden="true" role="dialog" aria-label="Recherche"><div class="recherche-in">
    <div class="recherche-haut"><span class="kicker">Rechercher</span><button class="icon-btn" data-close-search aria-label="Fermer la recherche">${icon('close')}</button></div>
    <form class="champ-recherche" id="form-recherche" role="search">${icon('search')}<input id="champ-q" type="search" placeholder="Un prénom, « zircon vert », « soirée »…" autocomplete="off" enterkeyhint="search" aria-label="Rechercher une boucle d’oreilles"></form>
    <div class="puces" id="puces-ex"></div><div class="puces" id="puces-filtres"></div>
    <p class="recherche-info" id="recherche-info"></p><div class="grille" id="recherche-res"></div></div></div>`;
}

// ------------------------------------------------------------------ panier
/** Choix de la livraison directement dans le panier (mémorisé : la page de commande le reprend) + total mis à jour */
/** Pause des livraisons (décision du 28/12/2026) : l'avis disparaît tout seul le 8 janvier 2027 */
const avisReprise = () => (Date.now() < Date.parse('2027-01-08T00:00:00+01:00') ? '<p class="avis-reprise" style="margin:.4rem 0;padding:.65rem .8rem;border:1px solid #c9a45c;background:#f4ecdf;color:#6e1423;font-size:.92rem;text-align:center">Votre commande sera livrée à partir du 8 janvier.</p>' : '');
function livraisonTiroir(sub) {
  const liv = S.livraisons(); if (!liv.length) return '';
  let mode = sessionStorage.getItem('mg.liv'); if (!liv.some((m) => m.id === mode)) mode = (liv.find((m) => m.vedette) || liv[0]).id;
  const sh = S.shipping(mode, sub); const total = sub + (sh?.frais || 0) + S.ecrinsTotal();
  return `<p class="liv-titre">Livraison</p>${avisReprise()}<div class="liv-tiroir" role="radiogroup" aria-label="Mode de livraison">${liv.map((m) => { const x = S.shipping(m.id, sub);
    return `<label class="liv-opt${m.id === mode ? ' on' : ''}"><input type="radio" name="liv-tiroir" value="${m.id}"${m.id === mode ? ' checked' : ''}><span><b>${esc(m.nom)}</b><small>${esc(m.delai)}</small></span><em>${x.frais ? moneyExact(x.frais) : 'offerte'}</em></label>`; }).join('')}</div>
    ${mode === 'express' ? `<p class="aide" style="margin:0">Express : Genève (NPA ${esc((liv.find((m) => m.id === 'express')?.zones || []).join(', ').replace('1203, 1204, 1205, 1206, 1207, 1208', '1203 à 1208'))}). Autre adresse : livraison sur devis — <a class="lien" style="display:inline" href="tel:+41798510079">appelez le +41 79 851 00 79</a> ou <a class="lien" style="display:inline" href="mailto:info@magalai.ch">écrivez à info@magalai.ch</a>.</p>` : ''}
    <div class="total-ligne"><span>Livraison ${esc(sh?.nom || '')}</span><b>${sh?.frais ? moneyExact(sh.frais) : 'offerte'}</b></div>
    <div class="total-ligne total-final"><span>Total</span><b>${moneyExact(total)}</b></div>`;
}
function renderCart() {
  const lines = S.cartLines(); const body = $('#tiroir-corps'); const foot = $('#tiroir-pied'); if (!body) return;
  if (!lines.length) {
    body.innerHTML = `<div class="vide"><span class="italique">Votre panier est vide</span><p>Laissez-vous guider : chaque boucle d’oreilles a son histoire.</p><a class="btn contour" href="${urlPage('boutique')}">Découvrir la boutique</a></div>`;
    foot.innerHTML = ''; foot.hidden = true; return;
  }
  foot.hidden = false;
  body.innerHTML = lines.map((l) => { const { p, qty } = l; return `<div class="ligne-panier" data-slug="${p.slug}" data-couleur="${esc(l.couleur || '')}">
    <a class="vignette" href="${urlProduit(p.slug)}${l.couleur ? '#couleur=' + (S.teintesDe(p).find((t) => t.nom === l.couleur)?.cle || '') : ''}"><img src="${S.imgLigne(l)}" alt="${esc(p.nom)}${l.couleur ? ' — ' + esc(l.couleur) : ''}"></a>
    <div><a href="${urlProduit(p.slug)}">${nom(p, '1.3rem')}</a><small>${esc(S.collection(p.collection)?.nom || '')}</small>${l.couleur ? `<small class="ligne-couleur">Couleur : <b>${esc(l.couleur)}</b></small>` : ''}
      <div class="qte"><button data-qty="-1" aria-label="Moins">${icon('minus', 'ic')}</button><span aria-live="polite">${qty}</span><button data-qty="1" aria-label="Plus" ${S.inCart(p.slug) >= p.stock ? 'disabled style="opacity:.35"' : ''}>${icon('plus', 'ic')}</button></div>
      <div><button class="retirer" data-remove>Retirer</button></div></div>
    <div class="prix">${money(p.prix * qty)}</div></div>`; }).join('');
  const sub = S.cartSubtotal(); const seuil = S.seuilGratuit();
  const reste = seuil != null ? Math.max(0, seuil - sub) : 0;
  foot.innerHTML = `${seuil != null ? `<div class="progress-liv"><span>${reste > 0 ? `Plus que <b>${moneyExact(reste)}</b> pour la livraison Standard offerte` : '<b>Livraison Standard offerte</b> ✓'}</span><div class="barre"><i style="width:${Math.min(100, (sub / seuil) * 100)}%"></i></div></div>` : ''}
    <div class="ecrin-ligne"><div><b>Écrin cadeau</b><small>${moneyExact(S.ecrinPrix())} l’écrin · écrin texturé et pochette en velours</small></div><div class="qte-mini" role="group" aria-label="Quantité d’écrins cadeau"><button type="button" data-ecrin="-1" aria-label="Retirer un écrin cadeau" ${S.ecrins() <= 0 ? 'disabled' : ''}>−</button><span aria-live="polite">${S.ecrins()}</span><button type="button" data-ecrin="1" aria-label="Ajouter un écrin cadeau" ${S.ecrins() >= S.cartCount() ? 'disabled' : ''}>+</button></div></div>
    <div class="total-ligne"><span>Sous-total</span><b>${moneyExact(sub)}</b></div>${S.ecrins() ? `<div class="total-ligne"><span>Écrin cadeau × ${S.ecrins()}</span><b>${moneyExact(S.ecrinsTotal())}</b></div>` : ''}
    ${livraisonTiroir(sub)}
    <a class="btn plein" href="${urlPage('commande')}">Commander</a><button class="lien" data-close style="justify-self:center">Continuer mes achats</button>`;
}
function refreshBadges() {
  const n = S.cartCount(); const b = $('#n-cart'); if (b) { b.hidden = n === 0; b.textContent = n; }
  const f = S.state.favs.length; const bf = $('#n-favs'); if (bf) { bf.hidden = f === 0; bf.textContent = f; }
}
let lastFocus = null;
function openLayer(sel, voile = true) { lastFocus = document.activeElement; const el = $(sel); el.classList.add('on'); el.setAttribute('aria-hidden', 'false'); if (voile) $('#voile').classList.add('on'); document.documentElement.style.overflow = 'hidden'; }
function closeLayers() {
  for (const sel of ['#tiroir', '#menu-mobile', '#recherche']) { const el = $(sel); el?.classList.remove('on'); el?.setAttribute('aria-hidden', 'true'); }
  $('#voile')?.classList.remove('on'); document.documentElement.style.overflow = '';
  if (lastFocus?.focus) { try { lastFocus.focus(); } catch { /* */ } }
}
export const openCart = () => { renderCart(); openLayer('#tiroir'); };
export const closeAll = closeLayers;

// ------------------------------------------------------------------ recherche
function setupSearch() {
  const input = $('#champ-q'); const res = $('#recherche-res'); const info = $('#recherche-info'); const fil = $('#puces-filtres'); const ex = $('#puces-ex');
  const renderEx = () => { ex.innerHTML = EXEMPLES.map((e) => `<button class="puce" data-q="${esc(e)}">${esc(e)}</button>`).join(''); };
  const run = () => {
    const q = input.value.trim();
    if (!q) { renderEx(); fil.innerHTML = ''; info.textContent = 'Nos pièces du moment'; res.innerHTML = S.produits().filter((p) => p.nouveau || p.vedette).slice(0, 8).map((p) => carte(p)).join(''); return; }
    const r = search(q); const noms = suggestNoms(q, 4);
    ex.innerHTML = noms.map((p) => `<a class="puce" href="${urlProduit(p.slug)}">${esc(p.nom)} →</a>`).join('');
    fil.innerHTML = [...r.filtres.map((f) => `<span class="puce filtre">${esc(f.l)}</span>`), ...(r.prix ? [`<span class="puce filtre">${r.prix.min != null ? 'dès ' + r.prix.min : ''} ${r.prix.max != null ? '≤ ' + r.prix.max + ' CHF' : ''}</span>`] : [])].join('');
    info.textContent = r.items.length ? `${r.items.length} pièce${r.items.length > 1 ? 's' : ''}${r.relaxe ? ' — aucune correspondance exacte, voici des idées proches' : ''}` : 'Aucune pièce ne correspond';
    res.innerHTML = r.items.slice(0, 12).map((p) => carte(p)).join('') + (r.items.length > 12 ? `<div style="grid-column:1/-1;text-align:center"><a class="btn contour" href="${urlBoutique({ q })}">Voir les ${r.items.length} résultats</a></div>` : '');
  };
  const open = () => { openLayer('#recherche', false); input.value = ''; run(); setTimeout(() => input.focus(), 250); };
  $('#btn-search').addEventListener('click', open);
  input.addEventListener('input', debounce(run, 110));
  $('#form-recherche').addEventListener('submit', (e) => { e.preventDefault(); const q = input.value.trim(); if (q) location.href = urlBoutique({ q }); });
  ex.addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) { input.value = b.dataset.q; run(); input.focus(); } });
  document.addEventListener('keydown', (e) => { if ((e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); open(); } });
  window.openSearch = open;
}

// ------------------------------------------------------------------ montage
export async function initLayout({ active = '' } = {}) {
  await Promise.all([S.init(), initI18n()]);
  document.body.insertAdjacentHTML('afterbegin', `<a class="skip" href="#contenu">Aller au contenu</a>${annonce()}${header(active)}`);
  document.body.insertAdjacentHTML('beforeend', `${footer()}${tiroir()}`);
  const main = $('#contenu'); if (main) main.setAttribute('tabindex', '-1');
  // en-tête : ombre au défilement
  const hd = $('#header'); const onScroll = () => hd.classList.toggle('scrolled', scrollY > 8); onScroll(); addEventListener('scroll', onScroll, { passive: true });
  // menu Boutique : survol (court délai de grâce pour ne pas se refermer en traversant), clavier, tactile (la flèche ouvre ; le mot « Boutique » mène à la boutique), Échap, clic à côté
  const ni = $('#nav-boutique');
  if (ni) {
    const main = $('.nav-main', ni), caret = $('.nav-caret', ni); let tOpen = 0, tClose = 0;
    const set = (v) => { ni.classList.toggle('open', v); caret.setAttribute('aria-expanded', String(v)); main.setAttribute('aria-expanded', String(v)); hd.classList.toggle('menu-open', v); caret.setAttribute('aria-label', v ? 'Fermer le menu Boutique' : 'Ouvrir le menu Boutique'); };
    const ouvrir = (d = 90) => { clearTimeout(tClose); clearTimeout(tOpen); tOpen = setTimeout(() => set(true), d); };
    const fermer = (d = 280) => { clearTimeout(tOpen); clearTimeout(tClose); tClose = setTimeout(() => set(false), d); };
    ni.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') ouvrir(); });
    ni.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') fermer(); });
    caret.addEventListener('click', () => { clearTimeout(tOpen); clearTimeout(tClose); set(!ni.classList.contains('open')); });
    let muet = 0;   // après Échap, le retour du focus sur la flèche ne doit pas rouvrir le menu
    ni.addEventListener('focusin', (e) => { if (Date.now() > muet && e.target.matches(':focus-visible')) ouvrir(0); });
    ni.addEventListener('focusout', (e) => { if (!ni.contains(e.relatedTarget)) fermer(120); });
    ni.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && ni.classList.contains('open')) { muet = Date.now() + 500; set(false); caret.focus(); e.stopPropagation(); }
      if (e.key === 'ArrowDown' && (e.target === caret || e.target === main)) { set(true); $('.mega a', ni)?.focus(); e.preventDefault(); }
    });
    document.addEventListener('pointerdown', (e) => { if (!ni.contains(e.target)) set(false); });
    $$('.mega a', ni).forEach((l) => l.addEventListener('click', () => set(false)));
  }
  // panier
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-ecrin]'); if (b && !b.disabled) S.setEcrins(S.ecrins() + Number(b.dataset.ecrin)); });
  $('#btn-cart').addEventListener('click', openCart);
  $('#btn-menu').addEventListener('click', () => openLayer('#menu-mobile', false));
  $('#voile').addEventListener('click', closeLayers);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLayers(); });
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-close],[data-close-menu],[data-close-search]')) { closeLayers(); return; }
    const add = t.closest('[data-add]');
    if (add) {
      const slug = add.dataset.add; const p = S.bySlug(slug);
      const choisie = add.closest('.carte')?.querySelector('.teinte.on')?.dataset.teinteC || '';   // couleur choisie sur la carte (pastilles)
      const couleur = p ? S.couleurDe(p, choisie) || S.couleurDe(p, S.teintesDe(p)[0]?.nom) : ''; const r = S.addToCart(slug, 1, couleur);
      if (r.ok) { toast(`<span>${esc(p.nom)} a rejoint votre panier</span><a href="#" data-open-cart>Voir</a>`); } else toast(r.raison === 'max' ? `Il ne reste que ${p.stock} exemplaire(s) de ${esc(p.nom)} — déjà dans votre panier.` : `${esc(p.nom)} est épuisée.`);
      return;
    }
    if (t.closest('[data-open-cart]')) { e.preventDefault(); openCart(); return; }
    const fav = t.closest('[data-fav]');
    if (fav) { e.preventDefault(); const on = S.toggleFav(fav.dataset.fav); $$(`[data-fav="${fav.dataset.fav}"]`).forEach((b) => b.setAttribute('aria-pressed', on)); toast(on ? 'Ajoutée à vos favoris' : 'Retirée de vos favoris', 1800); return; }
    const row = t.closest('.ligne-panier[data-slug]');
    if (row && t.closest('#tiroir')) {
      const slug = row.dataset.slug; const couleur = row.dataset.couleur || ''; const q = t.closest('[data-qty]');
      if (q) { S.setQty(slug, S.qtyLigne(slug, couleur) + Number(q.dataset.qty), couleur); } else if (t.closest('[data-remove]')) S.removeFromCart(slug, couleur);
    }
  });
  S.on('cart', () => { refreshBadges(); if ($('#tiroir').classList.contains('on')) renderCart(); });
  document.addEventListener('change', (e) => { if (e.target.name === 'liv-tiroir') { sessionStorage.setItem('mg.liv', e.target.value); renderCart(); } });
  S.on('favs', refreshBadges);
  refreshBadges(); setupSearch(); renderCart();
  const fpc = $('#form-pied-contact');
  if (fpc) fpc.addEventListener('submit', async (e) => {
    e.preventDefault(); const v = (id) => $('#' + id).value.trim(); let ok = true; let premier = null;
    for (const [k, id, test, msg] of [['nom', 'pc-nom', (x) => x, 'Votre nom, s’il vous plaît'], ['mail', 'pc-mail', (x) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(x), 'E-mail invalide'], ['msg', 'pc-msg', (x) => x, 'Écrivez-nous quelques mots']]) {
      const f = $(`[data-pc="${k}"]`); const good = !!test(v(id)); f.classList.toggle('invalide', !good); f.querySelector('.pc-err').textContent = good ? '' : msg; if (!good && !premier) premier = $('#' + id); ok &&= good;
    }
    if (!ok) { premier?.focus(); return; }
    const btn = $('.pc-envoyer', fpc); btn.disabled = true;
    try {
      const r = await envoyerContact({ nom: v('pc-nom'), email: v('pc-mail'), sujet: 'Message depuis le bas de page', message: v('pc-msg') });
      $('#pc-retour').textContent = r?.mailto ? 'Votre messagerie s’ouvre avec votre message : il ne reste qu’à l’envoyer.' : 'Merci, votre message est bien parti. Nous vous répondons très vite.';
      if (!r?.mailto) fpc.reset();
    } catch { $('#pc-retour').textContent = 'Une erreur est survenue. Écrivez-nous directement à info@magalai.ch.'; }
    finally { btn.disabled = false; }
  });
  $('#form-news').addEventListener('submit', async (e) => {
    e.preventDefault(); const m = $('#news-mail').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m)) { toast('Merci de vérifier votre e-mail.'); return; }
    try { await envoyerContact({ nom: m, email: m, sujet: 'Inscription newsletter', message: 'Inscription à la newsletter MAGALAÏ' }); toast('Merci, vous êtes inscrite ✓'); e.target.reset(); } catch { toast('Une erreur est survenue, réessayez.'); }
  });
  initAnnonce();
  remplirContacts();   // nom et e-mail retenus sur cet appareil
  reveal();
  initNomMarque();   // le nom MAGALAÏ en écriture Brown Sugar, partout où il apparaît dans un texte
  return S;
}
