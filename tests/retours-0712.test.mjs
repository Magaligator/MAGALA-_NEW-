// Demandes de retour (07/12/2026) : 3 jours après réception, articles, motif, photos ; traitement manuel dans l'administration.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const tmp = mkdtempSync(path.join(os.tmpdir(), 'magalai-retours-'));
process.env.DB_FILE = path.join(tmp, 'test.db'); process.env.ADMIN_PASSWORD = 'secret-test';
const { start } = await import('../server/server.mjs');
const { config } = await import('../server/config.mjs'); config.outboxDir = path.join(tmp, 'outbox');
const db = await import('../server/db.mjs');
const RT = await import('../server/retours.mjs');
let srv, B, adm;
// photo minuscule mais authentique (PNG 1×1)
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
before(async () => {
  srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`;
  const r = await fetch(B + '/api/admin/connexion', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ motDePasse: 'secret-test' }) }); adm = r.headers.get('set-cookie').split(';')[0];
});
after(() => { srv.server.closeAllConnections?.(); srv.server.close(); });
const post = async (p, body, cookie) => { const r = await fetch(B + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
function commande({ email = 'claire.test@example.com', livreeIlYa = null } = {}) {
  const d = db.getDb(); const p = db.listProducts().find((x) => x.stock > 0);
  const id = Number(d.prepare("INSERT INTO commandes (numero, token, statut, paiement, livraison, sous_total, frais, total, client, adresse, created_at, updated_at, livree_at) VALUES (NULL, 't', ?, 'twint', 'standard', 50, 0, 50, ?, '{}', ?, ?, ?)")
    .run(livreeIlYa == null ? 'expediee' : 'livree', JSON.stringify({ prenom: 'Claire', nom: 'Test', email }), new Date().toISOString(), new Date().toISOString(), livreeIlYa == null ? null : new Date(Date.now() - livreeIlYa).toISOString()).lastInsertRowid);
  const numero = `MG-2026-${String(9000 + id).padStart(4, '0')}`; d.prepare('UPDATE commandes SET numero = ? WHERE id = ?').run(numero, id);
  d.prepare('INSERT INTO commande_lignes (commande_id, slug, nom, prix, qty) VALUES (?,?,?,?,?)').run(id, p.slug, p.nom, p.prix, 2);
  return { numero, slug: p.slug, nom: p.nom, stock: p.stock };
}
const H = 3600000;

test('page publique servie, non indexée, liée depuis le pied de page et la livraison', async () => {
  const r = await fetch(B + '/retour'); assert.equal(r.status, 200); const h = await r.text(); assert.match(h, /retour\.js/); assert.match(h, /noindex/);
  assert.match(await (await fetch(B + '/assets/js/layout.js')).text(), /urlPage\('retour'\)/);
  assert.match(await (await fetch(B + '/livraison')).text(), /Faire une demande de retour/);
});

test('retrouver la commande : bon e-mail exigé, délai de 3 jours après RÉCEPTION', async () => {
  const c = commande({ livreeIlYa: 5 * H });
  assert.equal((await post('/api/retours/commande', { ref: c.numero, email: 'autre@example.com' })).status, 404);
  const ok = await post('/api/retours/commande', { ref: c.numero.toLowerCase(), email: 'CLAIRE.TEST@example.com ' }); assert.equal(ok.status, 200);
  assert.equal(ok.body.commande.items[0].qty, 2); assert.ok(!('email' in ok.body.commande));
  const pasRecue = commande(); assert.equal((await post('/api/retours/commande', { ref: pasRecue.numero, email: 'claire.test@example.com' })).body.code, 'pas_recue');
  const tard = commande({ livreeIlYa: 73 * H }); assert.equal((await post('/api/retours/commande', { ref: tard.numero, email: 'claire.test@example.com' })).body.code, 'delai_depasse');
});

test('envoyer : articles + motif + photos ; défectueux sans photo refusé ; fausse image refusée ; e-mails boutique et cliente ; aucune remise en stock', async () => {
  const c = commande({ livreeIlYa: 2 * H }); const base = { ref: c.numero, email: 'claire.test@example.com', items: [{ sku: c.slug, qty: 1 }], reason: 'Le fermoir est cassé à la réception.' };
  assert.equal((await post('/api/retours', { ...base, kind: 'defectueux' })).body.code, 'photos');
  assert.equal((await post('/api/retours', { ...base, kind: 'defectueux', photos: [{ data: Buffer.from('<script>alert(1)</script>').toString('base64') }] })).body.code, 'photos');
  assert.equal((await post('/api/retours', { ...base, kind: 'defectueux', items: [{ sku: c.slug, qty: 3 }], photos: [{ data: PNG }] })).body.code, 'articles');   // plus que commandé
  assert.equal((await post('/api/retours', { ...base, kind: 'autre', photos: [{ data: PNG }] })).body.code, 'motif');
  const r = await post('/api/retours', { ...base, kind: 'defectueux', photos: [{ data: 'data:image/png;base64,' + PNG }] });
  assert.equal(r.status, 201, JSON.stringify(r.body)); assert.match(r.body.ref, /^RT-\d{4}$/);
  assert.equal((await post('/api/retours', { ...base, kind: 'insatisfaction' })).body.code, 'deja');   // une seule demande ouverte par commande
  const mails = db.getDb().prepare("SELECT destinataire, type FROM emails WHERE ref = ?").all(r.body.ref).map((m) => m.type).sort(); assert.deepEqual(mails, ['retour-accuse', 'retour-demande']);
  assert.equal(db.listProducts().find((p) => p.slug === c.slug).stock, c.stock);   // aucune remise en stock automatique
  // administration
  assert.equal((await fetch(B + '/api/admin/retours')).status, 401);
  const L = await (await fetch(B + '/api/admin/retours', { headers: { cookie: adm } })).json(); const d = L.retours.find((x) => x.ref === r.body.ref);
  assert.equal(d.kind, 'defectueux'); assert.equal(d.status, 'nouvelle'); assert.equal(d.photos.length, 1); assert.deepEqual(d.items, [{ sku: c.slug, name: c.nom, qty: 1 }]);
  const ph = await fetch(B + `/api/admin/retour-photo?id=${d.photos[0]}`, { headers: { cookie: adm } }); assert.equal(ph.status, 200); assert.equal(ph.headers.get('content-type'), 'image/png');
  assert.equal((await fetch(B + `/api/admin/retour-photo?id=${d.photos[0]}`)).status, 401);
  const u = await post('/api/admin/retour', { id: d.id, status: 'acceptee', note: 'Échange proposé' }, adm); assert.equal(u.status, 200); assert.equal(u.body.retour.status, 'acceptee'); assert.ok(u.body.retour.decidedAt);
  assert.equal(db.listProducts().find((p) => p.slug === c.slug).stock, c.stock);   // accepter ne remet rien en stock
  // vente privée : distinction insatisfaction / défectueux conservée
  assert.deepEqual(Object.keys(RT.MOTIFS), ['insatisfaction', 'defectueux']);
});
