// Vente privée — notifications transactionnelles (cahier v1.0 §7) et facture.
//  · Les messages sont mis en file DANS la transaction métier (table « notifications », dédupliquée) puis envoyés ici, après validation.
//  · E-mail automatique (SMTP Infomaniak si configuré ; sinon rangé dans outbox/ et étiqueté « simulation »).
//  · WhatsApp AUTOMATIQUE (11/12/2026, WHATSAPP_MODE=twilio, ou simulation) : dès « prête », les messages de suivi partent par Twilio
//    si la cliente a choisi WhatsApp (sinon par e-mail) ; si le WhatsApp échoue, l'e-mail part en secours.
//  · WhatsApp ASSISTÉ (WHATSAPP_MODE=assiste, ou en secours) : le serveur prépare le message et le lien wa.me ; l'équipe l'envoie depuis son téléphone.
//  · SMS automatique (11/12/2026) : 3ᵉ canal, aux mêmes étapes que l'e-mail, si la cliente a donné un numéro valable.
//    SMS_MODE=outbox (défaut) = simulation, rien ne part ; SMS_MODE=twilio = envoi réel (voir server/sms.mjs). + « paiement reçu » dès l'encaissement (smsPaiement).
//  · Étapes : validation (« en préparation ») · prête (30 min à partir de ce clic) · prolongation · échéance. Aucune relance commerciale.
//  · Facture : à l'approbation du paiement par la caisse (client + confirmation à info@magalai.ch et à la fondatrice).
import { createHash, createHmac } from 'node:crypto';
import { getDb } from '../db.mjs';
import { config } from '../config.mjs';
import * as mail from '../mail.mjs';
import * as sms from '../sms.mjs';
import * as D from './domain.mjs';
import { buildInvoice, chfC } from './invoice.mjs';

