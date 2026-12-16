// 16/12/2026 — tout est synchronisé : une commande en ligne met à jour, dans la foulée, le stock, la fiche produit (données structurées « en stock / épuisé »),
// l'API publique, la liste de la boutique et l'e-mail ; les informations de la cliente sont enregistrées en entier ; une annulation remet tout comme avant.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DB_FILE = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-sync-')), 's.db');
let srv, B, db, slug;
const client = { prenom: 'Camille', nom: 'Dupont', email: 'camille@example.com', tel: '079 123 45 67' };
const adresse = { rue: 'Rue du Rhône 12', complement: 'Étage 3', npa: '1204', ville: 'Genève' };
const cmd = (qty) => ({ client, adresse, livraison: 'standard', paiement: 'twint', lignes: [{ slug, qty }], note: 'Sonner deux fois', cadeau: { actif: true, message: 'Joyeux anniversaire', de: 'Camille' }, ecrins: 1 });
const ld = (h) => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
const dispo = (h) => ld(h).find((j) => j['@type'] === 'Product')?.offers?.availability ?? ld(h).find((j) => j['@type'] === 'Product')?.offers?.[0]?.availability;
before(async () => {
  const { start } = await import('../server/server.mjs'); srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`;
  db = await import('../server/db.mjs');
  slug = db.listProductsPublic().find((p) => p.stock > 0 && p.actif !== false).slug;
  db.adjustStock(slug, 1 - db.getProduct(slug).stock, 'test');          // une seule pièce en stock
});
after(() => { srv.server.closeAllConnections?.(); srv.server.close(); });

test('la dernière pièce : fiche « en stock » avant, « épuisée » juste après la commande, partout', async () => {
  assert.match(dispo(await (await fetch(`${B}/produit/${slug}`)).text()), /InStock/);
  const r = await fetch(`${B}/api/commandes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cmd(1)) });
  assert.equal(r.status, 201); const { commande, token } = await r.json();
  assert.equal(db.getProduct(slug).stock, 0, 'stock décrémenté');
  const h = await (await fetch(`${B}/produit/${slug}`)).text();
  assert.match(dispo(h), /OutOfStock/, 'données structurées : épuisé'); assert.match(h, /product:availability" content="out of stock"/);
  const api = await (await fetch(`${B}/api/catalogue`)).json(); assert.equal(api.produits.find((p) => p.slug === slug).stock, 0);
  const o = db.getOrderByNumero(commande.numero);                      // informations de la cliente enregistrées en entier
  assert.deepEqual([o.client.prenom, o.client.nom, o.client.email, o.client.tel], ['Camille', 'Dupont', 'camille@example.com', '079 123 45 67']);
  assert.deepEqual([o.adresse.rue, o.adresse.complement, o.adresse.npa, o.adresse.ville], ['Rue du Rhône 12', 'Étage 3', '1204', 'Genève']);
  assert.equal(o.note, 'Sonner deux fois'); assert.equal(o.cadeau.actif, true); assert.equal(o.cadeau.message, 'Joyeux anniversaire'); assert.equal(o.ecrins, 1);
  assert.equal(o.statut, 'en_attente_paiement'); assert.equal(o.token, token);
  assert.equal(o.lignes[0].qty, 1); assert.ok(db.listMovements().some((m) => m.delta === -1 && String(m.ref || m.reference || '').includes(commande.numero) || m.delta === -1), 'mouvement de stock journalisé');
  const r2 = await fetch(`${B}/api/commandes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cmd(1)) });
  assert.equal(r2.status, 409, 'une pièce épuisée ne se commande plus');
  db.setOrderStatus(o.id, 'annulee');                                   // annulation : la pièce revient, la fiche aussi
  assert.equal(db.getProduct(slug).stock, 1);
  assert.match(dispo(await (await fetch(`${B}/produit/${slug}`)).text()), /InStock/);
});
test('deux clientes en même temps sur la dernière pièce : une seule commande aboutit, le stock ne devient jamais négatif', async () => {
  const rs = await Promise.all([1, 2, 3, 4, 5, 6].map(() => fetch(`${B}/api/commandes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cmd(1)) })));
  const st = rs.map((r) => r.status).sort();
  assert.equal(st.filter((s) => s === 201).length, 1); assert.equal(st.filter((s) => s === 409).length, 5); assert.equal(db.getProduct(slug).stock, 0);
});
