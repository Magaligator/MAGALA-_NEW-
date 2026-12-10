// /event/selection — « Mes coups de cœur » (sélection enregistrée par le serveur) puis « Réserver ma sélection » :
// l'identité vient de la porte d'entrée (pas de ressaisie, correction possible) ; on ne demande que le téléphone et la façon d'être prévenue.
// La validation réserve TOUT ou RIEN, en une transaction ; aucune échéance tant que l'équipe n'a pas marqué la commande « prête ».
import { asset } from '../api.js';
import { api, ApiError, catalog, sel, guest, passes, onChange, loadGuest, renderHeader, watchOnline, toast, nomHtml, esc, $, randomKey, etapesHtml, sansSaut } from './common.js';
import { T, chf, quand } from './textes.js';

const root = $('#contenu');
let DATA = { products: [], collections: [], event: null };
let step = 'recap';            // recap | form
let conflicts = new Map();     // sku -> { available, name } renvoyés par le serveur lors d'une confirmation refusée
let erreur = ''; let info = ''; let submitting = false; let errs = {}; let corriger = false;

const phase = () => DATA.event?.phase || 'none';
const prod = (sku) => DATA.products.find((p) => p.sku === sku);
const colNom = (id) => DATA.collections.find((c) => c.id === id)?.nom || '';
const lines = () => sel.read().items.map((i) => ({ ...i, p: prod(i.sku) }));
const total = () => lines().reduce((s, l) => s + (l.p ? l.p.priceCents * l.qty : 0), 0);
const prepMin = () => DATA.event?.prepMinutes || 10; const retraitMin = () => DATA.event?.pickupMinutes || 30;

let lastSig = '';
async function load({ force = false } = {}) {
  try { DATA = await catalog.refresh({ force }); const sig = catalog.signature(); if (force || sig !== lastSig) { lastSig = sig; render(); } } catch { render(); }
}

