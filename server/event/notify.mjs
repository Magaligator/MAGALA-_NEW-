// Vente privée — messages automatiques et facture
//  · à la validation du panier : « vos pièces sont réservées 45 minutes » (rappel des règles) ;
//  · 10 minutes après : « votre paquet est prêt », il reste 35 minutes pour le retirer ;
//  · à l'approbation du paiement par la caisse : facture au client + confirmation de commande à info@magalai.ch et magalimurithk@gmail.com.
// Les e-mails passent par le même circuit que la boutique (SMTP si configuré, sinon rangés dans outbox/ et dans l'admin).
import { getDb } from '../db.mjs';
import { config } from '../config.mjs';
import * as mail from '../mail.mjs';
import * as sms from '../sms.mjs';
import * as D from './domain.mjs';
import { buildInvoice, chfC, METHOD_LABEL } from './invoice.mjs';

const { EventError } = D;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const baseUrl = () => (process.env.EVENT_PUBLIC_URL || config.publicUrl || `http://localhost:${config.port}`).replace(/\/$/, '').replace(/\/event\/?$/, '');
const hhmm = (ms) => new Date(ms).toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Zurich' });
const rowOf = (id) => getDb().prepare('SELECT * FROM reservations WHERE id = ?').get(id);
const itemsOf = (id) => getDb().prepare('SELECT sku, name, unit_cents, qty FROM reservation_items WHERE reservation_id = ? ORDER BY id').all(id);
const evOf = (r) => D.eventRow(getDb(), r.event_id);
const passLink = (r) => `${baseUrl()}/event/pass#${D.tokenOf(r)}`;
const P = (t) => `<p style="margin:0 0 12px;font:15px/1.6 Arial,sans-serif">${t}</p>`;
function wrap(titre, corps) {
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#f7f1e6"><table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center"><table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #eadfcb">
<tr><td style="background:#6e1423;padding:24px;text-align:center"><span style="font:300 28px Georgia,serif;letter-spacing:.3em;color:#f1d682">MAGALAÏ</span></td></tr>
<tr><td style="padding:26px"><h1 style="margin:0 0 14px;font:400 21px Georgia,serif;color:#6e1423">${esc(titre)}</h1>${corps}</td></tr>
<tr><td style="padding:14px 26px;border-top:1px solid #eadfcb;font:12px Arial,sans-serif;color:#7a6b6b;text-align:center">Vente privée MAGALAÏ · ${esc(config.ownerEmail)}</td></tr></table></td></tr></table></body></html>`;
}
const lignesHtml = (its) => `<ul style="padding-left:18px;margin:0 0 12px;font:15px/1.6 Arial,sans-serif">${its.map((i) => `<li>${esc(i.name)} × ${i.qty} — ${chfC(i.unit_cents * i.qty)}</li>`).join('')}</ul>`;
const lignesTxt = (its) => its.map((i) => `  - ${i.name} × ${i.qty} : ${chfC(i.unit_cents * i.qty)}`).join('\n');

/** SMS (alphabet GSM : sans accents, voir sms.gsm) — un client sans téléphone valide est simplement ignoré */
export const smsText = {
  created: (r) => `MAGALAI : bonjour ${r.first_name}, votre commande ${r.ref} est en preparation. Pieces reservees jusqu'a ${hhmm(r.expires_at)}. Pass : ${passLink(r)}`,
  ready: (r, reste) => `MAGALAI : ${r.first_name}, votre paquet est pret ! Il reste ${reste} min pour le retirer et le regler. Pass : ${passLink(r)}`,
  reminder: (r) => `MAGALAI : rappel, votre commande ${r.ref} vous attend. Fin de la reservation a ${hhmm(r.expires_at)}. Pass : ${passLink(r)}`,
  extended: (r) => `MAGALAI : votre reservation ${r.ref} est prolongee jusqu'a ${hhmm(r.expires_at)}. Pass : ${passLink(r)}`,
  expired: (r) => `MAGALAI : votre reservation ${r.ref} a expire, les pieces peuvent etre remises en vente. Vous pouvez valider a nouveau votre panier tant qu'elles sont disponibles. Pass : ${passLink(r)}`,
  paid: (r) => `MAGALAI : merci ${r.first_name}, paiement recu pour la commande ${r.ref}. Votre facture vous a ete envoyee par e-mail.`,
};
const sendSms = (r, type, text) => sms.send({ to: r.phone, text, type, ref: r.ref });

/** Les règles, dites simplement (les mêmes mots que sur le site) */
export const regles = (ev) => {
  const hold = ev?.hold_minutes ?? 45, pret = ev?.ready_minutes ?? 10, reste = hold - pret;
  return [
    'Choisir une pièce ne la réserve pas : rien n’est réservé sans la validation finale de votre panier.',
    `Une fois votre panier validé, vos pièces sont réservées pendant ${hold} minutes.`,
    `Environ ${pret} minutes après la validation, nous vous écrivons pour vous dire que votre paquet est prêt. Vous avez ensuite ${reste} minutes pour venir le retirer et le régler.`,
    `Passé ces ${hold} minutes, les pièces peuvent être remises en vente et achetées par quelqu’un d’autre. Votre panier reste affiché sur votre pass : vous pouvez le valider à nouveau tant que les pièces sont disponibles.`,
  ];
};

