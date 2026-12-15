// Vente privée — règles critiques (cahier v1.0 §5 et §10) : stock, réservation sans échéance jusqu'à « prête » puis 30 min, préparation, caisse, remise, annulation, remboursement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './helpers.mjs';
import * as D from '../server/event/domain.mjs';
import * as A from '../server/event/auth.mjs';

const T0 = Date.parse('2026-12-11T20:30:00+01:00');
const MIN = 60000;
let now = T0; D.setClock(() => now);
const db = freshDb();
db.upsertProduct({ slug: 'camila', nom: 'Camila', collection: 'eclatantes', type: 'pendantes', prix: 79, stock: 3, description: 'x', personnalite: 'y', images: [{ id: 'ensemble', label: 'Vue', src: 'assets/img/produits/camila/ensemble.webp' }] });
db.upsertProduct({ slug: 'camille', nom: 'Camille', collection: 'essentielles', type: 'puces', prix: 25.5, stock: 2, description: 'x', personnalite: 'y', images: [] });
const SKU = { nala: db.getProduct('nala').ref, lucie: db.getProduct('lucie').ref, camila: db.getProduct('camila').ref, camille: db.getProduct('camille').ref };   // nala:5, lucie:1, camila:3, camille:2
const admin = (() => { const id = A.createStaff({ username: 'admin', displayName: 'Magali', roles: ['administration'], password: 'motdepasse-test' }); return db.getDb().prepare('SELECT * FROM staff_users WHERE id = ?').get(id); })();
const caisse = (() => { const id = A.createStaff({ username: 'caisse', displayName: 'Inès', roles: ['caisse'], password: 'motdepasse-test' }); return db.getDb().prepare('SELECT * FROM staff_users WHERE id = ?').get(id); })();
const prep = (() => { const id = A.createStaff({ username: 'prep', displayName: 'Jean', roles: ['preparation'], password: 'motdepasse-test' }); return db.getDb().prepare('SELECT * FROM staff_users WHERE id = ?').get(id); })();
const evId = D.createEvent({ name: 'Répétition', venue: 'Salle Faguillon', startsAt: T0 - 3600000, endsAt: T0 + 6 * 3600000, mode: 'rehearsal' }, admin);
D.openEvent(evId, admin);
let k = 0; const key = () => `test-idem-key-${String(++k).padStart(8, '0')}`;
const reserve = (firstName, items, extra = {}) => D.createReservation({ firstName, timing: 'later', method: 'card', items, idemKey: key(), ...extra });
const av = (sku) => D.availabilityMap(db.getDb(), evId).get(sku);
const res = (id) => db.getDb().prepare('SELECT * FROM reservations WHERE id = ?').get(id);
const pret = (id, zone = 'Zone A') => { D.claim(id, prep); return D.markReady(id, zone, prep); };   // clic réel « Commande prête »

test('le stock réel de la boutique n’est pas touché par une répétition', () => { assert.equal(db.getProduct('nala').stock, 5); assert.equal(av(SKU.nala).allocated, 5); });

test('sélection non confirmée : aucun stock bloqué ; réservation : stock réservé, physique inchangé', () => {
  assert.equal(av(SKU.camila).available, 3);
  const r = reserve('Léa', [{ sku: SKU.camila, qty: 2 }]);
  assert.equal(av(SKU.camila).reserved, 2); assert.equal(av(SKU.camila).physical, 3); assert.equal(av(SKU.camila).available, 1);
  D.cancelReservation(r.reservationId, 'test', admin);
  assert.equal(av(SKU.camila).available, 3);
});

test('deux clientes réservent simultanément la dernière paire : une seule réussit', () => {
  const a = reserve('Alice', [{ sku: SKU.lucie, qty: 1 }]);
  assert.throws(() => reserve('Bianca', [{ sku: SKU.lucie, qty: 1 }]), (e) => e.code === 'unavailable' && e.details.unavailable[0].available === 0);
  assert.equal(av(SKU.lucie).reserved, 1);
  D.cancelReservation(a.reservationId, 'test', admin);
});

