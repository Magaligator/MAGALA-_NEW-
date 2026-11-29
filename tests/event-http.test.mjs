// Vente privée — tests HTTP de bout en bout (vrai serveur, vraie base SQLite temporaire) :
// accès, rôles, concurrence, idempotence, temps réel (3 appareils), parcours complet, fuites de données, stock normal intact.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const tmp = mkdtempSync(path.join(os.tmpdir(), 'magalai-evt-'));
process.env.DB_FILE = path.join(tmp, 'test.db'); process.env.ADMIN_PASSWORD = 'secret-test';
const { start } = await import('../server/server.mjs');
const { config } = await import('../server/config.mjs');
config.outboxDir = path.join(tmp, 'outbox');
const db = await import('../server/db.mjs');
const D = await import('../server/event/domain.mjs');
const A = await import('../server/event/auth.mjs');
const MIN = 60000;
let srv, B; const cookies = {};
before(async () => {
  srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`;
  for (const [u, roles] of [['adm', ['administration']], ['cai', ['caisse']], ['pre', ['preparation']], ['deux', ['caisse', 'preparation']]]) A.createStaff({ username: u, displayName: u.toUpperCase(), roles, password: 'mot-de-passe-1' });
});
after(() => { D.setClock(null); srv.server.closeAllConnections?.(); srv.server.close(); });

const call = (p, { method = 'GET', body, who, staff = true, headers = {} } = {}) => fetch(B + p, {
  method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(who ? { cookie: cookies[who] } : {}), ...(staff && method !== 'GET' ? { 'x-mg-staff': '1' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined,
});
const J = async (p, o) => { const r = await call(p, o); return { status: r.status, body: await r.json().catch(() => ({})), headers: r.headers }; };
async function login(u) {
  const r = await call('/event/api/staff/login', { method: 'POST', body: { username: u, password: 'mot-de-passe-1' }, staff: false }); assert.equal(r.status, 200);
  const sc = r.headers.get('set-cookie'); assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/); assert.match(sc, /Path=\/event/); cookies[u] = sc.split(';')[0];
}
let nk = 0; const key = () => `http-idem-key-${String(++nk).padStart(8, '0')}`;
const reserve = (firstName, items, extra = {}) => J('/event/api/reservations', { method: 'POST', staff: false, body: { firstName, lastName: 'Dupont', email: 'cliente@example.com', phone: '079 123 45 67', timing: 'later', method: 'card', items, idemKey: key(), ...extra } });
const prods = () => db.listProducts();
let EVT; const SKU = {};

test('pages privées : jamais indexées, jamais en cache, référent supprimé, CSP, caméra seulement à la caisse', async () => {
  for (const p of ['/event', '/event/selection', '/event/pass', '/event/staff', '/event/staff/preparation', '/event/staff/caisse', '/event/admin']) {
    const r = await fetch(B + p); assert.equal(r.status, 200, p); assert.match(r.headers.get('x-robots-tag'), /noindex/); assert.match(r.headers.get('cache-control'), /no-store/);
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer'); assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
    assert.match(await r.text(), /<meta name="robots" content="noindex, nofollow, noarchive">/);
    assert.equal(/camera=\(self\)/.test(r.headers.get('permissions-policy') || ''), p === '/event/staff/caisse', p);
  }
  assert.match(await (await fetch(B + '/robots.txt')).text(), /Disallow: \/event/);
  assert.equal((await fetch(B + '/event/index.html')).status, 404); assert.equal((await fetch(B + '/event/inconnu')).status, 404);
  assert.match((await fetch(B + '/event/api/state')).headers.get('x-robots-tag'), /noindex/);
});

test('avant l’ouverture : aucune création exposée, aucune réservation possible', async () => {
  const st = await J('/event/api/state'); assert.equal(st.body.event.phase, 'draft');
  assert.deepEqual((await J('/event/api/catalogue')).body.products, []);
  const r = await reserve('Anna', [{ sku: 'MG-001', qty: 1 }]); assert.equal(r.status, 404);
});

test('accès : sans session 401 ; mauvais rôle 403 ; en-tête anti-CSRF exigé ; l’administration a tous les droits', async () => {
  for (const u of ['adm', 'cai', 'pre', 'deux']) await login(u);
  for (const p of ['/event/api/staff/queue', '/event/api/staff/me', '/event/api/admin/overview', '/event/api/admin/users', '/event/api/admin/journal', '/event/api/admin/export/paiements.csv']) assert.equal((await call(p)).status, 401, p);
  assert.equal((await call('/event/api/staff/queue', { who: 'pre' })).status, 200); assert.equal((await call('/event/api/staff/queue', { who: 'cai' })).status, 200);
  for (const [p, who] of [['/event/api/admin/overview', 'pre'], ['/event/api/admin/overview', 'cai'], ['/event/api/admin/users', 'deux'], ['/event/api/admin/export/stock.csv', 'cai']]) assert.equal((await call(p, { who })).status, 403, `${p} ${who}`);
  assert.equal((await call('/event/api/staff/claim', { method: 'POST', body: { id: 1 }, who: 'cai' })).status, 403);            // la caisse ne prépare pas
  assert.equal((await call('/event/api/staff/cashin/start', { method: 'POST', body: { id: 1 }, who: 'pre' })).status, 403);   // la préparation n'encaisse pas
  assert.equal((await call('/event/api/staff/cashin/confirm', { method: 'POST', body: { id: 1 }, who: 'pre' })).status, 403);
  assert.equal((await call('/event/api/staff/claim', { method: 'POST', body: { id: 1 }, who: 'pre', staff: false })).status, 403);   // sans X-MG-Staff
  assert.equal((await call('/event/api/admin/overview', { who: 'adm' })).status, 200); assert.equal((await call('/event/api/staff/queue', { who: 'adm' })).status, 200);
  const users = await J('/event/api/admin/users', { who: 'adm' }); assert.ok(!JSON.stringify(users.body).includes('scrypt')); assert.ok(!JSON.stringify(users.body).includes('password'));
  const bad = await call('/event/api/staff/queue', { headers: { cookie: 'mgstaff=abc.def' } }); assert.equal(bad.status, 401);   // cookie forgé
});

test('administration : création d’une répétition, allocation, ouverture — stock réel de la boutique intact', async () => {
  const avant = Object.fromEntries(prods().map((p) => [p.slug, p.stock]));
  const multi = prods().filter((p) => p.stock >= 3)[0]; const un = prods().filter((p) => p.stock === 1)[0]; const autre = prods().filter((p) => p.stock >= 2 && p.slug !== multi.slug)[0];
  Object.assign(SKU, { multi: multi.ref, un: un.ref, autre: autre.ref, multiNom: multi.nom, unSlug: un.slug });
  const c = await J('/event/api/admin/event/create', { method: 'POST', who: 'adm', body: { name: 'Répétition test', slug: 'repetition-test', venue: 'Salle de test', startsAt: Date.now() - 3600000, endsAt: Date.now() + 8 * 3600000, mode: 'rehearsal' } }); assert.equal(c.status, 201); EVT = c.body.id;
  const o = await J('/event/api/admin/event/open', { method: 'POST', who: 'adm', body: { id: EVT } }); assert.equal(o.status, 200); assert.equal(o.body.settings.status, 'open'); assert.equal(o.body.settings.mode, 'rehearsal');
  const apres = Object.fromEntries(prods().map((p) => [p.slug, p.stock])); assert.deepEqual(apres, avant);   // répétition : aucun mouvement de stock réel
  const cat = (await J('/event/api/catalogue')).body; const dispo = (sku) => cat.products.find((p) => p.sku === sku)?.available;
  assert.equal(dispo(SKU.un), 1); assert.equal(dispo(SKU.multi), multi.stock);
  for (const p of cat.products) { assert.ok(!('cout' in p) && !('notes_internes' in p)); assert.equal(typeof p.priceCents, 'number'); assert.ok(Number.isInteger(p.priceCents)); }
  assert.equal((await J('/event/api/admin/event/open', { method: 'POST', who: 'adm', body: { id: EVT } })).status, 409);   // pas de double ouverture
});

test('dernière paire : deux clientes simultanées (requêtes parallèles) — une seule réussit', async () => {
  const items = [{ sku: SKU.un, qty: 1 }];
  const [a, b] = await Promise.all([reserve('Alice', items), reserve('Bianca', items)]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);
  const lost = a.status === 409 ? a : b; assert.equal(lost.body.code, 'unavailable'); assert.equal(lost.body.details.unavailable[0].available, 0);
  const win = a.status === 201 ? a : b; await J('/event/api/pass/cancel', { method: 'POST', staff: false, body: { token: win.body.token } });   // libère pour la suite
});

test('double clic : même clé = une seule réservation et un seul pass', async () => {
  const idemKey = key(); const body = { firstName: 'Chloé', lastName: 'Dupont', email: 'chloe@example.com', phone: '0791234567', timing: 'now', method: 'twint', items: [{ sku: SKU.multi, qty: 1 }], idemKey };
  const [a, b, c] = await Promise.all([1, 2, 3].map(() => J('/event/api/reservations', { method: 'POST', staff: false, body })));
  assert.equal(new Set([a.body.token, b.body.token, c.body.token]).size, 1); assert.equal([a, b, c].filter((x) => x.status === 201).length, 1);
  assert.equal(db.getDb().prepare('SELECT COUNT(*) AS n FROM reservations WHERE idem_key = ?').get(idemKey).n, 1);
  await J('/event/api/pass/cancel', { method: 'POST', staff: false, body: { token: a.body.token } });
});

test('atomicité et sélection conservée : un article manquant → refus complet, détail renvoyé', async () => {
  const r = await reserve('Dora', [{ sku: SKU.multi, qty: 1 }, { sku: SKU.un, qty: 5 }]); assert.equal(r.status, 409);
  assert.equal(r.body.details.unavailable.length, 1); assert.equal(r.body.details.unavailable[0].sku, SKU.un);
  const cat = (await J('/event/api/catalogue')).body; assert.equal(cat.products.find((p) => p.sku === SKU.multi).available, db.getProduct(db.listProducts().find((p) => p.ref === SKU.multi).slug).stock);   // rien n'est bloqué
});

test('validation : prénom, nom, e-mail et téléphone requis, quantités invalides, clé trop courte, corps trop gros', async () => {
  assert.equal((await reserve('', [{ sku: SKU.multi, qty: 1 }])).status, 422);
  for (const extra of [{ lastName: '' }, { email: 'pas-un-mail' }, { phone: '12' }, { email: '' }, { phone: '' }]) assert.equal((await reserve('Eva', [{ sku: SKU.multi, qty: 1 }], extra)).status, 422, JSON.stringify(extra));   // nom, e-mail et téléphone obligatoires
  assert.equal((await reserve('Eva', [{ sku: SKU.multi, qty: 0 }])).status, 422); assert.equal((await reserve('Eva', [])).status, 422);
  assert.equal((await reserve('Eva', [{ sku: SKU.multi, qty: 1 }], { idemKey: 'court' })).status, 422);
  assert.equal((await reserve('<script>alert(1)</script>', [{ sku: SKU.multi, qty: 1 }])).status, 422);
  assert.equal((await reserve('Eva', [{ sku: 'SKU-INCONNU', qty: 1 }])).status, 409);
  const gros = await fetch(B + '/event/api/reservations', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ x: 'a'.repeat(200000) }) }); assert.equal(gros.status, 413);
});

test('réseau économe : disponibilités légères, catalogue et pass compressés, dessins non répétés', async () => {
  const av = await (await fetch(B + '/event/api/availability')).text(); assert.ok(av.length < 4000, `disponibilités : ${av.length} octets`);
  const cat = await fetch(B + '/event/api/catalogue', { headers: { 'accept-encoding': 'gzip' } }); assert.equal(cat.headers.get('content-encoding'), 'gzip'); assert.equal(cat.headers.get('vary'), 'Accept-Encoding');
  const j = await cat.json(); assert.ok(j.products.length > 10); assert.equal(j.rev, JSON.parse(av).rev);   // même révision des deux côtés
  assert.equal((await fetch(B + '/event/api/catalogue', { headers: { 'accept-encoding': 'identity' } })).headers.get('content-encoding'), null);
  const r = await reserve('Nora', [{ sku: SKU.multi, qty: 1 }]); const tk = r.body.token;
  const full = (await J('/event/api/pass', { method: 'POST', staff: false, body: { token: tk } })).body.pass; assert.ok(full.items.every((i) => i.nomSvg && i.nomSvg.d));
  const lite = (await J('/event/api/pass', { method: 'POST', staff: false, body: { token: tk, svg: false } })).body.pass; assert.ok(lite.items.every((i) => !('nomSvg' in i)));
  await J('/event/api/pass/cancel', { method: 'POST', staff: false, body: { token: tk } });
});

test('3 appareils : les signaux temps réel atteignent tous les écrans du personnel, sans donnée personnelle', async () => {
  const ctrl = [new AbortController(), new AbortController(), new AbortController()]; const got = [[], [], []];
  const readers = await Promise.all(['pre', 'cai', 'adm'].map(async (who, i) => {
    const r = await fetch(B + '/event/api/staff/stream', { headers: { cookie: cookies[who] }, signal: ctrl[i].signal }); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/event-stream/);
    (async () => { const rd = r.body.getReader(); const dec = new TextDecoder(); try { for (;;) { const { value, done } = await rd.read(); if (done) break; got[i].push(dec.decode(value)); } } catch { /* fermé */ } })(); return r;
  }));
  assert.equal((await fetch(B + '/event/api/staff/stream')).status, 401);   // pas de flux sans session
  await new Promise((r) => setTimeout(r, 100));
  const r = await reserve('Fanny', [{ sku: SKU.multi, qty: 1 }]); assert.equal(r.status, 201);
  await new Promise((res) => setTimeout(res, 300));
  for (let i = 0; i < 3; i++) { const txt = got[i].join(''); assert.match(txt, /event: change/); assert.match(txt, /new_reservation/); assert.ok(!/Fanny/.test(txt), 'aucun prénom dans le flux'); }
  ctrl.forEach((c) => c.abort()); void readers;
  await J('/event/api/pass/cancel', { method: 'POST', staff: false, body: { token: r.body.token } });
});

test('parcours complet via l’API : réservation → préparation → paiement → remise ; stock de la boutique intact', async () => {
  const webAvant = db.getProduct(db.listProducts().find((p) => p.ref === SKU.multi).slug).stock;
  const r = await reserve('Gaëlle', [{ sku: SKU.multi, qty: 2 }, { sku: SKU.autre, qty: 1 }]); assert.equal(r.status, 201); const token = r.body.token;
  assert.equal(r.body.pass.display, 'reserved'); assert.equal(r.body.pass.paid, null); assert.ok(r.body.pass.expiresAt - r.body.pass.createdAt === 45 * MIN);
  // la cliente ne voit jamais la référence interne ni l'identifiant interne
  const pass = (await J('/event/api/pass', { method: 'POST', staff: false, body: { token } })).body.pass;
  for (const k of ['ref', 'id', 'pickupLocation', 'claimedByName', 'tokenHash', 'token_hash']) assert.ok(!(k in pass), `fuite : ${k}`);
  // la file de préparation
  const q = (await J('/event/api/staff/queue', { who: 'pre' })).body; const res = q.reservations.find((x) => x.firstName === 'Gaëlle'); assert.ok(res); assert.match(res.ref, /^R-\d{3}$/); assert.equal(res.items.length, 2);
  const id = res.id;
  assert.equal((await J('/event/api/staff/claim', { method: 'POST', who: 'pre', body: { id } })).status, 200);
  assert.equal((await J('/event/api/staff/claim', { method: 'POST', who: 'deux', body: { id } })).status, 409);   // pas de double prise en charge
  assert.equal((await J('/event/api/staff/ready', { method: 'POST', who: 'pre', body: { id } })).status, 422);       // zone obligatoire
  assert.equal((await J('/event/api/staff/ready', { method: 'POST', who: 'pre', body: { id, location: 'Zone B' } })).status, 200);
  assert.equal((await J('/event/api/pass', { method: 'POST', staff: false, body: { token } })).body.pass.display, 'ready');
  // la caisse : scan du jeton (session obligatoire), encaissement
  assert.equal((await J('/event/api/staff/resolve', { method: 'POST', who: 'pre', body: { token } })).status, 403);
  assert.equal((await J('/event/api/staff/resolve', { method: 'POST', staff: true, body: { token } })).status, 401);
  assert.equal((await J('/event/api/staff/resolve', { method: 'POST', who: 'cai', body: { token: 'x'.repeat(43) } })).status, 404);
  const sc = await J('/event/api/staff/resolve', { method: 'POST', who: 'cai', body: { token } }); assert.equal(sc.status, 200); assert.equal(sc.body.reservation.id, id); assert.equal(sc.body.reservation.pickupLocation, 'Zone B');
  const total = sc.body.reservation.totalCents;
  assert.equal((await J('/event/api/staff/handover', { method: 'POST', who: 'cai', body: { id } })).status, 409);   // pas payé : pas de remise
  assert.equal((await J('/event/api/staff/cashin/confirm', { method: 'POST', who: 'cai', body: { id, method: 'card', amountCents: total, idemKey: key() } })).status, 409);   // encaissement non commencé
  assert.equal((await J('/event/api/staff/cashin/start', { method: 'POST', who: 'cai', body: { id } })).status, 200);
  assert.equal((await J('/event/api/pass', { method: 'POST', staff: false, body: { token } })).body.pass.display, 'in_progress');
  assert.equal((await J('/event/api/staff/cashin/confirm', { method: 'POST', who: 'cai', body: { id, method: 'card', amountCents: total - 1, idemKey: key() } })).status, 422);   // montant exact
  const ik = key(); const pay = { id, method: 'twint', amountCents: total, reference: 'TWINT-42', idemKey: ik };
  const [p1, p2] = await Promise.all([J('/event/api/staff/cashin/confirm', { method: 'POST', who: 'cai', body: pay }), J('/event/api/staff/cashin/confirm', { method: 'POST', who: 'deux', body: pay })]);   // double clic / deux caisses
  assert.deepEqual([p1.status, p2.status], [200, 200]); assert.equal([p1, p2].filter((x) => x.body.replay).length, 1); assert.equal(p1.body.reservation.payState, 'paid');
  assert.equal(db.getDb().prepare("SELECT COUNT(*) AS n FROM payments WHERE reservation_id = ? AND status = 'paid'").get(id).n, 1);
  assert.equal((await J('/event/api/staff/cashin/confirm', { method: 'POST', who: 'cai', body: { ...pay, idemKey: key() } })).status, 409);   // second encaissement refusé
  const paid = (await J('/event/api/pass', { method: 'POST', staff: false, body: { token } })).body.pass; assert.equal(paid.display, 'paid_ready'); assert.equal(paid.paid.amountCents, total); assert.equal(paid.paid.method, 'twint');
  assert.equal((await J('/event/api/staff/handover', { method: 'POST', who: 'cai', body: { id } })).status, 200);
  assert.equal((await J('/event/api/staff/handover', { method: 'POST', who: 'cai', body: { id } })).status, 409);   // jamais deux remises
  assert.equal((await J('/event/api/pass', { method: 'POST', staff: false, body: { token } })).body.pass.display, 'handed_over');
  // stock de l'événement déduit une seule fois ; stock normal inchangé
  const stk = (await J('/event/api/admin/overview', { who: 'adm' })).body.stock.find((s) => s.sku === SKU.multi); assert.equal(stk.sold, 2);
  assert.equal(db.getProduct(db.listProducts().find((p) => p.ref === SKU.multi).slug).stock, webAvant);
  const cat = (await J('/api/catalogue')).body ?? await (await fetch(B + '/api/catalogue')).json(); assert.equal(cat.produits.find((p) => p.ref === SKU.multi).stock, webAvant);
  // CA par méthode et exports
  const rev = (await J('/event/api/admin/overview', { who: 'adm' })).body.revenue; assert.equal(rev.byMethod.find((m) => m.method === 'twint').cents, total);
  const csv = await (await call('/event/api/admin/export/paiements.csv', { who: 'adm' })).text(); assert.match(csv, /twint/); assert.match(csv, /TWINT-42/);
});

test('expiration côté serveur (horloge), déballage signalé, scan d’un pass expiré', async () => {
  const base = Date.now(); D.setClock(() => base);
  const r = await reserve('Hélène', [{ sku: SKU.multi, qty: 1 }]); const id = db.getDb().prepare('SELECT id FROM reservations WHERE first_name = ?').get('Hélène').id; const token = r.body.token;
  await J('/event/api/staff/claim', { method: 'POST', who: 'pre', body: { id } }); await J('/event/api/staff/ready', { method: 'POST', who: 'pre', body: { id, location: 'Zone A' } });
  D.setClock(() => base + 44 * MIN); assert.equal((await J('/event/api/pass', { method: 'POST', staff: false, body: { token } })).body.pass.display, 'ready');
  D.setClock(() => base + 46 * MIN); D.expireDue();   // tâche planifiée
  const p = (await J('/event/api/pass', { method: 'POST', staff: false, body: { token } })).body.pass; assert.equal(p.display, 'expired'); assert.equal(p.serverNow, base + 46 * MIN);
  const q = (await J('/event/api/staff/queue', { who: 'pre' })).body.reservations.find((x) => x.id === id); assert.equal(q.prepState, 'return_required');   // signal « à déballer »
  const sc = await J('/event/api/staff/resolve', { method: 'POST', who: 'cai', body: { token } }); assert.equal(sc.body.reservation.state, 'expired');
  assert.equal((await J('/event/api/staff/cashin/start', { method: 'POST', who: 'cai', body: { id } })).status, 409);   // pas d'encaissement sur une réservation expirée
  assert.equal((await J('/event/api/staff/return', { method: 'POST', who: 'pre', body: { id } })).status, 200);
  assert.equal((await J('/event/api/staff/extend', { method: 'POST', who: 'cai', body: { id } })).status, 409);   // pas de prolongation d'une expirée
  D.setClock(null);
});

test('homonymes et recherche de secours (prénom, référence)', async () => {
  const a = await reserve('Ines', [{ sku: SKU.multi, qty: 1 }]); const b = await reserve('Inès', [{ sku: SKU.autre, qty: 1 }]);
  const s = await J('/event/api/staff/search', { method: 'POST', who: 'cai', body: { q: 'ines' } }); assert.ok(s.body.results.length >= 2);   // insensible aux accents
  assert.notEqual(s.body.results[0].items[0].sku, s.body.results[1].items[0].sku);
  const ref = s.body.results[0].ref; assert.equal((await J('/event/api/staff/search', { method: 'POST', who: 'cai', body: { q: ref.toLowerCase().replace('-', '') } })).body.results[0].ref, ref);
  for (const x of [a, b]) await J('/event/api/pass/cancel', { method: 'POST', staff: false, body: { token: x.body.token } });
});

test('QR public : réservé à l’administration, URL HTTPS exigée (jamais inventée), SVG et PNG valides', async () => {
  assert.equal((await call('/event/api/admin/qr-public.svg?url=https://exemple.test/event', { who: 'cai' })).status, 403);
  assert.equal((await call('/event/api/admin/qr-public.svg', { who: 'adm' })).status, 422);
  assert.equal((await call('/event/api/admin/qr-public.svg?url=http://exemple.test/event', { who: 'adm' })).status, 422);
  const svg = await (await call('/event/api/admin/qr-public.svg?url=' + encodeURIComponent('https://exemple.test/event'), { who: 'adm' })).text(); assert.match(svg, /^<svg[^>]+viewBox="0 0 (\d+) \1"/); assert.match(svg, /<path /);
  const png = Buffer.from(await (await call('/event/api/admin/qr-public.png?url=' + encodeURIComponent('https://exemple.test/event'), { who: 'adm' })).arrayBuffer());
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); assert.ok(png.readUInt32BE(16) >= 2000);   // largeur ≥ 2000 px
});

test('clôture : réservations actives à traiter, puis stock réel rendu (répétition : inchangé), jetons purgés', async () => {
  const r = await reserve('Jade', [{ sku: SKU.multi, qty: 1 }]); assert.equal(r.status, 201);
  assert.equal((await J('/event/api/admin/event/close', { method: 'POST', who: 'adm', body: { id: EVT } })).status, 409);
  const cl = await J('/event/api/admin/event/close', { method: 'POST', who: 'adm', body: { id: EVT, force: true } }); assert.equal(cl.status, 200);
  assert.equal((await reserve('Kim', [{ sku: SKU.multi, qty: 1 }])).status, 404);   // plus de réservation après clôture
  assert.equal((await J('/event/api/pass', { method: 'POST', staff: false, body: { token: r.body.token } })).body.pass.display, 'cancelled');
  const pg = await J('/event/api/admin/purge-tokens', { method: 'POST', who: 'adm', body: { id: EVT } }); assert.ok(pg.body.purged >= 1);
  assert.equal((await J('/event/api/pass', { method: 'POST', staff: false, body: { token: r.body.token } })).status, 404);   // jeton supprimé : pass illisible
});

test('limitation de débit : tentatives de connexion répétées bloquées', async () => {
  let blocked = false; for (let i = 0; i < 16; i++) { const r = await call('/event/api/staff/login', { method: 'POST', body: { username: 'inconnu', password: 'x' }, staff: false }); if (r.status === 429) blocked = true; else assert.equal(r.status, 401); }
  assert.ok(blocked);
});

test('STOCK LIÉ de bout en bout : site et vente privée partagent le même stock, en direct, dans les deux sens', async () => {
  const p = prods().find((x) => x.stock >= 4 && x.ref !== SKU.multi && x.ref !== SKU.autre); const sku = p.ref; const base = p.stock;
  const web = async () => (await (await fetch(B + '/api/catalogue')).json()).produits.find((x) => x.ref === sku).stock;
  const evAvail = async () => (await (await fetch(B + '/event/api/availability')).json()).available[sku];
  const c = await J('/event/api/admin/event/create', { method: 'POST', who: 'adm', body: { name: 'Vente privée', slug: 'vp-lie', venue: 'Salle Faguillon', startsAt: Date.now() - 600000, endsAt: Date.now() + 5 * 3600000, mode: 'live' } }); assert.equal(c.status, 201);
  const o = await J('/event/api/admin/event/open', { method: 'POST', who: 'adm', body: { id: c.body.id } }); assert.equal(o.status, 200); assert.equal(o.body.settings.stockMode, 'shared'); assert.equal(o.body.settings.mode, 'live');
  assert.equal(await web(), base); assert.equal(await evAvail(), base);                                  // même chiffre des deux côtés dès l'ouverture, sans allocation
  // 1. une commande EN LIGNE baisse aussitôt la disponibilité de l'événement
  const order = await fetch(B + '/api/commandes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client: { prenom: 'Camille', nom: 'Dupont', email: 'camille@example.com', tel: '079 123 45 67' }, adresse: { rue: 'Rue du Rhône 12', npa: '1204', ville: 'Genève' }, livraison: 'standard', paiement: 'demo', lignes: [{ slug: p.slug, qty: 1 }] }) });
  assert.equal(order.status, 201); assert.equal(await web(), base - 1); assert.equal(await evAvail(), base - 1);
  // 2. une RÉSERVATION de la vente privée retient la pièce : le site l'affiche déjà en moins, sans qu'aucun paiement n'ait eu lieu
  const r = await reserve('Lina', [{ sku, qty: 2 }]); assert.equal(r.status, 201);
  assert.equal(await web(), base - 3); assert.equal(db.getProduct(p.slug).stock, base - 1);              // affichage : retenu ; stock réel : inchangé
  const live = (await (await fetch(B + '/api/stock-live')).json()).items.find((x) => x.sku === sku); assert.equal(live.retenu, 2); assert.equal(live.siteDisponible, base - 3); assert.equal(live.eventDisponible, base - 3);
  const tropPourLeSite = await fetch(B + '/api/commandes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client: { prenom: 'Camille', nom: 'Dupont', email: 'camille@example.com', tel: '079 123 45 67' }, adresse: { rue: 'Rue du Rhône 12', npa: '1204', ville: 'Genève' }, livraison: 'standard', paiement: 'demo', lignes: [{ slug: p.slug, qty: base - 2 }] }) });
  assert.equal(tropPourLeSite.status, 409);                                                                // le site ne peut pas prendre ce que la vente privée retient
  // 3. le PAIEMENT à la vente privée baisse LE stock de la boutique, une seule fois
  const id = db.getDb().prepare('SELECT id FROM reservations WHERE first_name = ?').get('Lina').id; const total = D.getStaffView(id).totalCents;
  assert.equal((await J('/event/api/staff/cashin/start', { method: 'POST', who: 'cai', body: { id } })).status, 200);
  assert.equal((await J('/event/api/staff/cashin/confirm', { method: 'POST', who: 'cai', body: { id, method: 'twint', amountCents: total, idemKey: key() } })).status, 200);
  assert.equal(db.getProduct(p.slug).stock, base - 3); assert.equal(await web(), base - 3); assert.equal(await evAvail(), base - 3);
  const mv = db.getDb().prepare("SELECT delta FROM mouvements_stock WHERE raison = 'vente privée' AND slug = ?").get(p.slug); assert.equal(mv.delta, -2);
  // 4. clôture : rien à rendre, le stock reste celui de la boutique
  assert.equal((await J('/event/api/admin/event/close', { method: 'POST', who: 'adm', body: { id: c.body.id } })).status, 200); assert.equal(await web(), base - 3);
});
