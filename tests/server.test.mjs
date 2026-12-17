import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const tmp = mkdtempSync(path.join(os.tmpdir(), 'magalai-srv-'));
process.env.DB_FILE = path.join(tmp, 'test.db'); process.env.ADMIN_PASSWORD = 'secret-test';
const { start } = await import('../server/server.mjs');
const { config } = await import('../server/config.mjs');
config.outboxDir = path.join(tmp, 'outbox');
let srv, B;
before(async () => { srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`; });
after(() => { srv.server.closeAllConnections?.(); srv.server.close(); });
const post = (p, body, h = {}) => fetch(B + p, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) });
const cmd = (lignes) => ({ client: { prenom: 'Camille', nom: 'Dupont', email: 'camille@example.com', tel: '0791234567' }, adresse: { rue: 'Rue du Rhône 12', npa: '1204', ville: 'Genève' }, livraison: 'express', paiement: 'demo', lignes });

test('accueil : HTML rendu côté serveur avec H1, canonical et données structurées', async () => {
  const h = await (await fetch(B + '/')).text();
  assert.match(h, /<h1[^>]*>.*Every earring tells her story/s); assert.match(h, /<link rel="canonical" href="https:\/\/www\.magalai\.ch\/">/); assert.match(h, /"@type":"OnlineStore"/); assert.match(h, /href="\/boutique\/audacieuses"/);
});
test('fiche produit : meta, Product JSON-LD, contenu dans le HTML initial', async () => {
  const h = await (await fetch(B + '/produit/camila')).text();
  assert.match(h, /<title>Camila : boucles d’oreilles/); assert.match(h, /"@type":"Product"/); assert.match(h, /"price":"\d+\.00"/); assert.match(h, /Camila/);
});
test('redirections 301 et 404 corrects', async () => {
  for (const [from, to] of [['/index.html', '/'], ['/boutique.html', '/boutique'], ['/boutique/', '/boutique']]) { const r = await fetch(B + from, { redirect: 'manual' }); assert.equal(r.status, 301); assert.equal(r.headers.get('location'), to); }
  assert.equal((await fetch(B + '/produit/inconnu')).status, 404); assert.equal((await fetch(B + '/nimportequoi')).status, 404);
});
test('défi Let\u2019s Encrypt : redirigé vers le serveur de validation Infomaniak (certificat sur site Node.js)', async () => {
  const r = await fetch(B + '/.well-known/acme-challenge/abc_DEF-123', { redirect: 'manual' });
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), 'https://ssl-challenges.infomaniak.com/acme-challenge/abc_DEF-123');
  assert.equal((await fetch(B + '/.well-known/acme-challenge/../x', { redirect: 'manual' })).status === 302, false);
});
test('sitemap.xml et robots.txt', async () => { assert.match(await (await fetch(B + '/sitemap.xml')).text(), /produit\/camila/); assert.match(await (await fetch(B + '/robots.txt')).text(), /Disallow: \/admin/); });

test('commande complète : stock décrémenté, e-mails boutique + cliente + alerte rupture dans outbox/', async () => {
  const before = (await (await fetch(B + '/api/catalogue')).json()).produits.find((p) => p.slug === 'pascaline').stock; assert.equal(before, 1);
  const r = await post('/api/commandes', cmd([{ slug: 'pascaline', qty: 1 }])); assert.equal(r.status, 201);
  const j = await r.json(); assert.equal(j.commande.statut, 'payee'); assert.deepEqual(j.epuises, ['pascaline']);
  const after = (await (await fetch(B + '/api/catalogue')).json()).produits.find((p) => p.slug === 'pascaline').stock; assert.equal(after, 0);
  await new Promise((r2) => setTimeout(r2, 150));
  const files = readdirSync(config.outboxDir); assert.ok(files.some((f) => f.includes('commande-cliente'))); assert.ok(files.some((f) => f.includes('stock-epuise')));
  const again = await post('/api/commandes', cmd([{ slug: 'pascaline', qty: 1 }])); assert.equal(again.status, 409);
});
test('« me prévenir » : e-mail à la boutique, puis e-mail à la cliente au réassort (admin)', async () => {
  assert.equal((await post('/api/alerte-stock', { slug: 'pascaline', email: 'cliente@example.com' })).status, 201);
  assert.equal((await post('/api/admin/stock', { slug: 'pascaline', stock: 3 })).status, 401);   // sans connexion : refusé
  const login = await post('/api/admin/connexion', { motDePasse: 'secret-test' }); assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await post('/api/admin/stock', { slug: 'pascaline', stock: 3 }, { cookie })).status, 200);
  await new Promise((r2) => setTimeout(r2, 150));
  const files = readdirSync(config.outboxDir); assert.ok(files.some((f) => f.includes('demande-retour'))); assert.ok(files.some((f) => f.includes('retour-en-stock')));
  assert.equal((await post('/api/admin/connexion', { motDePasse: 'faux' })).status, 401);
});
test('l’API et l’admin ne sont pas indexables', async () => { assert.match((await fetch(B + '/api/catalogue')).headers.get('x-robots-tag'), /noindex/); assert.match((await fetch(B + '/admin')).headers.get('x-robots-tag'), /noindex/); });

test('maquettes : /atelier et /maquettes sont servies, jamais indexées, et absentes du plan du site', async () => {
  const v = await fetch(B + '/visite', { redirect: 'manual' }); assert.equal(v.status, 301); assert.equal(v.headers.get('location'), '/');   // visite 3D retirée
  for (const p of ['/atelier', '/histoires', '/suspendues', '/maquettes']) { const r = await fetch(B + p); assert.equal(r.status, 200, p); assert.match(r.headers.get('x-robots-tag') || '', /noindex/, p); assert.match(await r.text(), /name="robots" content="noindex/, p); }
  assert.ok(!/atelier|histoires|suspendues|maquettes/.test(await (await fetch(B + '/sitemap.xml')).text()));
  assert.match(await (await fetch(B + '/robots.txt')).text(), /Sitemap:/);
});
test('maquette 2 : tous les modules 3D importés (et les extensions Three.js du import map) existent', async () => {
  const seen = new Set(); const queue = ['/assets/js/atelier/main.js'];
  while (queue.length) {
    const url = queue.pop(); if (seen.has(url)) continue; seen.add(url);
    const r = await fetch(B + url); assert.equal(r.status, 200, url); const src = await r.text();
    for (const m of src.matchAll(/(?:import|export)[^'"`;]*?from\s+['"]([^'"]+)['"]/g)) {
      const spec = m[1];
      if (spec === 'three') queue.push('/assets/vendor/three/three.module.js');
      else if (spec.startsWith('three/addons/')) queue.push('/assets/vendor/three/addons/' + spec.slice('three/addons/'.length));
      else if (spec.startsWith('.')) queue.push(new URL(spec, B + url).pathname);
    }
  }
  assert.ok(seen.size >= 15, `graphe de modules trop petit : ${seen.size}`);
  for (const f of ['/assets/vendor/gsap/gsap.min.js', '/assets/vendor/gsap/ScrollTrigger.min.js', '/assets/vendor/lenis/lenis.min.js', '/assets/css/atelier.css', '/assets/fonts/josefin-sans-latin-wght-normal.woff2']) assert.equal((await fetch(B + f)).status, 200, f);
});
test('page maquettes et stock en direct : fermés en production, ouverts avec HUB_ENABLED=1', async () => {
  const dev = config.dev; config.dev = false; delete process.env.HUB_ENABLED;
  try {
    assert.equal((await fetch(B + '/maquettes')).status, 404); assert.equal((await fetch(B + '/api/stock-live')).status, 404);
    process.env.HUB_ENABLED = '1'; assert.equal((await fetch(B + '/maquettes')).status, 200); const live = await fetch(B + '/api/stock-live'); assert.equal(live.status, 200);
    const j = await live.json(); assert.ok(Array.isArray(j.items) && j.items.length > 0); assert.deepEqual(Object.keys(j.items[0]).sort(), ['eventDisponible', 'nom', 'retenu', 'siteDisponible', 'sku', 'slug', 'stock', 'vendu']);   // chiffres seulement : aucune donnée de personne
  } finally { config.dev = dev; delete process.env.HUB_ENABLED; }
});
test('maquette 3 : la page, sa feuille de style et son script existent, et le script n’importe que des modules du site', async () => {
  const html = await (await fetch(B + '/histoires')).text();
  assert.match(html, /<h1[^>]*id="h-titre"/); assert.match(html, /Comment pouvons-nous/);
  for (const f of ['/assets/css/histoires.css', '/assets/js/pages/histoires.js', '/assets/img/hub/histoires-accueil.jpg']) assert.equal((await fetch(B + f)).status, 200, f);
  const js = await (await fetch(B + '/assets/js/pages/histoires.js')).text();
  for (const m of js.matchAll(/from '(\.\.?\/[^']+)'/g)) { const u = new URL(m[1], B + '/assets/js/pages/histoires.js').pathname; assert.equal((await fetch(B + u)).status, 200, u); }
});
test('maquette 4 : la page existe et tous les modules du site qu’elle importe sont servis (graphe complet)', async () => {
  const html = await (await fetch(B + '/suspendues')).text();
  assert.match(html, /<h1[^>]*id="sp-h1"/); assert.match(html, /Laquelle/);
  for (const f of ['/assets/css/suspendues.css', '/assets/img/hub/suspendues-accueil.jpg']) assert.equal((await fetch(B + f)).status, 200, f);
  const seen = new Set(); const queue = ['/assets/js/suspendues/main.js'];
  while (queue.length) {
    const u = queue.pop(); if (seen.has(u)) continue; seen.add(u);
    const r = await fetch(B + u); assert.equal(r.status, 200, u); const js = await r.text();
    for (const m of js.matchAll(/(?:from|import)\s*\(?\s*'(\.\.?\/[^']+)'/g)) queue.push(new URL(m[1], B + u).pathname);
  }
  assert.ok(seen.size >= 12, `graphe incomplet : ${seen.size} modules`);
});
