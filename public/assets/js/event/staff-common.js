// Briques communes des écrans du personnel : session, barre d'état, temps réel (SSE + repli par interrogation), son, libellés opérationnels
import { asset } from '../api.js';
import { api, ApiError, syncClock, serverNow, mmss, esc, $, logoSvg } from './common.js';
import { chf, heure } from './textes.js';

export { api, ApiError, serverNow, syncClock, mmss, esc, $, chf, heure };

export const METHODE = { card: 'Carte bancaire', twint: 'TWINT', cash: 'Espèces' };
export const ETAT_PREP = { pending: 'À préparer', preparing: 'En préparation', ready: 'Commande prête', return_required: 'À déballer', returned: 'Remis en stock' };
export const ETAT_PAIE = { unpaid: 'Non payée', in_progress: 'Encaissement en cours', paid: 'Payée', failed: 'Échec', refunded: 'Remboursée' };
export const ETAT_RESA = { active: 'Réservation active', expired: 'Expirée', cancelled: 'Annulée', consumed: 'Consommée (payée)' };
export const ETAT_REMISE = { pending: 'Non remise', handed_over: 'Remise' };
export const ROLES = { preparation: 'Préparation', caisse: 'Caisse', vente: 'Vente', administration: 'Administration' };
export const hasRole = (user, roles) => user.roles.includes('administration') || roles.some((r) => user.roles.includes(r));

// ------------------------------------------------------------------ session
export async function boot({ roles, titre, active }) {
  let me;
  try { me = await api('staff/session'); if (!me.user) { location.replace(`/event/staff?next=${encodeURIComponent(location.pathname + location.search)}`); return new Promise(() => {}); } }
  catch (e) {
    document.body.innerHTML = `<main class="st-main"><div class="st-login"><h2>Connexion impossible</h2><p class="st-erreur">${esc(e.message)}</p><p><a class="st-btn contour" href="/event/staff">Retour</a></p></div></main>`;
    return new Promise(() => {});
  }
  if (roles?.length && !hasRole(me.user, roles)) {
    document.body.innerHTML = `<main class="st-main"><div class="st-login"><h2>Accès non autorisé</h2><p>Votre compte (${esc(me.user.displayName)}) n’a pas le rôle requis pour cet écran.</p><p><a class="st-btn contour" href="/event/staff">Retour</a></p></div></main>`;
    return new Promise(() => {});
  }
  syncClock(me.event?.serverNow);
  drawBar(me.user, titre, active);
  return me;
}
function drawBar(user, titre, active) {
  const liens = [['/event/staff/vente', 'Vente', 'vente', ['vente']], ['/event/staff/preparation', 'Préparation', 'preparation', ['preparation']], ['/event/staff/caisse', 'Caisse', 'caisse', ['caisse']], ['/event/admin', 'Admin', 'admin', ['administration']], ['/event/live', 'Live', 'live', ['administration']]]
    .filter(([, , , roles]) => hasRole(user, roles)).map(([href, label, key]) => `<a href="${href}"${active === key ? ' class="actif" aria-current="page"' : ''}>${label}</a>`);
  // espace administrateur unique (10/12/2026) : Magali passe de la boutique à la soirée sans se reconnecter
  const espaces = hasRole(user, ['administration']) ? `<nav class="st-espaces" aria-label="Espace d’administration"><a href="/admin">Boutique en ligne</a><a href="/event/admin"${['admin', 'live'].includes(active) ? ' aria-current="page"' : ''}>Soirée · vente privée</a></nav>` : '';
  const bar = document.createElement('header'); bar.className = 'st-bar';
  bar.innerHTML = `<a class="logo-mini" href="/event/staff" aria-label="MAGALAÏ — équipe">${logoSvg()}</a><h1>${esc(titre)}</h1><span class="st-etat-co"><i class="st-dot" id="st-dot"></i><span id="st-co">connexion…</span></span>${espaces}<span class="espace"></span>
    <span class="qui">${esc(user.displayName)}</span><button type="button" class="lien" id="st-sortir">Déconnexion</button>
    ${liens.length > 1 ? `<nav class="st-nav" aria-label="Écrans">${liens.join('')}</nav>` : ''}`;
  const off = document.createElement('div'); off.className = 'st-hors'; off.id = 'st-hors'; off.hidden = true; off.setAttribute('role', 'status');
  document.body.prepend(bar); document.body.prepend(off);
  $('#st-sortir').addEventListener('click', async () => { try { await api('staff/logout', { method: 'POST', body: {}, staff: true }); } catch { /* */ } location.assign('/event/staff'); });
}
export function setConnexion(status) {
  const d = $('#st-dot'); const c = $('#st-co'); if (!d) return;
  d.className = `st-dot ${status}`; c.textContent = { live: 'temps réel', poll: 'reconnexion…', off: 'hors ligne' }[status] || status;
}
export function watchHors(message) {
  const bar = $('#st-hors'); const upd = () => { bar.hidden = navigator.onLine; bar.textContent = message; if (!navigator.onLine) setConnexion('off'); };
  addEventListener('online', upd); addEventListener('offline', upd); upd();
}

