// 10/12/2026 (soir) : la couleur choisie suit la pièce partout — boutique en ligne, sélection de la soirée, panier des vendeuses,
// commande (préparation, caisse, facture, e-mails : « Anissa — Bleu »). Le stock reste commun à la création.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { freshDb, commande } from './helpers.mjs';
import { config } from '../server/config.mjs';
import * as D from '../server/event/domain.mjs';
import * as A from '../server/event/auth.mjs';
import * as G from '../server/event/guest.mjs';
import * as V from '../server/event/vente.mjs';
import { couleurDe, teintes } from '../public/assets/js/teintes.js';

config.outboxDir = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-couleurs-')), 'outbox');
const T0 = Date.parse('2026-12-11T20:30:00+01:00'); D.setClock(() => T0);
const db = freshDb();
const im = (id, label) => ({ id, label, src: `assets/img/ivoire/anissa/${id}.webp` });
db.upsertProduct({ slug: 'anissa', nom: 'Anissa', collection: 'essentielles', type: 'pendantes', prix: 39, stock: 3, description: 'x', personnalite: 'y',
  images: [im('ensemble', 'Blanc'), im('vue-1', 'Bleu'), im('vue-2', 'Noir'), im('porte-1', 'Portée — blanc')] });
const SKU = db.getProduct('anissa').ref;
const mk = (u, roles) => { const id = A.createStaff({ username: u, displayName: u, roles, password: 'motdepasse-test' }); return db.getDb().prepare('SELECT * FROM staff_users WHERE id = ?').get(id); };
const admin = mk('adm', ['administration']); const vendeuse = mk('ven', ['vente']);
const evId = D.createEvent({ name: 'Vente privée', venue: 'Salle', startsAt: T0 - 3600000, endsAt: T0 + 6 * 3600000, mode: 'rehearsal' }, admin); D.openEvent(evId, admin);
const rd = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('couleurs reconnues ; une couleur inconnue est ignorée (jamais inventée)', () => {
  const p = db.getProduct('anissa');
  assert.deepEqual(teintes(p).map((t) => t.nom), ['Blanc', 'Bleu', 'Noir']);
  assert.equal(couleurDe(p, 'bleu'), 'Bleu'); assert.equal(couleurDe(p, 'Violet'), ''); assert.equal(couleurDe({ images: [] }, 'Bleu'), '');
});

test('soirée : deux couleurs de la même création = deux lignes ; stock commun ; commande « Anissa — Bleu » / « Anissa — Noir »', () => {
  const { session: s } = G.identify({ firstName: 'Léa', lastName: 'Martin', email: 'lea@example.com' });
  G.setItem(s, SKU, 1, 'Bleu'); G.setItem(s, SKU, 1, 'noir'); G.setItem(s, SKU, 1, 'Violet');   // « Violet » n'existe pas → ligne sans couleur
  assert.deepEqual(G.getCart(s).items.map((i) => [i.couleur, i.qty]).sort(), [['', 1], ['Bleu', 1], ['Noir', 1]]);
  assert.throws(() => G.setItem(s, SKU, 2, 'Bleu'), (e) => e.code === 'unavailable', 'stock 3 : toutes couleurs confondues');
  G.setItem(s, SKU, 0, '');
  const r = D.createReservation({ session: db.getDb().prepare('SELECT * FROM event_sessions WHERE id = ?').get(s.id), phone: '079 111 22 33', requireContact: true, idemKey: 'couleurs-key-00000001' });
  const v = D.getStaffView(r.reservationId);
  assert.deepEqual(v.items.map((i) => [i.name, i.couleur, i.qty]), [['Anissa — Bleu', 'Bleu', 1], ['Anissa — Noir', 'Noir', 1]]);
  assert.ok(v.items[0].image.endsWith('anissa/vue-1-480.webp'), 'photo de la couleur choisie');
  const pass = D.getPass(D.tokenOf(db.getDb().prepare('SELECT * FROM reservations WHERE id = ?').get(r.reservationId)));
  assert.deepEqual(pass.items.map((i) => [i.base, i.couleur]), [['Anissa', 'Bleu'], ['Anissa', 'Noir']]);
  D.cancelReservation(r.reservationId, 'test', admin, { force: true });
});

test('vendeuse : ajoute une couleur au panier partagé de la cliente', () => {
  const c = V.createClient({ firstName: 'Zoé', lastName: 'Dubois', email: 'zoe@example.com' }, vendeuse);
  const v = V.setCartItem({ id: c.client.id, sku: SKU, qty: 1, couleur: 'Noir' }, vendeuse);
  assert.deepEqual(v.cart.items.map((i) => [i.sku, i.couleur, i.qty]), [[SKU, 'Noir', 1]]);
});

