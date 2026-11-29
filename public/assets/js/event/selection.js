// /event/selection — « Votre sélection » puis « Comment souhaitez-vous finaliser votre achat ? » → réservation atomique de 45 minutes
import { asset } from '../api.js';
import { api, ApiError, catalog, sel, passes, onChange, renderHeader, watchOnline, nomHtml, esc, $, randomKey } from './common.js';
import { T, chf, quand } from './textes.js';

const root = $('#contenu');
let DATA = { products: [], collections: [], event: null };
let step = 'recap';            // recap | form
let conflicts = new Map();     // sku -> { available, name } renvoyés par le serveur lors d'une confirmation refusée
let erreur = ''; let info = ''; let submitting = false; let errs = {};

const phase = () => DATA.event?.phase || 'none';
const prod = (sku) => DATA.products.find((p) => p.sku === sku);
const colNom = (id) => DATA.collections.find((c) => c.id === id)?.nom || '';
const lines = () => sel.read().items.map((i) => ({ ...i, p: prod(i.sku) }));
const total = () => lines().reduce((s, l) => s + (l.p ? l.p.priceCents * l.qty : 0), 0);

let lastSig = '';
async function load({ force = false } = {}) {
  try { DATA = await catalog.refresh({ force }); const sig = catalog.signature(); if (force || sig !== lastSig) { lastSig = sig; render(); } } catch { render(); }
}