const { EventError } = D;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const baseUrl = () => (process.env.EVENT_PUBLIC_URL || config.publicUrl || `http://localhost:${config.port}`).replace(/\/$/, '').replace(/\/event(\/[a-z0-9-]*)?\/?$/, '');
const hhmm = (ms) => new Date(ms).toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Zurich' });
const rowOf = (id) => getDb().prepare('SELECT * FROM reservations WHERE id = ?').get(id);
const itemsOf = (id) => getDb().prepare('SELECT sku, name, unit_cents, qty FROM reservation_items WHERE reservation_id = ? ORDER BY id').all(id);
const evOf = (r) => D.eventRow(getDb(), r.event_id);
export const passLink = (r) => `${baseUrl()}/event/pass#${D.tokenOf(r)}`;
const P = (t) => `<p style="margin:0 0 12px;font:15px/1.6 Arial,sans-serif">${t}</p>`;
const BTN = (href, label) => P(`<a href="${esc(href)}" style="display:inline-block;background:#6e1423;color:#fff;padding:12px 22px;text-decoration:none;letter-spacing:.14em;font-size:13px">${esc(label)}</a>`);
function wrap(titre, corps) {
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#f7f1e6"><table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center"><table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #eadfcb">
<tr><td style="background:#6e1423;padding:24px;text-align:center"><span style="font:300 28px Georgia,serif;letter-spacing:.3em;color:#f1d682">MAGALAÏ</span></td></tr>
<tr><td style="padding:26px"><h1 style="margin:0 0 14px;font:400 21px Georgia,serif;color:#6e1423">${esc(titre)}</h1>${corps}</td></tr>
<tr><td style="padding:14px 26px;border-top:1px solid #eadfcb;font:12px Arial,sans-serif;color:#7a6b6b;text-align:center">Vente privée MAGALAÏ · ${esc(config.ownerEmail)}</td></tr></table></td></tr></table></body></html>`;
}
const lignesHtml = (its) => `<ul style="padding-left:18px;margin:0 0 12px;font:15px/1.6 Arial,sans-serif">${its.map((i) => `<li>${esc(i.name)} × ${i.qty} — ${chfC(i.unit_cents * i.qty)}</li>`).join('')}</ul>`;
const lignesTxt = (its) => its.map((i) => `  - ${i.name} × ${i.qty} : ${chfC(i.unit_cents * i.qty)}`).join('\n');
const SIGNATURE = 'À très vite,\nLa Maison de MAGALAÏ';

/** Les règles, dites simplement (les mêmes mots que sur le site) */
export const regles = (ev) => {
  const st = D.settingsOf(ev);
  return [
    'Choisir une pièce ne la réserve pas : seule la validation de votre sélection réserve vos créations.',
    `Dès la validation, vos créations vous sont réservées et notre équipe prépare votre commande (environ ${st.prepMinutes} minutes).`,
    `Lorsqu’elle est prête, nous vous prévenons : vos pièces vous sont alors réservées pendant ${st.pickupMinutes} minutes pour venir les régler et les récupérer.`,
    `Passé ce délai, nous vous prévenons encore une fois : il vous reste ${D.UNPACK_MINUTES} minutes avant que vos articles soient remis en vente.`,
  ];
};

// ------------------------------------------------------------------ textes des messages (e-mail et WhatsApp), au ton de la maison
/** Minutes restantes avant l'échéance (jamais de promesse au-delà de l'échéance réelle) */
const resteMin = (r) => Math.max(0, Math.round((r.expires_at - D.nowMs()) / 60000));
export function messageFor(kind, r) {
  const ev = evOf(r); const st = D.settingsOf(ev); const its = itemsOf(r.id); const total = its.reduce((s, i) => s + i.unit_cents * i.qty, 0); const lien = passLink(r);
  if (kind === 'created') {
    if (r.state !== 'active') return null;
    const intro = `Merci pour votre sélection ! Votre commande ${r.ref} est en cours de préparation. Nous vous informerons dès qu’elle sera prête à être récupérée.`;
    return { subject: `Votre commande MAGALAÏ ${r.ref} est en préparation`, type: 'vp-reservation',
      text: `Bonjour ${r.first_name},\n\n${intro}\n\n${lignesTxt(its)}\nTotal : ${chfC(total)}\n\nVotre suivi en direct : ${lien}\n\n${SIGNATURE}\n`,
      html: wrap('Merci pour votre sélection', P(`Bonjour ${esc(r.first_name)},`) + P(esc(intro)) + lignesHtml(its) + P(`<b>Total : ${chfC(total)}</b>`) + BTN(lien, 'SUIVRE MA COMMANDE') + P('À très vite,<br>La Maison de MAGALAÏ')),
      whatsapp: `Bonjour ${r.first_name}, ${intro}\n${lien}`,
      sms: `MAGALAÏ : merci ${r.first_name}, votre commande ${r.ref} est en préparation. Nous vous prévenons dès qu’elle est prête. Suivi : ${lien}` };
  }
  if (kind === 'ready') {
    if (r.state !== 'active' || r.pay_state !== 'unpaid' || r.prep_state !== 'ready' || !r.ready_at) return null;
    const corps = `Bonne nouvelle ! Votre sélection MAGALAÏ est prête. Vous pouvez dès maintenant venir régler et récupérer votre commande. Vos pièces vous sont réservées pendant ${st.pickupMinutes} minutes.`;   // texte demandé le 07/12/2026
    return { subject: `Votre sélection MAGALAÏ ${r.ref} est prête`, type: 'vp-pret',
      text: `Bonjour ${r.first_name},\n\n${corps}\n\nCommande ${r.ref} · votre suivi : ${lien}\n\n${SIGNATURE}\n`,
      html: wrap('Votre sélection est prête', P(`Bonjour ${esc(r.first_name)},`) + P(esc(corps)) + P(`Commande ${esc(r.ref)}`) + BTN(lien, 'VOIR MON SUIVI') + P('À très vite,<br>La Maison de MAGALAÏ')),
      whatsapp: `Bonjour ${r.first_name}, ${corps}\nCommande ${r.ref}\n${lien}`,
      sms: `MAGALAÏ : ${r.first_name}, votre sélection ${r.ref} est prête ! Elle vous est réservée pendant ${st.pickupMinutes} min. Suivi : ${lien}` };
  }
  if (kind === 'unpack') {
    if (r.state !== 'active' || !r.unpack_at || r.pay_state === 'paid') return null;
    const corps = 'Votre sélection MAGALAÏ vous attend encore ! Il vous reste 10 minutes pour venir régler et récupérer votre commande avant que vos articles soient remis en vente. Si vous êtes dans la file d’attente, merci de vous adresser à un membre de notre équipe.';   // texte demandé le 07/12/2026
    return { subject: `Votre sélection MAGALAÏ ${r.ref} vous attend encore`, type: 'vp-deballer',
      text: `Bonjour ${r.first_name},\n\n${corps}\n\nCommande ${r.ref} · votre suivi : ${lien}\n\n${SIGNATURE}\n`,
      html: wrap('Votre sélection vous attend encore', P(`Bonjour ${esc(r.first_name)},`) + P(esc(corps)) + P(`Commande ${esc(r.ref)}`) + BTN(lien, 'VOIR MON SUIVI') + P('À très vite,<br>La Maison de MAGALAÏ')),
      whatsapp: `Bonjour ${r.first_name}, ${corps}\nCommande ${r.ref}\n${lien}`,
      sms: `MAGALAÏ : ${r.first_name}, votre sélection ${r.ref} vous attend encore. Il vous reste ${D.UNPACK_MINUTES} min avant la remise en vente. Suivi : ${lien}` };
  }
  if (kind === 'extended') {
    if (r.state !== 'active' || r.pay_state !== 'unpaid') return null;
    const corps = `Votre sélection MAGALAÏ ${r.ref} vous attend à l’espace Caisse MAGALAÏ : vos pièces vous sont désormais réservées jusqu’à ${hhmm(r.expires_at)}.`;
    return { subject: `Votre réservation MAGALAÏ ${r.ref} est prolongée`, type: 'vp-prolongation',
      text: `Bonjour ${r.first_name},\n\n${corps}\n\nVotre suivi : ${lien}\n\n${SIGNATURE}\n`,
      html: wrap('Votre réservation est prolongée', P(`Bonjour ${esc(r.first_name)},`) + P(esc(corps)) + BTN(lien, 'VOIR MON SUIVI') + P('À très vite,<br>La Maison de MAGALAÏ')),
      whatsapp: `Bonjour ${r.first_name}, ${corps}\n${lien}`,
      sms: `MAGALAÏ : votre réservation ${r.ref} est prolongée jusqu’à ${hhmm(r.expires_at)}. Suivi : ${lien}` };
  }
  if (kind === 'expired') {
    if (r.state !== 'expired') return null;
    const corps = `Votre réservation ${r.ref} est arrivée à échéance. Si vous souhaitez toujours ces pièces, vous pouvez vérifier leur disponibilité ou vous adresser à notre équipe.`;
    return { subject: `Votre réservation MAGALAÏ ${r.ref} est arrivée à échéance`, type: 'vp-echeance',
      text: `Bonjour ${r.first_name},\n\n${corps}\n\n${lien}\n\n${SIGNATURE}\n`,
      html: wrap('Votre réservation est arrivée à échéance', P(`Bonjour ${esc(r.first_name)},`) + P(esc(corps)) + BTN(lien, 'VÉRIFIER LA DISPONIBILITÉ') + P('À très vite,<br>La Maison de MAGALAÏ')),
      whatsapp: `Bonjour ${r.first_name}, ${corps}\n${lien}`,
      sms: `MAGALAÏ : votre réservation ${r.ref} est arrivée à échéance. Disponibilité des pièces : ${lien}` };
  }
  return null;
}

// ------------------------------------------------------------------ WhatsApp assisté
/** Numéro au format international sans « + » (wa.me) ; numéros suisses à 10 chiffres « 07x… » → « 417x… » */
export function waNumber(raw) {
  let s = String(raw || '').trim(); const plus = s.startsWith('+'); s = s.replace(/\D/g, '');
  if (!s) return '';
  if (plus) return s;
  if (s.startsWith('00')) return s.slice(2);
  if (s.length === 10 && s.startsWith('0')) return '41' + s.slice(1);
  return s;
}
/** Lien qui ouvre WhatsApp sur le téléphone de l'équipe avec le message déjà rédigé (l'envoi reste un geste humain) */
export function whatsappLink(r, kind = 'ready') {
  const n = waNumber(r.whatsapp || r.phone); const m = messageFor(kind, r);
  return n && m ? `https://wa.me/${n}?text=${encodeURIComponent(m.whatsapp)}` : null;
}
/** L'équipe demande le message WhatsApp d'une commande prête. Le numéro n'est jamais listé : il n'est remis qu'à ce geste,
 *  qui est journalisé (« ouvert ») ; l'envoi reste un geste humain, confirmé ensuite (« envoyé » ou « impossible »). */