test('double clic sur « Confirmer ma réservation » : une seule réservation, même pass', () => {
  const idemKey = key(); const before = db.getDb().prepare('SELECT COUNT(*) AS n FROM reservations').get().n;
  const a = D.createReservation({ firstName: 'Chloé', timing: 'now', method: 'twint', items: [{ sku: SKU.nala, qty: 1 }], idemKey });
  const b = D.createReservation({ firstName: 'Chloé', timing: 'now', method: 'twint', items: [{ sku: SKU.nala, qty: 1 }], idemKey });
  assert.equal(b.replay, true); assert.equal(a.token, b.token); assert.equal(db.getDb().prepare('SELECT COUNT(*) AS n FROM reservations').get().n, before + 1);
  assert.equal(av(SKU.nala).reserved, 1);
  assert.throws(() => D.createReservation({ firstName: 'Chloé', timing: 'now', method: 'twint', items: [{ sku: SKU.nala, qty: 2 }], idemKey }), (e) => e.code === 'idempotency_conflict');
  D.cancelReservation(a.reservationId, 'test', admin);
});

test('atomicité : un article indisponible → aucune réservation, aucun stock bloqué, détail renvoyé', () => {
  const before = av(SKU.nala).reserved;
  assert.throws(() => reserve('Dora', [{ sku: SKU.nala, qty: 1 }, { sku: SKU.camille, qty: 5 }]), (e) => e.code === 'unavailable' && e.details.unavailable.length === 1 && e.details.unavailable[0].sku === SKU.camille);
  assert.equal(av(SKU.nala).reserved, before);
  const ok = reserve('Dora', [{ sku: SKU.nala, qty: 1 }]);   // la sélection restante peut être reconfirmée
  D.cancelReservation(ok.reservationId, 'test', admin);
});

test('prix et montants en centimes entiers, figés à la réservation', () => {
  const r = reserve('Éva', [{ sku: SKU.camille, qty: 2 }, { sku: SKU.nala, qty: 1 }]);
  assert.equal(res(r.reservationId).total_cents, 5100 + 9800);   // 2 × 25.50 + 98.00, en centimes entiers
  db.upsertProduct({ ...db.getProduct('nala'), prix: 120 }, { keepStock: true });
  assert.equal(res(r.reservationId).total_cents, 5100 + 9800);   // le prix de la boutique a changé : la réservation garde l’instantané
  db.upsertProduct({ ...db.getProduct('nala'), prix: 98 }, { keepStock: true });
  D.cancelReservation(r.reservationId, 'test', admin);
});

test('pass : retrouvé après rechargement, heure serveur exacte, jeton jamais stocké en clair, pas d’accès aux autres pass', () => {
  const r = reserve('Fanny', [{ sku: SKU.nala, qty: 1 }]); const t = now;
  const p1 = D.getPass(r.token), p2 = D.getPass(r.token);
  assert.equal(p1.firstName, 'Fanny'); assert.equal(p1.expiresAt, null); assert.equal(p1.reminderAt, null); assert.deepEqual(p1.items, p2.items); assert.equal(p1.display, 'reserved');   // aucune échéance avant « prête »
  assert.equal(p1.ref, res(r.reservationId).ref);   // le numéro de commande est cité dans les messages (cahier §7)
  now = t + 12 * MIN; pret(r.reservationId); const p3 = D.getPass(r.token);
  assert.equal(p3.display, 'ready'); assert.equal(p3.readyAt, t + 12 * MIN); assert.equal(p3.expiresAt, t + 42 * MIN); assert.equal(p3.reminderAt, t + 37 * MIN); now = t;
  const row = res(r.reservationId); assert.ok(!JSON.stringify(row).includes(r.token)); assert.notEqual(row.token_hash, r.token);
  assert.throws(() => D.getPass('jeton-inconnu-' + 'x'.repeat(30)), (e) => e.code === 'unknown_pass');
  D.cancelReservation(r.reservationId, 'test', admin);
});