// ------------------------------------------------------------------ rendu
function vignette(p) {
  return `<div class="ev-vignette">${p?.image ? `<img src="${asset(p.image)}" alt="" width="120" height="120" loading="lazy">` : `<span class="sans-photo">${T.photoAVenir}</span>`}</div>`;
}
function ligneHtml(l) {
  const p = l.p; const c = conflicts.get(l.sku);
  if (!p) return `<li class="ev-ligne"><div class="ev-vignette"><span class="sans-photo">${T.photoAVenir}</span></div><div><span class="ev-sku">${esc(l.sku)}</span><div class="ev-alerte-ligne">${T.indisponible}</div><div class="ev-ligne-bas"><button type="button" class="ev-retirer" data-del="${esc(l.sku)}">${T.retirer}</button></div></div></li>`;
  const dispo = c ? c.available : p.available; const trop = l.qty > dispo; const off = dispo <= 0;
  return `<li class="ev-ligne" data-sku="${esc(l.sku)}">${vignette(p)}<div>
    <div style="display:flex;justify-content:space-between;gap:.6rem;align-items:start"><div>${nomHtml(p, '1.35rem')}<small>${esc(colNom(p.collection))} · <span class="ev-nw">${esc(p.sku)}</span></small></div><b class="prix">${chf(p.priceCents * l.qty)}</b></div>
    ${trop || off ? `<div class="ev-alerte-ligne" role="alert">${off ? T.indisponible : T.dispoChange}${!off ? ` (${T.disponibles(dispo)})` : ''}</div>` : ''}
    ${p.available === 1 && !off ? `<small style="color:var(--bordeaux);font-weight:700">${T.derniere}</small>` : ''}
    <div class="ev-ligne-bas"><div class="ev-pas" role="group" aria-label="${T.quantite} — ${esc(p.nom)}"><button type="button" data-moins="${esc(l.sku)}" aria-label="${T.moins}">−</button><output aria-live="polite">${l.qty}</output><button type="button" data-plus="${esc(l.sku)}" aria-label="${T.plus}" ${l.qty >= dispo ? 'disabled' : ''}>+</button></div>
      <button type="button" class="ev-retirer" data-del="${esc(l.sku)}">${T.retirer}</button></div></div></li>`;
}
function phaseMessage() {
  if (phase() === 'before') return T.pasCommence(quand(DATA.event.startsAt));
  if (phase() === 'closed') return T.terminee;
  if (['draft', 'none'].includes(phase())) return T.pasOuverte;
  return '';
}
function recapAside() {
  const msg = phaseMessage(); const blocked = !!conflictList().length || phase() !== 'open';
  return `<div class="ev-stick"><div class="ev-total"><span>${T.total}</span><b>${chf(total())}</b></div>
    <p class="ev-note" role="note">${T.notePermanente}</p>
    ${msg ? `<p class="ev-etat" role="status" style="margin:.8rem 0">${esc(msg)}</p>` : ''}
    ${conflictList().length ? conflictBlock() : ''}
    ${info ? `<p class="ev-note discrete" role="status">${esc(info)}</p>` : ''}
    <button type="button" class="ev-btn" id="reserver" ${phase() !== 'open' || conflictList().length ? 'disabled' : ''}>${T.reserver}</button>
    <p style="text-align:center;margin-top:1rem"><a class="ev-lien-texte" href="/event">${T.poursuivre}</a></p></div>`;
}
const conflictList = () => lines().filter((l) => { const c = conflicts.get(l.sku); const p = l.p; return !p || (c ? l.qty > c.available : l.qty > p.available); });
function conflictBlock() {
  return `<div class="ev-alerte" role="alert"><b>${T.dispoChange}</b><ul>${conflictList().map((l) => { const c = conflicts.get(l.sku); const a = c ? c.available : (l.p?.available ?? 0); return `<li>${esc(l.p?.nom || c?.name || l.sku)} — ${a <= 0 ? T.indisponible : T.disponibles(a)}</li>`; }).join('')}</ul>
    <button type="button" class="ev-btn contour petit" id="ajuster">${T.ajusterSelection}</button></div>`;
}
function champHtml(id, label, { type = 'text', auto = '', mode = '', max = 60 } = {}) {
  const s = sel.read(); const v = { prenom: s.firstName, nom: s.lastName, email: s.email, tel: s.phone }[id] || ''; const er = errs[id];
  return `<div class="ev-champ-texte"><label for="${id}">${label}</label><input id="${id}" name="${id}" type="${type}" ${mode ? `inputmode="${mode}"` : ''} autocomplete="${auto}" maxlength="${max}" value="${esc(v)}" ${er ? `aria-invalid="true" aria-describedby="e-${id}"` : ''} required>
    ${er ? `<p class="ev-erreur" id="e-${id}" role="alert">${er}</p>` : ''}</div>`;
}
function formAside() {
  const hold = DATA.event?.holdMinutes || 45; const pret = DATA.event?.readyMinutes || 10;
  return `<form class="ev-form ev-stick" id="form" novalidate autocomplete="on">
    <h2>${T.titreCheckout}</h2>
    ${champHtml('prenom', T.prenom, { auto: 'given-name', max: 40 })}${champHtml('nom', T.nom, { auto: 'family-name', max: 40 })}
    ${champHtml('email', T.email, { type: 'email', auto: 'email', mode: 'email', max: 120 })}${champHtml('tel', T.telephone, { type: 'tel', auto: 'tel', mode: 'tel', max: 30 })}
    <p class="ev-aide">${T.contactAide}</p>
    <section class="ev-regles" aria-label="${T.reglesTitre}"><h3>${T.reglesTitre}</h3><ol>${T.regles(hold, pret).map((x) => `<li>${esc(x)}</li>`).join('')}</ol></section>
    <div class="ev-total" style="margin-top:1rem"><span>${T.selectionTitre}</span><b>${chf(total())}</b></div>
    <p class="ev-mention">${T.mentionAvantBouton(hold)}</p>
    ${erreur ? `<p class="ev-alerte" role="alert">${esc(erreur)}</p>` : ''}
    ${conflictList().length ? conflictBlock() : ''}
    <button type="submit" class="ev-btn or" id="confirmer" ${submitting || phase() !== 'open' || conflictList().length ? 'disabled' : ''}>${submitting ? T.confirmationEnCours : T.confirmer}</button>
    <p style="text-align:center;margin-top:1rem"><button type="button" class="ev-lien-texte" id="retour">${T.retourSelection}</button></p></form>`;
}
function render() {
  renderHeader({ event: DATA.event, active: 'selection' });
  const ls = lines();
  if (!ls.length) {
    root.innerHTML = `<div class="ev-page-titre"><h1 class="titre">${T.selection}</h1></div>
      <div class="ev-vide"><span class="italique">${T.selectionVide}</span><a class="ev-btn" href="/event" style="max-width:320px;margin:0 auto">${T.decouvrirCreations}</a></div>`;
    return;
  }
  const focusId = document.activeElement?.id; const val = readForm();
  root.innerHTML = `<div class="ev-page-titre"><h1 class="titre">${step === 'form' ? T.finaliser : T.selectionTitre}</h1></div>
    <div class="ev-colonnes"><section aria-label="${T.selectionTitre}"><ul>${ls.map(ligneHtml).join('')}</ul></section><aside>${step === 'form' ? formAside() : recapAside()}</aside></div>`;
  if (val) restoreForm(val);
  if (focusId && $(`#${focusId}`)) $(`#${focusId}`).focus();
}
const CHAMPS = ['prenom', 'nom', 'email', 'tel'];
function readForm() { const f = $('#form'); if (!f) return null; const v = {}; for (const c of CHAMPS) v[c] = f[c]?.value; v.focus = CHAMPS.find((c) => f[c] === document.activeElement) || null; return v; }
function restoreForm(v) { const f = $('#form'); if (!f) return; for (const c of CHAMPS) if (v[c] != null && f[c] && f[c] !== document.activeElement) f[c].value = v[c]; }