// ------------------------------------------------------------------ rendu
function vignette(p, couleur) {
  const im = (couleur && p?.teintes?.find((t) => t.nom === couleur)?.image) || p?.image;   // photo de la couleur choisie
  return `<div class="ev-vignette">${im ? `<img src="${asset(im)}" alt="" width="120" height="120" loading="lazy">` : `<span class="sans-photo">${T.photoAVenir}</span>`}</div>`;
}
const totalSku = (sku) => sel.qty(sku);   // toutes couleurs confondues : le stock est commun à la création
function ligneHtml(l) {
  const p = l.p; const c = conflicts.get(l.sku);
  if (!p) return `<li class="ev-ligne"><div class="ev-vignette"><span class="sans-photo">${T.photoAVenir}</span></div><div><span class="ev-sku">${esc(l.sku)}</span><div class="ev-alerte-ligne">${T.indisponible}</div><div class="ev-ligne-bas"><button type="button" class="ev-retirer" data-del="${esc(l.sku)}">${T.retirer}</button></div></div></li>`;
  const dispo = c ? c.available : p.available; const tot = totalSku(l.sku); const trop = tot > dispo; const off = dispo <= 0; const k = esc(l.couleur || '');
  return `<li class="ev-ligne" data-sku="${esc(l.sku)}" data-couleur="${k}">${vignette(p, l.couleur)}<div>
    <div style="display:flex;justify-content:space-between;gap:.6rem;align-items:start"><div>${nomHtml(p, '1.35rem')}<small>${p.finition ? `Finition ${esc(p.finition)} · ` : ''}${esc(colNom(p.collection))} · <span class="ev-nw">${esc(p.sku)}</span></small>${l.couleur ? `<small class="ev-couleur">${T.couleur} : <b>${esc(l.couleur)}</b></small>` : ''}</div><b class="prix">${chf(p.priceCents * l.qty)}</b></div>
    ${trop || off ? `<div class="ev-alerte-ligne" role="alert">${off ? T.indisponible : T.dispoChange}${!off ? ` (${T.disponibles(dispo)})` : ''}</div>` : ''}
    ${p.available === 1 && !off ? `<small style="color:var(--bordeaux);font-weight:700">${T.derniere}</small>` : ''}
    <div class="ev-ligne-bas"><div class="ev-pas" role="group" aria-label="${T.quantite} — ${esc(p.nom)}"><button type="button" data-moins="${esc(l.sku)}" aria-label="${T.moins}">−</button><output aria-live="polite">${l.qty}</output><button type="button" data-plus="${esc(l.sku)}" aria-label="${T.plus}" ${tot >= dispo ? 'disabled' : ''}>+</button></div>
      <button type="button" class="ev-retirer" data-del="${esc(l.sku)}">${T.retirer}</button></div></div></li>`;
}
function phaseMessage() {
  if (phase() === 'before') return T.pasCommence(quand(DATA.event.startsAt));
  if (phase() === 'closed') return T.terminee;
  if (['draft', 'none'].includes(phase())) return T.pasOuverte;
  return '';
}
function recapAside() {
  const msg = phaseMessage();
  return `<div class="ev-stick"><div class="ev-total"><span>${T.total}</span><b>${chf(total())}</b></div>
    <p class="ev-note" role="note">${T.notePermanente}</p>
    ${msg ? `<p class="ev-etat" role="status" style="margin:.8rem 0">${esc(msg)}</p>` : ''}
    ${conflictList().length ? conflictBlock() : ''}
    ${info ? `<p class="ev-note discrete" role="status">${esc(info)}</p>` : ''}
    <button type="button" class="ev-btn" id="reserver" ${phase() !== 'open' || conflictList().length ? 'disabled' : ''}>${T.reserver}</button>
    <p style="text-align:center;margin-top:1rem"><a class="ev-lien-texte" href="/event/boutique">${T.poursuivre}</a></p></div>`;
}
const conflictList = () => lines().filter((l, i, L) => { const c = conflicts.get(l.sku); const p = l.p; if (L.findIndex((x) => x.sku === l.sku) !== i) return false; const tot = totalSku(l.sku); return !p || (c ? tot > c.available : tot > p.available); });
function conflictBlock() {
  return `<div class="ev-alerte" role="alert"><b>${T.dispoChange}</b><ul>${conflictList().map((l) => { const c = conflicts.get(l.sku); const a = c ? c.available : (l.p?.available ?? 0); return `<li>${esc(l.p?.nom || c?.name || l.sku)} — ${a <= 0 ? T.indisponible : T.disponibles(a)}</li>`; }).join('')}</ul>
    <button type="button" class="ev-btn contour petit" id="ajuster">${T.ajusterSelection}</button></div>`;
}
function champHtml(id, label, { type = 'text', auto = '', mode = '', max = 60, value = '' } = {}) {
  const er = errs[id];
  return `<div class="ev-champ-texte"><label for="${id}">${label}</label><input id="${id}" name="${id}" type="${type}" ${mode ? `inputmode="${mode}"` : ''} autocomplete="${auto}" maxlength="${max}" value="${esc(value)}" ${er ? `aria-invalid="true" aria-describedby="e-${id}"` : ''} required>
    ${er ? `<p class="ev-erreur" id="e-${id}" role="alert">${er}</p>` : ''}</div>`;
}
function identiteBloc() {
  const g = guest.data || {};
  if (corriger) return `<fieldset class="ev-identite"><legend class="ev-aide" style="margin:0 0 .4rem">${T.corrigerIdentite}</legend>
    ${champHtml('prenom', T.prenom, { auto: 'given-name', max: 40, value: g.firstName })}${champHtml('nom', T.nom, { auto: 'family-name', max: 40, value: g.lastName })}
    ${champHtml('email', T.email, { type: 'email', auto: 'email', mode: 'email', max: 120, value: g.email })}</fieldset>`;
  return `<p class="ev-identite-rappel"><span>${esc(T.identiteRappel(g.firstName || '', g.lastName || '', g.email || ''))}</span> <button type="button" class="ev-lien-texte" id="corriger">${T.corrigerIdentite}</button></p>`;
}
function formAside() {
  const s = sel.read(); const pref = ['whatsapp', 'email'].includes(s.notifyPref) ? s.notifyPref : ''; const meme = s.sameNumber === true;   // aucun choix présélectionné ; case « même numéro » décochée par défaut (09/12/2026)
  return `<form class="ev-form ev-stick" id="form" novalidate autocomplete="on">
    <h2>${T.titreCheckout}</h2>
    ${identiteBloc()}
    ${champHtml('tel', T.telephone, { type: 'tel', auto: 'tel', mode: 'tel', max: 30, value: s.phone })}
    <label class="ev-coche-ligne"><input type="checkbox" id="meme" ${meme ? 'checked' : ''}> <span>${T.memeNumero}</span></label>
    ${meme ? '' : champHtml('wa', T.whatsapp, { type: 'tel', auto: 'tel', mode: 'tel', max: 30, value: s.whatsapp })}
    <fieldset class="ev-choix" style="margin-top:1rem" ${errs.pref ? 'aria-invalid="true" aria-describedby="e-pref"' : ''}><legend><h3 style="margin:0 0 .6rem">${T.prevenirTitre}</h3></legend>
      ${['whatsapp', 'email'].map((k) => `<label class="ev-option court"><input type="radio" name="pref" value="${k}" ${pref === k ? 'checked' : ''} required><b>${T.prevenir[k].titre}</b><span>${T.prevenir[k].texte}</span></label>`).join('')}
      ${errs.pref ? `<p class="ev-erreur" id="e-pref" role="alert">${T.prevenirRequis}</p>` : ''}
    </fieldset>
    ${pref === 'email' && !corriger ? `<div class="ev-mail-notif" style="margin-top:1rem">${champHtml('mailnotif', T.mailNotif, { type: 'email', auto: 'email', mode: 'email', max: 120, value: s.mailNotif ?? guest.data?.email ?? '' })}<p class="ev-aide" style="margin-top:-.4rem">${T.mailNotifAide}</p></div>` : ''}
    <p class="ev-aide">${T.contactAide}</p>
    ${etapesHtml({ prep: prepMin(), retrait: retraitMin(), compact: true })}
    <div class="ev-total" style="margin-top:1rem"><span>${T.selectionTitre}</span><b>${chf(total())}</b></div>
    <p class="ev-mention">${T.mentionAvantBouton(retraitMin())}</p>
    ${erreur ? `<p class="ev-alerte" role="alert">${esc(erreur)}</p>` : ''}
    ${conflictList().length ? conflictBlock() : ''}
    <button type="submit" class="ev-btn or" id="confirmer" ${submitting || phase() !== 'open' || conflictList().length ? 'disabled' : ''}>${submitting ? T.confirmationEnCours : T.confirmer}</button>
    <p style="text-align:center;margin-top:1rem"><button type="button" class="ev-lien-texte" id="retour">${T.retourSelection}</button></p></form>`;
}
function render() { sansSaut(dessiner); }
function dessiner() {
  renderHeader({ event: DATA.event, active: 'selection' });
  const ls = lines();
  if (!ls.length && !submitting) {
    root.innerHTML = `<div class="ev-page-titre"><h1 class="titre">${T.selection}</h1></div>
      ${info ? `<p class="ev-note discrete" role="status" style="max-width:560px;margin:0 auto 1rem">${esc(info)}</p>` : ''}
      <div class="ev-vide"><span class="italique">${T.selectionVide}</span><a class="ev-btn" href="/event/boutique" style="max-width:320px;margin:0 auto">${T.decouvrirCreations}</a></div>`;
    return;
  }
  const focusId = document.activeElement?.id; const val = readForm();
  root.innerHTML = `<div class="ev-page-titre"><h1 class="titre">${step === 'form' ? T.finaliser : T.selectionTitre}</h1></div>
    <div class="ev-colonnes"><section aria-label="${T.selectionTitre}"><ul>${ls.map(ligneHtml).join('')}</ul></section><aside>${step === 'form' ? formAside() : recapAside()}</aside></div>`;
  if (val) restoreForm(val);
  if (focusId && $(`#${focusId}`)) $(`#${focusId}`).focus({ preventScroll: true });   // ne ramène jamais la page vers le champ (09/12/2026)
}
const CHAMPS = ['prenom', 'nom', 'email', 'tel', 'wa', 'mailnotif'];
function readForm() { const f = $('#form'); if (!f) return null; const v = {}; for (const c of CHAMPS) v[c] = f[c]?.value; return v; }
function restoreForm(v) { const f = $('#form'); if (!f) return; for (const c of CHAMPS) if (v[c] != null && f[c] && f[c] !== document.activeElement) f[c].value = v[c]; }

