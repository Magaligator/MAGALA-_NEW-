// Couleur épuisée (ex. Anissa blanche) : reste VISIBLE (photos + pastille « Épuisée ») mais ne s'achète plus (panier, commandes, vente privée) ; l'historique reste (16/12 puis 17/12/2026)
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, commande } from './helpers.mjs';
import { teintes, teintesDispo, couleurEpuisee, imagesVisibles } from '../public/assets/js/teintes.js';
import { publicProduct } from '../server/catalogue.mjs';
const db = freshDb();
const im = (id, label) => ({ id, label, src: `assets/img/ivoire/anissa/${id}.webp` });
const images = [im('ensemble', 'Blanc'), im('vue-1', 'Blanc'), im('vue-2', 'Bleu'), im('vue-6', 'Noir'), im('porte-1', 'Portée — blanc'), im('porte-2', 'Portée — noir')];
db.upsertProduct({ slug: 'anissa', nom: 'Anissa', collection: 'essentielles', type: 'pendantes', prix: 39, stock: 8, description: 'd', couleurs: ['blanc', 'bleu', 'noir'], images, couleursEpuisees: ['blanc'] });

test('teintes : la couleur épuisée est connue (historique) mais n’est plus proposée', () => {
  const p = db.getProduct('anissa');
  assert.deepEqual(teintes(p).map((t) => [t.nom, !!t.epuisee]), [['Blanc', true], ['Noir', false], ['Bleu', false]].sort((a, b) => teintes(p).findIndex((t) => t.nom === a[0]) - teintes(p).findIndex((t) => t.nom === b[0])));
  assert.deepEqual(teintesDispo(p).map((t) => t.nom).sort(), ['Bleu', 'Noir']);
  assert.equal(couleurEpuisee(p, 'Blanc'), true); assert.equal(couleurEpuisee(p, 'Bleu'), false);
});
test('boutique publique : la couleur épuisée reste visible (photos, pastille) mais n’est plus filtrable ; Anissa garde le blanc en premier puis noir, bleu (24/12/2026)', () => {
  const pub = publicProduct(db.getProduct('anissa'));
  assert.ok(pub.images.some((i) => /blanc/i.test(i.label)), 'photos blanches conservées');
  assert.equal(pub.images[0].id, 'ensemble', 'la première photo reste la blanche, même épuisée (demande de Magali)');
  assert.deepEqual(teintes(pub).map((x) => x.cle), ['blanc', 'noir', 'bleu'], 'ordre des pastilles : blanc, noir, bleu');
  assert.deepEqual(pub.images.slice(-2).map((i) => i.id), ['porte-1', 'porte-2'], 'les photos portées restent à la fin');
  assert.ok(!pub.couleurs.includes('blanc'), 'plus proposée au filtre'); assert.deepEqual(pub.couleursEpuisees, ['blanc']);
  const t = teintes(pub); assert.equal(t.find((x) => x.nom === 'Blanc').epuisee, true); assert.equal(t.find((x) => x.nom === 'Bleu').epuisee, false);
  assert.equal(imagesVisibles(db.getProduct('anissa'))[0].id, 'vue-2');
});
test('données structurées : ProductGroup, variante blanche en OutOfStock, les autres en InStock', async () => {
  const { productLd } = await import('../server/seo.mjs');
  const ld = productLd(publicProduct(db.getProduct('anissa')), { collections: [] }, 'https://x/og.jpg');
  assert.equal(ld['@type'], 'ProductGroup'); assert.equal(ld.variesBy, 'https://schema.org/color');
  const dispo = Object.fromEntries(ld.hasVariant.map((v) => [v.color, v.offers.availability.split('/').pop()]));
  assert.equal(dispo.Blanc, 'OutOfStock'); assert.equal(dispo.Bleu, 'InStock'); assert.equal(dispo.Noir, 'InStock');
});
test('commande : Blanc refusée (409, rien n’est modifié), Bleu acceptée', () => {
  const avant = db.getProduct('anissa').stock;
  assert.throws(() => db.createOrder(commande([{ slug: 'anissa', qty: 1, couleur: 'Blanc' }])), (e) => e.code === 'couleur' && /n’est plus disponible/.test(e.message));
  assert.equal(db.getProduct('anissa').stock, avant);
  const r = db.createOrder(commande([{ slug: 'anissa', qty: 1, couleur: 'Bleu' }]));
  assert.equal(r.commande.lignes[0].nom, 'Anissa — Bleu');
});
test('réversible : décocher la couleur la remet en vente', () => {
  db.upsertProduct({ ...db.getProduct('anissa'), couleursEpuisees: [] });
  assert.equal(couleurEpuisee(db.getProduct('anissa'), 'Blanc'), false);
  assert.equal(db.createOrder(commande([{ slug: 'anissa', qty: 1, couleur: 'Blanc' }])).commande.lignes[0].nom, 'Anissa — Blanc');
});
test('la vente privée refuse aussi la couleur épuisée', async () => {
  db.upsertProduct({ ...db.getProduct('anissa'), couleursEpuisees: ['blanc'] });
  const G = await import('../server/event/guest.mjs');
  assert.throws(() => G.couleurOf(db.getDb(), db.getProduct('anissa').ref, 'Blanc'), (e) => e.code === 'couleur_epuisee');
  assert.equal(G.couleurOf(db.getDb(), db.getProduct('anissa').ref, 'Noir'), 'Noir');
});
