// 15/12/2026 : « Remplacer une pièce » dans une commande de la vente privée (ex. Aliah → Hermesa à CHF 69) :
// stock lié (rend l'ancienne pièce, retire la nouvelle), total + paiement + facture recalculés, prix de la boutique intact.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb } from './helpers.mjs';
import * as D from '../server/event/domain.mjs';
import * as A from '../server/event/auth.mjs';
import * as N from '../server/event/notify.mjs';

const T0 = Date.parse('2026-12-18T20:30:00+01:00'); D.setClock(() => T0);
const db = freshDb();                                    // nala : 5 (CHF 98), lucie : 1 (CHF 39), alma : 0
const admin = (() => { const id = A.createStaff({ username: 'adm', displayName: 'Magali', roles: ['administration', 'caisse'], password: 'motdepasse-test' }); return db.getDb().prepare('SELECT * FROM staff_users WHERE id = ?').get(id); })();
const ref = (slug) => db.getProduct(slug).ref; const stock = (slug) => db.getProduct(slug).stock;
let k = 0; const key = () => `r1512-idem-key-${String(++k).padStart(8, '0')}`;
const res = (id) => db.getDb().prepare('SELECT * FROM reservations WHERE id = ?').get(id);
const lignes = (id) => db.getDb().prepare('SELECT id, sku, name, unit_cents, qty FROM reservation_items WHERE reservation_id = ? ORDER BY id').all(id);
const payAmount = (id) => db.getDb().prepare("SELECT amount_cents FROM payments WHERE reservation_id = ? AND status = 'paid'").get(id).amount_cents;
const reserve = (slug, qty = 1) => D.createReservation({ firstName: 'Cliente', timing: 'later', method: 'card', items: [{ sku: ref(slug), qty }], idemKey: key() }).reservationId;
const pay = (id) => { D.startCashin(id, admin); D.confirmPayment({ id, method: 'cash', amountCents: res(id).total_cents, idemKey: key() }, admin); };
const ouvrirReel = () => { const ev = D.createEvent({ name: 'Vente privée', slug: `vp-1512-${++k}`, startsAt: T0 - 3600000, endsAt: T0 + 5 * 3600000, mode: 'live' }, admin); D.openEvent(ev, admin); return ev; };

