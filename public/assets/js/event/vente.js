// /event/staff/vente — écran unique des vendeuses (Claire, Magali), 07/12/2026.
// Identifier une cliente (QR, recherche, ou saisie), ajouter des pièces à son panier (autant que voulu), valider, suivre la préparation,
// être prévenue quand la commande est prête, puis l'encaisser avec la caisse existante. Le panier est celui de la cliente (partagé).
import { boot, api, ApiError, syncClock, connectLive, watchHors, son, esc, $, chf, heure, articlesHtml, chipsHtml, chip, etapesCmdHtml, handle401, serverNow, mmss, ETAT_PREP, ETAT_PAIE } from './staff-common.js';
import { asset } from '../api.js';
import { randomKey, norm } from './common.js';
import { scanner } from './scanner.js';

const root = $('#contenu');
let ME = null; let C = null;            // fiche cliente ouverte
let CAT = { products: [], collections: [] };
let resultats = null; let q = ''; let message = ''; let succes = ''; let scanOn = false; let scanMsg = '';
let filtre = ''; let collection = ''; let working = false; let nouvelle = false;
let mesCommandes = []; const dejaPretes = new Set(); let alertes = [];
let form = { phone: '', notifyPref: 'email', whatsapp: '', sameNumber: true };
const keys = new Map();
const caisseUrl = (ref) => `/event/staff/caisse?o=${encodeURIComponent(ref)}`;
// encaisser = rôle « caisse » (Nolann, Claire, Magali — 09/12/2026) ; sinon on indique simplement d'envoyer la cliente à la caisse
const peutEncaisser = () => !!ME && (ME.roles.includes('caisse') || ME.roles.includes('administration'));
const aLaCaisse = '<span class="st-chip or">À régler à la caisse</span>';
const ETAT_CMD = (r) => (r.handoverState === 'handed_over' ? 'Remise' : r.payState === 'paid' ? 'Payée' : r.state === 'expired' ? 'Expirée' : r.state === 'cancelled' ? 'Annulée'
  : r.payState === 'in_progress' ? 'À la caisse' : r.unpackAt ? 'Délai passé — à régler vite' : ETAT_PREP[r.prepState] || '');