export function whatsappFor(id, actor) {
  const r = rowOf(Number(id)); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
  if (r.notify_pref !== 'whatsapp') throw new EventError('no_whatsapp', 'La cliente a choisi d’être prévenue par e-mail', { status: 409 });
  const unpack = r.state === 'active' && r.unpack_at && r.pay_state !== 'paid';
  if (!unpack && (r.state !== 'active' || r.prep_state !== 'ready' || r.pay_state !== 'unpaid')) throw new EventError('nothing_to_send', 'Le message WhatsApp se prépare quand la commande est prête (et pas encore réglée)', { status: 409 });
  const kind = unpack ? 'unpack' : r.extended_count ? 'extended' : 'ready';
  const link = whatsappLink(r, kind); if (!link) throw new EventError('no_whatsapp', 'Numéro WhatsApp inutilisable : prévenez la cliente autrement', { status: 422 });
  markWhatsapp(r.id, 'opened', actor);
  return { link, kind };
}
/** L'équipe signale ce qu'elle a fait du message WhatsApp : ouvert (lien touché) puis envoyé, ou impossible */
export function markWhatsapp(id, status, actor) {
  if (!['opened', 'sent', 'failed'].includes(status)) throw new EventError('invalid', 'État inconnu', { status: 422 });
  return D.tx((d) => {
    const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(Number(id)); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
    const t = D.nowMs(); const kind = r.state === 'expired' ? 'expired' : r.unpack_at && r.state === 'active' ? 'unpack' : r.extended_count && r.ready_at ? 'extended' : 'ready';
    let n = d.prepare("SELECT * FROM notifications WHERE reservation_id = ? AND channel = 'whatsapp' ORDER BY id DESC LIMIT 1").get(r.id);
    if (!n) { D.queueNotification(d, r, kind, { channels: ['whatsapp'], suffix: `manuel-${t}` }); n = d.prepare("SELECT * FROM notifications WHERE reservation_id = ? AND channel = 'whatsapp' ORDER BY id DESC LIMIT 1").get(r.id); }
    d.prepare('UPDATE notifications SET status = ?, actor_name = ?, attempts = attempts + 1, updated_at = ? WHERE id = ?').run(status, actor.display_name || actor.username, t, n.id);
    D.audit(d, { type: 'staff', id: actor.id, name: actor.display_name }, `notify.whatsapp_${status}`, 'reservation', r.id, { ref: r.ref, kind: n.kind }, r.event_id);
    D.pushSignal('notification', r.id);
    return true;
  });
}

