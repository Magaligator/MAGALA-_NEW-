// 16/12/2026 — Contrôle croisé de TOUTES les interfaces pour une création proposée en plusieurs couleurs :
// boutique en ligne (commande, annulation), sélection de la soirée (réservation), caisse (paiement), onglet Stock (vendues par couleur), affichage public.
// Règle : un seul stock par création (produits.stock) ; la couleur choisie suit la ligne de commande ; chaque interface voit le même chiffre au même instant.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { freshDb, commande } from './helpers.mjs';
import { config } from '../server/config.mjs';
import * as D from '../server/event/domain.mjs';
import * as A from '../server/event/auth.mjs';
import * as G from '../server/event/guest.mjs';

config.outboxDir = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-synchro-couleurs-')), 'outbox');
const T0 = Date.parse('2026-12-11T20:30:00+01:00'); D.setClock(() => T0);
const db = freshDb();
const im = (id, label) => ({ id, label, src: `assets/img/ivoire/anissa/${id}.webp` });
db.upsertProduct({ slug: 'anissa', nom: 'Anissa', collection: 'essentielles', type: 'pendantes', prix: 39, stock: 5, description: 'x', personnalite: 'y',
  images: [im('ensemble', 'Blanc'), im('vue-1', 'Bleu'), im('vue-2', 'Noir')] });
const SKU = db.getProduct('anissa').ref;
const mk = (u, roles) => { const id = A.createStaff({ username: u, displayName: u, roles, password: 'motdepasse-test' }); return db.getDb().prepare('SELECT * FROM staff_users WHERE id = ?').get(id); };
const admin = mk('adm', ['administration']); const caisse = mk('cai', ['caisse']);
const evId = D.createEvent({ name: 'Vente privée', venue: 'Salle', startsAt: T0 - 3600000, endsAt: T0 + 6 * 3600000, mode: 'live', stockMode: 'shared' }, admin); D.openEvent(evId, admin);

const reel = () => db.getProduct('anissa').stock;                                           // base : la source de vérité
const site = () => db.listProductsPublic().find((p) => p.slug === 'anissa').stock;          // ce que voit le site (réel − retenu)
const fiche = () => db.getProductPublic('anissa').stock;                                    // fiche produit
const evt = () => D.availabilityMap(db.getDb(), evId).get(SKU).available;                   // sélection de la soirée
const ligneStock = () => D.overview().stock.find((s) => s.sku === SKU);                     // onglet Stock de l'administration
const tous = (n, msg) => { assert.equal(reel(), n, 'base ' + msg); assert.equal(site(), n, 'site ' + msg); assert.equal(fiche(), n, 'fiche ' + msg); assert.equal(evt(), n, 'soirée ' + msg); assert.equal(ligneStock().available, n, 'administration ' + msg); };

test('départ : tous les écrans voient le même stock (5) et les trois couleurs', () => {
  tous(5, 'départ');
  assert.deepEqual(ligneStock().couleurs.map((c) => c.nom), ['Blanc', 'Bleu', 'Noir']);
});

let cmd1;
test('commande en ligne Bleu + Noir : deux lignes de couleur, stock 3 partout', () => {
  cmd1 = db.createOrder(commande([{ slug: 'anissa', qty: 1, couleur: 'Bleu' }, { slug: 'anissa', qty: 1, couleur: 'Noir' }])).commande;
  assert.deepEqual(cmd1.lignes.map((l) => [l.nom, l.qty]), [['Anissa — Bleu', 1], ['Anissa — Noir', 1]]);
  tous(3, 'après commande en ligne');
});

let resa;
test('sélection de la soirée : 2 blanches RETENUES → site, fiche et commandes en ligne les voient réservées', () => {
  const { session: s } = G.identify({ firstName: 'Léa', lastName: 'Martin', email: 'lea@example.com' });
  G.setItem(s, SKU, 2, 'Blanc');
  resa = D.createReservation({ session: db.getDb().prepare('SELECT * FROM event_sessions WHERE id = ?').get(s.id), phone: '079 111 22 33', requireContact: true, idemKey: 'synchro-couleurs-0001' });
  assert.equal(reel(), 3, 'rien n’est payé : le stock réel ne bouge pas');
  assert.equal(site(), 1); assert.equal(fiche(), 1); assert.equal(evt(), 1);
  assert.throws(() => db.createOrder(commande([{ slug: 'anissa', qty: 2, couleur: 'Bleu' }])), (e) => e.status === 409 && e.fields.manque[0].disponible === 1);
  assert.equal(db.createOrder(commande([{ slug: 'anissa', qty: 1, couleur: 'Bleu' }])).commande.lignes[0].nom, 'Anissa — Bleu');   // la dernière pièce libre se vend une fois
  assert.equal(site(), 0); assert.equal(reel(), 2);
});

test('paiement à la caisse : les blanches sortent du stock, « Vendues par couleur » les compte, plus rien ne bouge côté boutique', () => {
  const r = db.getDb().prepare('SELECT * FROM reservations WHERE id = ?').get(resa.reservationId);
  D.startCashin(resa.reservationId, caisse);
  D.confirmPayment({ id: resa.reservationId, method: 'cash', amountCents: r.total_cents, idemKey: 'synchro-couleurs-0002' }, caisse);
  assert.equal(reel(), 0); assert.equal(site(), 0); assert.equal(fiche(), 0); assert.equal(ligneStock().available, 0);
  const l = ligneStock(); assert.equal(l.couleurs.find((c) => c.nom === 'Blanc').vendues, 2, '2 blanches vendues à la soirée');
  assert.equal(l.sold, 2);
});

test('annulation d’une commande en ligne : les 2 pièces (bleue + noire) reviennent pour la boutique ET pour la soirée', () => {
  db.setOrderStatus(cmd1.id, 'annulee');
  assert.equal(reel(), 2); assert.equal(site(), 2); assert.equal(fiche(), 2); assert.equal(evt(), 2); assert.equal(ligneStock().available, 2);
  try { db.setOrderStatus(cmd1.id, 'annulee'); } catch { /* refus ou sans effet : les deux conviennent */ }
  assert.equal(reel(), 2, 'une annulation ne rend pas le stock deux fois');
});

test('correction manuelle « Vendues par couleur » : le total vendu et le stock de la boutique suivent', () => {
  D.setVenduesCouleurs(evId, SKU, { Blanc: 1 }, admin);   // une blanche de moins (retour)
  assert.equal(ligneStock().couleurs.find((c) => c.nom === 'Blanc').vendues, 1);
  assert.equal(reel(), 3); assert.equal(site(), 3); assert.equal(evt(), 3); assert.equal(fiche(), 3);
  D.closeEvent(evId, admin, { force: true });
  assert.equal(reel(), 3, 'la clôture ne modifie pas le stock en mode lié');
});