// ------------------------------------------------------------------ rendus
function accueilHtml() {
  return `<div class="st-titre"><h2>Vente</h2><button type="button" class="st-btn contour petit" id="son" aria-pressed="${son.actif}">${son.voulu ? (son.actif ? 'Son activé' : 'Son : touchez pour activer') : 'Activer le son'}</button></div>
    ${alertesHtml()}${succes ? `<p class="st-succes" role="status">${esc(succes)}</p>` : ''}${message ? `<p class="st-erreur" role="alert">${esc(message)}</p>` : ''}
    <section class="st-section"><h3 style="font-size:1.2rem">Identifier une cliente</h3>
      ${scanOn ? `<div class="st-scan"><video id="video" playsinline muted></video><div class="viseur"></div><p>${scanMsg || 'Présentez le QR de la cliente (ou d’une commande) dans le cadre'}</p></div>
        <p style="margin:.6rem 0"><button type="button" class="st-btn contour plein" data-act="stopscan">Arrêter le scan</button></p>`
        : `<button type="button" class="st-btn gros plein" data-act="scan">Scanner le QR de la cliente</button>${scanMsg ? `<p class="st-erreur" role="alert">${esc(scanMsg)}</p>` : ''}`}
      <form id="form-q" style="margin-top:1rem" novalidate><div class="st-recherche"><div class="st-champ" style="margin:0"><label for="q" class="sr-only">Prénom, nom, référence C-… ou commande R-…</label><input id="q" value="${esc(q)}" placeholder="Prénom, nom, référence (C-012) ou commande (R-008)" autocomplete="off" autocapitalize="words" enterkeyhint="search"></div><button class="st-btn" type="submit">Chercher</button></div></form>
      ${resultats ? resultatsHtml() : ''}
      ${nouvelle ? nouvelleHtml() : `<p style="margin:.9rem 0 0"><button type="button" class="st-btn contour plein" data-act="nouvelle">Saisir une nouvelle cliente</button></p>`}
    </section>
    <section class="st-section"><h3 style="font-size:1.2rem">Mes commandes (${mesCommandes.length})</h3>${mesCommandes.length ? `<div class="st-liste">${mesCommandes.map(ligneCommande).join('')}</div>` : '<p class="st-vide" style="padding:.8rem">Aucune commande validée avec vous pour l’instant.</p>'}</section>`;
}
function alertesHtml() {
  return alertes.map((a) => `<div class="st-bandeau vert vt-alerte" role="alert"><b>Commande ${esc(a.ref)} de ${esc(a.firstName)} prête !</b> ${peutEncaisser() ? `<a class="st-btn ok petit" href="${caisseUrl(a.ref)}">Encaisser</a>` : aLaCaisse} <button type="button" class="st-lien" data-vu="${a.id}">OK</button></div>`).join('');
}
function ligneCommande(r) {
  const pret = r.prepState === 'ready' && r.payState !== 'paid' && r.state === 'active';
  const temps = r.expiresAt && r.state === 'active' && r.payState !== 'paid' ? ` · <span data-expire-v="${r.expiresAt}">${mmss(r.expiresAt - serverNow())}</span>` : '';
  return `<div class="st-resultat vt-cmd${pret ? ' pret' : ''}${r.unpackAt && r.state === 'active' ? ' urgent' : ''}"><button type="button" class="vt-ouvrir" data-client-cmd="${esc(r.ref)}"><b>${esc(r.firstName)} ${esc(r.lastName || '')}</b><small>${esc(r.ref)} · ${chf(r.totalCents)} · ${esc(ETAT_CMD(r))}${temps}</small>${etapesCmdHtml(r, { compact: true })}</button>
    ${!peutEncaisser() ? (r.state === 'active' && r.payState !== 'paid' && (pret || r.unpackAt) ? aLaCaisse : '') : r.state === 'active' && r.payState !== 'paid' ? `<a class="st-btn ${pret || r.unpackAt ? 'ok' : 'contour'} petit" href="${caisseUrl(r.ref)}">${r.unpackAt ? 'Payer maintenant' : 'Encaisser'}</a>` : r.payState === 'paid' && r.handoverState !== 'handed_over' ? `<a class="st-btn contour petit" href="${caisseUrl(r.ref)}">Remettre</a>` : ''}</div>`;
}
function resultatsHtml() {
  if (!resultats.length) return '<p class="st-vide" style="padding:1rem">Aucune cliente ne correspond. Vous pouvez la saisir ci-dessous.</p>';
  return `<div class="st-liste" style="margin-top:.8rem">${resultats.map((c) => `<button type="button" class="st-resultat" data-client="${c.id}"><span><b>${esc(c.firstName)} ${esc(c.lastName || '')}</b><small>${esc(c.ref || '—')}${c.cartPairs ? ` · ${c.cartPairs} pièce(s) dans sa sélection` : ''}${c.lastOrder ? ` · commande ${esc(c.lastOrder.ref)}` : ''}${c.sellerName ? ` · avec ${esc(c.sellerName)}` : ''}</small></span><span aria-hidden="true">›</span></button>`).join('')}</div>`;
}
function nouvelleHtml() {
  return `<form id="form-nouvelle" class="vt-nouvelle" novalidate><h4>Nouvelle cliente</h4>
    <div class="vt-grille3"><div class="st-champ"><label for="n-prenom">Prénom</label><input id="n-prenom" autocomplete="off" autocapitalize="words" required maxlength="40"></div>
    <div class="st-champ"><label for="n-nom">Nom</label><input id="n-nom" autocomplete="off" autocapitalize="words" required maxlength="40"></div>
    <div class="st-champ"><label for="n-email">E-mail</label><input id="n-email" type="email" inputmode="email" autocomplete="off" required maxlength="120"></div></div>
    <p class="st-aide" style="margin:0 0 .6rem">Une référence et un QR sont créés aussitôt. Aucune pièce n’est réservée à ce stade.</p>
    <div class="st-ligne-btn"><button class="st-btn ok" type="submit" ${working ? 'disabled' : ''}>Créer la fiche</button><button type="button" class="st-btn contour" data-act="annuler-nouvelle">Annuler</button></div></form>`;
}