// ------------------------------------------------------------------ e-mails : file → envoi → état visible (équipe et Live)
const MAX_ATTEMPTS = 3;
const SIMULATION = 'Simulation : e-mail rangé dans outbox/ (SMTP non configuré) — non reçu par la cliente';
const safeError = (e) => String(e || 'erreur').replace(/[^\s<>@"]+@[^\s<>"]+/g, '[adresse]').slice(0, 200);   // jamais d'adresse dans les erreurs affichées
/** Remet les e-mails en attente au service d'envoi (synchrone) ; retourne le nombre de messages confiés */
export function dispatch() {
  const d = getDb(); const t = D.nowMs(); let n = 0;
  for (const x of d.prepare("SELECT * FROM notifications WHERE channel = 'email' AND status = 'queued' AND email_id IS NULL ORDER BY id LIMIT 100").all()) {
    const r = rowOf(x.reservation_id); const m = r?.email ? messageFor(x.kind, r) : null;
    if (!m) { d.prepare("UPDATE notifications SET status = 'skipped', updated_at = ? WHERE id = ? AND status = 'queued'").run(t, x.id); D.announce('notification', x.reservation_id); continue; }
    const u = d.prepare('UPDATE notifications SET email_id = -1, updated_at = ? WHERE id = ? AND email_id IS NULL').run(t, x.id);   // réservé par ce passage (jamais deux envois)
    if (!u.changes) continue;
    const emailId = mail.queue({ to: r.email, subject: m.subject, text: m.text, html: m.html, type: m.type, ref: r.ref });
    d.prepare('UPDATE notifications SET email_id = ?, attempts = attempts + 1, updated_at = ? WHERE id = ?').run(emailId, t, x.id);
    if (x.kind === 'ready') d.prepare('UPDATE reservations SET ready_notified_at = COALESCE(ready_notified_at, ?) WHERE id = ?').run(t, r.id);
    if (x.kind === 'created') d.prepare('UPDATE reservations SET created_notified_at = COALESCE(created_notified_at, ?) WHERE id = ?').run(t, r.id);
    n++;
  }
  // SMS : même file, même déduplication ; le numéro est normalisé (+41…) et le texte passé en alphabet GSM par sms.queue
  for (const x of d.prepare("SELECT * FROM notifications WHERE channel = 'sms' AND status = 'queued' AND sms_id IS NULL ORDER BY id LIMIT 100").all()) {
    const r = rowOf(x.reservation_id); const m = r?.phone ? messageFor(x.kind, r) : null;
    if (!m?.sms || !sms.normalizePhone(r.phone)) { d.prepare("UPDATE notifications SET status = 'skipped', updated_at = ? WHERE id = ? AND status = 'queued'").run(t, x.id); D.announce('notification', x.reservation_id); continue; }
    const u = d.prepare('UPDATE notifications SET sms_id = -1, updated_at = ? WHERE id = ? AND sms_id IS NULL').run(t, x.id);   // réservé par ce passage (jamais deux envois)
    if (!u.changes) continue;
    const smsId = sms.queue({ to: r.phone, text: m.sms, type: `vp-sms-${x.kind}`, ref: r.ref });
    d.prepare('UPDATE notifications SET sms_id = ?, attempts = attempts + 1, updated_at = ? WHERE id = ?').run(smsId, t, x.id);
    n++;
  }
  // WhatsApp automatique : même file que les SMS (canal « whatsapp »), modèle approuvé si configuré
  if (config.whatsapp.mode !== 'assiste') {
    for (const x of d.prepare("SELECT * FROM notifications WHERE channel = 'whatsapp' AND status = 'queued' AND sms_id IS NULL ORDER BY id LIMIT 100").all()) {
      const r = rowOf(x.reservation_id); const m = r ? messageFor(x.kind, r) : null; const num = r ? sms.normalizePhone(r.whatsapp || r.phone) : '';
      if (!m?.whatsapp || !num) { d.prepare("UPDATE notifications SET status = 'skipped', updated_at = ? WHERE id = ? AND status = 'queued'").run(t, x.id); secoursEmail(d, r, x.kind); D.announce('notification', x.reservation_id); continue; }
      const u = d.prepare('UPDATE notifications SET sms_id = -1, updated_at = ? WHERE id = ? AND sms_id IS NULL').run(t, x.id);
      if (!u.changes) continue;
      const st = D.settingsOf(evOf(r));
      const v3 = x.kind === 'ready' ? `${st.pickupMinutes}` : x.kind === 'unpack' ? `${D.UNPACK_MINUTES}` : x.kind === 'extended' ? hhmm(r.expires_at) : '';
      const id = sms.queue({ to: num, text: m.whatsapp, type: `vp-wa-${x.kind}`, ref: r.ref, canal: 'whatsapp', contentSid: config.whatsapp.templates[x.kind] || null,
        variables: config.whatsapp.templates[x.kind] ? { 1: r.first_name, 2: r.ref, 3: v3, 4: passLink(r) } : null });
      d.prepare('UPDATE notifications SET sms_id = ?, attempts = attempts + 1, updated_at = ? WHERE id = ?').run(id, t, x.id);
      if (x.kind === 'ready') d.prepare('UPDATE reservations SET ready_notified_at = COALESCE(ready_notified_at, ?) WHERE id = ?').run(t, r.id);
      n++;
    }
  }
  return n;
}
/** WhatsApp impossible ou en échec : la cliente reçoit la même étape par e-mail (une seule fois) */
function secoursEmail(d, r, kind) {
  if (!r?.email) return;
  D.queueNotification(d, r, kind, { channels: ['email'], suffix: 'secours-whatsapp' });
}
const SIMULATION_WA = 'Simulation : WhatsApp journalisé (WHATSAPP_MODE=simulation) — non reçu par la cliente';
const SIMULATION_SMS = 'Simulation : SMS journalisé (SMS_MODE=outbox) — non reçu par la cliente';
/** Reporte l'état réel de l'envoi (envoyé, simulé, échec) sur chaque notification ; tentatives bornées */
export function syncStatuses() {
  const d = getDb(); const t = D.nowMs(); let changed = 0;
  for (const x of d.prepare("SELECT * FROM notifications WHERE channel = 'email' AND status = 'queued' AND email_id > 0").all()) {
    const e = d.prepare('SELECT statut, erreur FROM emails WHERE id = ?').get(x.email_id); if (!e) continue;
    let status = null; let error = null;
    if (e.statut === 'envoye') status = 'sent';
    else if (e.statut === 'fichier') { status = 'sent'; error = SIMULATION; }
    else if (e.statut === 'erreur') {
      if (x.attempts >= MAX_ATTEMPTS) { status = 'failed'; error = safeError(e.erreur); d.prepare("UPDATE emails SET statut = 'abandonne' WHERE id = ?").run(x.email_id); }
      else d.prepare('UPDATE notifications SET attempts = attempts + 1, error = ?, updated_at = ? WHERE id = ?').run(safeError(e.erreur), t, x.id);
    }
    if (status) { d.prepare('UPDATE notifications SET status = ?, error = ?, updated_at = ? WHERE id = ?').run(status, error, t, x.id); changed++; D.announce(status === 'failed' ? 'notification_failed' : 'notification', x.reservation_id); }
  }
  // SMS : sms.flush fait lui-même jusqu'à 3 tentatives (statut « erreur » entre deux), puis « abandonne »
  for (const x of d.prepare("SELECT * FROM notifications WHERE channel IN ('sms', 'whatsapp') AND status = 'queued' AND sms_id > 0").all()) {
    const e = d.prepare('SELECT statut, erreur FROM sms WHERE id = ?').get(x.sms_id); if (!e) continue;
    const status = e.statut === 'envoye' || e.statut === 'simule' ? 'sent' : e.statut === 'abandonne' ? 'failed' : null;
    if (!status) continue;
    const wa = x.channel === 'whatsapp';
    const error = e.statut === 'simule' ? (wa ? SIMULATION_WA : SIMULATION_SMS) : status === 'failed' ? safeError(e.erreur) : null;
    d.prepare('UPDATE notifications SET status = ?, error = ?, updated_at = ? WHERE id = ?').run(status, error, t, x.id); changed++;
    if (wa && status === 'failed') secoursEmail(d, rowOf(x.reservation_id), x.kind);
    D.announce(status === 'failed' ? 'notification_failed' : 'notification', x.reservation_id);
  }
  return changed;
}
let running = false;
export async function processOutbox() {
  if (running) return; running = true;
  try { dispatch(); await mail.flush(); await sms.flush(); syncStatuses(); } catch (e) { console.error('[notifications]', safeError(e?.message)); } finally { running = false; }
}
/** Renvoi d'une notification e-mail (Live / administration) : nouvelle ligne, même étape ; journalisé */
export function resend(id, actor) {
  return D.tx((d) => {
    const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(Number(id)); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
    const kind = r.state === 'expired' ? 'expired' : r.unpack_at && r.state === 'active' ? 'unpack' : r.prep_state === 'ready' && r.state === 'active' ? (r.extended_count ? 'extended' : 'ready') : r.state === 'active' ? 'created' : null;
    if (!kind || !r.email) throw new EventError('nothing_to_send', 'Aucun message à renvoyer pour cette commande', { status: 409 });
    const ids = D.queueNotification(d, r, kind, { channels: ['email'], suffix: `renvoi-${D.nowMs()}` });
    D.audit(d, { type: 'staff', id: actor.id, name: actor.display_name }, 'notify.resend', 'reservation', r.id, { ref: r.ref, kind }, r.event_id);
    return ids.length;
  });
}
/** Compatibilité : un passage synchrone de la file (tests) */
export const tick = () => dispatch();
let timer = null;
export function startNotifier() {
  if (timer) return;
  D.bus.on('change', (s) => { if (['notification', 'new_reservation', 'ready', 'reservation', 'return_required'].includes(s.kind)) setImmediate(() => { processOutbox(); }); });
  timer = setInterval(() => { processOutbox(); }, 15000); timer.unref?.();
}

