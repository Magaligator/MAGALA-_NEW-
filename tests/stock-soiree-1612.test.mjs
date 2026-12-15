// 16/12/2026 : onglet Stock de /event/admin — colonnes SKU · Création · Prix de vente · Boutique · Vendues · Disponibles,
// « Boutique », « Vendues » et le prix modifiables (stock lié ET lot séparé) ; prix modifiable aussi dans /admin.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb } from './helpers.mjs';
import * as D from '../server/event/domain.mjs';
import * as A from '../server/event/auth.mjs';

const MIN = 60000; const T0 = Date.parse('2026-12-18T20:30:00+01:00'); let now = T0; D.setClock(() => now);
const db = freshDb();                                    // nala : 5, lucie : 1
const admin = (() => { const id = A.createStaff({ username: 'adm', displayName: 'Magali', roles: ['administration', 'caisse'], password: 'motdepasse-test' }); return db.getDb().prepare('SELECT * FROM staff_users WHERE id = ?').get(id); })();
const ref = (slug) => db.getProduct(slug).ref; const stock = (slug) => db.getProduct(slug).stock;
let k = 0; const key = () => `s1612-idem-key-${String(++k).padStart(8, '0')}`;
const res = (id) => db.getDb().prepare('SELECT * FROM reservations WHERE id = ?').get(id);
const av = (ev, slug) => D.availabilityMap(db.getDb(), ev).get(ref(slug));

test('stock lié : « Vendues » +1 → disponibles −1, stock du site −1, aucun paiement ; « Boutique » corrige le stock du site', () => {
  const ev = D.createEvent({ name: 'Vente privée', slug: 'vp-1612', startsAt: T0 - 3600000, endsAt: T0 + 5 * 3600000, mode: 'live' }, admin);
  assert.throws(() => D.setStockSoiree(ev, ref('nala'), { vendues: 1 }, admin), (e) => e.code === 'bad_state');   // brouillon : pas de correction
  D.openEvent(ev, admin);
  assert.deepEqual([av(ev, 'nala').allocated, av(ev, 'nala').sold, av(ev, 'nala').available], [5, 0, 5]);
  D.setStockSoiree(ev, ref('nala'), { vendues: 1 }, admin);
  assert.deepEqual([av(ev, 'nala').allocated, av(ev, 'nala').sold, av(ev, 'nala').available, stock('nala')], [5, 1, 4, 4]);
  assert.equal(db.getDb().prepare('SELECT COUNT(*) AS n FROM payments').get().n, 0, 'aucun paiement créé');
  D.setStockSoiree(ev, ref('nala'), { boutique: 7 }, admin);
  assert.deepEqual([av(ev, 'nala').allocated, av(ev, 'nala').sold, av(ev, 'nala').available, stock('nala')], [7, 1, 6, 6]);
  // une vente payée à la caisse ne peut pas être « dé-vendue » ici
  const r = D.createReservation({ firstName: 'Léa', timing: 'later', method: 'card', items: [{ sku: ref('nala'), qty: 1 }], idemKey: key() });
  D.setStockSoiree(ev, ref('nala'), { boutique: 1 }, admin);   // 15/12 soir : 1 vendue + 1 en commande → accepté (sa saisie fait foi), plus rien de disponible
  assert.deepEqual([av(ev, 'nala').allocated, av(ev, 'nala').sold, av(ev, 'nala').reserved, stock('nala')], [1, 1, 1, 0]);
  D.setStockSoiree(ev, ref('nala'), { boutique: 7 }, admin);   // on remet le stock avant d'encaisser la commande
  D.startCashin(r.reservationId, admin); D.confirmPayment({ id: r.reservationId, method: 'cash', amountCents: res(r.reservationId).total_cents, idemKey: key() }, admin);
  assert.equal(av(ev, 'nala').sold, 2);
  D.setStockSoiree(ev, ref('nala'), { vendues: 1 }, admin);   // on retire la correction manuelle : reste la vente payée
  assert.deepEqual([av(ev, 'nala').sold, av(ev, 'nala').allocated, stock('nala')], [1, 7, 6]);
  // 15/12 : elle fait foi — « Vendues » à 0 même avec une vente payée (aucun paiement annulé)
  D.setStockSoiree(ev, ref('nala'), { vendues: 0 }, admin);
  assert.deepEqual([av(ev, 'nala').sold, av(ev, 'nala').available, stock('nala')], [0, 7, 7]);
  assert.equal(db.getDb().prepare("SELECT COUNT(*) AS n FROM payments WHERE status = 'paid'").get().n, 1, 'le paiement reste enregistré');
  D.closeEvent(ev, admin, { force: true });
});