// ------------------------------------------------------------------ actions
const onError = (err) => toast(err?.code === 'unavailable' ? T.toutesDansSelection : T.erreurReseau);
root.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const sku = b.dataset.plus || b.dataset.moins || b.dataset.del;
  if (sku) {
    const couleur = b.closest('[data-couleur]')?.dataset.couleur || '';
    const l = lines().find((x) => x.sku === sku); const c = conflicts.get(sku); const max = c ? c.available : (l?.p?.available ?? 0); const q = sel.qty(sku, couleur);
    if (b.dataset.plus && totalSku(sku) < max) sel.set(sku, q + 1, { onError, couleur }); else if (b.dataset.moins) sel.set(sku, q - 1, { onError, couleur }); else if (b.dataset.del) { sel.set(sku, 0, { onError, couleur }); if (!sel.qty(sku)) conflicts.delete(sku); }
    info = ''; render(); return;
  }
  if (b.id === 'reserver') { step = 'form'; info = ''; erreur = ''; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); $('#tel')?.focus(); }
  else if (b.id === 'retour') { step = 'recap'; erreur = ''; saveDraft(); render(); }
  else if (b.id === 'ajuster') ajuster();
  else if (b.id === 'corriger') { saveDraft(); corriger = true; render(); $('#prenom')?.focus(); }
});
root.addEventListener('change', (e) => {
  if (e.target.name === 'pref') { saveDraft(); sel.patch({ notifyPref: e.target.value }); render(); }
  else if (e.target.id === 'meme') { saveDraft(); sel.patch({ sameNumber: e.target.checked }); render(); if (!e.target.checked) $('#wa')?.focus({ preventScroll: true }); }
});
const VALIDE = {
  prenom: (v) => NAME_RE.test(v.replace(/\s+/g, ' ').trim()), nom: (v) => NAME_RE.test(v.replace(/\s+/g, ' ').trim()),
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()), mailnotif: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()), tel: (v) => v.replace(/\D/g, '').length >= 9, wa: (v) => v.replace(/\D/g, '').length >= 9,
};
root.addEventListener('input', (e) => {
  const id = e.target.id; if (!VALIDE[id]) return;
  if (id === 'tel') sel.patch({ phone: e.target.value }); if (id === 'wa') sel.patch({ whatsapp: e.target.value }); if (id === 'mailnotif') sel.patch({ mailNotif: e.target.value });
  if (errs[id] && VALIDE[id](e.target.value)) { delete errs[id]; e.target.removeAttribute('aria-invalid'); $(`#e-${id}`)?.remove(); }   // corrigé : l'erreur disparaît aussitôt (le curseur reste en place)
});
root.addEventListener('submit', (e) => { e.preventDefault(); confirmer(); });
function saveDraft() { const f = $('#form'); if (!f) return; sel.patch({ ...(f.tel ? { phone: f.tel.value } : {}), ...(f.wa ? { whatsapp: f.wa.value } : {}), ...(f.mailnotif ? { mailNotif: f.mailnotif.value } : {}) }); }