// ------------------------------------------------------------------ temps réel : SSE, avec interrogation régulière si le flux est coupé
export function connectLive({ onRaw = () => {}, onRefresh = () => {}, pollMs = 4000 } = {}) {
  let es = null; let poll = null; let t = null;
  const refresh = (sig) => { clearTimeout(t); t = setTimeout(() => onRefresh(sig), 120); };
  const startPoll = () => { if (!poll) poll = setInterval(() => { if (!document.hidden) refresh({ kind: 'poll' }); }, pollMs); };
  const stopPoll = () => { clearInterval(poll); poll = null; };
  function open() {
    try { es = new EventSource('/event/api/staff/stream'); } catch { setConnexion('poll'); startPoll(); return; }
    es.onopen = () => { setConnexion('live'); stopPoll(); refresh({ kind: 'open' }); };
    es.addEventListener('change', (e) => { let s = { kind: 'change' }; try { s = JSON.parse(e.data); } catch { /* */ } onRaw(s); refresh(s); });
    es.onerror = () => { setConnexion(navigator.onLine ? 'poll' : 'off'); startPoll(); };   // EventSource se reconnecte seul ; en attendant : interrogation
  }
  open();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh({ kind: 'visible' }); });
  addEventListener('online', () => refresh({ kind: 'online' }));
  return { close() { es?.close(); stopPoll(); } };
}

// ------------------------------------------------------------------ son (activable après une interaction, comme l'exigent les navigateurs)
let actx = null; let wanted = (() => { try { return localStorage.getItem('mg.staff.son') === '1'; } catch { return false; } })();
const ensureCtx = async () => { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') await actx.resume(); };
export const son = {
  get actif() { return wanted && !!actx && actx.state === 'running'; },
  get voulu() { return wanted; },
  async basculer() { wanted = !wanted; try { localStorage.setItem('mg.staff.son', wanted ? '1' : '0'); } catch { /* */ } if (wanted) { await ensureCtx(); this.bip(); } return wanted; },
  reprendre() { if (wanted) ensureCtx().catch(() => {}); },
  bip(urgent = false) {
    if (!wanted || !actx || actx.state !== 'running') return;
    const t0 = actx.currentTime; const notes = urgent ? [880, 660, 880] : [660, 880];
    notes.forEach((f, i) => { const o = actx.createOscillator(); const g = actx.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0 + i * 0.18); g.gain.exponentialRampToValueAtTime(0.35, t0 + i * 0.18 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.18 + 0.16); o.connect(g).connect(actx.destination); o.start(t0 + i * 0.18); o.stop(t0 + i * 0.18 + 0.18); });
  },
};
document.addEventListener('pointerdown', () => son.reprendre(), { once: true });