test('lot séparé (répétition) : « Boutique » = allocation, « Vendues » = vendues du lot ; le stock réel n’est pas touché', () => {
  const avant = stock('lucie');
  const ev = D.createEvent({ name: 'Répétition', slug: 'rep-1612', startsAt: T0, endsAt: T0 + 3 * 3600000, mode: 'rehearsal' }, admin);
  D.openEvent(ev, admin);
  D.setStockSoiree(ev, ref('lucie'), { boutique: 4 }, admin);
  D.setStockSoiree(ev, ref('lucie'), { vendues: 3 }, admin);
  assert.deepEqual([av(ev, 'lucie').allocated, av(ev, 'lucie').sold, av(ev, 'lucie').available], [4, 3, 1]);
  assert.throws(() => D.setStockSoiree(ev, ref('lucie'), { boutique: 2 }, admin), (e) => e.code === 'below_sold');   // jamais moins que les vendues
  assert.equal(stock('lucie'), avant, 'répétition : stock réel intact');
  D.closeEvent(ev, admin, { force: true });
});

test('prix de vente : modifié une fois pour la boutique ET la vente privée ; les commandes validées gardent leur prix', () => {
  const ev = D.createEvent({ name: 'VP 2', slug: 'vp2-1612', startsAt: T0, endsAt: T0 + 3 * 3600000, mode: 'live' }, admin); D.openEvent(ev, admin);
  const avant = db.getProduct('nala').prix;
  const r = D.createReservation({ firstName: 'Zoé', timing: 'later', method: 'card', items: [{ sku: ref('nala'), qty: 1 }], idemKey: key() });
  D.setPrix(ref('nala'), '52,50', admin);
  assert.equal(db.getProduct('nala').prix, 52.5);
  assert.equal(D.overview().stock.find((s) => s.sku === ref('nala')).priceCents, 5250);
  assert.equal(db.getDb().prepare('SELECT unit_cents FROM reservation_items WHERE reservation_id = ?').get(r.reservationId).unit_cents, Math.round(avant * 100), 'commande déjà validée : prix inchangé');
  assert.throws(() => D.setPrix(ref('nala'), 0, admin), (e) => e.code === 'invalid_price');
});

test('écrans : colonnes demandées, champs modifiables, prix modifiable dans /admin', () => {
  const js = readFileSync(new URL('../public/assets/js/event/admin.js', import.meta.url), 'utf8');
  assert.match(js, /const STOCK_HEAD = '<tr><th>SKU<\/th><th>Création<\/th><th class="num">Prix de vente<\/th><th class="num">Boutique<\/th><th class="num">Vendues<\/th><th class="num">Disponibles<\/th><\/tr>'/);
  for (const a of ['data-boutique', 'data-vendues', 'data-prix', "'admin/stock-soiree'", "'admin/prix'"]) assert.ok(js.includes(a), a);
  assert.doesNotMatch(js, /<th class="num">Allouées<\/th>|<th class="num">Physique<\/th>|Retenu \(réservations\)/);
  const adm = readFileSync(new URL('../public/assets/js/admin.js', import.meta.url), 'utf8');
  assert.ok(adm.includes("api('prix', { slug, prix: px.value })"));
});