test('aucune échéance avant « prête » ; puis 30 minutes à partir du clic ; délai passé → « À déballer », pièces gardées jusqu’au déballage', () => {
  now = T0; const r = reserve('Gaëlle', [{ sku: SKU.nala, qty: 2 }]);
  now = T0 + 3 * 60 * MIN; D.expireDue(); assert.equal(res(r.reservationId).state, 'active');   // jamais « prête » ni expirée automatiquement, même trois heures plus tard
  assert.equal(D.getPass(r.token).display, 'reserved');
  const tReady = now; pret(r.reservationId); assert.equal(res(r.reservationId).ready_at, tReady); assert.equal(res(r.reservationId).expires_at, tReady + 30 * MIN);
  now = tReady + 29 * MIN + 59000; D.expireDue(); assert.equal(res(r.reservationId).state, 'active');
  now = tReady + 30 * MIN; D.expireDue();
  // 07/12/2026 : plus de remise en vente automatique — la commande passe « À déballer » et reste réservée
  assert.equal(res(r.reservationId).state, 'active'); assert.equal(res(r.reservationId).prep_state, 'return_required');
  assert.equal(res(r.reservationId).unpack_at, now); assert.equal(res(r.reservationId).expires_at, now + 10 * MIN);   // les 10 minutes annoncées à la cliente
  assert.equal(D.getPass(r.token).display, 'unpack'); assert.equal(av(SKU.nala).reserved, 2);
  assert.ok(db.getDb().prepare("SELECT 1 FROM audit_log WHERE action = 'reservation.unpack' AND entity_id = ?").get(r.reservationId), 'passage « À déballer » journalisé');
  now = tReady + 3 * 60 * MIN; D.expireDue(); assert.equal(res(r.reservationId).state, 'active'); assert.equal(av(SKU.nala).reserved, 2);   // même bien plus tard : rien n'est libéré sans déballage
  D.returnToStock(r.reservationId, prep);
  assert.equal(res(r.reservationId).state, 'expired'); assert.equal(res(r.reservationId).prep_state, 'returned'); assert.equal(av(SKU.nala).reserved, 0);   // disponible seulement maintenant
  assert.equal(D.getPass(r.token).display, 'expired'); now = T0;
});

test('prolongation manuelle : une seule fois, 15 minutes, journalisée, jamais automatique', () => {
  now = T0; const r = reserve('Hélène', [{ sku: SKU.nala, qty: 1 }]);
  assert.throws(() => D.extend(r.reservationId, caisse), (e) => e.code === 'not_ready_yet');   // rien à prolonger avant « prête »
  pret(r.reservationId);
  now = T0 + 25 * MIN; D.getPass(r.token);   // une visite ne prolonge rien
  assert.equal(res(r.reservationId).expires_at, T0 + 30 * MIN);
  D.extend(r.reservationId, caisse, 'cliente retenue au vestiaire'); assert.equal(res(r.reservationId).expires_at, T0 + 45 * MIN);
  assert.throws(() => D.extend(r.reservationId, caisse), (e) => e.code === 'extension_used');
  assert.ok(db.getDb().prepare("SELECT 1 FROM audit_log WHERE action = 'reservation.extend' AND entity_id = ?").get(r.reservationId));
  D.cancelReservation(r.reservationId, 'test', admin); now = T0;
});

test('paquet prêt puis délai passé : « À déballer », toujours réservé, remis en stock seulement au déballage (refusé en cours de paiement)', () => {
  now = T0; const r = reserve('Inès', [{ sku: SKU.nala, qty: 1 }]);
  D.claim(r.reservationId, prep); D.markReady(r.reservationId, 'Zone B', prep);
  now = T0 + 31 * MIN; D.expireDue();
  assert.equal(res(r.reservationId).state, 'active'); assert.equal(res(r.reservationId).prep_state, 'return_required');
  D.startCashin(r.reservationId, caisse);
  assert.throws(() => D.returnToStock(r.reservationId, prep), (e) => e.code === 'cashin_in_progress');   // jamais déballée pendant le paiement
  D.failPayment(r.reservationId, 'cliente partie', caisse); assert.equal(res(r.reservationId).state, 'active');
  assert.ok(D.listQueue().reservations.some((x) => x.id === r.reservationId && x.prepState === 'return_required'));
  assert.throws(() => D.handover(r.reservationId, caisse), (e) => e.code === 'not_paid');
  D.returnToStock(r.reservationId, prep); assert.equal(res(r.reservationId).prep_state, 'returned'); now = T0;
});

test('préparation : pas de double prise en charge ; « prête » sans zone (emplacement unique par défaut, caché)', () => {
  now = T0; const r = reserve('Jade', [{ sku: SKU.nala, qty: 1 }]);
  D.claim(r.reservationId, prep);
  assert.throws(() => D.claim(r.reservationId, prep), (e) => e.code === 'already_claimed');
  D.markReady(r.reservationId, '', prep); assert.equal(res(r.reservationId).pickup_location, D.DEFAULT_ZONE);
  D.cancelReservation(r.reservationId, 'test', admin);
});

test('scan : jeton valide, invalide, homonymes et recherche de secours', () => {
  now = T0; const a = reserve('Karima', [{ sku: SKU.nala, qty: 1 }]); const b = reserve('Karima', [{ sku: SKU.camila, qty: 1 }]);
  assert.equal(D.resolve({ token: a.token }, caisse).firstName, 'Karima');
  assert.throws(() => D.resolve({ token: 'x'.repeat(43) }, caisse), (e) => e.code === 'unknown_pass');
  const found = D.searchReservations('karima', caisse); assert.equal(found.length, 2);   // homonymes : le détail permet de les distinguer
  assert.notDeepEqual(found[0].items, found[1].items);
  assert.equal(D.searchReservations(res(a.reservationId).ref, caisse)[0].id, a.reservationId);
  D.cancelReservation(a.reservationId, 'test', admin); D.cancelReservation(b.reservationId, 'test', admin);
});