// ------------------------------------------------------------------ rendus partagés
export const vignette = (i) => `<div class="vig">${i.image ? `<img src="${asset(i.image)}" alt="" loading="lazy" decoding="async">` : '<span>Photo<br>à venir</span>'}</div>`;
/** « Anissa — Bleu » → « Anissa » (la couleur s'affiche à part, bien visible pour la préparation) */
export const nomSans = (i) => (i.couleur && String(i.name).endsWith(' — ' + i.couleur) ? String(i.name).slice(0, -(' — ' + i.couleur).length) : i.name);
export const articlesHtml = (items) => `<div class="st-articles">${items.map((i) => `<div class="st-article">${vignette(i)}<div><b>${esc(nomSans(i))}</b>${i.couleur ? `<span class="st-couleur">Couleur : <b>${esc(i.couleur)}</b></span>` : ''}<small>${esc(i.sku)} · ${chf(i.unitCents)}</small></div><span class="st-qte">× ${i.qty}</span></div>`).join('')}</div>`;
/** Étapes d'une commande (10/12/2026) : coche ✓ sur les étapes passées ; encaissement en cours en orange, « Non remise » en vert */
export function etapesCmdHtml(r, { compact = false } = {}) {
  const annulee = r.state === 'expired' || r.state === 'cancelled';
  const e = [
    ['Réservation', annulee ? ETAT_RESA[r.state] : 'Réservée', annulee ? 'mal' : 'fait'],
    ['Préparation', ETAT_PREP[r.prepState] || '', r.prepState === 'ready' ? 'fait' : r.prepState === 'return_required' ? 'mal' : r.prepState === 'preparing' ? 'encours' : ''],
    ['Paiement', ETAT_PAIE[r.payState] || '', r.payState === 'paid' ? 'fait' : r.payState === 'in_progress' ? 'orange' : ['failed', 'refunded'].includes(r.payState) ? 'mal' : ''],
    ['Remise', r.handoverState === 'handed_over' ? 'Remise' : 'Non remise', r.handoverState === 'handed_over' ? 'fait' : 'vert'],
  ];
  // balises <span> (role liste) : utilisable aussi à l'intérieur d'un bouton (ligne de commande des vendeuses)
  return `<span class="st-etapes-cmd${compact ? ' compact' : ''}" role="list" aria-label="Étapes de la commande">${e.map(([l, v, c]) => `<span role="listitem" class="${c}"><i aria-hidden="true">${c === 'fait' ? '✓' : ''}</i><span><small>${l}</small><b>${esc(v)}${c === 'fait' ? '<span class="sr-only"> (étape passée)</span>' : ''}</b></span></span>`).join('')}</span>`;
}
export const chip = (txt, cls = '') => `<span class="st-chip ${cls}">${esc(txt)}</span>`;
export function chipsHtml(r) {
  const c = [];
  if (r.timing === 'now') c.push(chip('Règle maintenant', 'or')); if (r.helpRequested) c.push(chip('Demande d’aide', 'rouge'));   // la cliente ne choisit plus de moment : plus d'étiquette « Profite de la soirée »
  c.push(chip(ETAT_PREP[r.prepState], r.prepState === 'ready' ? 'vert' : r.prepState === 'return_required' ? 'rouge' : r.prepState === 'preparing' ? 'bord' : ''));
  c.push(chip(ETAT_PAIE[r.payState], r.payState === 'paid' ? 'vert' : r.payState === 'in_progress' ? 'or' : r.payState === 'refunded' ? 'gris' : ''));
  if (r.handoverState === 'handed_over') c.push(chip('Remise', 'vert'));
  if (r.state === 'expired' || r.state === 'cancelled') c.push(chip(ETAT_RESA[r.state], 'gris'));
  if (r.source === 'manual_backup') c.push(chip('Saisie de secours', 'gris'));
  return `<div class="st-chips">${c.join('')}</div>`;
}
/** Temps restant calculé avec l'horloge du serveur ; le serveur reste seul juge de l'échéance.
 *  Avant « prête » il n'y a PAS d'échéance : on affiche le temps de préparation écoulé (alerte au-delà du seuil de l'événement). */
