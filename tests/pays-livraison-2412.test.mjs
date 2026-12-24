import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, commande } from './helpers.mjs';
const db = freshDb();
const { computeShipping, PAYS_LIVRES, PAYS_SANS_NPA } = db;

test('Côte d’Ivoire et Ghana sont livrés, sans NPA obligatoire', () => {
  for (const p of ['Côte d’Ivoire', 'Ghana']) { assert.ok(PAYS_LIVRES.includes(p)); assert.ok(PAYS_SANS_NPA.includes(p)); }
});
test('livraison offerte en Suisse uniquement', () => {
  assert.equal(computeShipping('standard', 100).frais, 0);
  for (const p of ['France', 'Liechtenstein', 'Côte d’Ivoire', 'Ghana']) assert.equal(computeShipping('standard', 100, p).frais, 3.9);
});

test('commande réelle : Ghana et Côte d’Ivoire sans NPA acceptés, Belgique refusée', () => {
  const base = commande([{ slug: 'nala', qty: 1 }]);
  const vers = (pays) => ({ ...base, livraison: 'standard', adresse: { ...base.adresse, npa: '', pays } });
  for (const pays of ['Ghana', 'Côte d’Ivoire']) assert.equal(db.createOrder(vers(pays)).commande.frais, 3.9);
  assert.throws(() => db.createOrder(vers('Belgique')), (e) => !!e.fields['adresse.pays']);
  assert.throws(() => db.createOrder(vers('Suisse')), (e) => !!e.fields['adresse.npa']);
});
