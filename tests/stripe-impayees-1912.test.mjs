// 19/12/2026 : une commande Stripe n'« existe » qu'une fois payée — pas d'e-mail « Nouvelle commande » avant, annulation automatique d'un paiement jamais terminé.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { freshDb, client, adresse } from './helpers.mjs';
import { config } from '../server/config.mjs';
import { processOrder, handleStripeEvent } from '../server/api.mjs';

config.outboxDir = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-impayees-')), 'outbox');
config.publicUrl = 'https://www.magalai.ch';
const db = freshDb();
db.adjustStock('nala', 50, 'test', 'impayees');
config.paymentMode = 'stripe'; config.stripe.secretKey = 'sk_test_x'; config.stripe.webhookSecret = 'whsec_test';
const cmd = () => ({ client: { ...client }, adresse, livraison: 'standard', lignes: [{ slug: 'nala', qty: 1 }] });
const evt = (o) => ({ type: 'checkout.session.completed', data: { object: { client_reference_id: o.numero, payment_status: 'paid', currency: 'chf', amount_total: Math.round(o.total * 100) } } });
const mailsProprio = (numero) => db.listEmails(500).filter((m) => m.type === 'commande' && m.ref === numero).length;
const stock = () => db.getProduct('nala').stock;

test('Stripe : pas d’e-mail « Nouvelle commande » tant que le paiement n’est pas confirmé, puis un seul', async () => {
  const { commande } = processOrder(cmd());
  assert.equal(mailsProprio(commande.numero), 0);
  await handleStripeEvent(evt(commande));
  assert.equal(mailsProprio(commande.numero), 1);
  await handleStripeEvent(evt(commande));   // rejeu : pas de second e-mail
  assert.equal(mailsProprio(commande.numero), 1);
});

test('paiement jamais terminé : annulé après le délai, pièce remise en vente, ligne masquée', () => {
  const avant = stock();
  const { commande } = processOrder(cmd());
  assert.equal(stock(), avant);   // 21/12/2026 : la pièce ne quitte le stock qu'au paiement confirmé
  assert.equal(db.annulerImpayeesStripe(120), 0);   // trop récente : on ne touche à rien
  assert.equal(db.getOrderByNumero(commande.numero).statut, 'en_attente_paiement');
  assert.ok(db.annulerImpayeesStripe(-1) >= 1);
  const o = db.getOrderByNumero(commande.numero);
  assert.equal(o.statut, 'annulee'); assert.equal(o.abandonnee, true);
  assert.equal(stock(), avant);
});

test('paiement arrivé après l’annulation automatique : la commande redevient payée et visible', async () => {
  const avant = stock();
  const { commande } = processOrder(cmd());
  db.annulerImpayeesStripe(-1);
  assert.equal(stock(), avant);
  const r = await handleStripeEvent(evt(commande));
  assert.equal(r.payee, commande.numero);
  const o = db.getOrderByNumero(commande.numero);
  assert.equal(o.statut, 'payee'); assert.equal(o.abandonnee, false);
  assert.equal(stock(), avant - 1);
  assert.equal(mailsProprio(commande.numero), 1);
});

test('une commande annulée à la main (non abandonnée) n’est jamais rétablie par un événement Stripe', async () => {
  const { commande } = processOrder(cmd());
  await handleStripeEvent(evt(commande));
  db.setOrderStatus(db.getOrderByNumero(commande.numero).id, 'annulee');
  assert.equal((await handleStripeEvent(evt(commande))).deja, 'annulee');
});