const prodBySku = () => new Map(CAT.products.map((p) => [p.sku, p]));
// couleur choisie dans le catalogue (10/12/2026) : c'est elle qui part dans le panier, puis en préparation et à la caisse
const choixV = new Map();
const teinteV = (p) => (p.teintes || [])[choixV.get(p.sku) || 0] || null;
const imgCouleur = (p, nom) => (nom && p.teintes?.find((t) => t.nom === nom)?.image) || p.image;
const qteSku = (sku) => (C?.cart.items || []).filter((i) => i.sku === sku).reduce((n, i) => n + i.qty, 0);
function ficheHtml() {
  const c = C.client; const P = prodBySku(); const lignes = C.cart.items.map((i) => ({ ...i, p: P.get(i.sku) })).filter((l) => l.p);
  const total = lignes.reduce((s, l) => s + l.qty * l.p.priceCents, 0);
  const autre = c.sellerId && c.sellerId !== ME.id;
  const actives = C.orders.filter((r) => r.state === 'active' || (r.payState === 'paid' && r.handoverState !== 'handed_over'));
  return `<div class="st-titre"><button type="button" class="st-btn contour petit" data-act="retour">‹ Clientes</button><button type="button" class="st-btn contour petit" data-act="refresh">Actualiser</button></div>
    ${alertesHtml()}${succes ? `<p class="st-succes" role="status">${esc(succes)}</p>` : ''}${message ? `<p class="st-erreur" role="alert">${esc(message)}</p>` : ''}
    <article class="st-carte vt-fiche"><div class="st-tete-carte"><div><h3 class="st-prenom">${esc(c.firstName)} ${esc(c.lastName || '')}</h3><span class="st-ref">${esc(c.ref || '')}</span>
      <small class="vt-qui">${esc(c.email)}${c.sellerName ? ` · accompagnée par ${esc(c.sellerName)}` : ''}${c.createdBy === 'staff' ? ' · fiche saisie par l’équipe' : ''}</small>
      ${autre ? `<button type="button" class="st-lien" data-act="reprendre">Je l’accompagne désormais</button>` : ''}</div>
      <img class="st-qr" src="/event/api/vente/client-qr.svg?id=${c.id}" width="96" height="96" alt="QR de la cliente ${esc(c.ref || '')}"></div>
    ${actives.length ? `<div class="vt-cmds"><h4>Commandes en cours</h4>${actives.map(ligneCommande).join('')}</div>` : ''}
    <section class="vt-panier" id="vt-panier" aria-label="Panier de la cliente"><h4>Panier de ${esc(c.firstName)} (${lignes.reduce((n, l) => n + l.qty, 0)})</h4>
      ${lignes.length ? `<ul class="vt-lignes">${lignes.map((l) => { const im = imgCouleur(l.p, l.couleur); const k = esc(l.couleur || ''); return `<li><span class="vt-vig">${im ? `<img src="${asset(im)}" alt="" loading="lazy">` : ''}</span><span><b>${esc(l.p.nom)}${l.p.finition ? ` (${esc(l.p.finition)})` : ''}</b>${l.couleur ? `<span class="vt-couleur">Couleur : <b>${esc(l.couleur)}</b></span>` : ''}<small>${esc(l.sku)} · ${chf(l.p.priceCents)} · ${l.p.available} dispo.</small></span>
        <span class="vt-pas"><button type="button" data-qte="${esc(l.sku)}" data-couleur="${k}" data-v="${l.qty - 1}" aria-label="Retirer une paire">−</button><output>${l.qty}</output><button type="button" data-qte="${esc(l.sku)}" data-couleur="${k}" data-v="${l.qty + 1}" aria-label="Ajouter une paire" ${qteSku(l.sku) >= l.p.available || l.qty >= 10 ? 'disabled' : ''}>+</button></span></li>`; }).join('')}</ul>
        <div class="st-total"><span>Total</span><b>${chf(total)}</b></div>` : '<p class="st-vide" style="padding:.7rem">Panier vide. Ajoutez des pièces depuis le catalogue ci-dessous.</p>'}
    </section>
    ${lignes.length ? validerHtml() : ''}
    </article>
    <section class="st-section vt-catalogue" aria-label="Catalogue"><h3 style="font-size:1.2rem">Catalogue</h3>
      <div class="vt-filtres"><div class="st-champ" style="margin:0"><label for="f-nom" class="sr-only">Chercher une création par son prénom</label><input id="f-nom" value="${esc(filtre)}" placeholder="Chercher par prénom (ex. Daniela)" autocomplete="off" enterkeyhint="search"></div>
        <select id="f-col" aria-label="Collection"><option value="">Toutes les collections</option>${CAT.collections.map((x) => `<option value="${esc(x.id)}" ${collection === x.id ? 'selected' : ''}>${esc(x.nom)}</option>`).join('')}</select></div>
      <div class="vt-grille" id="vt-grille">${grilleHtml()}</div></section>
    ${lignes.length ? `<div class="vt-barre-panier" role="region" aria-label="Panier en cours"><span><b>${lignes.reduce((n, l) => n + l.qty, 0)} pièce(s)</b> · ${chf(total)}<small>Continuez d’ajouter, puis validez</small></span><button type="button" class="st-btn ok" data-act="aller-valider">Valider la commande</button></div>` : ''}`;
}
function grilleHtml() {
  const n = norm(filtre);
  const list = CAT.products.filter((p) => (!collection || p.collection === collection) && (!n || norm(p.nom).includes(n) || norm(p.sku).includes(n)));
  if (!list.length) return '<p class="st-vide">Aucune création ne correspond.</p>';
  return list.map((p) => { const q = qteSku(p.sku); const off = p.available <= q; const t = teinteV(p); const im = t?.image || p.image;
    const qc = t ? (C?.cart.items || []).find((i) => i.sku === p.sku && (i.couleur || '') === t.nom)?.qty || 0 : q;
    const dots = (p.teintes || []).length > 1 ? `<div class="teintes" role="group" aria-label="Couleurs disponibles">${p.teintes.map((x, k) => `<button type="button" class="teinte${x === t ? ' on' : ''}" data-teinte-v="${esc(p.sku)}" data-k="${k}" style="--t:${x.fond}" aria-label="Couleur : ${esc(x.nom)}" aria-pressed="${x === t}" title="${esc(x.nom)}"></button>`).join('')}</div><span class="vt-couleur">Couleur : <b>${esc(t.nom)}</b></span>` : '';
    return `<div class="vt-produit${p.available <= 0 ? ' epuise' : ''}" data-sku="${esc(p.sku)}"><span class="vt-photo">${im ? `<img src="${asset(im)}" alt="" loading="lazy" decoding="async">` : '<span>Photo à venir</span>'}</span>
      <b>${esc(p.nom)}${p.finition ? ` <small>(${esc(p.finition)})</small>` : ''}</b><small>${chf(p.priceCents)} · ${p.available <= 0 ? 'indisponible' : p.available === 1 ? 'dernière paire' : `${p.available} disponibles`}${q ? ` · ${q} dans la sélection` : ''}</small>${dots}
      <button type="button" class="st-btn petit${qc ? ' contour' : ''}" data-ajouter="${esc(p.sku)}" data-couleur="${esc(t?.nom || '')}" ${off ? 'disabled' : ''}>${qc ? 'Une paire de plus' : 'Ajouter au panier'}</button></div>`; }).join('');
}
function validerHtml() {
  return `<form id="form-valider" class="vt-valider" novalidate><h4>Valider et transmettre à la préparation</h4>
    <div class="st-champ"><label for="v-tel">Téléphone de la cliente</label><input id="v-tel" type="tel" inputmode="tel" value="${esc(form.phone)}" autocomplete="off" required maxlength="30"></div>
    <fieldset class="st-champ" style="border:0;padding:0;margin:0"><legend>Prévenir la cliente quand c’est prêt</legend><div class="st-radios">
      <label class="st-radio"><input type="radio" name="pref" value="email" ${form.notifyPref === 'email' ? 'checked' : ''}>Par e-mail</label>
      <label class="st-radio"><input type="radio" name="pref" value="whatsapp" ${form.notifyPref === 'whatsapp' ? 'checked' : ''}>Par WhatsApp</label></div></fieldset>
    ${form.notifyPref === 'whatsapp' ? `<label class="st-coche"><input type="checkbox" id="v-meme" ${form.sameNumber ? 'checked' : ''}><span>WhatsApp sur ce même numéro</span></label>${form.sameNumber ? '' : `<div class="st-champ"><label for="v-wa">Numéro WhatsApp</label><input id="v-wa" type="tel" value="${esc(form.whatsapp)}" maxlength="30"></div>`}` : ''}
    <p class="st-aide" style="margin:0">À la validation, les pièces sont réservées et la commande part en préparation. Vous serez prévenue dès qu’elle est prête.</p>
    <button class="st-btn ok gros plein" type="submit" ${working ? 'disabled' : ''}>Valider la commande</button></form>`;
}