test('encaissement : paiement confirmé = stock physique déduit une seule fois, réservation consommée', () => {
  now = T0; const phys = av(SKU.nala).physical; const r = reserve('Laura', [{ sku: SKU.nala, qty: 2 }]);
  D.startCashin(r.reservationId, caisse); const idemKey = key();
  assert.throws(() => D.confirmPayment({ id: r.reservationId, method: 'cash', amountCents: 100, idemKey }, caisse), (e) => e.code === 'amount_mismatch');
  const c1 = D.confirmPayment({ id: r.reservationId, method: 'cash', amountCents: 19600, idemKey, reference: 'TWINT-123' }, caisse);
  const c2 = D.confirmPayment({ id: r.reservationId, method: 'cash', amountCents: 19600, idemKey }, caisse);   // double clic
  assert.equal(c1.replay, false); assert.equal(c2.replay, true);
  assert.equal(av(SKU.nala).physical, phys - 2); assert.equal(av(SKU.nala).reserved, 0);
  assert.equal(res(r.reservationId).state, 'consumed'); assert.equal(res(r.reservationId).pay_state, 'paid');
  assert.throws(() => D.confirmPayment({ id: r.reservationId, method: 'cash', amountCents: 19600, idemKey: key() }, caisse), (e) => e.code === 'already_paid');   // pas de second encaissement
  assert.equal(db.getDb().prepare("SELECT COUNT(*) AS n FROM payments WHERE reservation_id = ? AND status = 'paid'").get(r.reservationId).n, 1);
  assert.equal(D.getPass(r.token).display, 'paid');
});

test('remise : seulement si payé ET prêt ; une seule fois ; paiement avant préparation puis préparation', () => {
  now = T0; const r = reserve('Marie', [{ sku: SKU.camila, qty: 1 }]);
  D.startCashin(r.reservationId, caisse); D.confirmPayment({ id: r.reservationId, method: 'card', amountCents: 7900, idemKey: key() }, caisse);
  assert.throws(() => D.handover(r.reservationId, caisse), (e) => e.code === 'not_ready');   // payé mais paquet pas prêt : on n’invente pas la remise
  D.claim(r.reservationId, prep); D.markReady(r.reservationId, 'Zone A', prep);              // la préparation reste possible après paiement
  assert.equal(D.getPass(r.token).display, 'paid_ready');
  D.handover(r.reservationId, caisse);
  assert.throws(() => D.handover(r.reservationId, caisse), (e) => e.code === 'already_handed_over');
  assert.equal(D.getPass(r.token).display, 'handed_over');
});

test('préparation avant paiement puis remise après paiement', () => {
  now = T0; const r = reserve('Nina', [{ sku: SKU.camille, qty: 1 }]);
  D.claim(r.reservationId, prep); D.markReady(r.reservationId, 'Zone C', prep);
  assert.throws(() => D.handover(r.reservationId, caisse), (e) => e.code === 'not_paid');
  D.startCashin(r.reservationId, caisse); D.confirmPayment({ id: r.reservationId, method: 'twint', amountCents: 2550, idemKey: key() }, caisse);
  D.handover(r.reservationId, caisse); assert.equal(res(r.reservationId).handover_state, 'handed_over');
});