// ------------------------------------------------------------------ actions
root.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const sku = b.dataset.plus || b.dataset.moins || b.dataset.del;
  if (sku) {
    const l = lines().find((x) => x.sku === sku); const c = conflicts.get(sku); const max = c ? c.available : (l?.p?.available ?? 0); const q = sel.qty(sku);
    if (b.dataset.plus && q < max) sel.set(sku, q + 1); else if (b.dataset.moins) sel.set(sku, q - 1); else if (b.dataset.del) { sel.set(sku, 0); conflicts.delete(sku); }
    info = ''; render(); return;
  }
  if (b.id === 'reserver') { step = 'form'; info = ''; erreur = ''; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); $('#prenom')?.focus(); }
  else if (b.id === 'retour') { step = 'recap'; erreur = ''; saveDraft(); render(); }
  else if (b.id === 'ajuster') ajuster();
});
const MAP = { prenom: 'firstName', nom: 'lastName', email: 'email', tel: 'phone' };
const VALIDE = {
  prenom: (v) => NAME_RE.test(v.replace(/\s+/g, ' ').trim()), nom: (v) => NAME_RE.test(v.replace(/\s+/g, ' ').trim()),
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()), tel: (v) => v.replace(/\D/g, '').length >= 9,
};
root.addEventListener('input', (e) => {
  const id = e.target.id; if (!MAP[id]) return;
  sel.patch({ [MAP[id]]: e.target.value }, true);
  if (errs[id] && VALIDE[id](e.target.value)) {                 // la cliente a corrigé : l'erreur disparaît aussitôt, sans redessiner (le curseur reste en place)
    delete errs[id]; e.target.removeAttribute('aria-invalid'); $(`#e-${id}`)?.remove();
  }
});
root.addEventListener('submit', (e) => { e.preventDefault(); confirmer(); });
function saveDraft() { const f = $('#form'); if (f) sel.patch({ firstName: f.prenom.value, lastName: f.nom.value, email: f.email.value, phone: f.tel.value }, true); }

/** Ajuste la sélection aux disponibilités réelles — la cliente doit ensuite confirmer de nouveau (jamais de réservation partielle sans son accord) */
function ajuster() {
  const next = lines().map((l) => { const c = conflicts.get(l.sku); const max = c ? c.available : (l.p?.available ?? 0); return { sku: l.sku, qty: Math.min(l.qty, max) }; }).filter((i) => i.qty > 0);
  sel.replace(next); conflicts = new Map(); erreur = ''; info = T.ajusteeInfo; step = 'recap'; render();
}