// ------------------------------------------------------------------ facture
/** Facture : écran du personnel (aperçu) */
export function invoiceFor(id) {
  const r = rowOf(Number(id)); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
  const pay = getDb().prepare("SELECT method, amount_cents, confirmed_at, reference FROM payments WHERE reservation_id = ? AND status IN ('paid','refunded') ORDER BY id DESC LIMIT 1").get(r.id);
  return buildInvoice({ r, items: itemsOf(r.id), pay, ev: evOf(r) });
}

// ------------------------------------------------------------------ facture PDF (07/12/2026)
//  · émise UNE fois par commande payée (numéro et PDF conservés) ; tout renvoi réutilise le même document ;
//  · envoyée automatiquement par e-mail (PDF joint + lien sécurisé) dès l'approbation du paiement ;
//  · WhatsApp : lien sécurisé vers le PDF, message préparé (envoi assisté depuis l'administration — pas d'API WhatsApp branchée).
const invToken = (number) => createHmac('sha256', config.sessionSecret).update(`facture|${number}`).digest('base64url').slice(0, 32);
const invHash = (tok) => createHash('sha256').update(`facture|${tok}`).digest('hex');
export const invoiceLink = (number) => `${baseUrl()}/event/api/facture/${invToken(number)}`;
const payRow = (id) => getDb().prepare("SELECT method, amount_cents, confirmed_at, reference FROM payments WHERE reservation_id = ? AND status IN ('paid','refunded') ORDER BY id DESC LIMIT 1").get(id);
/** Émet la facture d'une commande payée (une seule fois) ; renvoie la ligne « invoices » */
export function issueInvoice(id) {
  const d = getDb(); const r = rowOf(Number(id)); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
  const ex = d.prepare('SELECT * FROM invoices WHERE reservation_id = ?').get(r.id); if (ex) return ex;
  if (r.pay_state !== 'paid') throw new EventError('not_paid', 'Paiement non approuvé : pas de facture', { status: 409 });
  const inv = buildInvoice({ r, items: itemsOf(r.id), pay: payRow(r.id), ev: evOf(r) }); const no = r.invoice_no || inv.number;
  D.tx((dd) => {
    dd.prepare('INSERT OR IGNORE INTO invoices (reservation_id, number, pdf, link_hash, created_at) VALUES (?,?,?,?,?)').run(r.id, no, inv.pdf(), invHash(invToken(no)), D.nowMs());
    dd.prepare('UPDATE reservations SET invoice_no = ?, version = version + 1 WHERE id = ? AND invoice_no IS NULL').run(no, r.id);
    D.audit(dd, { type: 'system', name: 'système' }, 'invoice.issue', 'reservation', r.id, { ref: r.ref, no }, r.event_id);
  });
  return d.prepare('SELECT * FROM invoices WHERE reservation_id = ?').get(r.id);
}
/** Régénère le PDF d'une facture déjà émise après une correction de commande (même numéro, même lien sécurisé) ; false s'il n'y en a pas encore */
export function refreshInvoice(id) {
  const d = getDb(); const r = rowOf(Number(id)); if (!r) return false; const ex = d.prepare('SELECT 1 FROM invoices WHERE reservation_id = ?').get(r.id); if (!ex) return false;
  const inv = buildInvoice({ r, items: itemsOf(r.id), pay: payRow(r.id), ev: evOf(r) });
  D.tx((dd) => { dd.prepare('UPDATE invoices SET pdf = ? WHERE reservation_id = ?').run(inv.pdf(), r.id); D.audit(dd, { type: 'system', name: 'système' }, 'invoice.refresh', 'reservation', r.id, { ref: r.ref, number: inv.number, totalCents: inv.totalCents }, r.event_id); });
  return true;
}
/** PDF par lien sécurisé (cliente) : jeton imprévisible, jamais listé ; seul son condensé est en base */
export function invoiceByToken(tok) {
  if (!/^[A-Za-z0-9_-]{32}$/.test(String(tok || ''))) return null;
  return getDb().prepare('SELECT i.number, i.pdf, r.ref FROM invoices i JOIN reservations r ON r.id = i.reservation_id WHERE i.link_hash = ?').get(invHash(tok)) || null;
}
export const invoicePdfOf = (id) => issueInvoice(id).pdf;
/** Message WhatsApp de la facture (lien sécurisé) */
export function invoiceWhatsapp(id, actor) {
  const r = rowOf(Number(id)); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
  const inv = issueInvoice(r.id); const n = waNumber(r.whatsapp || r.phone);
  if (!n) throw new EventError('no_whatsapp', 'Aucun numéro de téléphone pour cette commande', { status: 422 });
  const msg = `Bonjour ${r.first_name}, merci pour votre achat ! Voici votre facture MAGALAÏ n° ${inv.number} (commande ${r.ref}) : ${invoiceLink(inv.number)}\nÀ très vite, La Maison de MAGALAÏ`;
  D.tx((d) => { d.prepare('UPDATE invoices SET whatsapp_at = ? WHERE id = ?').run(D.nowMs(), inv.id); D.audit(d, { type: 'staff', id: actor.id, name: actor.display_name }, 'invoice.whatsapp', 'reservation', r.id, { ref: r.ref, no: inv.number }, r.event_id); });
  return { link: `https://wa.me/${n}?text=${encodeURIComponent(msg)}`, number: inv.number };
}
/** Factures émises (administration) */
export function listInvoices() {
  return getDb().prepare(`SELECT i.id, i.number, i.created_at AS createdAt, i.emailed_at AS emailedAt, i.whatsapp_at AS whatsappAt, i.sends, r.id AS reservationId, r.ref, r.first_name AS firstName, r.last_name AS lastName, r.email, r.total_cents AS totalCents, r.pay_state AS payState
    FROM invoices i JOIN reservations r ON r.id = i.reservation_id ORDER BY i.id DESC`).all();
}

