// Cloud API : modèles utilitaires et notifications de livraison signées par Meta.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { notificationConfig } from '../notification-config.mjs';
import { getDb } from '../db.mjs';
import { announce, nowMs } from './domain.mjs';

export const templates = {
  created: 'magalai_reservation',
  ready: 'magalai_commande_prete',
  unpack: 'magalai_rappel_retrait',
  extended: 'magalai_prolongation',
  expired: 'magalai_reservation_expiree',
  invoice: 'magalai_facture',
};

export async function sendTemplate(to, kind, values) {
  const { token, phoneId, version } = notificationConfig.whatsappCloud;
  if (!token || !/^\d+$/.test(phoneId) || !/^v\d+\.\d+$/.test(version)) {
    throw new Error('WhatsApp Cloud : configuration incomplète');
  }
  if (!/^[1-9]\d{7,14}$/.test(to)) throw new Error('WhatsApp Cloud : numéro invalide');
  let response;
  try {
    response = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp', to, type: 'template',
        template: {
          name: templates[kind], language: { code: 'fr' },
          components: [{ type: 'body', parameters: values.map((value) => ({ type: 'text', text: String(value) })) }],
        },
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new Error('WhatsApp Cloud : résultat incertain, vérifier la conversation avant un envoi manuel');
  }
  if (!response.ok) throw new Error(`WhatsApp Cloud : échec HTTP ${response.status}, vérifier avant un envoi manuel`);
  const data = await response.json().catch(() => null);
  const id = data?.messages?.[0]?.id;
  if (!id) throw new Error('WhatsApp Cloud : résultat incertain, vérifier la conversation avant un envoi manuel');
  return id;
}

export function verifySignature(raw, header) {
  const { appSecret } = notificationConfig.whatsappCloud;
  if (!appSecret || typeof header !== 'string' || !/^sha256=[a-f\d]{64}$/i.test(header)) return false;
  const expected = createHmac('sha256', appSecret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(header.slice(7), 'hex'));
}

export function recordDelivery(data) {
  if (data?.object !== 'whatsapp_business_account') return;
  const db = getDb();
  for (const entry of data.entry || []) {
    for (const change of entry.changes || []) {
      if (change.field !== 'messages' || change.value?.metadata?.phone_number_id !== notificationConfig.whatsappCloud.phoneId) continue;
      for (const status of change.value.statuses || []) {
        const n = db.prepare('SELECT id, reservation_id FROM notifications WHERE provider_id = ?').get(String(status.id || ''));
        if (!n) continue;
        const t = nowMs();
        let changed;
        if (status.status === 'delivered' || status.status === 'read') {
          changed = db.prepare("UPDATE notifications SET status = 'sent', delivered_at = ?, error = NULL, updated_at = ? WHERE id = ? AND delivered_at IS NULL").run(t, t, n.id);
        } else if (status.status === 'failed') {
          changed = db.prepare("UPDATE notifications SET status = 'failed', error = ?, updated_at = ? WHERE id = ? AND delivered_at IS NULL AND actor_name = 'WhatsApp Cloud' AND status <> 'failed'")
            .run('WhatsApp Cloud : livraison en échec, utiliser le relais manuel', t, n.id);
        }
        if (changed?.changes) announce(status.status === 'failed' ? 'notification_failed' : 'notification', n.reservation_id);
      }
    }
  }
}
