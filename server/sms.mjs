// SMS automatiques (vente privée) : file d'attente (table sms), envoi par Twilio ou simulation.
// SMS_MODE=outbox (défaut) : rien n'est envoyé, les messages sont seulement journalisés (statut « simule »).
// SMS_MODE=twilio          : envoi réel via l'API REST Twilio (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_SMS_FROM).
import { config } from './config.mjs';
import { getDb } from './db.mjs';

const now = () => Date.now();
const MAX_TENTATIVES = 3;

/** Numéro → format international E.164 (hypothèse : numéros suisses si aucun indicatif). Retourne '' si inutilisable. */
export function normalizePhone(raw) {
  let s = String(raw ?? '').trim().replace(/[\s().\-/]/g, '');
  if (!s) return '';
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (!s.startsWith('+')) {
    if (/^0\d{9}$/.test(s)) s = '+41' + s.slice(1);          // 079 123 45 67 → +41791234567
    else if (/^\d{9}$/.test(s)) s = '+41' + s;               // 79 123 45 67
    else return '';
  }
  return /^\+\d{8,15}$/.test(s) ? s : '';
}

/** Texte compatible alphabet GSM : sans accents ni caractères spéciaux (un seul « Ï » ferait passer le SMS à 70 caractères). */
export function gsm(text) {
  return String(text ?? '')
    .replace(/[’‘`´]/g, "'").replace(/[«“]\s*/g, '"').replace(/\s*[»”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/œ/g, 'oe').replace(/Œ/g, 'OE').replace(/ | /g, ' ')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7e\n]/g, '').replace(/ {2,}/g, ' ').trim();
}

/** Pour les tests : remplace l'appel réseau */
export const transport = { fetch: (...a) => globalThis.fetch(...a) };

async function twilioSend(to, body) {
  const { accountSid, authToken, from } = config.sms.twilio;
  if (!accountSid || !authToken || !from) throw new Error('Twilio non configuré (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_SMS_FROM)');
  const res = await transport.fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${accountSid}:${authToken}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: from, Body: body }).toString(),
    signal: AbortSignal.timeout(15000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Twilio ${res.status}${j.code ? ' (' + j.code + ')' : ''} : ${String(j.message || '').slice(0, 200)}`);
  return j.sid || null;
}

export function queue({ to, text, type = null, ref = null }) {
  const num = normalizePhone(to);
  if (!num) return null;
  const r = getDb().prepare('INSERT INTO sms (destinataire, texte, type, ref, statut, created_at) VALUES (?,?,?,?,?,?)').run(num, gsm(text), type, ref, 'en_attente', now());
  return Number(r.lastInsertRowid);
}

let flushing = false;
/** Envoie (ou simule) les SMS en attente ; 3 tentatives maximum par message. Retourne { envoyes, simules, erreurs } */
export async function flush() {
  if (flushing) return { envoyes: 0, simules: 0, erreurs: 0 };
  flushing = true;
  const r = { envoyes: 0, simules: 0, erreurs: 0 };
  try {
    const rows = getDb().prepare("SELECT * FROM sms WHERE statut IN ('en_attente','erreur') AND tentatives < ? ORDER BY id").all(MAX_TENTATIVES);
    for (const m of rows) {
      try {
        if (config.sms.mode === 'twilio') {
          const sid = await twilioSend(m.destinataire, m.texte);
          getDb().prepare("UPDATE sms SET statut = 'envoye', sid = ?, erreur = NULL, tentatives = tentatives + 1, sent_at = ? WHERE id = ?").run(sid, now(), m.id); r.envoyes++;
        } else {
          getDb().prepare("UPDATE sms SET statut = 'simule', tentatives = tentatives + 1, sent_at = ? WHERE id = ?").run(now(), m.id); r.simules++;
        }
      } catch (e) {
        const dernier = m.tentatives + 1 >= MAX_TENTATIVES;
        getDb().prepare('UPDATE sms SET statut = ?, erreur = ?, tentatives = tentatives + 1 WHERE id = ?').run(dernier ? 'abandonne' : 'erreur', String(e.message || e).slice(0, 300), m.id); r.erreurs++;
      }
    }
  } finally { flushing = false; }
  return r;
}

/** Met en file puis envoie sans bloquer la requête. Ne lève jamais d'erreur : un SMS raté ne doit pas bloquer une commande. */
export function send(msg) {
  try {
    const id = queue(msg);
    if (id) setImmediate(() => { flush().catch(() => {}); });
    return id;
  } catch (e) { console.error('[sms]', e.message); return null; }
}

export const list = (limit = 200) => getDb().prepare('SELECT id, destinataire, texte, type, ref, statut, erreur, tentatives, created_at, sent_at FROM sms ORDER BY id DESC LIMIT ?').all(limit);
