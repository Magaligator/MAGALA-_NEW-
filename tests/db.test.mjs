import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, commande } from './helpers.mjs';
const db = freshDb();

test('une commande décrémente le stock et journalise le mouvement', () => {
  const { commande: c, epuises } = db.createOrder(commande([{ slug: 'nala', qty: 2 }]));
  assert.equal(db.getProduct('nala').stock, 3);
  assert.equal(c.total, 98 * 2);   // Standard offerte dès CHF 49.90
  assert.match(c.numero, /^MG-\d{4}-\d{4}$/);
  assert.equal(epuises.length, 0);
  assert.equal(db.listMovements()[0].delta, -2);
});

test('la dernière pièce vendue est signalée comme épuisée (→ e-mail à la boutique)', () => {
  const { epuises } = db.createOrder(commande([{ slug: 'lucie', qty: 1 }]));
  assert.deepEqual(epuises.map((p) => p.slug), ['lucie']);
  assert.equal(db.getProduct('lucie').stock, 0);
});

test('stock insuffisant : refus 409 et rien n’est modifié (transaction atomique)', () => {
  const avant = db.getProduct('nala').stock;
  assert.throws(() => db.createOrder(commande([{ slug: 'nala', qty: 1 }, { slug: 'lucie', qty: 1 }])), (e) => e.status === 409 && e.fields.manque[0].slug === 'lucie');
  assert.equal(db.getProduct('nala').stock, avant);
});

test('une pièce épuisée ne peut pas être commandée', () => {
  assert.throws(() => db.createOrder(commande([{ slug: 'alma', qty: 1 }])), (e) => e.code === 'stock');
});

test('validation : e-mail invalide, téléphone obligatoire en Express', () => {
  assert.throws(() => db.createOrder({ ...commande([{ slug: 'nala', qty: 1 }]), client: { prenom: 'A', nom: 'B', email: 'oups', tel: '' } }), (e) => !!e.fields['client.email']);
  assert.throws(() => db.createOrder(commande([{ slug: 'nala', qty: 1 }], { livraison: 'express', client: { prenom: 'A', nom: 'B', email: 'a@b.ch', tel: '' } })), (e) => !!e.fields['client.tel']);
});

test('livraison Standard offerte dès CHF 49.90, Express jamais', () => {
  assert.equal(db.computeShipping('standard', 49.9).frais, 0);
  assert.equal(db.computeShipping('standard', 49.89).frais, 3.9);
  assert.equal(db.computeShipping('standard', 130).frais, 0);
  assert.equal(db.computeShipping('express', 500).frais, 15);
});

test('annuler une commande remet les pièces en stock, une seule fois', () => {
  const { commande: c } = db.createOrder(commande([{ slug: 'nala', qty: 1 }]));
  const avant = db.getProduct('nala').stock;
  db.setOrderStatus(c.id, 'annulee'); assert.equal(db.getProduct('nala').stock, avant + 1);
  db.setOrderStatus(c.id, 'annulee'); assert.equal(db.getProduct('nala').stock, avant + 1);
});

test('stress : 12 commandes de la dernière pièce, une seule aboutit', () => {
  db.adjustStock('alma', 1, 'test');
  let ok = 0, ko = 0;
  for (let i = 0; i < 12; i++) { try { db.createOrder(commande([{ slug: 'alma', qty: 1 }])); ok++; } catch { ko++; } }
  assert.equal(ok, 1); assert.equal(ko, 11); assert.equal(db.getProduct('alma').stock, 0);
});

test('demande « me prévenir » : enregistrée une seule fois par e-mail', () => {
  assert.equal(db.addStockAlert('alma', 'Cliente@Example.com').nouveau, true);
  assert.equal(db.addStockAlert('alma', 'cliente@example.com').nouveau, false);
  assert.equal(db.pendingAlerts('alma').length, 1);
  assert.throws(() => db.addStockAlert('alma', 'pas-un-mail'));
});

test('Express : « 1223 Cologny » saisi dans la case NPA est reconnu, seul le numéro est gardé', () => {
  const base = commande([{ slug: 'nala', qty: 1 }]);
  const { commande: c } = db.createOrder({ ...base, livraison: 'express', client: { ...base.client, tel: '0791234567' }, adresse: { ...base.adresse, npa: '1223 Cologny', ville: 'Cologny', pays: 'Suisse' } });
  assert.equal(c.adresse.npa, '1223');
  assert.throws(() => db.createOrder({ ...base, livraison: 'express', client: { ...base.client, tel: '0791234567' }, adresse: { ...base.adresse, npa: '1260 Nyon', ville: 'Nyon' } }), (e) => !!e.fields['adresse.npa']);
});