const NAME_RE = /^[\p{L}][\p{L}\p{M}'’.\- ]{0,39}$/u;
async function confirmer() {
  if (submitting) return;                                  // double clic : une seule demande en vol (et le serveur est idempotent)
  const s = sel.read(); const f = $('#form'); const val = (c) => (f?.[c]?.value || '').replace(/\s+/g, ' ').trim();
  const c = { prenom: val('prenom'), nom: val('nom'), email: val('email'), tel: val('tel') };
  errs = {};
  if (!VALIDE.prenom(c.prenom)) errs.prenom = T.prenomRequis;
  if (!VALIDE.nom(c.nom)) errs.nom = T.nomRequis;
  if (!VALIDE.email(c.email)) errs.email = T.emailRequis;
  if (!VALIDE.tel(c.tel)) errs.tel = T.telephoneRequis;
  sel.patch({ firstName: c.prenom, lastName: c.nom, email: c.email, phone: c.tel }, true);
  if (Object.keys(errs).length) { erreur = ''; render(); ($('[aria-invalid]') || $('.ev-erreur'))?.scrollIntoView({ block: 'center' }); $('[aria-invalid]')?.focus(); return; }
  if (!navigator.onLine) { erreur = T.erreurReseau; render(); return; }
  const prenom = c.prenom;
  const items = s.items.map((i) => ({ sku: i.sku, qty: i.qty }));
  const fp = JSON.stringify([c.prenom.toLowerCase(), c.nom.toLowerCase(), c.email.toLowerCase(), c.tel.replace(/\D/g, ''), items.slice().sort((a, b) => a.sku.localeCompare(b.sku))]);
  const attempt = s.attempt && s.attempt.fp === fp ? s.attempt : { fp, idemKey: randomKey(18) };   // même clé tant que rien ne change : un nouvel envoi ne peut pas créer de doublon
  sel.patch({ attempt }, true);
  submitting = true; erreur = ''; render();
  try {
    const r = await api('reservations', { method: 'POST', body: { firstName: c.prenom, lastName: c.nom, email: c.email, phone: c.tel, items, idemKey: attempt.idemKey } });
    passes.add(r.token, c.prenom); sel.clear();
    location.assign(`/event/pass#${r.token}`);
  } catch (e) {
    submitting = false;
    if (e instanceof ApiError && e.code === 'unavailable') {
      conflicts = new Map((e.details?.unavailable || []).map((u) => [u.sku, { available: u.available, name: u.name }])); erreur = ''; await load({ force: true }); step = 'recap'; render(); window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (e instanceof ApiError && ['not_started', 'closed', 'no_event'].includes(e.code)) { await load({ force: true }); erreur = phaseMessage() || T.erreurReseau; render(); }
    else if (e instanceof ApiError && e.code === 'rate_limited') { erreur = T.trop; render(); }
    else if (e instanceof ApiError && (e.code === 'invalid_name')) { errs.prenom = T.prenomRequis; render(); }
    else if (e instanceof ApiError && e.code === 'invalid_last_name') { errs.nom = T.nomRequis; render(); }
    else if (e instanceof ApiError && e.code === 'invalid_email') { errs.email = T.emailRequis; render(); }
    else if (e instanceof ApiError && e.code === 'invalid_phone') { errs.tel = T.telephoneRequis; render(); }
    else if (e instanceof ApiError && e.code === 'idempotency_conflict') { sel.patch({ attempt: null }, true); erreur = T.erreurReseau; render(); }
    else { erreur = T.erreurReseau; render(); }     // jamais de confirmation non vérifiée
  }
}

onChange(() => { if (!submitting) render(); });
watchOnline((on) => { if (on) load(); });
setInterval(() => { if (!document.hidden && !submitting && step === 'recap') load(); }, 15000);
renderHeader({ active: 'selection' }); load();
