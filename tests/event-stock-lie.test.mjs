// Stock LIÉ entre la boutique en ligne et la vente privée : une seule source de vérité (produits.stock), en direct, dans les deux sens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, commande } from './helpers.mjs';
import * as D from '../server/event/domain.mjs';
import * as A from '../server/event/auth.mjs';

const MIN = 60000; const T0 = Date.parse('2026-12-11T20:30:00+01:00'); let now = T0; D.setClock(() => now);
const db = freshDb();                                   // nala : 5, lucie : 1, alma : 0
const mk = (u, roles) => { const id = A.createStaff({ username: u, displayName: u, roles, password: 'motdepasse-test' }); return db.getDb().prepare('SELECT * FROM staff_users WHERE id = ?').get(id); };
const admin = mk('adm', ['administration']); const caisse = mk('cai', ['caisse']); const prep = mk('pre', ['preparation']);
const ref = (slug) => db.getProduct(slug).ref; const stock = (slug) => db.getProduct(slug).stock;
const pub = (slug) => db.getProductPublic(slug).stock;
let k = 0; const key = () => `lie-idem-key-${String(++k).padStart(8, '0')}`;
const evId = D.createEvent({ name: 'Vente privée', slug: 'vp-test', venue: 'Salle Faguillon', startsAt: T0 - 3600000, endsAt: T0 + 5 * 3600000, mode: 'live' }, admin);
const reserve = (prenom, slug, qty = 1) => D.createReservation({ firstName: prenom, timing: 'later', method: 'card', items: [{ sku: ref(slug), qty }], idemKey: key() });
const res = (id) => db.getDb().prepare('SELECT * FROM reservations WHERE id = ?').get(id);
const pay = (id, method = 'cash') => { D.startCashin(id, caisse); return D.confirmPayment({ id, method, amountCents: res(id).total_cents, idemKey: key() }, caisse); };

test('un événement réel est en stock lié par défaut ; une répétition est en lot séparé par défaut, ou en stock lié si on le demande (15/12)', () => {
  assert.equal(db.getDb().prepare('SELECT stock_mode FROM events WHERE id = ?').get(evId).stock_mode, 'shared');
  const rep = D.createEvent({ name: 'Répétition', slug: 'rep-test', startsAt: T0, endsAt: T0 + MIN, mode: 'rehearsal', stockMode: 'shared' }, admin);
  assert.equal(db.getDb().prepare('SELECT stock_mode FROM events WHERE id = ?').get(rep).stock_mode, 'shared');   // 15/12/2026 : une répétition peut partager le stock de la boutique (choix de la gérante)
  const repSep = D.createEvent({ name: 'Répétition séparée', slug: 'rep-sep', startsAt: T0, endsAt: T0 + MIN, mode: 'rehearsal' }, admin);   // sans choix explicite : lot séparé
  assert.equal(db.getDb().prepare('SELECT stock_mode FROM events WHERE id = ?').get(repSep).stock_mode, 'isolated');
  const sep = D.createEvent({ name: 'Séparé', slug: 'sep-test', startsAt: T0, endsAt: T0 + MIN, mode: 'live', stockMode: 'isolated' }, admin);   // choix explicite d'un lot séparé
  assert.equal(db.getDb().prepare('SELECT stock_mode FROM events WHERE id = ?').get(sep).stock_mode, 'isolated');
  D.updateEvent(sep, { stockMode: 'shared' }, admin); assert.equal(db.getDb().prepare('SELECT stock_mode FROM events WHERE id = ?').get(sep).stock_mode, 'shared');   // modifiable avant l'ouverture
});

test('ouverture : aucun mouvement de stock, aucune allocation — la boutique et l’événement voient le même stock', () => {
  const avant = { nala: stock('nala'), lucie: stock('lucie') };
  D.openEvent(evId, admin);
  assert.equal(stock('nala'), avant.nala); assert.equal(stock('lucie'), avant.lucie);
  assert.equal(db.getDb().prepare('SELECT COUNT(*) AS n FROM event_inventory WHERE event_id = ?').get(evId).n, 0);
  const av = D.availabilityMap(db.getDb(), evId); assert.equal(av.get(ref('nala')).available, 5); assert.equal(av.get(ref('lucie')).available, 1);
  assert.throws(() => D.setAllocation(evId, ref('nala'), 3, admin), (e) => e.code === 'shared_stock');   // pas d'allocation à gérer
});