/** SMS « paiement reçu » DÈS L'ENCAISSEMENT (11/12/2026), au numéro donné par la cliente — indépendant de l'e-mail et de la facture.
 *  Une seule fois par commande ; sans numéro valable : rien. Ne lève jamais d'erreur (le paiement reste approuvé). */
export function smsPaiement(id) {
  try {
    const r = rowOf(Number(id)); if (!r || r.pay_state !== 'paid') return null;
    const num = sms.normalizePhone(r.phone); if (!num) return null;
    if (getDb().prepare("SELECT 1 FROM sms WHERE ref = ? AND type = 'vp-sms-paiement' AND destinataire = ?").get(r.ref, num)) return null;
    const pay = payRow(r.id);
    return sms.send({ to: r.phone, text: `MAGALAÏ : merci ${r.first_name}, paiement de ${chfC(pay?.amount_cents ?? r.total_cents)} reçu pour la commande ${r.ref}.${r.email ? ' Votre facture vous est envoyée par e-mail.' : ''} À très vite !`, type: 'vp-sms-paiement', ref: r.ref });
  } catch (e) { console.error('[sms paiement]', e.message); return null; }
}
/** Envoi de la facture : automatique après l'approbation du paiement (caisse), renvoi possible depuis la caisse ou l'administration.
 *  Facture (PDF joint + lien) → e-mail du client ; confirmation de commande → info@magalai.ch et la fondatrice (premier envoi seulement). */
