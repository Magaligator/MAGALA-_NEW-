// Paiement en ligne par Stripe Checkout (page de paiement hébergée par Stripe : carte, TWINT selon les réglages du compte).
// Aucune dépendance : appels HTTPS directs à l'API Stripe, et vérification de la signature des webhooks (HMAC-SHA256).
// Le site ne voit jamais de numéro de carte. Une commande n'est marquée « payée » QUE sur un webhook signé (ou une relecture de la session côté Stripe).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from './config.mjs';

export const transport = { fetch: (...a) => globalThis.fetch(...a) };   // remplaçable dans les tests
const API = 'https://api.stripe.com/v1';

export const enabled = () => config.paymentMode === 'stripe';
export const configured = () => !!config.stripe.secretKey;

const base = () => (config.publicUrl || `http://localhost:${config.port}`).replace(/\/$/, '');
const centimes = (chf) => Math.round(Number(chf) * 100);

/** Corps « application/x-www-form-urlencoded » imbriqué à la Stripe : a[b][0]=c */
export function form(obj, prefix = '', out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v == null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (x && typeof x === 'object' ? form(x, `${key}[${i}]`, out) : out.push([`${key}[${i}]`, x])));
    else if (typeof v === 'object') form(v, key, out);
    else out.push([key, v]);
  }
  return out;
}
const encode = (obj) => form(obj).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');

async function call(method, path, body, idem) {
  if (!configured()) throw Object.assign(new Error('Paiement en ligne non configuré'), { code: 'stripe-config' });
  const r = await transport.fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${config.stripe.secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded', ...(idem ? { 'Idempotency-Key': idem } : {}) },
    ...(body ? { body: encode(body) } : {}),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data?.error?.message || `Stripe ${r.status}`), { code: 'stripe', status: r.status });
  return data;
}

/** Crée la page de paiement pour une commande en attente. Retourne { id, url }. */
export async function createCheckout(o, { lang = 'fr' } = {}) {
  const lignes = (o.lignes.map((l) => `${l.nom} × ${l.qty}`).join(', ') + (o.remise ? ` — code ${o.codePromo} : −CHF ${Number(o.remise).toFixed(2)}` : '')).slice(0, 450);
  const retour = `${base()}/merci?n=${encodeURIComponent(o.numero)}&t=${encodeURIComponent(o.token)}`;
  const s = await call('POST', '/checkout/sessions', {
    mode: 'payment',
    client_reference_id: o.numero,
    customer_email: o.client.email,
    locale: ['fr', 'en', 'de'].includes(lang) ? lang : 'auto',
    line_items: [{ quantity: 1, price_data: { currency: 'chf', unit_amount: centimes(o.total), product_data: { name: `Commande MAGALAÏ ${o.numero}`, description: lignes || undefined } } }],
    success_url: `${retour}&retour=ok`,
    cancel_url: `${retour}&retour=annule`,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    metadata: { numero: o.numero, ...(o.codePromo ? { code_promo: o.codePromo } : {}) },
    payment_intent_data: { description: `MAGALAÏ ${o.numero}${o.codePromo ? ` (code ${o.codePromo})` : ''}`, metadata: { numero: o.numero } },
  }, `magalai-${o.numero}-${Math.floor(Date.now() / 60000)}`);
  return { id: s.id, url: s.url };
}

export const retrieveSession = (id) => call('GET', `/checkout/sessions/${encodeURIComponent(id)}`);

/** Vérifie l'en-tête « Stripe-Signature » (t=…,v1=…) : HMAC-SHA256 de « t.corps », tolérance 5 min. */
export function verifySignature(raw, header, secret = config.stripe.webhookSecret, tolerance = 300, nowS = Math.floor(Date.now() / 1000)) {
  if (!secret || !header) return false;
  const parts = String(header).split(',').map((x) => x.trim().split('='));
  const t = Number(parts.find(([k]) => k === 't')?.[1]);
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !sigs.length || Math.abs(nowS - t) > tolerance) return false;
  const att = createHmac('sha256', secret).update(`${t}.`).update(raw).digest('hex');
  return sigs.some((s) => s.length === att.length && timingSafeEqual(Buffer.from(s), Buffer.from(att)));
}