test('encaissement en cours : verrouillé contre l’expiration ; échec confirmé → retour à la réservation si valide', () => {
  now = T0; const r = reserve('Olga', [{ sku: SKU.nala, qty: 1 }]); pret(r.reservationId);
  now = T0 + 29 * MIN; D.startCashin(r.reservationId, caisse);
  now = T0 + 35 * MIN; D.expireDue(); assert.equal(res(r.reservationId).state, 'active');   // jamais libérée automatiquement
  assert.ok(!D.overview().alerts.some((a) => a.type === 'cashin_long'));   // 6 min : pas encore d’alerte (seuil réglable, 10 min par défaut)
  now = T0 + 40 * MIN; D.expireDue(); assert.equal(res(r.reservationId).state, 'active');
  assert.ok(D.overview().alerts.some((a) => a.type === 'cashin_long' && a.id === r.reservationId));   // 11 min : alerte pour résolution manuelle
  D.failPayment(r.reservationId, 'terminal : refusé', caisse);   // échéance dépassée → « À déballer » (jamais libérée sans déballage)
  assert.equal(res(r.reservationId).state, 'active'); assert.equal(res(r.reservationId).pay_state, 'unpaid');
  D.expireDue(); assert.equal(res(r.reservationId).prep_state, 'return_required'); assert.equal(av(SKU.nala).reserved, 1);
  D.returnToStock(r.reservationId, prep); assert.equal(res(r.reservationId).state, 'expired'); assert.equal(av(SKU.nala).reserved, 0);
  now = T0; const r2 = reserve('Olga', [{ sku: SKU.nala, qty: 1 }]);
  D.startCashin(r2.reservationId, caisse); D.failPayment(r2.reservationId, 'carte refusée', caisse);
  assert.equal(res(r2.reservationId).state, 'active'); assert.equal(res(r2.reservationId).pay_state, 'unpaid');
  D.cancelReservation(r2.reservationId, 'test', admin);
});

test('délai passé : « Payer maintenant » encore possible (paquet remis normalement) ; après déballage, plus aucun encaissement', () => {
  now = T0; const r = reserve('Paula', [{ sku: SKU.nala, qty: 1 }]); pret(r.reservationId);
  now = T0 + 31 * MIN; D.startCashin(r.reservationId, caisse);   // « Payer maintenant »
  const tot = res(r.reservationId).total_cents;
  D.confirmPayment({ id: r.reservationId, method: 'twint', amountCents: tot, idemKey: key() }, caisse);
  assert.equal(res(r.reservationId).pay_state, 'paid'); assert.equal(res(r.reservationId).prep_state, 'ready');   // le paquet n'est plus « à déballer »
  assert.throws(() => D.returnToStock(r.reservationId, prep), (e) => e.code === 'already_paid');
  D.handover(r.reservationId, caisse);
  now = T0; const r2 = reserve('Paula', [{ sku: SKU.nala, qty: 1 }]); pret(r2.reservationId);
  now = T0 + 31 * MIN; D.expireDue(); D.returnToStock(r2.reservationId, prep);
  assert.throws(() => D.startCashin(r2.reservationId, caisse), (e) => e.code === 'expired'); now = T0;
});

test('verrou de consultation : un scan en toute fin de délai évite l’expiration pendant la manipulation (2 min)', () => {
  now = T0; const r = reserve('Quitterie', [{ sku: SKU.nala, qty: 1 }]); pret(r.reservationId);
  now = T0 + 29 * MIN + 30000; D.resolve({ token: r.token }, caisse);
  now = T0 + 30 * MIN + 30000; D.expireDue(); assert.equal(res(r.reservationId).state, 'active');
  now = T0 + 32 * MIN; D.expireDue(); assert.equal(res(r.reservationId).prep_state, 'return_required'); D.returnToStock(r.reservationId, prep); assert.equal(res(r.reservationId).state, 'expired'); now = T0;
});

test('annulation d’une réservation payée interdite : remboursement distinct, sans remise en stock automatique', () => {
  now = T0; const phys = av(SKU.camila).physical; const r = reserve('Rita', [{ sku: SKU.camila, qty: 1 }]);
  D.startCashin(r.reservationId, caisse); D.confirmPayment({ id: r.reservationId, method: 'cash', amountCents: 7900, idemKey: key() }, caisse);
  assert.throws(() => D.cancelReservation(r.reservationId, 'x', admin), (e) => e.code === 'use_refund');
  D.refund(r.reservationId, 'erreur de teinte', admin);
  assert.equal(av(SKU.camila).physical, phys - 1);   // pas de remise automatique
  assert.ok(D.overview().alerts.some((a) => a.type === 'restock_pending'));
  D.restockAfterRefund(r.reservationId, admin); assert.equal(av(SKU.camila).physical, phys);
});

test('saisie de secours (papier) : vend sans réservation, journalisée, stock déduit', () => {
  now = T0; const phys = av(SKU.nala).physical;
  D.manualSale({ sku: SKU.nala, qty: 1, method: 'cash', firstName: 'Sofia', note: 'feuille de secours n°3' }, admin);
  assert.equal(av(SKU.nala).physical, phys - 1);
  assert.throws(() => D.manualSale({ sku: SKU.nala, qty: 999, method: 'cash' }, admin), (e) => e.code === 'unavailable');
});

