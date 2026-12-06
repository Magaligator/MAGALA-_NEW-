// Mise en ligne (Vercel / Infomaniak) : contrôle de santé, IP réelle derrière un relais, garde-fous de production,
// et vue d'ensemble unique (commandes du site + stock) dans l'administration de la vente privée.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const tmp = mkdtempSync(path.join(os.tmpdir(), 'magalai-depl-'));
process.env.DB_FILE = path.join(tmp, 'test.db'); process.env.ADMIN_PASSWORD = 'secret-test';
const { start } = await import('../server/server.mjs');
const { config, clientIp } = await import('../server/config.mjs');
config.outboxDir = path.join(tmp, 'outbox');
const A = await import('../server/event/auth.mjs');
let srv, B;
before(async () => { srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`; A.createStaff({ username: 'adm', displayName: 'Admin', roles: ['administration'], password: 'mot-de-passe-1' }); });
after(() => { srv.server.closeAllConnections?.(); srv.server.close(); });

test('/healthz : 200 quand le serveur et la base répondent, sans donnée personnelle', async () => {
  const r = await fetch(B + '/healthz'); assert.equal(r.status, 200);
  const j = await r.json(); assert.equal(j.ok, true); assert.deepEqual(Object.keys(j).sort(), ['at', 'mode', 'ok']);
  assert.match(r.headers.get('cache-control'), /no-store/);
});

test('IP réelle : lue dans X-Forwarded-For seulement si TRUST_PROXY=1', () => {
  const req = { headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }, socket: { remoteAddress: '10.0.0.1' } };
  delete process.env.TRUST_PROXY; assert.equal(clientIp(req), '10.0.0.1');
  process.env.TRUST_PROXY = '1'; assert.equal(clientIp(req), '203.0.113.7');
  assert.equal(clientIp({ headers: {}, socket: { remoteAddress: '10.0.0.1' } }), '10.0.0.1');
  delete process.env.TRUST_PROXY;
});

test('production : refuse de démarrer avec le mot de passe de démonstration', async () => {
  const keep = { dev: config.dev, pw: config.adminPassword, sec: config.sessionSecret };
  try {
    config.dev = false; config.adminPassword = 'magalai-demo'; config.sessionSecret = 'une-longue-phrase-secrete-pour-le-test';
    await assert.rejects(() => start({ port: 0, quiet: true }), /ADMIN_PASSWORD/);
    config.adminPassword = 'un-vrai-mot-de-passe'; config.sessionSecret = 'dev-secret-change-me';
    await assert.rejects(() => start({ port: 0, quiet: true }), /SESSION_SECRET/);
  } finally { config.dev = keep.dev; config.adminPassword = keep.pw; config.sessionSecret = keep.sec; }
});

test('vue d’ensemble : une commande du site apparaît dans l’administration de la vente privée, avec le stock', async () => {
  const cat = (await (await fetch(B + '/api/catalogue')).json()).produits.find((p) => p.stock > 0);
  const cmd = { client: { prenom: 'Camille', nom: 'Dupont', email: 'camille@example.com', tel: '0791234567' }, adresse: { rue: 'Rue du Rhône 12', npa: '1204', ville: 'Genève' }, livraison: 'standard', paiement: 'demo', lignes: [{ slug: cat.slug, qty: 1 }] };
  const o = await fetch(B + '/api/commandes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cmd) }); assert.equal(o.status, 201);
  const lg = await fetch(B + '/event/api/staff/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'adm', password: 'mot-de-passe-1' }) }); assert.equal(lg.status, 200);
  const cookie = lg.headers.get('set-cookie').split(';')[0];
  const ov = await (await fetch(B + '/event/api/admin/overview', { headers: { cookie } })).json();
  assert.ok(ov.shop, 'bloc boutique présent');
  assert.equal(ov.shop.orders.length, 1); assert.equal(ov.shop.orders[0].client, 'Camille Dupont'); assert.equal(ov.shop.orders[0].pieces, 1);
  assert.equal(ov.shop.counts.payee, 1); assert.ok(ov.shop.revenue > 0);
  assert.ok(ov.shop.stock.references > 0 && ov.shop.stock.units > 0);
  assert.equal((await fetch(B + '/event/api/admin/overview')).status === 200, false, 'sans connexion : refusé');
});