function render() {
  const scroll = window.scrollY; const focus = document.activeElement?.id; const pos = document.activeElement?.selectionStart;
  root.innerHTML = C ? ficheHtml() : accueilHtml();
  if (scanOn && !C) scanner.start($('#video'), onCode, (m) => { scanOn = false; scanMsg = m; scanner.stop(); render(); });
  window.scrollTo({ top: scroll, behavior: 'instant' });
  if (focus && ['f-nom', 'q'].includes(focus)) { const el = $('#' + focus); el?.focus(); try { el?.setSelectionRange(pos, pos); } catch { /* */ } }
  document.title = `${alertes.length ? `(${alertes.length}) ` : ''}Vente — MAGALAÏ`;
}

// ------------------------------------------------------------------ données
async function chargerCatalogue() { try { const c = await api('vente/catalogue'); CAT = c; syncClock(c.event?.serverNow); } catch (e) { if (handle401(e)) return; message = e.message; } }
async function dispo() { try { const a = await api('vente/availability'); for (const p of CAT.products) p.available = a.available[p.sku] ?? 0; if (a.rev !== CAT.rev) await chargerCatalogue(); } catch { /* hors ligne */ } }
async function ouvrir(id) { message = ''; succes = ''; try { C = await api(`vente/client?id=${id}`); syncClock(C.serverNow); form = { phone: '', notifyPref: 'email', whatsapp: '', sameNumber: true }; await dispo(); } catch (e) { if (handle401(e)) return; message = e.message; } render(); }
async function recharger() { if (!C) return; try { C = await api(`vente/client?id=${C.client.id}`); syncClock(C.serverNow); } catch (e) { if (handle401(e)) return; } }
async function mesCmd() {
  try {
    const r = await api('vente/mine'); mesCommandes = r.orders;
    for (const o of mesCommandes) {
      const pret = o.prepState === 'ready' && o.state === 'active' && o.payState !== 'paid';
      if (pret && !dejaPretes.has(o.id)) { dejaPretes.add(o.id); if (!first) { alertes.unshift({ id: o.id, ref: o.ref, firstName: o.firstName }); son.bip(true); } }
    }
    first = false;
  } catch (e) { if (handle401(e)) return; }
}
let first = true;
async function run(fn, ok = '') {
  if (working) return null; working = true; message = ''; succes = ''; render();
  try { const r = await fn(); succes = ok; return r; } catch (e) { if (handle401(e)) return null; message = e instanceof ApiError && e.code === 'network' ? 'Réseau indisponible : vérifiez l’état avant de recommencer.' : e.message; await recharger(); return null; } finally { working = false; render(); }
}
async function setQte(sku, qty, ajout = false, couleur = '') {
  const r = await run(() => api('vente/cart', { method: 'PUT', staff: true, body: { id: C.client.id, sku, qty, couleur } }));
  if (r) { C = r; await dispo(); if (ajout) { const p = CAT.products.find((x) => x.sku === sku); succes = `${p?.nom || sku}${couleur ? ` (${couleur.toLowerCase()})` : ''} ajoutée au panier de ${C.client.firstName}. Ajoutez d’autres pièces ou validez la commande.`; } render(); }
}
async function onCode(text) {
  scanner.stop(); scanOn = false; message = ''; scanMsg = '';
  try { C = await api('vente/scan', { method: 'POST', staff: true, body: { code: text } }); await dispo(); succes = `Cliente ${C.client.ref} retrouvée.`; } catch (e) { if (handle401(e)) return; scanMsg = e.message; }
  render();
}