export const reste = (r) => (r.expiresAt ? r.expiresAt - serverNow() : null);
const mmssPlus = (ms) => mmss(Math.max(0, ms));
export const tempsHtml = (r, { alerteMin = 10, maxMin = 20 } = {}) => {
  if (r.state !== 'active') return `<div class="st-temps"><small>${ETAT_RESA[r.state] || ''}</small></div>`;
  if (!r.expiresAt) {
    const age = serverNow() - r.createdAt; const cls = age >= maxMin * 60000 ? ' court' : age >= alerteMin * 60000 ? ' attention' : '';
    return `<div class="st-temps${cls}" data-depuis="${r.createdAt}" data-alerte="${alerteMin}" data-max="${maxMin}"><b>${mmssPlus(age)}</b><small>en préparation · pas d’échéance avant « prête »</small></div>`;
  }
  const ms = reste(r); return `<div class="st-temps${ms < 300000 ? ' court' : ''}" data-expire="${r.expiresAt}"><b>${r.payState === 'in_progress' ? 'En cours' : mmss(ms)}</b><small>${r.unpackAt ? 'délai passé · encore réservée · ' : ''}à récupérer avant ${heure(r.expiresAt)}${r.extendedCount ? ' · prolongée' : ''}</small></div>`;
};
/** Rafraîchit uniquement les compteurs affichés (sans redessiner la liste) */
export function tickTemps(root = document) {
  for (const el of root.querySelectorAll('[data-expire]')) { const ms = Number(el.dataset.expire) - serverNow(); const b = el.querySelector('b'); if (b && b.textContent !== 'En cours') b.textContent = mmss(ms); el.classList.toggle('court', ms < 300000); }
  for (const el of root.querySelectorAll('[data-depuis]')) { const age = serverNow() - Number(el.dataset.depuis); const b = el.querySelector('b'); if (b) b.textContent = mmssPlus(age); el.classList.toggle('attention', age >= Number(el.dataset.alerte) * 60000 && age < Number(el.dataset.max) * 60000); el.classList.toggle('court', age >= Number(el.dataset.max) * 60000); }
}
// ------------------------------------------------------------------ messages à la cliente : état visible + WhatsApp assisté
const ETAPE = { created: 'validation', ready: '« prête »', extended: 'prolongation', unpack: '« vous attend encore »', expired: 'échéance' };
/** Liens WhatsApp obtenus sur CE poste (le serveur ne les liste jamais : le numéro n'est remis qu'au geste « Prévenir », journalisé) */
export const waLinks = new Map();
export function notifHtml(r, { resend = false, wa = true } = {}) {
  const n = r.notifications || {}; const lignes = [];
  const em = n.email;
  if (em) {
    const simu = em.status === 'sent' && !!em.error;
    const lib = em.status === 'sent' ? (simu ? 'simulation — non reçu (boîte e-mail pas encore branchée)' : 'envoyé') : em.status === 'queued' ? 'en cours d’envoi' : em.status === 'failed' ? 'échec de l’envoi' : em.status === 'skipped' ? 'annulé' : em.status;
    lignes.push(`<li class="${em.status === 'failed' ? 'mal' : simu ? 'or' : em.status === 'sent' ? 'bon' : ''}">E-mail (${ETAPE[em.kind] || esc(em.kind)}) : ${esc(lib)}</li>`);
  }
  const sm = n.sms;   // SMS Twilio (11/12/2026) : envoyés à toutes les clientes qui ont un numéro valable
  if (sm) {
    const simu = sm.status === 'sent' && !!sm.error;
    const lib = sm.status === 'sent' ? (simu ? 'simulation — non reçu (SMS_MODE=outbox)' : `envoyé à ${heure(sm.at)}`) : sm.status === 'queued' ? 'en cours d’envoi' : sm.status === 'failed' ? `échec${sm.error ? ` (${esc(sm.error)})` : ''}` : sm.status === 'skipped' ? 'numéro inutilisable' : esc(sm.status);
    lignes.push(`<li class="${sm.status === 'failed' || sm.status === 'skipped' ? 'mal' : simu ? 'or' : sm.status === 'sent' ? 'bon' : ''}">SMS (${ETAPE[sm.kind] || esc(sm.kind)}) : ${lib}</li>`);
  }
  const attendWa = r.notifyPref === 'whatsapp' && r.state === 'active' && (r.prepState === 'ready' || (r.prepState === 'return_required' && r.unpackAt)) && r.payState === 'unpaid';
  const w = n.whatsapp;
  if (r.notifyPref === 'whatsapp' && r.waAuto) {   // WhatsApp automatique par Twilio (11/12/2026) : l'équipe voit l'état, rien à envoyer à la main
    const simu = w?.status === 'sent' && !!w.error;
    const lib = !w ? (['ready', 'return_required'].includes(r.prepState) ? 'envoi automatique en cours' : 'partira automatiquement quand la commande sera prête')
      : w.status === 'queued' ? 'envoi automatique en cours' : w.status === 'sent' ? (simu ? 'simulation — non reçu (Twilio WhatsApp pas encore branché)' : `envoyé automatiquement à ${heure(w.at)}`)
      : w.status === 'failed' ? `échec${w.error ? ` (${esc(w.error)})` : ''} — e-mail de secours envoyé` : w.status === 'skipped' ? 'numéro inutilisable — e-mail de secours envoyé' : esc(w.status);
    lignes.push(`<li class="${w?.status === 'failed' || w?.status === 'skipped' ? 'mal' : simu ? 'or' : w?.status === 'sent' ? 'bon' : ''}">WhatsApp (${ETAPE[w?.kind] || '« prête »'}) : ${lib}</li>`);
  } else if (r.notifyPref === 'whatsapp') {
    const qui = esc(w?.by || 'l’équipe');
    const lib = !w ? (r.prepState === 'ready' ? 'à envoyer' : 'partira quand la commande sera prête')
      : { queued: 'à envoyer', opened: `ouvert par ${qui} — envoi à confirmer`, sent: `envoyé par ${qui} à ${heure(w.at)}`, failed: `impossible (signalé par ${qui})`, skipped: 'annulé' }[w.status] || esc(w.status);
    lignes.push(`<li class="${w?.status === 'sent' ? 'bon' : w?.status === 'failed' ? 'mal' : attendWa ? 'or' : ''}">WhatsApp (${ETAPE[w?.kind] || '« prête »'}) : ${lib}</li>`);
  }
  if (!lignes.length) return '';
  const confirmer = `<div class="st-ligne-btn"><button type="button" class="st-btn contour" data-act="wa-sent" data-id="${r.id}">Message envoyé</button><button type="button" class="st-btn contour" data-act="wa-failed" data-id="${r.id}">Envoi impossible</button></div>`;
  let btns = '';
  if (wa && attendWa && w?.status !== 'sent' && (!r.waAuto || ['failed', 'skipped'].includes(w?.status))) {   // automatique : bouton manuel seulement en secours   // la caisse n'a plus le bouton WhatsApp (07/12/2026) : elle voit seulement l'état
    const link = waLinks.get(r.id);
    btns = link ? `<a class="st-btn ok plein st-wa" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Ouvrir WhatsApp — message prêt</a>${confirmer}`
      : `<button type="button" class="st-btn ok plein" data-act="wa-open" data-id="${r.id}">Prévenir sur WhatsApp</button>${w?.status === 'opened' ? confirmer : ''}`;
  }
  if (resend && ['active', 'expired'].includes(r.state) && r.email) btns += `<button type="button" class="st-lien" data-act="resend" data-id="${r.id}">Renvoyer le dernier e-mail</button>`;
  return `<div class="st-notifs"><small>Messages à la cliente</small><ul>${lignes.join('')}</ul>${btns}</div>`;
}
/** Actions sur les messages (WhatsApp assisté, renvoi d'e-mail) */
export async function notifAction(act, id) {
  if (act === 'wa-open') { const r = await api('staff/whatsapp/open', { method: 'POST', body: { id }, staff: true }); waLinks.set(id, r.link); return 'Touchez « Ouvrir WhatsApp » : le message est déjà rédigé. Confirmez ensuite l’envoi.'; }
  if (act === 'wa-sent' || act === 'wa-failed') { await api('staff/whatsapp/mark', { method: 'POST', body: { id, status: act === 'wa-sent' ? 'sent' : 'failed' }, staff: true }); waLinks.delete(id); return act === 'wa-sent' ? 'Envoi WhatsApp enregistré.' : 'Envoi impossible enregistré : la cliente garde l’e-mail et son pass à jour.'; }
  if (act === 'resend') { await api('staff/notify/resend', { method: 'POST', body: { id }, staff: true }); return 'E-mail remis en file d’envoi (journalisé).'; }
  return '';
}
export const NOTIF_ACTS = ['wa-open', 'wa-sent', 'wa-failed', 'resend'];
export function handle401(e) { if (e instanceof ApiError && e.status === 401) { location.replace(`/event/staff?next=${encodeURIComponent(location.pathname + location.search)}`); return true; } return false; }