test('une réservation RETIENT la pièce des deux côtés : la boutique ne peut plus la vendre, l’affichage du site le reflète', () => {
  assert.equal(pub('lucie'), 1);
  const r = reserve('Anna', 'lucie');
  assert.equal(stock('lucie'), 1);                      // stock réel inchangé tant que rien n'est payé
  assert.equal(pub('lucie'), 0);                        // …mais le site l'affiche épuisée : elle est retenue
  assert.throws(() => db.createOrder(commande([{ slug: 'lucie', qty: 1 }])), (e) => e.status === 409 && e.fields.manque[0].disponible === 0);
  assert.equal(db.listProductsPublic().find((p) => p.slug === 'lucie').stock, 0);
  D.cancelReservation(r.reservationId, 'test', admin);  // libération : la boutique peut de nouveau la vendre
  assert.equal(pub('lucie'), 1);
});

test('une commande EN LIGNE baisse la disponibilité de l’événement immédiatement ; la dernière pièce ne peut être vendue qu’une fois', () => {
  const c = db.createOrder(commande([{ slug: 'lucie', qty: 1 }])); assert.equal(c.commande.statut, 'payee');
  assert.equal(stock('lucie'), 0);
  assert.equal(D.availabilityMap(db.getDb(), evId).get(ref('lucie')).available, 0);
  assert.throws(() => reserve('Bea', 'lucie'), (e) => e.code === 'unavailable');   // l'événement ne peut plus la réserver
  db.setOrderStatus(c.commande.id, 'annulee'); assert.equal(stock('lucie'), 1);       // annulation de la commande : la pièce revient pour tout le monde
  assert.equal(D.availabilityMap(db.getDb(), evId).get(ref('lucie')).available, 1);
});

test('un paiement à l’événement baisse LE stock de la boutique (une seule fois), journalisé ; le site le voit', () => {
  const avant = stock('nala'); const r = reserve('Cleo', 'nala', 2);
  const p = pay(r.reservationId); assert.equal(p.replay, false);
  assert.equal(stock('nala'), avant - 2);               // le site affiche déjà le nouveau stock
  assert.equal(pub('nala'), avant - 2);
  const mv = db.getDb().prepare("SELECT delta, stock_apres, raison, ref FROM mouvements_stock WHERE raison = 'vente privée' ORDER BY id DESC LIMIT 1").get();
  assert.equal(mv.delta, -2); assert.equal(mv.stock_apres, avant - 2); assert.match(mv.ref, /R-\d{3}$/);
  // double clic / rejeu : aucun second débit
  D.confirmPayment({ id: r.reservationId, method: 'cash', amountCents: res(r.reservationId).total_cents, idemKey: db.getDb().prepare('SELECT idem_key FROM payments WHERE reservation_id = ?').get(r.reservationId).idem_key }, caisse);
  assert.equal(stock('nala'), avant - 2);
});

test('dernière pièce : une commande en ligne et une réservation simultanées — jamais de double vente, jamais de stock négatif', () => {
  db.upsertProduct({ ...db.getProduct('alma'), stock: 1 }, { keepStock: false });
  let ok = 0;
  for (let i = 0; i < 12; i++) {
    const viaEvent = i % 2 === 0;
    try { if (viaEvent) reserve(`Cliente${'abcdefghijkl'[i]}`, 'alma'); else db.createOrder(commande([{ slug: 'alma', qty: 1 }])); ok++; } catch (e) { assert.ok(['unavailable'].includes(e.code) || e.status === 409, String(e.code || e.status)); }
  }
  assert.equal(ok, 1); assert.ok(stock('alma') >= 0);
  for (const r of db.getDb().prepare("SELECT id FROM reservations WHERE state = 'active' AND first_name LIKE 'Cliente%'").all()) D.cancelReservation(r.id, 'test', admin);
});