/** À la validation du panier */
export function reservationCreated(id) {
  const r = rowOf(id); if (r) sendSms(r, 'vp-sms-reservation', smsText.created(r));
  if (!r?.email) return null;
  const ev = evOf(r); const its = itemsOf(id); const total = its.reduce((s, i) => s + i.unit_cents * i.qty, 0); const reg = regles(ev);
  const subject = `Votre sélection MAGALAÏ est réservée jusqu’à ${hhmm(r.expires_at)}`;
  const text = `Bonjour ${r.first_name},\n\nvotre panier est validé. Vos pièces sont réservées jusqu’à ${hhmm(r.expires_at)} :\n${lignesTxt(its)}\nTotal : ${chfC(total)}\n\n${reg.map((x) => `• ${x}`).join('\n')}\n\nVotre pass (QR code) : ${passLink(r)}\n\nÀ tout à l’heure à l’espace MAGALAÏ.\n`;
  const html = wrap('Votre sélection est réservée', P(`Bonjour ${esc(r.first_name)}, votre panier est validé. Vos pièces sont réservées <b>jusqu’à ${hhmm(r.expires_at)}</b> :`) + lignesHtml(its) + P(`<b>Total : ${chfC(total)}</b>`)
    + `<ul style="padding-left:18px;margin:0 0 14px;font:14px/1.6 Arial,sans-serif;color:#4a3a3a">${reg.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` + P(`<a href="${esc(passLink(r))}" style="display:inline-block;background:#6e1423;color:#fff;padding:12px 22px;text-decoration:none;letter-spacing:.14em;font-size:13px">VOIR MON PASS</a>`));
  getDb().prepare('UPDATE reservations SET created_notified_at = ? WHERE id = ?').run(D.nowMs(), id);
  return mail.send({ to: r.email, subject, text, html, type: 'vp-reservation', ref: r.ref });
}

/** 10 minutes après la validation : « votre paquet est prêt » */
export function readyMail(r) {
  const ev = evOf(r); const reste = Math.max(0, Math.round((r.expires_at - D.nowMs()) / 60000));
  sendSms(r, 'vp-sms-pret', smsText.ready(r, reste));
  if (!r.email) return null;
  const subject = 'Votre paquet MAGALAÏ est prêt';
  const text = `Bonjour ${r.first_name},\n\nvotre paquet est prêt. Vous avez encore ${reste} minutes (jusqu’à ${hhmm(r.expires_at)}) pour venir le retirer et le régler à l’espace MAGALAÏ.\n\nPassé ce délai, vos pièces pourront être remises en vente et achetées par quelqu’un d’autre ; votre panier reste affiché sur votre pass.\n\nVotre pass : ${passLink(r)}\n`;
  const html = wrap('Votre paquet est prêt', P(`Bonjour ${esc(r.first_name)}, votre paquet est prêt. Vous avez encore <b>${reste} minutes</b> (jusqu’à <b>${hhmm(r.expires_at)}</b>) pour venir le retirer et le régler à l’espace MAGALAÏ.`)
    + P('Passé ce délai, vos pièces pourront être remises en vente et achetées par quelqu’un d’autre. Votre panier reste affiché sur votre pass.') + P(`<a href="${esc(passLink(r))}" style="display:inline-block;background:#6e1423;color:#fff;padding:12px 22px;text-decoration:none;letter-spacing:.14em;font-size:13px">VOIR MON PASS</a>`));
  return mail.send({ to: r.email, subject, text, html, type: 'vp-pret', ref: r.ref });
}

/** Passe toutes les 15 s : envoie « paquet prêt » une seule fois, à l'échéance, tant que la réservation est active et non payée */
export function tick() {
  const t = D.nowMs();
  const rows = getDb().prepare(`SELECT r.* FROM reservations r JOIN events e ON e.id = r.event_id WHERE r.state = 'active' AND r.pay_state = 'unpaid' AND r.ready_notified_at IS NULL AND COALESCE(r.email, '') <> ''
      AND r.created_at + COALESCE(e.ready_minutes, 10) * 60000 <= ? AND r.expires_at > ?`).all(t, t);
  let n = 0;
  for (const r of rows) {
    const u = getDb().prepare('UPDATE reservations SET ready_notified_at = ? WHERE id = ? AND ready_notified_at IS NULL').run(t, r.id);
    if (!u.changes) continue; readyMail(r); n++;
    D.tx((d) => D.audit(d, { type: 'system', name: 'système' }, 'notify.ready', 'reservation', r.id, { ref: r.ref }, r.event_id));
  }
  try { smsTick(t); } catch (e) { console.error('[sms]', e.message); }
  return n;
}

