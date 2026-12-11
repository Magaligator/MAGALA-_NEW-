// /event et /event/<slug> (cible du QR) — porte d'entrée OBLIGATOIRE : prénom, nom, e-mail, téléphone (11/12/2026) → session côté serveur → catalogue.
// Aucun mot de passe, aucun compte, aucun consentement marketing. Le serveur revalide tout ; l'écran ne fait qu'aider à la saisie.
import { api, ApiError, renderHeader, watchOnline, esc, $ } from './common.js';
import { T, quand } from './textes.js';

const slug = (/^\/event\/([a-z0-9][a-z0-9-]{2,79})\/?$/.exec(location.pathname) || [])[1] || null;
const form = $('#porte');
const NAME_RE = /^[\p{L}][\p{L}\p{M}'’.\- ]{0,39}$/u;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CHAMPS = [
  { id: 'prenom', key: 'firstName', label: T.prenom, auto: 'given-name', max: 40, ok: (v) => NAME_RE.test(v), err: T.prenomRequis },
  { id: 'nom', key: 'lastName', label: T.nom, auto: 'family-name', max: 40, ok: (v) => NAME_RE.test(v), err: T.nomRequis },
  { id: 'email', key: 'email', label: T.email, auto: 'email', max: 120, type: 'email', mode: 'email', ok: (v) => EMAIL_RE.test(v), err: T.emailRequis },
  { id: 'tel', key: 'phone', label: T.telephone, auto: 'tel', max: 30, type: 'tel', mode: 'tel', ok: (v) => { const n = v.replace(/\D/g, '').length; return n >= 9 && n <= 15; }, err: T.telephoneRequis },
];
let ev = null; let errs = {}; let erreur = ''; let envoi = false;
const val = (id) => (form[id]?.value || '').replace(/\s+/g, ' ').trim();

function intro(message = '') {
  const quandTxt = ev?.startsAt ? quand(ev.startsAt) : '';
  $('#intro').innerHTML = `<p class="kicker centre">${esc(ev?.name || T.evenement)}</p><h1 class="ev-titre titre">${T.bienvenue}</h1>
    ${quandTxt ? `<p class="chapo">${esc(quandTxt)}${ev?.venue ? ` · ${esc(ev.venue)}` : ''}</p>` : ''}
    ${message ? `<p class="ev-etat" role="status">${esc(message)}</p>` : `<p class="chapo">${T.porteTexte}</p>`}`;
}
function champ(c) {
  const e = errs[c.id];
  return `<div class="ev-champ-texte"><label for="${c.id}">${c.label}</label><input id="${c.id}" name="${c.id}" type="${c.type || 'text'}" ${c.mode ? `inputmode="${c.mode}"` : ''} autocomplete="${c.auto}" maxlength="${c.max}" ${c.id === 'email' || c.id === 'tel' ? 'autocapitalize="off" spellcheck="false"' : 'autocapitalize="words"'} required ${e ? `aria-invalid="true" aria-describedby="e-${c.id}"` : ''}>
    ${e ? `<p class="ev-erreur" id="e-${c.id}" role="alert">${e}</p>` : ''}</div>`;
}
function dessiner() {
  const garde = Object.fromEntries(CHAMPS.map((c) => [c.id, form[c.id]?.value ?? ''])); const focus = document.activeElement?.id;
  form.innerHTML = `${CHAMPS.map(champ).join('')}
    ${erreur ? `<p class="ev-alerte" role="alert">${esc(erreur)}</p>` : ''}
    <button type="submit" class="ev-btn or" id="acceder" ${envoi ? 'disabled' : ''}>${envoi ? T.accesEnCours : T.acceder}</button>
    <details class="ev-confidentialite"><summary>${T.porteConfidentialiteTitre}</summary><p>${T.porteConfidentialite}</p><p>${T.porteDroits}</p></details>`;
  for (const c of CHAMPS) form[c.id].value = garde[c.id];
  if (focus && form[focus]) form[focus].focus();
  form.hidden = false;
}

form.addEventListener('input', (e) => {
  const c = CHAMPS.find((x) => x.id === e.target.id); if (!c || !errs[c.id]) return;
  if (c.ok(val(c.id))) { delete errs[c.id]; e.target.removeAttribute('aria-invalid'); $(`#e-${c.id}`)?.remove(); }   // corrigé : l'erreur disparaît sans redessiner
});
form.addEventListener('submit', async (e) => {
  e.preventDefault(); if (envoi) return;
  errs = {}; erreur = '';
  for (const c of CHAMPS) if (!c.ok(val(c.id))) errs[c.id] = c.err;
  if (Object.keys(errs).length) { dessiner(); form.querySelector('[aria-invalid]')?.focus(); return; }
  if (!navigator.onLine) { erreur = T.erreurReseau; dessiner(); return; }
  envoi = true; dessiner();
  try {
    await api('guest/identify', { method: 'POST', body: { firstName: val('prenom'), lastName: val('nom'), email: val('email').toLowerCase(), phone: val('tel'), slug } });
    location.replace('/event/boutique');                      // la session (cookie sécurisé) est posée par le serveur
  } catch (err) {
    envoi = false;
    if (err instanceof ApiError && err.code === 'invalid_identity') { for (const f of err.details?.fields || []) { const c = CHAMPS.find((x) => x.key === f); if (c) errs[c.id] = c.err; } }
    else if (err instanceof ApiError && err.code === 'closed') { intro(T.porteFermee); form.hidden = true; return; }
    else if (err instanceof ApiError && err.code === 'not_open') erreur = T.pasOuverte;
    else if (err instanceof ApiError && err.code === 'no_event') erreur = T.porteIntrouvable;
    else if (err instanceof ApiError && err.code === 'rate_limited') erreur = T.trop;
    else erreur = T.erreurReseau;
    dessiner(); form.querySelector('[aria-invalid]')?.focus();
  }
});

async function demarrer() {
  renderHeader({ active: 'entree' });
  try {
    const r = await api(`state${slug ? `?slug=${encodeURIComponent(slug)}` : ''}`); ev = r.event?.phase && r.event.phase !== 'none' ? r.event : null;
    if (slug && !ev) { intro(T.porteIntrouvable); return; }
    renderHeader({ event: ev, active: 'entree' });
    if (ev?.phase === 'closed') { intro(T.porteFermee); return; }
    if (!r.current || ev?.phase === 'draft' || !ev) { intro(T.pasOuverte); return; }
    intro(ev.phase === 'before' ? T.pasCommence(quand(ev.startsAt)) : '');
    dessiner();
  } catch { intro(T.erreurReseau); }
}
watchOnline();
demarrer();