test('invariant sur 300 opérations aléatoires mêlant site et événement : le stock ne devient jamais négatif et tout est comptabilisé', () => {
  db.upsertProduct({ ...db.getProduct('nala'), stock: 40 }, { keepStock: false });
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const start = stock('nala'); let webSold = 0; const reservations = []; let evSold = 0;
  for (let i = 0; i < 300; i++) {
    now += 30000; D.expireDue();
    const a = rnd(5);
    try {
      if (a === 0) { const q = 1 + rnd(2); db.createOrder(commande([{ slug: 'nala', qty: q }])); webSold += q; }
      else if (a === 1) reservations.push(reserve(`Rnd${i % 9}x`, 'nala', 1 + rnd(2)).reservationId);
      else if (a === 2 && reservations.length) { const id = reservations[rnd(reservations.length)]; const r = res(id); if (r.state === 'active' && r.pay_state === 'unpaid') { pay(id); evSold += db.getDb().prepare('SELECT SUM(qty) AS q FROM reservation_items WHERE reservation_id = ?').get(id).q; } }
      else if (a === 3 && reservations.length) { const id = reservations[rnd(reservations.length)]; if (res(id).state === 'active' && res(id).pay_state === 'unpaid') D.cancelReservation(id, 'test', admin); }
    } catch (e) { assert.ok(['unavailable', 'invalid_name', 'not_active', 'expired', 'not_in_progress', 'already_paid'].includes(e.code) || e.status === 409, `inattendu : ${e.code} ${e.message}`); }
    assert.ok(stock('nala') >= 0, 'stock négatif'); assert.ok(pub('nala') >= 0);
    assert.equal(start - webSold - evSold, stock('nala'), `comptabilité rompue à l'étape ${i}`);          // ventes site + ventes événement = baisse du stock, exactement
    const held = db.heldMap().get(ref('nala')) || 0; assert.ok(held <= stock('nala'), 'plus de pièces retenues que de stock');
  }
});

test('remboursement : les pièces reviennent dans LE stock partagé seulement après contrôle physique ; un écart constaté ne les remet pas', () => {
  db.upsertProduct({ ...db.getProduct('nala'), stock: 12 }, { keepStock: false });          // réassort après le test précédent
  const a = reserve('Dora', 'nala', 1); pay(a.reservationId); D.refund(a.reservationId, 'erreur', admin);
  const s0 = stock('nala'); D.restockAfterRefund(a.reservationId, admin); assert.equal(stock('nala'), s0 + 1);
  assert.ok(db.getDb().prepare("SELECT 1 FROM mouvements_stock WHERE raison = 'retour vente privée (contrôlé)'").get());
  const b = reserve('Eve', 'nala', 1); pay(b.reservationId); D.refund(b.reservationId, 'abîmé', admin);
  const s1 = stock('nala'); D.writeOffAfterRefund(b.reservationId, 'non retourné', admin); assert.equal(stock('nala'), s1);
});

test('vente de secours (papier) : baisse le stock partagé ; stockLive() expose les mêmes chiffres des deux côtés', () => {
  const s0 = stock('nala'); D.manualSale({ sku: ref('nala'), qty: 1, method: 'cash', firstName: 'Feuille 3', note: 'papier' }, admin); assert.equal(stock('nala'), s0 - 1);
  const r = reserve('Gina', 'nala', 2); const live = D.stockLive(); const row = live.items.find((x) => x.slug === 'nala');
  assert.equal(live.event.stockMode, 'shared'); assert.equal(row.stock, stock('nala')); assert.equal(row.retenu, 2); assert.equal(row.siteDisponible, stock('nala') - 2); assert.equal(row.eventDisponible, stock('nala') - 2);
  assert.ok(!JSON.stringify(live).includes('Gina'), 'aucune donnée personnelle');
  D.cancelReservation(r.reservationId, 'test', admin);
});

test('clôture d’un événement à stock lié : rien à « rendre » (le stock est déjà celui de la boutique)', () => {
  const s0 = stock('nala'); const r = D.closeEvent(evId, admin, { force: true });
  assert.deepEqual(r.returned, []); assert.equal(stock('nala'), s0);
  assert.equal(db.heldMap().size, 0);                    // plus aucune pièce retenue après la clôture
});