test('commande payée, stock lié : Aliah → Hermesa à 69 — stock, total, paiement, facture, prix de la boutique', () => {
  const ev = ouvrirReel();
  const id = reserve('nala'); pay(id);
  assert.deepEqual([stock('nala'), res(id).total_cents], [4, 9800]);
  N.issueInvoice(id); const avant = db.getDb().prepare('SELECT pdf FROM invoices WHERE reservation_id = ?').get(id).pdf;
  const out = D.replaceItem(id, { itemId: lignes(id)[0].id, sku: ref('lucie'), prix: '69', reason: 'préfère Lucie' }, admin);
  assert.deepEqual([out.totalFrom, out.totalTo], [9800, 6900]);
  assert.deepEqual([stock('nala'), stock('lucie')], [5, 0], 'ancienne pièce rendue, nouvelle retirée');
  assert.deepEqual([lignes(id)[0].sku, lignes(id)[0].unit_cents, lignes(id)[0].qty], [ref('lucie'), 6900, 1]);
  assert.deepEqual([res(id).total_cents, payAmount(id)], [6900, 6900]);
  assert.equal(db.getProduct('lucie').prix, 39, 'le prix de la boutique ne change pas');
  assert.equal(N.refreshInvoice(id), true); const apres = db.getDb().prepare('SELECT pdf FROM invoices WHERE reservation_id = ?').get(id).pdf;
  assert.notDeepEqual(Buffer.from(apres), Buffer.from(avant), 'facture régénérée');
  assert.equal(db.getDb().prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'order.replace_item'").get().n, 1);
  assert.ok(D.availabilityMap(db.getDb(), ev).get(ref('lucie')));
  // stock insuffisant pour la nouvelle pièce : refusé, rien ne change
  assert.throws(() => D.replaceItem(id, { itemId: lignes(id)[0].id, sku: ref('alma'), prix: '30' }, admin), (e) => e.code === 'stock_short');
  assert.deepEqual([stock('nala'), stock('lucie'), res(id).total_cents], [5, 0, 6900]);
  // même pièce, même prix : rien à changer ; même pièce, autre prix : accepté
  assert.throws(() => D.replaceItem(id, { itemId: lignes(id)[0].id, sku: ref('lucie'), prix: '69' }, admin), (e) => e.code === 'no_change');
  D.replaceItem(id, { itemId: lignes(id)[0].id, sku: ref('lucie'), prix: '65,50' }, admin);
  assert.deepEqual([res(id).total_cents, payAmount(id), stock('lucie')], [6550, 6550, 0]);
  D.closeEvent(ev, admin, { force: true });
});

test('remplacement partiel (2 sur 3), commande non payée, état interdit', () => {
  db.getDb().prepare('UPDATE produits SET stock = 5 WHERE ref IN (?, ?)').run(ref('nala'), ref('lucie'));
  const ev = ouvrirReel();
  const id = reserve('nala', 3); pay(id); assert.equal(stock('nala'), 2);
  D.replaceItem(id, { itemId: lignes(id)[0].id, sku: ref('lucie'), prix: '70', qty: 2 }, admin);
  assert.deepEqual(lignes(id).map((l) => [l.sku, l.qty, l.unit_cents]), [[ref('nala'), 1, 9800], [ref('lucie'), 2, 7000]]);
  assert.deepEqual([stock('nala'), stock('lucie'), res(id).total_cents, payAmount(id)], [4, 3, 9800 + 14000, 9800 + 14000]);
  assert.throws(() => D.replaceItem(id, { itemId: lignes(id)[0].id, sku: ref('lucie'), prix: '50', qty: 5 }, admin), (e) => e.code === 'invalid');
  // non payée : pas de mouvement de stock, la disponibilité est contrôlée
  const id2 = reserve('nala'); assert.equal(stock('nala'), 4);
  D.replaceItem(id2, { itemId: lignes(id2)[0].id, sku: ref('lucie'), prix: '39' }, admin);
  assert.deepEqual([stock('nala'), stock('lucie'), res(id2).total_cents], [4, 3, 3900]);
  assert.throws(() => D.replaceItem(id2, { itemId: lignes(id2)[0].id, sku: ref('alma'), prix: '32' }, admin), (e) => e.code === 'stock_short');
  // remboursée / annulée : interdit
  const id3 = reserve('nala'); D.cancelReservation(id3, 'test', admin);
  assert.throws(() => D.replaceItem(id3, { itemId: lignes(id3)[0].id, sku: ref('lucie'), prix: '39' }, admin), (e) => e.code === 'not_editable');
  D.closeEvent(ev, admin, { force: true });
});

test('lot séparé : le lot de l’événement suit, le stock réel reste intact', () => {
  db.getDb().prepare('UPDATE produits SET stock = 5 WHERE ref IN (?, ?)').run(ref('nala'), ref('lucie'));
  const ev = D.createEvent({ name: 'Répétition séparée', slug: 'rep-sep-1512', startsAt: T0, endsAt: T0 + 3 * 3600000, mode: 'rehearsal' }, admin); D.openEvent(ev, admin);
  const id = reserve('nala'); pay(id);
  const inv = (s) => db.getDb().prepare('SELECT allocated, sold FROM event_inventory WHERE event_id = ? AND sku = ?').get(ev, ref(s));
  assert.equal(inv('nala').sold, 1);
  D.replaceItem(id, { itemId: lignes(id)[0].id, sku: ref('lucie'), prix: '69' }, admin);
  assert.deepEqual([inv('nala').sold, inv('lucie').sold, stock('nala'), stock('lucie')], [0, 1, 5, 5]);
  D.closeEvent(ev, admin, { force: true });
});

test('écran : bouton « Remplacer une pièce » et formulaire', () => {
  const js = readFileSync(new URL('../public/assets/js/event/admin.js', import.meta.url), 'utf8');
  for (const t of ['Remplacer une pièce', 'admin/replace-item', 'rp-sku', 'rp-prix', 'peutRemplacer']) assert.ok(js.includes(t), t);
  assert.ok(readFileSync(new URL('../server/event/api.mjs', import.meta.url), 'utf8').includes("'POST admin/replace-item'"));
});