test('/admin → Pièces : tri (ordre du site, prénom A→Z / Z→A, référence, collection), choix gardé', () => {
  const adm = readFileSync(new URL('../public/assets/js/admin.js', import.meta.url), 'utf8');
  assert.match(adm, /const TRIS = \{ site: 'Ordre du site', az: 'Prénom A → Z', za: 'Prénom Z → A'/);
  assert.ok(adm.includes("<tbody>${piecesTriees().map((p) =>"), 'la liste utilise le tri choisi');
  assert.ok(adm.includes("localStorage.setItem('mg-admin-tri', triPieces)"));
});

test('15/12 : prix modifié → date du dernier changement (✓ vert) ; rien si le prix est inchangé ; jamais dans l’API publique', async () => {
  assert.equal(db.getProduct('lucie').prixModifieLe, null);
  D.setPrix(ref('lucie'), db.getProduct('lucie').prix, admin);
  assert.equal(db.getProduct('lucie').prixModifieLe, null, 'même prix : pas de date');
  D.setPrix(ref('lucie'), 61, admin);
  const date = db.getProduct('lucie').prixModifieLe; assert.ok(date && Date.now() - Date.parse(date) < 60000);
  assert.equal(D.overview().stock.find((s) => s.sku === ref('lucie'))?.priceChangedAt ?? date, date);
  const { publicProduct } = await import('../server/catalogue.mjs');
  assert.ok(!('prixModifieLe' in publicProduct(db.getProduct('lucie'))));
  assert.ok(readFileSync(new URL('../public/assets/js/admin.js', import.meta.url), 'utf8').includes('✓ modifié le'));
  assert.ok(readFileSync(new URL('../public/assets/js/event/admin.js', import.meta.url), 'utf8').includes('✓ modifié le'));
});

test('15/12 soir : « Boutique » 1 et « Vendues » 1 acceptés même avec une commande en cours (Aliah) ; plus de relèvement automatique', () => {
  const ouvert = db.getDb().prepare("SELECT id FROM events WHERE status = 'open'").get(); if (ouvert) D.closeEvent(ouvert.id, admin, { force: true });   // un seul événement ouvert à la fois
  const ev = D.createEvent({ name: 'Répétition 2', slug: 'rep2-1612', startsAt: T0, endsAt: T0 + 3 * 3600000, mode: 'rehearsal' }, admin); D.openEvent(ev, admin);
  D.setStockSoiree(ev, ref('lucie'), { boutique: 2, vendues: 1 }, admin);
  D.createReservation({ firstName: 'Ana', timing: 'later', method: 'card', items: [{ sku: ref('lucie'), qty: 1 }], idemKey: key() });
  assert.deepEqual([av(ev, 'lucie').allocated, av(ev, 'lucie').sold, av(ev, 'lucie').reserved, av(ev, 'lucie').available], [2, 1, 1, 0]);
  D.setStockSoiree(ev, ref('lucie'), { boutique: 1 }, admin);   // refusé avant ce correctif (une commande en cours retenait la pièce)
  assert.deepEqual([av(ev, 'lucie').allocated, av(ev, 'lucie').sold, av(ev, 'lucie').reserved], [1, 1, 1]);
  assert.equal(Math.max(0, av(ev, 'lucie').allocated - av(ev, 'lucie').sold), 0, 'Disponibles = Boutique − Vendues = 0');
  D.setStockSoiree(ev, ref('lucie'), { vendues: 3 }, admin);   // « Vendues » seule : « Boutique » suit, sans ajouter les commandes en cours
  assert.deepEqual([av(ev, 'lucie').allocated, av(ev, 'lucie').sold], [3, 3]);
  assert.throws(() => D.setStockSoiree(ev, ref('lucie'), { boutique: 2 }, admin), (e) => e.code === 'below_sold');
  const js = readFileSync(new URL('../public/assets/js/event/admin.js', import.meta.url), 'utf8');
  assert.ok(js.includes('st-ligne-msg'), 'message affiché sur la ligne modifiée');
  assert.ok(js.includes('s.reserved > dispo') && js.includes('pas assez en stock'), 'avertissement seulement en cas de conflit réel');
  D.closeEvent(ev, admin, { force: true });
});

test('15/12 : onglet Stock — retenues ni affichées ni déduites (Disponibles = Boutique − Vendues)', () => {
  const js = readFileSync(new URL('../public/assets/js/event/admin.js', import.meta.url), 'utf8');
  assert.ok(js.includes('const dispo = Math.max(0, s.allocated - s.sold)'));
  assert.doesNotMatch(js, /retenue\(s\)<\/small>/);
  assert.ok(js.includes('<b>Disponibles</b> = Boutique − Vendues.'));
});

test('15/12 soir : Agnie devient Annie (slug et référence gardés) ; Jackie ajoutée avec ses 4 photos', async () => {
  const { existsSync } = await import('node:fs');
  const cat = JSON.parse(readFileSync(new URL('../data/catalogue.json', import.meta.url), 'utf8'));
  const annie = cat.produits.find((p) => p.slug === 'agnie'); assert.equal(annie.nom, 'Annie'); assert.equal(annie.ref, 'MG-043');
  assert.ok(!cat.produits.some((p) => p.nom === 'Agnie'));
  const jackie = cat.produits.find((p) => p.slug === 'jackie'); assert.equal(jackie.nom, 'Jackie'); assert.equal(jackie.actif, true);
  assert.deepEqual(jackie.images.map((i) => i.id), ['ensemble', 'vue-1', 'vue-2', 'porte-1']);
  for (const im of jackie.images) for (const f of [im.src, im.src.replace('.webp', '-480.webp')]) assert.ok(existsSync(new URL('../public/' + f, import.meta.url)), f);
});

test('15/12 soir : répétition en stock lié — Stock de l’événement ↔ stock de la boutique dans les deux sens ; effacement rend les ventes de test', () => {
  const ouvert = db.getDb().prepare("SELECT id FROM events WHERE status = 'open'").get(); if (ouvert) D.closeEvent(ouvert.id, admin, { force: true });
  const ev = D.createEvent({ name: 'Répétition liée', slug: 'rep-liee-1612', startsAt: T0, endsAt: T0 + 3 * 3600000, mode: 'rehearsal', stockMode: 'shared' }, admin);
  assert.equal(db.getDb().prepare('SELECT stock_mode FROM events WHERE id = ?').get(ev).stock_mode, 'shared');
  D.openEvent(ev, admin);
  const avant = stock('nala');                                   // 5
  // vente privée → boutique : « Boutique » 5→4 avec « Vendues » 0 retire une pièce du vrai stock
  D.setStockSoiree(ev, ref('nala'), { boutique: avant - 1 }, admin);
  assert.equal(stock('nala'), avant - 1, 'stock de la boutique baissé');
  // boutique → vente privée : le stock du site est corrigé (admin boutique) et l'onglet Stock le montre aussitôt
  db.getDb().prepare('UPDATE produits SET stock = ? WHERE ref = ?').run(avant + 2, ref('nala'));
  assert.deepEqual([av(ev, 'nala').allocated, av(ev, 'nala').sold, av(ev, 'nala').available], [avant + 2, 0, avant + 2]);
  // « Vendues » 1 → le stock du site baisse d'une pièce
  D.setStockSoiree(ev, ref('nala'), { vendues: 1 }, admin);
  assert.equal(stock('nala'), avant + 1);
  // une vente de test à la caisse baisse le vrai stock ; l'effacement de la répétition le rend (la correction « Vendues » reste)
  const r = D.createReservation({ firstName: 'Essai', timing: 'later', method: 'card', items: [{ sku: ref('nala'), qty: 2 }], idemKey: key() });
  D.startCashin(r.reservationId, admin); D.confirmPayment({ id: r.reservationId, method: 'cash', amountCents: res(r.reservationId).total_cents, idemKey: key() }, admin);
  assert.equal(stock('nala'), avant - 1, 'la vente de test a baissé le vrai stock');
  D.resetRehearsal(ev, admin);
  assert.equal(stock('nala'), avant + 1, 'ventes de test rendues au stock de la boutique');
  assert.equal(db.getDb().prepare('SELECT COUNT(*) AS n FROM reservations WHERE event_id = ?').get(ev).n, 0);
  // une ancienne répétition en lot séparé n'est pas affectée (stock réel jamais touché)
  D.closeEvent(ev, admin, { force: true });
  const sep = D.createEvent({ name: 'Répétition séparée', slug: 'rep-sep-1612', startsAt: T0, endsAt: T0 + 3 * 3600000, mode: 'rehearsal' }, admin); D.openEvent(sep, admin);
  const s0 = stock('nala'); D.setStockSoiree(sep, ref('nala'), { boutique: 1 }, admin); assert.equal(stock('nala'), s0, 'lot séparé : stock réel intact');
  D.closeEvent(sep, admin, { force: true });
  const js = readFileSync(new URL('../public/assets/js/event/admin.js', import.meta.url), 'utf8');
  assert.ok(js.includes("mode: 'rehearsal', stockMode: 'shared'"), 'la répétition créée depuis l’administration partage le stock');
});