// ------------------------------------------------------------------ événements
root.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'son') { await son.basculer(); render(); return; }
  if (b.dataset.vu) { alertes = alertes.filter((a) => String(a.id) !== b.dataset.vu); render(); return; }
  if (b.dataset.client) return ouvrir(Number(b.dataset.client));
  if (b.dataset.clientCmd) { try { const r = await api(`vente/clients?q=${encodeURIComponent(b.dataset.clientCmd)}`); if (r.results[0]) return ouvrir(r.results[0].id); } catch (err) { if (handle401(err)) return; message = err.message; render(); } return; }
  if (b.dataset.teinteV) { choixV.set(b.dataset.teinteV, Number(b.dataset.k) || 0); const g = $('#vt-grille'); if (g) { g.innerHTML = grilleHtml(); g.querySelector(`[data-teinte-v="${CSS.escape(b.dataset.teinteV)}"][data-k="${b.dataset.k}"]`)?.focus({ preventScroll: true }); } return; }
  if (b.dataset.qte) return setQte(b.dataset.qte, Number(b.dataset.v), false, b.dataset.couleur || '');
  if (b.dataset.ajouter) { const couleur = b.dataset.couleur || ''; const cur = C.cart.items.find((i) => i.sku === b.dataset.ajouter && (i.couleur || '') === couleur)?.qty || 0; return setQte(b.dataset.ajouter, cur + 1, true, couleur); }
  const a = b.dataset.act;
  if (a === 'scan') { scanOn = true; scanMsg = ''; message = ''; render(); }
  else if (a === 'stopscan') { scanner.stop(); scanOn = false; render(); }
  else if (a === 'nouvelle') { nouvelle = true; render(); $('#n-prenom')?.focus(); }
  else if (a === 'annuler-nouvelle') { nouvelle = false; render(); }
  else if (a === 'retour') { C = null; succes = ''; message = ''; await mesCmd(); render(); }
  else if (a === 'aller-valider') { const f = $('#form-valider'); f?.scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(() => $('#v-tel')?.focus({ preventScroll: true }), 400); }
  else if (a === 'refresh') { await recharger(); await dispo(); render(); }
  else if (a === 'reprendre') { const r = await run(() => api('vente/take-over', { method: 'POST', staff: true, body: { id: C.client.id } }), 'Vous accompagnez désormais cette cliente.'); if (r) { C = r; render(); } }
});
root.addEventListener('change', (e) => {
  if (e.target.id === 'f-col') { collection = e.target.value; const g = $('#vt-grille'); if (g) g.innerHTML = grilleHtml(); }
  else if (e.target.name === 'pref') { form.notifyPref = e.target.value; render(); }
  else if (e.target.id === 'v-meme') { form.sameNumber = e.target.checked; render(); }
});
root.addEventListener('input', (e) => {
  if (e.target.id === 'f-nom') { filtre = e.target.value; const g = $('#vt-grille'); if (g) g.innerHTML = grilleHtml(); }
  else if (e.target.id === 'v-tel') form.phone = e.target.value;
  else if (e.target.id === 'v-wa') form.whatsapp = e.target.value;
});
root.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (e.target.id === 'form-q') {
    q = $('#q').value.trim(); if (!q) { resultats = null; render(); return; }
    try { resultats = (await api(`vente/clients?q=${encodeURIComponent(q)}`)).results; message = ''; } catch (err) { if (handle401(err)) return; message = err.message; }
    render(); $('#q')?.focus();
  } else if (e.target.id === 'form-nouvelle') {
    const body = { firstName: $('#n-prenom').value, lastName: $('#n-nom').value, email: $('#n-email').value };
    const r = await run(() => api('vente/clients', { method: 'POST', staff: true, body }), 'Fiche créée : référence et QR prêts. Aucune pièce n’est réservée.');
    if (r) { C = r; nouvelle = false; await dispo(); render(); }
    else if (message && /compléter/.test(message)) message = 'Merci de compléter le prénom, le nom et une adresse e-mail valide.';
  } else if (e.target.id === 'form-valider') {
    if (!keys.has(C.client.id)) keys.set(C.client.id, randomKey(18));
    const body = { id: C.client.id, phone: form.phone, notifyPref: form.notifyPref, whatsapp: form.whatsapp, sameNumber: form.sameNumber, idemKey: keys.get(C.client.id), cartVersion: C.cart.version };
    const r = await run(() => api('vente/validate', { method: 'POST', staff: true, body }), 'Commande validée : elle est transmise à la préparation, à la caisse et à l’administration. Vous serez prévenue dès qu’elle est prête.');
    if (r) { keys.delete(C.client.id); C = r; await mesCmd(); await dispo(); render(); }
  }
});

