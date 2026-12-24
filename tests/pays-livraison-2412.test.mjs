import test from 'node:test';
import assert from 'node:assert/strict';
import { computeShipping, PAYS_LIVRES, PAYS_SANS_NPA } from '../server/db.mjs';

test('Côte d’Ivoire et Ghana sont livrés, sans NPA obligatoire', () => {
  for (const p of ['Côte d’Ivoire', 'Ghana']) { assert.ok(PAYS_LIVRES.includes(p)); assert.ok(PAYS_SANS_NPA.includes(p)); }
});
test('livraison offerte en Suisse uniquement', () => {
  assert.equal(computeShipping('standard', 100).frais, 0);
  for (const p of ['France', 'Liechtenstein', 'Côte d’Ivoire', 'Ghana']) assert.equal(computeShipping('standard', 100, p).frais, 3.9);
});