test('aucun stock négatif, aucune double vente : 15 tentatives sur la dernière unité', () => {
  now = T0; const phys = av(SKU.camille).available; let ok = 0;
  for (let i = 0; i < 15; i++) { try { reserve(`Cliente${'abcdefghijklmno'[i]}`, [{ sku: SKU.camille, qty: phys }]); ok++; } catch (e) { assert.equal(e.code, 'unavailable'); } }
  assert.equal(ok, 1); assert.equal(av(SKU.camille).available, 0);
  for (const r of db.getDb().prepare("SELECT id FROM reservations WHERE state = 'active' AND first_name LIKE 'Cliente%'").all()) D.cancelReservation(r.id, 'test', admin);
});

test('rôles : préparation et caisse sont séparés, l’administration a tous les droits', () => {
  assert.equal(A.hasRole(prep, 'caisse'), false); assert.equal(A.hasRole(caisse, 'preparation'), false); assert.equal(A.hasRole(admin, 'caisse'), true);
  assert.throws(() => A.requireRole(null, 'caisse'), (e) => e.status === 401); assert.throws(() => A.requireRole(prep, 'caisse'), (e) => e.status === 403);
});

test('mots de passe : scrypt, verrouillage après 5 échecs, session révocable', () => {
  assert.ok(A.verifyPassword('motdepasse-test', admin.password_hash)); assert.ok(!A.verifyPassword('autre', admin.password_hash)); assert.match(admin.password_hash, /^scrypt\$/);
  for (let i = 0; i < 5; i++) assert.throws(() => A.login('prep', 'mauvais'), (e) => e.code === 'bad_credentials');
  assert.throws(() => A.login('prep', 'motdepasse-test'), (e) => e.code === 'locked');   // même avec le bon mot de passe pendant le verrouillage
  const s = A.login('admin', 'motdepasse-test'); assert.equal(A.sessionUser(s.cookie).username, 'admin');
  A.logout(s.cookie); assert.equal(A.sessionUser(s.cookie), null);
  assert.equal(A.sessionUser(s.cookie.replace(/.$/, 'x')), null);
});

test('journal d’audit : toutes les opérations sensibles sont tracées', () => {
  const actions = new Set(db.getDb().prepare('SELECT DISTINCT action FROM audit_log').all().map((a) => a.action));
  for (const a of ['reservation.create', 'reservation.expired', 'reservation.extend', 'prep.claim', 'prep.ready', 'cashin.start', 'payment.confirm', 'handover', 'payment.refund', 'manual_sale', 'scan']) assert.ok(actions.has(a), a);
});

test('exports CSV : formules neutralisées, en-têtes présents', () => {
  const csv = D.exportCsv('reservations'); assert.match(csv, /^﻿ref;prénom/); const p = D.exportCsv('paiements'); assert.match(p, /moyen/);
  assert.equal(D.toCsv([['=1+1', 'ok']]).includes("'=1+1"), true);
});

// ------------------------------------------------------------------ durcissements (relecture critique du cœur métier)
test('quantité > 10 par création : refusée, jamais tronquée en silence', () => {
  assert.throws(() => reserve('Zoé', [{ sku: SKU.nala, qty: 11 }]), (e) => e.code === 'invalid_quantity' && e.status === 422);
});

test('remboursement avant remise : un paquet préparé devient « à déballer », un paquet non préparé quitte la file', () => {
  now = T0; const a = reserve('Ariane', [{ sku: SKU.camila, qty: 1 }]); D.claim(a.reservationId, prep); D.markReady(a.reservationId, 'Zone C', prep);
  D.startCashin(a.reservationId, caisse); D.confirmPayment({ id: a.reservationId, method: 'cash', amountCents: 7900, idemKey: key() }, caisse);
  D.refund(a.reservationId, 'changement d’avis avant remise', admin);
  assert.equal(res(a.reservationId).prep_state, 'return_required');
  assert.ok(D.listQueue().reservations.some((x) => x.id === a.reservationId && x.prepState === 'return_required'));
  assert.throws(() => D.handover(a.reservationId, caisse), (e) => e.code === 'not_paid');          // remboursée : plus de remise possible
  D.returnToStock(a.reservationId, prep); D.restockAfterRefund(a.reservationId, admin);
  const b = reserve('Bérénice', [{ sku: SKU.camille, qty: 1 }]); D.startCashin(b.reservationId, caisse); D.confirmPayment({ id: b.reservationId, method: 'twint', amountCents: 2550, idemKey: key() }, caisse);
  D.refund(b.reservationId, 'erreur de saisie', admin);                                             // jamais préparé
  assert.equal(res(b.reservationId).prep_state, 'returned'); assert.ok(!D.listQueue().reservations.some((x) => x.id === b.reservationId));
  D.restockAfterRefund(b.reservationId, admin);
});

