// 15/12/2026 : « Remplacer » une pièce dans une commande de la boutique (/admin → Commandes) — ex. Aliah → Hermesa à CHF 69 :
// stock (ancienne rendue, nouvelle retirée), sous-total et total recalculés, livraison inchangée, prix de la boutique intact.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb, commande } from './helpers.mjs';

const db = freshDb();                                         // nala : 5 (CHF 98), lucie : 1 (CHF 39), alma : 0
const stock = (s) => db.getProduct(s).stock;
const lignes = (id) => db.getOrder(id).lignes;

test('remplacer une pièce : stock, total, livraison et prix de la boutique', () => {
  const { commande: c } = db.createOrder(commande([{ slug: 'nala', qty: 1 }, { slug: 'lucie', qty: 1 }]));   // 98 + 39, stock nala 4, lucie 0
  assert.deepEqual([stock('nala'), stock('lucie')], [4, 0]);
  const frais = c.frais; const nala = lignes(c.id).find((l) => l.slug === 'nala');
  db.adjustStock('alma', 3, 'test');                                                                            // alma : 3 en stock, CHF 32
  const r = db.replaceOrderLine(c.id, { ligneId: nala.id, slug: 'alma', prix: '25,50' });
  assert.deepEqual([r.totalFrom, r.totalTo], [c.total, Math.round((25.5 + 39 + frais) * 100) / 100]);
  assert.deepEqual([stock('nala'), stock('alma')], [5, 2], 'ancienne pièce rendue, nouvelle retirée');
  const o = db.getOrder(c.id); assert.equal(o.sousTotal, 64.5); assert.equal(o.frais, frais, 'frais de livraison inchangés');
  assert.deepEqual(o.lignes.map((l) => [l.slug, l.prix, l.qty]).sort(), [['alma', 25.5, 1], ['lucie', 39, 1]]);
  assert.equal(db.getProduct('alma').prix, 32, 'le prix de la boutique ne change pas');
  assert.ok(db.getDb().prepare("SELECT 1 FROM mouvements_stock WHERE raison = 'remplacement dans une commande' AND ref = ?").get(o.numero));
  // stock insuffisant, même pièce même prix, quantité hors limites : refusés
  const ligneAlma = o.lignes.find((l) => l.slug === 'alma');
  assert.throws(() => db.replaceOrderLine(c.id, { ligneId: ligneAlma.id, slug: 'lucie', prix: '39' }), (e) => e.code === 'stock');
  assert.throws(() => db.replaceOrderLine(c.id, { ligneId: ligneAlma.id, slug: 'alma', prix: '25.5' }), (e) => e.code === 'inchange');
  assert.throws(() => db.replaceOrderLine(c.id, { ligneId: ligneAlma.id, slug: 'nala', qty: 3 }), (e) => e.code === 'qty');
  assert.deepEqual([stock('nala'), stock('alma'), stock('lucie')], [5, 2, 0], 'rien n’a bougé après les refus');
  // même pièce, autre prix : accepté sans toucher au stock
  db.replaceOrderLine(c.id, { ligneId: ligneAlma.id, slug: 'alma', prix: '30' }); assert.equal(stock('alma'), 2); assert.equal(db.getOrder(c.id).sousTotal, 69);
});

test('remplacement partiel (1 sur 2), commande annulée refusée', () => {
  const { commande: c } = db.createOrder(commande([{ slug: 'nala', qty: 2 }]));        // nala 5 → 3
  const l = lignes(c.id)[0]; const avant = stock('nala'); db.adjustStock('alma', 5, 'test'); const a0 = stock('alma');
  db.replaceOrderLine(c.id, { ligneId: l.id, slug: 'alma', prix: '20', qty: 1 });
  assert.deepEqual(lignes(c.id).map((x) => [x.slug, x.qty, x.prix]), [['nala', 1, 98], ['alma', 1, 20]]);
  assert.deepEqual([stock('nala'), stock('alma')], [avant + 1, a0 - 1]);
  db.setOrderStatus(c.id, 'annulee');
  assert.throws(() => db.replaceOrderLine(c.id, { ligneId: lignes(c.id)[0].id, slug: 'alma', prix: '20' }), (e) => e.code === 'annulee');
});

test('écran /admin : bouton « Remplacer » dans le détail d’une commande + route', () => {
  const js = readFileSync(new URL('../public/assets/js/admin.js', import.meta.url), 'utf8');
  for (const t of ['data-remplacer', "api('commande-ligne'", 'rp-slug', 'rp-prix', 'Remplacer']) assert.ok(js.includes(t), t);
  assert.ok(readFileSync(new URL('../server/api.mjs', import.meta.url), 'utf8').includes("'POST /api/admin/commande-ligne'"));
});