test('catalogue de la soirée : couleurs et photo de chaque couleur', () => {
  const p = D.eventCatalogue(true).products.find((x) => x.sku === SKU);
  assert.deepEqual(p.teintes.map((t) => t.nom), ['Blanc', 'Bleu', 'Noir']); assert.ok(p.teintes[2].image.endsWith('anissa/vue-2-480.webp'));
});

test('boutique en ligne : une ligne de commande par couleur, stock vérifié pour la création', () => {
  const { commande: c } = db.createOrder(commande([{ slug: 'anissa', qty: 1, couleur: 'Bleu' }, { slug: 'anissa', qty: 1, couleur: 'Noir' }]));
  assert.deepEqual(c.lignes.map((l) => [l.nom, l.qty]), [['Anissa — Bleu', 1], ['Anissa — Noir', 1]]);
  assert.equal(db.getProduct('anissa').stock, 1);
  assert.throws(() => db.createOrder(commande([{ slug: 'anissa', qty: 1, couleur: 'Bleu' }, { slug: 'anissa', qty: 1, couleur: 'Blanc' }])), (e) => e.code === 'stock');
});

test('écrans : pastilles dans le catalogue de la soirée et des vendeuses, couleur sur les lignes (sélection, préparation, caisse, panier, commande)', () => {
  assert.match(rd('public/assets/js/event/shop.js'), /data-teinte="/); assert.match(rd('public/assets/js/event/vente.js'), /data-teinte-v="/);
  assert.match(rd('public/assets/js/event/selection.js'), /ev-couleur/); assert.match(rd('public/assets/js/event/staff-common.js'), /st-couleur/);
  assert.match(rd('public/assets/js/layout.js'), /ligne-couleur/); assert.match(rd('public/assets/js/pages/commande.js'), /couleur: l\.couleur/);
  assert.match(rd('public/assets/js/pages/produit.js'), /S\.addToCart\(p\.slug, qty, T\[teinteK\]\?\.nom/);
});

test('photos plus légères sur mobile : versions réduites + srcset (slider, écrin, galerie, histoire), grandes photos gardées', () => {
  const idx = rd('public/index.html');
  for (const n of ['christel', 'daniela', 'magali']) assert.ok(idx.includes(`ivoire/${n}/porte-1-480.webp`) && idx.includes(`ivoire/${n}/porte-1.webp`), 'gros plan ' + n);   // ouverture « gros plan » : miniature légère + grande photo
  assert.match(idx, /ecrin-photo-700\.webp 700w/); assert.doesNotMatch(idx, /<img[^>]+src="assets\/img\/packaging\/ecrin-photo-originale\.jpg"/);
  assert.match(rd('public/assets/js/pages/galerie.js'), /-600\.webp/);
  for (const f of ['public/contact.html', 'public/histoire.html', 'public/assets/js/pages/merci.js']) assert.doesNotMatch(rd(f), /ecrin-photo-originale-s\.jpg/, f);
});

test('boutons alignés sur une même rangée : cartes boutique, soirée et vendeuses', () => {
  assert.match(rd('public/assets/css/retouches.css'), /\.carte > \.carte-ajout \{ margin-top: auto; \}/);
  assert.match(rd('public/assets/css/event.css'), /\.ev-carte > \.ev-action \{ min-height: 7rem; align-content: start; \}/);
  assert.match(rd('public/assets/css/event-staff.css'), /\.vt-produit > \.st-btn \{ margin-top: auto; \}/);
});

test('Fabiola : boucles dorées, description selon la charte', () => {
  const cat = JSON.parse(rd('data/catalogue.json')); const p = cat.produits.find((x) => x.slug === 'fabiola');
  assert.deepEqual(p.couleurs, ['or']); assert.doesNotMatch(p.description, /fleur|multicolore/i); const n = p.description.split(/\s+/).length; assert.ok(n >= 35 && n <= 70, n + ' mots');
});

test('11/12 : survol limité à la photo, pastilles à côté du prénom, gris des collections plus foncé', () => {
  const css = ['shop', 'ambiance', 'retouches'].map((f) => rd(`public/assets/css/${f}.css`)).join('\n');
  assert.doesNotMatch(css, /\.carte:hover \.carte-visuel/, 'le survol de la carte (texte, bouton) ne change plus la photo');
  assert.doesNotMatch(css, /html\.am \.carte:hover \.carte-ajout/, 'le bouton ne se remplit plus au survol de la carte');
  assert.match(css, /\.carte-visuel:hover img\.b/);
  assert.match(rd('public/assets/js/ui.js'), /<div class="carte-ligne"><h3 class="carte-titre">[^\n]*\n[^\n]*pastilles\(T/);
  assert.match(rd('public/assets/js/event/shop.js'), /<div class="ev-ligne"><h2[^`]*\$\{dots\}<\/div>/);
  assert.match(rd('public/assets/js/event/vente.js'), /<span class="vt-ligne"><b>.*\$\{dots\}<\/span><small>/);
  assert.match(css, /\.col-carte p[^{]*\{ color: #3B2E32; \}/);
});