test('clôture : refusée tant qu’un encaissement est en cours (même forcée) ou qu’un remboursement attend son contrôle', () => {
  now = T0; const a = reserve('Cassandre', [{ sku: SKU.nala, qty: 1 }]); D.startCashin(a.reservationId, caisse);
  assert.throws(() => D.closeEvent(evId, admin, { force: true }), (e) => e.code === 'cashin_in_progress');
  D.failPayment(a.reservationId, 'refusé', caisse); D.cancelReservation(a.reservationId, 'test', admin);
  const b = reserve('Dalila', [{ sku: SKU.camille, qty: 1 }]); D.startCashin(b.reservationId, caisse); D.confirmPayment({ id: b.reservationId, method: 'card', amountCents: 2550, idemKey: key() }, caisse); D.refund(b.reservationId, 'test', admin);
  assert.throws(() => D.closeEvent(evId, admin, { force: true }), (e) => e.code === 'restock_pending');
  const physAvant = av(SKU.camille).physical;
  D.writeOffAfterRefund(b.reservationId, 'article abîmé, non retourné', admin);                    // constat d'écart : pas de remise en stock
  assert.equal(av(SKU.camille).physical, physAvant); assert.equal(res(b.reservationId).restock_pending, 0);
  assert.ok(db.getDb().prepare("SELECT 1 FROM audit_log WHERE action = 'stock.write_off_after_refund' AND entity_id = ?").get(b.reservationId));
  assert.throws(() => D.writeOffAfterRefund(b.reservationId, 'x', admin), (e) => e.code === 'nothing_to_restock');
});

test('exports CSV : tous les caractères de tête de formule sont neutralisés', () => {
  for (const c of ['=', '+', '-', '@', '\t', '\r']) assert.ok(D.toCsv([[`${c}HYPERLINK("x")`]]).includes(`'${c}`), JSON.stringify(c));
});

test('catalogue léger : disponibilités seules, révision stable tant que ni liste, ni prix, ni photos, ni état ne changent', () => {
  now = T0; const c1 = D.eventCatalogue(false); const a1 = D.availability();
  assert.equal(a1.rev, c1.rev); assert.equal(a1.available[SKU.camila], c1.products.find((p) => p.sku === SKU.camila).available);
  const r = reserve('Lola', [{ sku: SKU.camila, qty: 1 }]);
  const a2 = D.availability(); assert.equal(a2.rev, a1.rev); assert.equal(a2.available[SKU.camila], a1.available[SKU.camila] - 1);   // la disponibilité bouge, la révision non
  db.upsertProduct({ ...db.getProduct('camila'), prix: 81 }, { keepStock: true }); assert.notEqual(D.availability().rev, a1.rev);        // un prix change → le client recharge tout
  db.upsertProduct({ ...db.getProduct('camila'), prix: 79 }, { keepStock: true }); assert.equal(D.availability().rev, a1.rev);
  assert.ok(JSON.stringify(a1).length < 4000, 'la réponse reste légère');
  D.cancelReservation(r.reservationId, 'test', admin);
});

test('photos provisoires : masquées en mode réel — catalogue ET écrans du personnel (aucune image fictive pour un produit réel)', () => {
  now = T0; process.env.EVENT_PROVISIONAL_IMAGES = 'hide';
  try {
    db.upsertProduct({ ...db.getProduct('camila'), provisoire: true }, { keepStock: true });
    assert.equal(D.eventCatalogue(D.showProvisionalImages(D.currentEvent())).products.find((p) => p.sku === SKU.camila).image, null);
    const r = reserve('Mia', [{ sku: SKU.camila, qty: 1 }]);
    assert.equal(db.getDb().prepare('SELECT image FROM reservation_items WHERE reservation_id = ?').get(r.reservationId).image, null);
    process.env.EVENT_PROVISIONAL_IMAGES = 'show'; assert.ok(D.eventCatalogue(D.showProvisionalImages(D.currentEvent())).products.find((p) => p.sku === SKU.camila).image);
    delete process.env.EVENT_PROVISIONAL_IMAGES; assert.ok(D.showProvisionalImages({ mode: 'rehearsal' })); assert.ok(!D.showProvisionalImages({ mode: 'live' }));   // « auto »
    D.cancelReservation(r.reservationId, 'test', admin);
  } finally { delete process.env.EVENT_PROVISIONAL_IMAGES; db.upsertProduct({ ...db.getProduct('camila'), provisoire: false }, { keepStock: true }); }
});

