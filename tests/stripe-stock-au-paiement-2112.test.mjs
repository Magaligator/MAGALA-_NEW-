// 21/12/2026 : avec Stripe, la pièce ne quitte le stock qu'au PAIEMENT confirmé (pas à la validation du panier) ; le premier qui paie l'a ;
// l'e-mail « Plus en stock » part à ce moment-là, et jamais pour un panier abandonné.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { freshDb, client, adresse } from './helpers.mjs';
import { config } from '../server/config.mjs';
import { processOrder, handleStripeEvent } from '../server/api.mjs';

config.outboxDir = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-stock-paiement-')), 'outbox');
config.publicUrl = 'https://www.magalai.ch';
const db = freshDb();
config.paymentMode = 'stripe'; config.stripe.secretKey = 'sk_test_x'; config.stripe.webhookSecret = 'whsec_test';
const cmd = (slug, qty = 1) => ({ client: { ...client }, adresse, livraison: 'standard', lignes: [{ slug, qty }] });
const evt = (o) => ({ type: 'checkout.session.completed', data: { object: { client_reference_id: o.numero, payment_status: 'paid', currency: 'chf', amount_total: Math.round(o.total * 100) } } });
const mails = (type, ref) => db.listEmails(500).filter((m) => m.type === type && (ref == null || m.ref === ref)).length;
const stock = (slug) => db.getProduct(slug).stock;
const mouvements = (numero) => db.listMovements(500).filter((m) => m.ref === numero);

test('valider le panier ne touche pas au stock ; le paiement confirmé retire la pièce', async () => {
  db.upsertProduct({ ...db.getProduct('nala'), stock: 5 });
  const { commande } = processOrder(cmd('nala'));
  assert.equal(stock('nala'), 5); assert.equal(mouvements(commande.numero).length, 0);
  await handleStripeEvent(evt(commande));
  assert.equal(stock('nala'), 4);
  assert.deepEqual(mouvements(commande.numero).map((m) => [m.delta, m.raison]), [[-1, 'paiement']]);
  await handleStripeEvent(evt(commande));   // rejeu du webhook : rien ne bouge
  assert.equal(stock('nala'), 4);
});

test('dernière pièce : panier validé mais non payé = pas d’e-mail « Plus en stock », stock inchangé, puis annulation sans remise en stock en trop', () => {
  db.upsertProduct({ ...db.getProduct('lucie'), stock: 1 });
  const avant = mails('stock-epuise', 'lucie');
  const { commande, epuises } = processOrder(cmd('lucie'));
  assert.deepEqual(epuises, []);
  assert.equal(stock('lucie'), 1); assert.equal(mails('stock-epuise', 'lucie'), avant);
  assert.ok(db.annulerImpayeesStripe(-1) >= 1);
  assert.equal(db.getOrderByNumero(commande.numero).statut, 'annulee');
  assert.equal(stock('lucie'), 1);   // la pièce n'était jamais sortie : elle n'est pas « remise » une seconde fois
  assert.equal(mails('stock-epuise', 'lucie'), avant);
});

test('dernière pièce : le premier qui paie l’a, l’e-mail « Plus en stock » part à son paiement ; la seconde ne peut plus payer', async () => {
  db.upsertProduct({ ...db.getProduct('lucie'), stock: 1 });
  const avant = mails('stock-epuise', 'lucie');
  const a = processOrder(cmd('lucie')).commande, b = processOrder(cmd('lucie')).commande;   // deux clientes valident leur panier
  assert.equal(stock('lucie'), 1); assert.equal(mails('stock-epuise', 'lucie'), avant);
  await handleStripeEvent(evt(b));   // b paie la première
  assert.equal(stock('lucie'), 0);
  assert.equal(mails('stock-epuise', 'lucie'), avant + 1);
  assert.equal(db.piecesIndisponibles(db.getOrderByNumero(a.numero)).length, 1);   // a n'a plus de page de paiement : pièce indisponible
  assert.throws(() => processOrder(cmd('lucie')), (e) => e.code === 'stock');       // et plus aucune validation de panier possible
});

test('paiement arrivé alors que la pièce est déjà partie : jamais de stock négatif, la boutique est prévenue, pas de reçu à la cliente', async () => {
  db.upsertProduct({ ...db.getProduct('lucie'), stock: 1 });
  const a = processOrder(cmd('lucie')).commande, b = processOrder(cmd('lucie')).commande;
  await handleStripeEvent(evt(b));
  const recusAvant = mails('commande-cliente', a.numero);
  const r = await handleStripeEvent(evt(a));   // a avait ouvert sa page de paiement avant : elle paie quand même
  assert.equal(r.payee, a.numero); assert.equal(r.manque.length, 1);
  assert.equal(stock('lucie'), 0);
  assert.equal(mails('paiement-sans-stock', a.numero), 1);
  assert.equal(mails('commande-cliente', a.numero), recusAvant); assert.equal(recusAvant, 0);
});

test('paiement arrivé après l’annulation automatique : la pièce sort du stock à ce moment-là', async () => {
  db.upsertProduct({ ...db.getProduct('nala'), stock: 5 });
  const { commande } = processOrder(cmd('nala'));
  db.annulerImpayeesStripe(-1);
  assert.equal(stock('nala'), 5);
  await handleStripeEvent(evt(commande));
  assert.equal(stock('nala'), 4); assert.equal(db.getOrderByNumero(commande.numero).statut, 'payee');
});

test('commande payée puis annulée dans l’admin : la pièce revient une seule fois', async () => {
  db.upsertProduct({ ...db.getProduct('nala'), stock: 5 });
  const { commande } = processOrder(cmd('nala'));
  await handleStripeEvent(evt(commande));
  const id = db.getOrderByNumero(commande.numero).id;
  db.setOrderStatus(id, 'annulee'); assert.equal(stock('nala'), 5);
  db.setOrderStatus(id, 'annulee'); assert.equal(stock('nala'), 5);
});

test('hors Stripe (démonstration) : la pièce part toujours à la validation, comme avant', () => {
  config.paymentMode = 'demo';
  try {
    db.upsertProduct({ ...db.getProduct('nala'), stock: 5 });
    processOrder({ client, adresse, livraison: 'standard', paiement: 'demo', lignes: [{ slug: 'nala', qty: 2 }] });
    assert.equal(stock('nala'), 3);
  } finally { config.paymentMode = 'stripe'; }
});