/** Ajuste la sélection aux disponibilités réelles — la cliente doit ensuite confirmer de nouveau (jamais de réservation partielle sans son accord) */
async function ajuster() {
  const pris = new Map();   // le serveur rabote aussi, toutes couleurs confondues
  const next = lines().map((l) => { const c = conflicts.get(l.sku); const max = (c ? c.available : (l.p?.available ?? 0)) - (pris.get(l.sku) || 0); const q = Math.max(0, Math.min(l.qty, max)); pris.set(l.sku, (pris.get(l.sku) || 0) + q); return { sku: l.sku, couleur: l.couleur || '', qty: q }; }).filter((i) => i.qty > 0);
  try { await sel.replace(next); conflicts = new Map(); erreur = ''; info = T.ajusteeInfo; step = 'recap'; } catch { erreur = T.erreurReseau; }
  render();
}

const NAME_RE = /^[\p{L}][\p{L}\p{M}'’.\- ]{0,39}$/u;
async function confirmer() {
  if (submitting) return;                                  // double clic : une seule demande en vol (et le serveur est idempotent)
  const f = $('#form'); const val = (c) => (f?.[c]?.value || '').replace(/\s+/g, ' ').trim();
  const s = sel.read(); const pref = f?.querySelector('input[name="pref"]:checked')?.value || ''; const meme = !!f?.meme?.checked;
  errs = {};
  if (corriger) { for (const c of ['prenom', 'nom', 'email']) if (!VALIDE[c](val(c))) errs[c] = { prenom: T.prenomRequis, nom: T.nomRequis, email: T.emailRequis }[c]; }
  if (!VALIDE.tel(val('tel'))) errs.tel = T.telephoneRequis;
  if (!meme && !VALIDE.wa(val('wa'))) errs.wa = T.whatsappRequis;
  if (!pref) errs.pref = T.prevenirRequis;
  const mailNotif = pref === 'email' && !corriger && f?.mailnotif ? val('mailnotif').toLowerCase() : '';
  if (f?.mailnotif && pref === 'email' && !corriger && !VALIDE.mailnotif(mailNotif)) errs.mailnotif = T.emailRequis;
  sel.patch({ phone: val('tel'), whatsapp: val('wa'), notifyPref: pref, sameNumber: meme });
  if (Object.keys(errs).length) { erreur = ''; render(); ($('[aria-invalid]') || $('.ev-erreur'))?.scrollIntoView({ block: 'center' }); ($('input[aria-invalid]') || $('[aria-invalid] input'))?.focus({ preventScroll: true }); return; }
  if (!navigator.onLine) { erreur = T.erreurReseau; render(); return; }
  submitting = true; erreur = ''; render();
  try {
    if (corriger) {                                        // correction explicite de l'identité déclarée (enregistrée sur la session, avant la commande)
      const r = await api('guest/me', { method: 'PUT', body: { firstName: val('prenom'), lastName: val('nom'), email: val('email').toLowerCase() } });
      guest.data = r.guest; corriger = false;
    } else if (mailNotif && mailNotif !== (guest.data?.email || '').toLowerCase()) {   // e-mail de suivi modifié : enregistré sur la session avant la commande
      const r = await api('guest/me', { method: 'PUT', body: { firstName: guest.data?.firstName || '', lastName: guest.data?.lastName || '', email: mailNotif } });
      guest.data = r.guest; sel.patch({ mailNotif: null });
    }
    await sel.settled();                                   // les dernières modifications de la sélection sont arrivées au serveur
    const cur = sel.read();
    const fp = JSON.stringify([cur.phone.replace(/\D/g, ''), pref, meme, meme ? '' : cur.whatsapp.replace(/\D/g, ''), cur.version, cur.items.slice().sort((a, b) => a.sku.localeCompare(b.sku))]);
    const attempt = s.attempt && s.attempt.fp === fp ? s.attempt : { fp, idemKey: randomKey(18) };   // même clé tant que rien ne change : un nouvel envoi ne peut pas créer de doublon
    sel.patch({ attempt });
    const r = await api('reservations', { method: 'POST', body: { phone: cur.phone, notifyPref: pref, sameNumber: meme, whatsapp: meme ? cur.phone : cur.whatsapp, cartVersion: cur.version, idemKey: attempt.idemKey } });
    passes.add(r.token, guest.data?.firstName || ''); sel.patch({ attempt: null }); sel.clear();
    location.assign(`/event/pass#${r.token}`);
  } catch (e) {
    submitting = false;
    if (e instanceof ApiError && e.code === 'unavailable') {
      conflicts = new Map((e.details?.unavailable || []).map((u) => [u.sku, { available: u.available, name: u.name }])); erreur = ''; await load({ force: true }); step = 'recap'; render(); window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (e instanceof ApiError && e.code === 'cart_changed') { await sel.reload(); await load({ force: true }); info = T.selectionChangee; step = 'recap'; render(); }
    else if (e instanceof ApiError && e.code === 'empty_selection') { await sel.reload(); step = 'recap'; render(); }
    else if (e instanceof ApiError && ['not_started', 'closed', 'no_event'].includes(e.code)) { await load({ force: true }); erreur = phaseMessage() || T.erreurReseau; render(); }
    else if (e instanceof ApiError && e.code === 'rate_limited') { erreur = T.trop; render(); }
    else if (e instanceof ApiError && e.code === 'invalid_identity') { corriger = true; for (const k of e.details?.fields || []) errs[{ firstName: 'prenom', lastName: 'nom', email: 'email' }[k]] = { firstName: T.prenomRequis, lastName: T.nomRequis, email: T.emailRequis }[k]; render(); }
    else if (e instanceof ApiError && e.code === 'invalid_phone') { errs.tel = T.telephoneRequis; render(); }
    else if (e instanceof ApiError && e.code === 'invalid_whatsapp') { errs.wa = T.whatsappRequis; render(); }
    else if (e instanceof ApiError && e.code === 'idempotency_conflict') { sel.patch({ attempt: null }); erreur = T.erreurReseau; render(); }
    else { erreur = T.erreurReseau; render(); }     // jamais de confirmation non vérifiée
  }
}

let sigSel = '';
onChange(() => { const s = sel.read(); const sig = JSON.stringify([s.version, s.items]); if (submitting || sig === sigSel) return; sigSel = sig; render(); });
watchOnline((on) => { if (on) { sel.reload(); load(); } });
setInterval(() => { if (!document.hidden && !submitting && step === 'recap') load(); }, 15000);
try { info = sessionStorage.getItem('mg.event.info') || ''; sessionStorage.removeItem('mg.event.info'); } catch { /* navigation privée */ }   // message laissé par le pass (« sélection ajustée »)
renderHeader({ active: 'selection' });
loadGuest().then((g) => { if (g) load({ force: true }); }).catch(() => load());