test('conservation des données : l’anonymisation efface aussi les prénoms du journal d’audit, et les jetons sont purgés', () => {
  // l'événement de test principal est fermé en dernier : on vérifie ici sur lui, après clôture forcée
  now = T0; const r = reserve('Éloïse', [{ sku: SKU.nala, qty: 1 }]);
  D.closeEvent(evId, admin, { force: true });
  assert.ok(db.getDb().prepare("SELECT 1 FROM audit_log WHERE actor_type = 'customer' AND actor_name = 'Éloïse'").get());
  assert.ok(D.purgeTokens(evId, admin) >= 1); assert.throws(() => D.getPass(r.token), (e) => e.code === 'unknown_pass');
  // données de départ (sinon le contrôle ci-dessous ne prouverait rien) : coordonnées complètes, session, e-mails envoyés
  const { id: rid, ref } = db.getDb().prepare("SELECT id, ref FROM reservations WHERE event_id = ? AND first_name = 'Éloïse'").get(evId);
  db.getDb().prepare("UPDATE reservations SET last_name = 'Dupont', email = 'eloise@example.com', phone = '079 123 45 67', whatsapp = '079 765 43 21', internal_note = 'cliente fidèle' WHERE id = ?").run(rid);
  db.getDb().prepare("INSERT INTO event_sessions (token_hash, event_id, first_name, first_name_norm, last_name, last_name_norm, email, identified_at, last_activity_at, expires_at) VALUES ('h-anonym', ?, 'Éloïse', 'eloise', 'Dupont', 'dupont', 'eloise@example.com', ?, ?, ?)").run(evId, T0, T0, T0 + 1);
  db.getDb().prepare("INSERT INTO emails (destinataire, sujet, texte, type, ref, created_at) VALUES ('eloise@example.com', 'prête', 'Bonjour Éloïse', 'vp-pret', ?, '2026-12-11'), ('info@magalai.ch', 'Commande', 'E-mail : eloise@example.com · Tél. 079 123 45 67', 'vp-confirmation', ?, '2026-12-11'), ('autre@example.com', 'Commande boutique', 'MG-2026-0001', 'commande', ?, '2026-12-11')").run(ref, ref, ref);
  now = T0 + 40 * 86400000;                                                                          // 40 jours plus tard
  assert.ok(D.anonymizeOlderThan(30, admin) > 0);
  assert.equal(db.getDb().prepare("SELECT COUNT(*) AS n FROM emails WHERE destinataire = 'autre@example.com'").get().n, 1, 'les e-mails de la boutique en ligne ne sont pas touchés');
  assert.equal(db.getDb().prepare("SELECT COUNT(*) AS n FROM reservations WHERE first_name <> 'Anonyme'").get().n, 0);
  assert.equal(db.getDb().prepare("SELECT COUNT(*) AS n FROM audit_log WHERE actor_type = 'customer' AND actor_name <> 'Anonyme'").get().n, 0);
  // toutes les coordonnées, pas seulement le prénom : commandes, sessions d'invitées, e-mails de la soirée
  assert.equal(db.getDb().prepare('SELECT COUNT(*) AS n FROM reservations WHERE last_name IS NOT NULL OR email IS NOT NULL OR phone IS NOT NULL OR whatsapp IS NOT NULL OR internal_note IS NOT NULL').get().n, 0);
  assert.equal(db.getDb().prepare("SELECT COUNT(*) AS n FROM event_sessions WHERE event_id = ? AND (first_name <> 'Anonyme' OR last_name <> '' OR email <> '')").get(evId).n, 0);
  assert.equal(db.getDb().prepare("SELECT COUNT(*) AS n FROM emails WHERE type LIKE 'vp-%' AND (destinataire LIKE '%eloise%' OR texte LIKE '%eloise%' OR texte LIKE '%Éloïse%')").get().n, 0);
  now = T0;
});

test('admin, onglet Stock : colonne « Prix de vente » (prix de la boutique, en centimes)', async () => {
  const st = D.overview().stock.find((s) => s.sku === SKU.nala);
  assert.equal(st.priceCents, Math.round(db.getProduct('nala').prix * 100));
  const { readFileSync } = await import('node:fs');
  const js = readFileSync(new URL('../public/assets/js/event/admin.js', import.meta.url), 'utf8');
  assert.equal((js.match(/<th class="num">Prix de vente<\/th>/g) || []).length, 3, 'les 3 tableaux (stock lié, allocation, lot séparé)');
});