export function sendInvoice(id, actor, { resend: again = false } = {}) {
  const r = rowOf(Number(id)); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
  if (r.pay_state !== 'paid') throw new EventError('not_paid', 'Paiement non approuvé : la facture ne peut pas être envoyée', { status: 409 });
  if (!r.email) throw new EventError('no_email', 'Aucune adresse e-mail renseignée pour cette commande', { status: 422 });
  if (r.invoice_sent_at && !again) throw new EventError('already_sent', 'La facture a déjà été envoyée', { status: 409 });
  const row = issueInvoice(r.id); const no = row.number; const t = D.nowMs(); const lien = invoiceLink(no);
  getDb().prepare('UPDATE reservations SET invoice_no = ?, invoice_sent_at = ?, version = version + 1 WHERE id = ?').run(no, t, r.id);
  getDb().prepare('UPDATE invoices SET emailed_at = ?, sends = sends + 1 WHERE id = ?').run(t, row.id);
  const inv2 = buildInvoice({ r: rowOf(r.id), items: itemsOf(r.id), pay: payRow(r.id), ev: evOf(r) });
  const pdf = { name: `Facture-MAGALAI-${no}.pdf`, mime: 'application/pdf', data: row.pdf };
  mail.send({ to: r.email, subject: inv2.subject, type: 'vp-facture', ref: r.ref, attachments: [pdf],
    text: `${inv2.text}\nVotre facture PDF est jointe à cet e-mail. Vous pouvez aussi la télécharger ici : ${lien}\n`,
    html: inv2.html.replace('</body>', `<p style="text-align:center;font:13px Arial,sans-serif;color:#7a6b6b">Votre facture PDF est jointe à cet e-mail · <a href="${esc(lien)}" style="color:#6e1423">télécharger la facture</a></p></body>`) });
  if (!again) {
    const resume = `Commande ${r.ref} confirmée — ${inv2.client.nom} — ${chfC(inv2.totalCents)} (${inv2.methode})`;
    for (const to of config.eventNotifyEmails) {
      mail.send({ to, subject: resume, type: 'vp-confirmation', ref: r.ref, attachments: [pdf], text: `${resume}\nE-mail : ${inv2.client.email} · Tél. ${inv2.client.tel || '—'}\nFacture n° ${no} envoyée au client.\n\n${inv2.text}`,
        html: `<div style="font:14px Arial,sans-serif;padding:10px 14px;background:#fbf4dc;border:1px solid #e7c765;margin:0 0 10px"><b>${esc(resume)}</b><br>${esc(inv2.client.email)} · ${esc(inv2.client.tel || '—')}<br>Facture n° ${esc(no)} envoyée au client.</div>${inv2.html}` });
    }
  }
  D.tx((d) => D.audit(d, { type: 'staff', id: actor.id, name: actor.display_name || actor.name }, again ? 'invoice.resend' : 'invoice.send', 'reservation', r.id, { ref: r.ref, no, to: again ? [r.email] : [r.email, ...config.eventNotifyEmails] }, r.event_id));
  D.announce('reservation', r.id);
  return D.getStaffView(r.id);
}