function tick() { for (const el of root.querySelectorAll('[data-expire-v]')) el.textContent = mmss(Number(el.dataset.expireV) - serverNow()); }

(async () => {
  ME = (await boot({ roles: ['vente'], titre: 'Vente', active: 'vente' })).user;
  watchHors('Hors ligne — la sélection et les disponibilités ne sont plus actualisées.');
  await chargerCatalogue(); await mesCmd();
  const c = new URLSearchParams(location.search).get('c');   // QR de la cliente scanné avec l'appareil photo du téléphone
  if (c) { history.replaceState(null, '', location.pathname); await onCode(`?c=${c}`); } else render();
  connectLive({ onRefresh: async (s) => {
    if (['ready', 'reservation', 'paid', 'handover', 'return_required', 'new_reservation', 'poll', 'open', 'visible', 'online'].includes(s.kind)) await mesCmd();
    if (C && (['cart', 'reservation', 'ready', 'paid', 'new_reservation', 'stock', 'poll', 'open', 'visible', 'online', 'return_required', 'handover'].includes(s.kind))) { await recharger(); await dispo(); }
    const typing = ['v-tel', 'v-wa', 'n-prenom', 'n-nom', 'n-email', 'q', 'f-nom'].includes(document.activeElement?.id);
    if (!working && !typing) render();
  } });
  setInterval(tick, 1000);
})();
