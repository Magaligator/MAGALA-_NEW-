// 16/12/2026 : onglet Stock — « Vendues » détaillées par couleur pour les pièces proposées en plusieurs couleurs ;
// le total « Vendues » (donc le stock de la boutique en ligne) suit la somme des couleurs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb } from './helpers.mjs';
import * as D from '../server/event/domain.mjs';
import * as A from '../server/event/auth.mjs';

const T0 = Date.parse('2026-12-18T20:30:00+01:00'); D.setClock(() => T0);
const db = freshDb();                                    // nala : 5, lucie : 1
const admin = (() => { const id = A.createStaff({ username: 'adm', displayName: 'Magali', roles: ['administration', 'caisse'], password: 'motdepasse-test' }); return db.getDb().prepare('SELECT * FROM staff_users WHERE id = ?').get(id); })();
const ref = (slug) => db.getProduct(slug).ref; const stock = (slug) => db.getProduct(slug).stock;
const imgs = (...labels) => JSON.stringify(labels.map((l, i) => ({ id: `vue-${i}`, src: `assets/img/ivoire/x/${i}.webp`, label: l })));
db.getDb().prepare('UPDATE produits SET images = ? WHERE ref = ?').run(imgs('Bleu', 'Blanc', 'Noir'), ref('nala'));
const ligne = (slug) => D.overview().stock.find((s) => s.sku === ref(slug));

test('vendues par couleur : le total et le stock de la boutique suivent', () => {
  const ev = D.createEvent({ name: 'Soirée', slug: 'couleurs-1612', startsAt: T0, endsAt: T0 + 3 * 3600000, mode: 'live', stockMode: 'shared' }, admin); D.openEvent(ev, admin);
  let l = ligne('nala');
  assert.equal(l.couleurs.length, 3); assert.equal(l.sold, 0); assert.equal(stock('nala'), 5);
  D.setVenduesCouleurs(ev, ref('nala'), { Bleu: 2, Blanc: 1 }, admin);
  l = ligne('nala'); assert.equal(l.sold, 3, '2 bleues + 1 blanche'); assert.equal(stock('nala'), 2, '5 − 3'); assert.equal(l.couleurs.find((c) => c.nom === 'Bleu').vendues, 2); assert.equal(l.couleurs.find((c) => c.nom === 'Noir').vendues, 0);
  // correction : une bleue de moins → une pièce de plus en stock
  D.setVenduesCouleurs(ev, ref('nala'), { Bleu: 1 }, admin);
  l = ligne('nala'); assert.equal(l.sold, 2); assert.equal(stock('nala'), 3); assert.equal(l.couleurs.find((c) => c.nom === 'Blanc').vendues, 1, 'les couleurs non envoyées gardent leur valeur');
  // refus : quantité invalide, pièce à une seule couleur
  assert.throws(() => D.setVenduesCouleurs(ev, ref('nala'), { Bleu: -1 }, admin), (e) => e.code === 'invalid');
  assert.throws(() => D.setVenduesCouleurs(ev, ref('lucie'), { Bleu: 1 }, admin), (e) => e.code === 'no_colours');
  assert.equal(ligne('lucie').couleurs, undefined, 'une pièce à une seule couleur n’a pas de détail');
  // la saisie manuelle du total « Vendues » reste possible : les couleurs ne dépassent jamais le total affiché
  D.setStockSoiree(ev, ref('nala'), { vendues: 0 }, admin);
  l = ligne('nala'); assert.equal(l.sold, 0); assert.equal(stock('nala'), 5);
  D.closeEvent(ev, admin, { force: true });
});

test('écran et route : bouton « Vendues par couleur » + enregistrement', () => {
  const js = readFileSync(new URL('../public/assets/js/event/admin.js', import.meta.url), 'utf8');
  for (const t of ['data-act="couleurs-toggle"', 'data-act="couleurs-save"', "'admin/stock-couleurs'", 'Vendues par couleur']) assert.ok(js.includes(t), t);
  assert.ok(readFileSync(new URL('../server/event/api.mjs', import.meta.url), 'utf8').includes("'POST admin/stock-couleurs'"));
});
