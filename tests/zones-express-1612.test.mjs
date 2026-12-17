// 16/12/2026 — Express à CHF 15 : seulement les codes postaux de Genève desservis ; hors zone, devis de livraison (ou autre mode).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb, commande, adresse } from './helpers.mjs';
const db = freshDb();
db.adjustStock('nala', 50, 'test');
const ok = ['1201', '1202', '1203', '1204', '1205', '1206', '1207', '1208', '1212', '1223', '1227'];

test('Express accepté pour chaque NPA desservi', () => {
  for (const npa of ok) {
    const r = db.createOrder(commande([{ slug: 'nala', qty: 1 }], { livraison: 'express', adresse: { ...adresse, npa } }));
    assert.equal(r.commande.frais, 15, npa);
  }
});
test('Express refusé hors zone (NPA, espaces ignorés), message avec le devis ; Rapide et Standard restent possibles', () => {
  for (const npa of ['1209', '1260', '1000', '1213', '1228']) {
    assert.throws(() => db.createOrder(commande([{ slug: 'nala', qty: 1 }], { livraison: 'express', adresse: { ...adresse, npa } })), (e) => /devis de livraison/.test(e.fields['adresse.npa']), npa);
  }
  assert.equal(db.createOrder(commande([{ slug: 'nala', qty: 1 }], { livraison: 'standard', adresse: { ...adresse, npa: '1260' } })).commande.livraison, 'standard');
  assert.equal(db.createOrder(commande([{ slug: 'nala', qty: 1 }], { livraison: 'rapide', adresse: { ...adresse, npa: '1260' } })).commande.livraison, 'rapide');
  assert.equal(db.createOrder(commande([{ slug: 'nala', qty: 1 }], { livraison: 'express', adresse: { ...adresse, npa: '1 2 0 3' } })).commande.livraison, 'express');
});
test('refus hors zone : rien n’est modifié (stock intact)', () => {
  const avant = db.getProduct('nala').stock;
  assert.throws(() => db.createOrder(commande([{ slug: 'nala', qty: 1 }], { livraison: 'express', adresse: { ...adresse, npa: '1290' } })));
  assert.equal(db.getProduct('nala').stock, avant);
});
test('la page Livraison indique seulement « hors zone : sur devis » ; les zones restent dans la page de commande', () => {
  const l = readFileSync(new URL('../public/livraison.html', import.meta.url), 'utf8');
  assert.doesNotMatch(l, /1201, 1202/); assert.match(l, /Hors zone/); assert.match(l, /devis de livraison/); assert.match(l, /info@magalai\.ch/);
  const c = readFileSync(new URL('../public/assets/js/pages/commande.js', import.meta.url), 'utf8');
  assert.match(c, /verifZone/); assert.match(c, /devis de livraison/);
});
