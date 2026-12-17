// Paiement Stripe (17/12/2026) : page de paiement, webhook signé, montant contrôlé, jamais « payée » sans preuve.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { freshDb, client, adresse } from './helpers.mjs';
import { config } from '../server/config.mjs';
import { processOrder, handleStripeEvent } from '../server/api.mjs';
import * as stripe from '../server/stripe.mjs';

config.outboxDir = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-stripe-')), 'outbox');
config.publicUrl = 'https://www.magalai.ch';
const db = freshDb();
db.adjustStock('nala', 50, 'test', 'stripe');
config.paymentMode = 'stripe'; config.stripe.secretKey = 'sk_test_x'; config.stripe.webhookSecret = 'whsec_test';
const cmd = (extra = {}) => ({ client: { ...client }, adresse, livraison: 'standard', lignes: [{ slug: 'nala', qty: 1 }], ...extra });
const sign = (raw, t = Math.floor(Date.now() / 1000), secret = 'whsec_test') => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;
const evt = (o, extra = {}) => ({ type: 'checkout.session.completed', data: { object: { client_reference_id: o.numero, payment_status: 'paid', currency: 'chf', amount_total: Math.round(o.total * 100), ...extra } } });

test('mode stripe : la commande reste en attente, paiement « stripe », TWINT manuel refusé', () => {
  const { commande } = processOrder(cmd());
  assert.equal(commande.paiement, 'stripe'); assert.equal(commande.statut, 'en_attente_paiement');
  assert.throws(() => db.createOrder(cmd({ paiement: 'twint' })), (e) => !!e.fields?.paiement);
  assert.throws(() => db.createOrder(cmd({ paiement: 'demo' })), (e) => !!e.fields?.paiement);
});

test('signature : valide, mauvaise clé, corps modifié, trop ancienne, absente', () => {
  const raw = Buffer.from('{"a":1}');
  assert.equal(stripe.verifySignature(raw, sign(raw)), true);
  assert.equal(stripe.verifySignature(raw, sign(raw, undefined, 'autre')), false);
  assert.equal(stripe.verifySignature(Buffer.from('{"a":2}'), sign(raw)), false);
  assert.equal(stripe.verifySignature(raw, sign(raw, Math.floor(Date.now() / 1000) - 3600)), false);
  assert.equal(stripe.verifySignature(raw, ''), false);
});

test('webhook : paiement confirmé → commande « payée », une seule fois', async () => {
  const { commande } = processOrder(cmd());
  const r = await handleStripeEvent(evt(commande));
  assert.equal(r.payee, commande.numero);
  assert.equal(db.getOrderByNumero(commande.numero).statut, 'payee');
  assert.equal((await handleStripeEvent(evt(commande))).deja, 'payee');   // rejeu : sans effet
});

test('webhook : montant ou devise inattendus, paiement non encore reçu, événement inconnu → jamais « payée »', async () => {
  const { commande } = processOrder(cmd());
  assert.equal((await handleStripeEvent(evt(commande, { amount_total: 100 }))).refuse, 'montant');
  assert.equal((await handleStripeEvent(evt(commande, { currency: 'eur' }))).refuse, 'montant');
  assert.equal((await handleStripeEvent(evt(commande, { payment_status: 'unpaid' }))).attente, true);
  assert.equal((await handleStripeEvent({ type: 'charge.refunded', data: { object: {} } })).ignore, true);
  assert.equal((await handleStripeEvent(evt({ numero: 'MG-0000-0000', total: 1 }))).ignore, 'commande inconnue');
  assert.equal(db.getOrderByNumero(commande.numero).statut, 'en_attente_paiement');
});

test('création de la page de paiement : montant en centimes, CHF, référence, retour sur /merci', async () => {
  const { commande } = processOrder(cmd());
  let req;
  stripe.transport.fetch = async (url, init) => { req = { url, init }; return { ok: true, json: async () => ({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' }) }; };
  const s = await stripe.createCheckout(commande, { lang: 'fr' });
  assert.equal(s.url, 'https://checkout.stripe.com/c/pay/cs_test_1');
  assert.equal(req.url, 'https://api.stripe.com/v1/checkout/sessions');
  assert.equal(req.init.headers.Authorization, 'Bearer sk_test_x');
  const p = new URLSearchParams(req.init.body);
  assert.equal(p.get('mode'), 'payment'); assert.equal(p.get('client_reference_id'), commande.numero);
  assert.equal(p.get('line_items[0][price_data][currency]'), 'chf');
  assert.equal(p.get('line_items[0][price_data][unit_amount]'), String(Math.round(commande.total * 100)));
  assert.match(p.get('success_url'), new RegExp(`^https://www\\.magalai\\.ch/merci\\?n=${commande.numero}&t=.+&retour=ok$`));
  assert.ok(!req.init.body.includes('sk_test'), 'la clé ne part que dans l’en-tête');
});

test('hors mode stripe, rien ne change : TWINT manuel', () => {
  config.paymentMode = 'twint-manuel';
  assert.equal(db.createOrder(cmd()).commande.paiement, 'twint');
  assert.equal(stripe.enabled(), false);
  config.paymentMode = 'stripe';
});

test('reçu client : rien à la création (Stripe), un seul envoi une fois le paiement confirmé', async () => {
  const nb = () => db.getDb().prepare("SELECT COUNT(*) AS n FROM emails WHERE type = 'commande-cliente'").get().n;
  const avant = nb();
  const { commande } = processOrder(cmd());
  assert.equal(nb(), avant, 'pas de reçu avant paiement');
  await handleStripeEvent(evt(commande));
  assert.equal(nb(), avant + 1, 'reçu envoyé au paiement');
  await handleStripeEvent(evt(commande));
  assert.equal(nb(), avant + 1, 'rejeu du webhook : pas de second reçu');
});
