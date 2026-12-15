// 15/12/2026 : une répétition déjà ouverte en lot séparé peut être reliée à la boutique en un clic —
// son stock (Boutique − Vendues) devient le stock réel de la boutique, puis les deux restent liés.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb } from './helpers.mjs';
import * as D from '../server/event/domain.mjs';
import * as A from '../server/event/auth.mjs';

const T0 = Date.parse('2026-12-18T20:30:00+01:00'); D.setClock(() => T0);
const db = freshDb();                                    // nala : 5, lucie : 1, alma : 0
const admin = (() => { const id = A.createStaff({ username: 'adm', displayName: 'Magali', roles: ['administration', 'caisse'], password: 'motdepasse-test' }); return db.getDb().prepare('SELECT * FROM staff_users WHERE id = ?').get(id); })();
const ref = (slug) => db.getProduct(slug).ref; const stock = (slug) => db.getProduct(slug).stock;
const av = (ev, slug) => D.availabilityMap(db.getDb(), ev).get(ref(slug));
const mode = (ev) => db.getDb().prepare('SELECT stock_mode FROM events WHERE id = ?').get(ev).stock_mode;

test('répétition en lot séparé ouverte → lier : le stock de la répétition devient celui de la boutique, puis tout est lié', () => {
  const ev = D.createEvent({ name: 'Répétition', slug: 'rep-lier-1512', startsAt: T0, endsAt: T0 + 3 * 3600000, mode: 'rehearsal' }, admin); D.openEvent(ev, admin);
  assert.equal(mode(ev), 'isolated');
  D.setStockSoiree(ev, ref('nala'), { boutique: 3 }, admin); D.setStockSoiree(ev, ref('nala'), { vendues: 1 }, admin);   // elle met le stock de la répétition à jour
  D.setStockSoiree(ev, ref('lucie'), { boutique: 4 }, admin);
  assert.deepEqual([stock('nala'), stock('lucie'), stock('alma')], [5, 1, 0], 'avant : la boutique n’a rien vu');
  const r = D.linkRehearsalStock(ev, admin);
  assert.equal(mode(ev), 'shared'); assert.equal(r.changed, 2);
  assert.deepEqual([stock('nala'), stock('lucie'), stock('alma')], [2, 4, 0], 'boutique = Boutique − Vendues de la répétition');
  assert.deepEqual([av(ev, 'nala').allocated, av(ev, 'nala').sold, av(ev, 'nala').available], [3, 1, 2], 'la répétition affiche les mêmes chiffres qu’avant');
  assert.deepEqual([av(ev, 'lucie').allocated, av(ev, 'lucie').sold, av(ev, 'lucie').available], [4, 0, 4]);
  // dès lors, les deux sens fonctionnent
  db.getDb().prepare('UPDATE produits SET stock = 9 WHERE ref = ?').run(ref('nala')); assert.equal(av(ev, 'nala').available, 9);
  D.setStockSoiree(ev, ref('nala'), { boutique: 7 }, admin); assert.equal(stock('nala'), 6, 'Boutique 7 − Vendues 1');
  // refusé : déjà lié, événement réel en lot séparé
  assert.throws(() => D.linkRehearsalStock(ev, admin), (e) => e.code === 'already_shared');
  D.closeEvent(ev, admin, { force: true });
  const reel = D.createEvent({ name: 'Réel séparé', slug: 'reel-sep-1512', startsAt: T0, endsAt: T0 + 3 * 3600000, mode: 'live', stockMode: 'isolated' }, admin); D.openEvent(reel, admin);
  assert.throws(() => D.linkRehearsalStock(reel, admin), (e) => e.code === 'not_rehearsal');
  D.closeEvent(reel, admin, { force: true });
});

test('écran : bandeau et bouton « Lier le stock à la boutique » + route', () => {
  const js = readFileSync(new URL('../public/assets/js/event/admin.js', import.meta.url), 'utf8');
  for (const t of ['data-act="link-stock"', 'Lier le stock à la boutique', "'admin/link-stock'", 'boutique en ligne ${s.webStock} → <b>']) assert.ok(js.includes(t), t);
  assert.ok(readFileSync(new URL('../server/event/api.mjs', import.meta.url), 'utf8').includes("'POST admin/link-stock'"));
});

test('avec une vente de test déjà payée : lier garde « Vendues », « Effacer la répétition » rend la pièce à la boutique', () => {
  db.getDb().prepare('UPDATE produits SET stock = 5 WHERE ref = ?').run(ref('nala'));
  const ev = D.createEvent({ name: 'Répétition 2', slug: 'rep-lier2-1512', startsAt: T0, endsAt: T0 + 3 * 3600000, mode: 'rehearsal' }, admin); D.openEvent(ev, admin);
  const r = D.createReservation({ firstName: 'Essai', timing: 'later', method: 'card', items: [{ sku: ref('nala'), qty: 1 }], idemKey: 'lier-idem-key-00000001' });
  D.startCashin(r.reservationId, admin); D.confirmPayment({ id: r.reservationId, method: 'cash', amountCents: db.getDb().prepare('SELECT total_cents FROM reservations WHERE id = ?').get(r.reservationId).total_cents, idemKey: 'lier-idem-key-00000002' }, admin);
  assert.deepEqual([av(ev, 'nala').allocated, av(ev, 'nala').sold, stock('nala')], [5, 1, 5]);   // lot séparé : la boutique n'a rien perdu
  D.linkRehearsalStock(ev, admin);
  assert.deepEqual([av(ev, 'nala').allocated, av(ev, 'nala').sold, av(ev, 'nala').available, stock('nala')], [5, 1, 4, 4]);
  D.resetRehearsal(ev, admin);                                  // la vente de test disparaît : la pièce revient dans le stock de la boutique
  assert.deepEqual([av(ev, 'nala').allocated, av(ev, 'nala').sold, stock('nala')], [5, 0, 5]);
  D.closeEvent(ev, admin, { force: true });
});