/** SMS déclenchés par l'horloge : rappel (reminder_minutes), prolongation accordée, réservation expirée. Chaque SMS part une seule fois (marqueurs en base). */
export function smsTick(t = D.nowMs()) {
  const db = getDb(); const phone = "COALESCE(r.phone, '') <> ''"; let n = 0;
  for (const r of db.prepare(`SELECT r.* FROM reservations r JOIN events e ON e.id = r.event_id WHERE r.state = 'active' AND r.pay_state = 'unpaid' AND r.sms_reminder_at IS NULL AND ${phone}
      AND r.created_at + COALESCE(e.reminder_minutes, 35) * 60000 <= ? AND r.expires_at > ?`).all(t, t)) {
    if (db.prepare('UPDATE reservations SET sms_reminder_at = ? WHERE id = ? AND sms_reminder_at IS NULL').run(t, r.id).changes) { sendSms(r, 'vp-sms-rappel', smsText.reminder(r)); n++; }
  }
  for (const r of db.prepare(`SELECT r.* FROM reservations r WHERE r.state = 'active' AND r.extended_count > r.sms_ext_count AND ${phone}`).all()) {
    if (db.prepare('UPDATE reservations SET sms_ext_count = ? WHERE id = ? AND sms_ext_count < ?').run(r.extended_count, r.id, r.extended_count).changes) { sendSms(r, 'vp-sms-prolongation', smsText.extended(r)); n++; }
  }
  for (const r of db.prepare(`SELECT r.* FROM reservations r WHERE r.state = 'expired' AND r.pay_state <> 'paid' AND r.sms_expired_at IS NULL AND ${phone} AND COALESCE(r.ended_at, 0) >= ?`).all(t - 6 * 3600000)) {
    if (db.prepare('UPDATE reservations SET sms_expired_at = ? WHERE id = ? AND sms_expired_at IS NULL').run(t, r.id).changes) { sendSms(r, 'vp-sms-expiration', smsText.expired(r)); n++; }
  }
  return n;
}
let timer = null;
export function startNotifier() { if (timer) return; timer = setInterval(() => { try { tick(); } catch { /* base fermée (arrêt, tests) */ } }, 15000); timer.unref?.(); }

/** Facture : écran du personnel (aperçu) */
export function invoiceFor(id) {
  const r = rowOf(Number(id)); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
  const pay = getDb().prepare("SELECT method, amount_cents, confirmed_at, reference FROM payments WHERE reservation_id = ? AND status IN ('paid','refunded') ORDER BY id DESC LIMIT 1").get(r.id);
  return buildInvoice({ r, items: itemsOf(r.id), pay, ev: evOf(r) });
}

/** « Envoyer la facture » : après l'approbation du paiement. Facture → e-mail du client ; confirmation de commande → info@magalai.ch et magalimurithk@gmail.com */
export function sendInvoice(id, actor, { resend = false } = {}) {
  const r = rowOf(Number(id)); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
  if (r.pay_state !== 'paid') throw new EventError('not_paid', 'Paiement non approuvé : la facture ne peut pas être envoyée', { status: 409 });
  if (!r.email) throw new EventError('no_email', 'Aucune adresse e-mail renseignée pour cette commande', { status: 422 });
  if (r.invoice_sent_at && !resend) throw new EventError('already_sent', 'La facture a déjà été envoyée', { status: 409 });
  const inv = invoiceFor(r.id); const no = r.invoice_no || inv.number; const t = D.nowMs();
  getDb().prepare('UPDATE reservations SET invoice_no = ?, invoice_sent_at = ?, version = version + 1 WHERE id = ?').run(no, t, r.id);
  const refreshed = rowOf(r.id); const inv2 = buildInvoice({ r: refreshed, items: itemsOf(r.id), pay: getDb().prepare("SELECT method, amount_cents, confirmed_at, reference FROM payments WHERE reservation_id = ? AND status = 'paid'").get(r.id), ev: evOf(r) });
  mail.send({ to: r.email, subject: inv2.subject, text: inv2.text, html: inv2.html, type: 'vp-facture', ref: r.ref });
  if (!resend) sendSms(r, 'vp-sms-paiement', smsText.paid(r));
  const resume = `Commande ${r.ref} confirmée — ${inv2.client.nom} — ${chfC(inv2.totalCents)} (${inv2.methode})`;
  for (const to of config.eventNotifyEmails) {
    mail.send({ to, subject: resume, type: 'vp-confirmation', ref: r.ref, text: `${resume}\nE-mail : ${inv2.client.email} · Tél. ${inv2.client.tel || '—'}\nFacture n° ${no} envoyée au client.\n\n${inv2.text}`,
      html: `<div style="font:14px Arial,sans-serif;padding:10px 14px;background:#fbf4dc;border:1px solid #e7c765;margin:0 0 10px"><b>${esc(resume)}</b><br>${esc(inv2.client.email)} · ${esc(inv2.client.tel || '—')}<br>Facture n° ${esc(no)} envoyée au client.</div>${inv2.html}` });
  }
  D.tx((d) => D.audit(d, { type: 'staff', id: actor.id, name: actor.display_name || actor.name }, resend ? 'invoice.resend' : 'invoice.send', 'reservation', r.id, { ref: r.ref, no, to: [r.email, ...config.eventNotifyEmails] }, r.event_id));
  D.announce('reservation', r.id);
  return D.getStaffView(r.id);
}
