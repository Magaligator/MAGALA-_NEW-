// Livraison Standard offerte dès CHF 49.90 ; écrin cadeau CHF 2.90 en option ; échanges acceptés sous 3 jours.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, commande } from './helpers.mjs';
import { SHOP } from '../server/config.mjs';
let db; beforeEach(() => { db = freshDb(); });

test('configuration : seuil 49.90, écrin cadeau 2.90, échanges sous 3 jours', () => {
  assert.equal(SHOP.livraison.find((m) => m.id === 'standard').gratuitDes, 49.9);
  assert.deepEqual(SHOP.livraison.map((m) => [m.id, m.prix]), [['standard', 3.9], ['rapide', 4.9], ['express', 15]], 'tarifs de livraison : Standard 3.90, Rapide 4.90, Express 15.00');
  assert.equal(SHOP.ecrinCadeau.prix, 2.9);
  assert.equal(SHOP.retours.jours, 3);
  assert.ok(SHOP.livraison.filter((m) => m.id !== 'standard').every((m) => m.gratuitDes == null), 'Rapide et Express restent payants');
});
test('commande sans écrin : total inchangé', () => {
  const r = db.createOrder(commande([{ slug: 'lucie', qty: 1 }]));
  assert.equal(r.commande.ecrins, 0); assert.equal(r.commande.total, 39 + 3.9);
});
test('écrin cadeau : 2.90 par écrin, plafonné au nombre de paires, jamais compté pour la livraison offerte', () => {
  const r = db.createOrder(commande([{ slug: 'lucie', qty: 1 }], { ecrins: 5 }));
  assert.equal(r.commande.ecrins, 1, 'au plus un écrin par paire');
  assert.equal(r.commande.frais, 3.9, '39 + écrin ne dépasse pas la livraison offerte : seul le sous-total compte, et 39 < 49.90');
  assert.equal(r.commande.total, Math.round((39 + 3.9 + 2.9) * 100) / 100);
  const r2 = db.createOrder(commande([{ slug: 'nala', qty: 2 }], { ecrins: 2 }));
  assert.equal(r2.commande.frais, 0); assert.equal(r2.commande.total, Math.round((196 + 5.8) * 100) / 100);
  assert.equal(db.getOrder(r2.commande.id).ecrins, 2);
});
test('écrin : valeurs négatives ou absurdes ignorées', () => {
  for (const v of [-3, 'abc', null, undefined, NaN]) assert.equal(db.createOrder(commande([{ slug: 'nala', qty: 1 }], { ecrins: v })).commande.ecrins, 0);
});
