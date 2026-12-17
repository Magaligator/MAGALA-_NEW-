// SMS automatiques (vente privée) : file d'attente (table sms), envoi par Twilio ou simulation.
// SMS_MODE=outbox (défaut) : rien n'est envoyé, les messages sont seulement journalisés (statut « simule »).
// SMS_MODE=twilio          : envoi réel via l'API REST Twilio (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_SMS_FROM).
// WhatsApp (11/12/2026) : même file, canal 'whatsapp' ; WHATSAPP_MODE=twilio envoie par Twilio (From whatsapp:TWILIO_WHATSAPP_FROM), sinon simulation.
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

async function twilioSend(to, body, { canal = 'sms', contentSid = null, variables = null } = {}) {
  const { accountSid, authToken } = config.sms.twilio;
  const wa = canal === 'whatsapp';
  const from = wa ? String(config.whatsapp.from || '').replace(/^whatsapp:/, '') : config.sms.twilio.from;
  if (!accountSid || !authToken || !from) throw new Error(wa ? 'Twilio WhatsApp non configuré (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM)' : 'Twilio non configuré (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_SMS_FROM)');
  const p = wa ? { To: `whatsapp:${to}`, From: `whatsapp:${from}` } : { To: to, From: from };
  if (wa && contentSid) { p.ContentSid = contentSid; if (variables) p.ContentVariables = variables; } else p.Body = body;
  const res = await transport.fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${accountSid}:${authToken}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(p).toString(),
    signal: AbortSignal.timeout(15000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Twilio ${res.status}${j.code ? ' (' + j.code + ')' : ''} : ${String(j.message || '').slice(0, 200)}`);
  return j.sid || null;
}

export function queue({ to, text, type = null, ref = null, canal = 'sms', contentSid = null, variables = null }) {
  const num = normalizePhone(to);
  if (!num) return null;
  const wa = canal === 'whatsapp';   // WhatsApp garde les accents (pas de limite GSM)
  const r = getDb().prepare('INSERT INTO sms (destinataire, texte, type, ref, statut, created_at, canal, content_sid, variables) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(num, wa ? String(text ?? '').trim() : gsm(text), type, ref, 'en_attente', now(), wa ? 'whatsapp' : 'sms', contentSid || null, variables ? JSON.stringify(variables) : null);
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
        const wa = m.canal === 'whatsapp';
        if (wa ? config.whatsapp.mode === 'twilio' : config.sms.mode === 'twilio') {
          const sid = await twilioSend(m.destinataire, m.texte, { canal: m.canal, contentSid: m.content_sid, variables: m.variables });
          console.log(`[sms] envoyé #${m.id} (${m.canal}) sid=${sid}`);
          getDb().prepare("UPDATE sms SET statut = 'envoye', sid = ?, erreur = NULL, tentatives = tentatives + 1, sent_at = ? WHERE id = ?").run(sid, now(), m.id); r.envoyes++;
        } else {
          getDb().prepare("UPDATE sms SET statut = 'simule', tentatives = tentatives + 1, sent_at = ? WHERE id = ?").run(now(), m.id); r.simules++;
        }
      } catch (e) {
        console.error(`[sms] échec #${m.id} (${m.canal}, tentative ${m.tentatives + 1}/${MAX_TENTATIVES}) : ${String(e.message || e).slice(0, 200)}`);
        const dernier = m.tentatives + 1 >= MAX_TENTATIVES;
        getDb().prepare('UPDATE sms SET statut = ?, erreur = ?, tentatives = tentatives + 1 WHERE id = ?').run(dernier ? 'abandonne' : 'erreur', String(e.message || e).slice(0, 300), m.id); r.erreurs++;
      }
    }
  } finally { flushing = false; }
  return r;
}

/** Statut courant d'un message de la file */
export const statutDe = (id) => getDb().prepare('SELECT statut FROM sms WHERE id = ?').get(id)?.statut || null;

/** Met en file puis envoie sans bloquer la requête. Ne lève jamais d'erreur : un SMS raté ne doit pas bloquer une commande.
 *  `onEchec` (facultatif) est appelé si le premier envoi échoue (ex. e-mail de secours pour que la cliente reçoive quand même son reçu). */
export function send(msg) {
  try {
    const { onEchec, ...m } = msg;
    const id = queue(m);
    if (id) setImmediate(() => {
      flush().then(() => {
        const st = statutDe(id);
        if (onEchec && (st === 'erreur' || st === 'abandonne')) { try { onEchec(st); } catch (e) { console.error('[sms] secours', e.message); } }
      }).catch(() => {});
    });
    return id;
  } catch (e) { console.error('[sms]', e.message); return null; }
}

/** Reçu de commande de la boutique (SMS choisi par la cliente) : numéro, total, paiement TWINT si besoin, lien de suivi. */
export function texteRecuCommande(o) {
  const base = (config.publicUrl || `http://localhost:${config.port}`).replace(/\/$/, '');
  const paiement = o.statut === 'payee' ? 'Paiement recu.' : o.paiement === 'stripe' ? 'Paiement en ligne (carte ou TWINT) a finaliser via le lien.' : `A regler par TWINT au ${config.twintNumber} (message : ${o.numero}).`;
  return `MAGALAI : merci ${o.client.prenom} ! Commande ${o.numero}, ${Number(o.total).toFixed(2)} CHF. ${paiement} Suivi : ${base}/merci?n=${o.numero}&t=${o.token}`;
}

export const list = (limit = 200) => getDb().prepare('SELECT id, canal, destinataire, texte, type, ref, statut, erreur, tentatives, created_at, sent_at FROM sms ORDER BY id DESC LIMIT ?').all(limit);
