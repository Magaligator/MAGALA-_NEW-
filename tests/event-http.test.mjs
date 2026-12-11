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
// invitées (cahier v1.0) : porte d'entrée OBLIGATOIRE (cookie mgguest), sélection tenue par le serveur, validation = réservation
const GH = (ck) => ({ cookie: ck, 'x-mg-guest': '1' });
async function entrer(firstName, { lastName = 'Dupont', email = 'cliente@example.com', slug } = {}) {
  const r = await call('/event/api/guest/identify', { method: 'POST', staff: false, headers: { 'x-mg-guest': '1' }, body: { firstName, lastName, email, phone: '079 555 66 77', slug } });
  return { status: r.status, body: await r.json().catch(() => ({})), setCookie: r.headers.get('set-cookie'), cookie: r.headers.get('set-cookie')?.split(';')[0] || null };
}
async function choisir(ck, items) {
  for (const i of items) { const r = await J(`/event/api/guest/cart/items/${encodeURIComponent(i.sku)}`, { method: 'PUT', staff: false, headers: GH(ck), body: { qty: i.qty } }); if (r.status !== 200) return r; }
  return J('/event/api/guest/cart', { headers: { cookie: ck } });
}
const valider = (ck, extra = {}) => J('/event/api/reservations', { method: 'POST', staff: false, headers: GH(ck), body: { phone: '079 123 45 67', idemKey: key(), ...extra } });
async function reserve(firstName, items, extra = {}) {
  const e = await entrer(firstName); if (e.status !== 201) return e;
  const c = await choisir(e.cookie, items); if (c.status !== 200) return c;
  const r = await valider(e.cookie, extra); r.cookie = e.cookie; return r;
}
let guestCk = null; const GET = (p, ck = guestCk) => J(p, { headers: ck ? { cookie: ck } : {} });
const prods = () => db.listProducts();
let EVT; const SKU = {};

test('pages privées : jamais indexées, jamais en cache, référent supprimé, CSP, caméra seulement à la caisse et chez les vendeuses', async () => {
  for (const p of ['/event', '/event/pass', '/event/staff', '/event/staff/preparation', '/event/staff/caisse', '/event/staff/vente', '/event/admin']) {
    const r = await fetch(B + p); assert.equal(r.status, 200, p); assert.match(r.headers.get('x-robots-tag'), /noindex/); assert.match(r.headers.get('cache-control'), /no-store/);
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer'); assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
    assert.match(await r.text(), /<meta name="robots" content="noindex, nofollow, noarchive">/);
    assert.equal(/camera=\(self\)/.test(r.headers.get('permissions-policy') || ''), ['/event/staff/caisse', '/event/staff/vente'].includes(p), p);
  }
  assert.match(await (await fetch(B + '/robots.txt')).text(), /Disallow: \/event/);
  assert.equal((await fetch(B + '/event/index.html')).status, 404); assert.equal((await fetch(B + '/event/inconnu')).status, 404);
  assert.match((await fetch(B + '/event/api/state')).headers.get('x-robots-tag'), /noindex/);
  for (const p of ['/event/boutique', '/event/selection']) { const r = await fetch(B + p, { redirect: 'manual' }); assert.equal(r.status, 302, p); assert.equal(r.headers.get('location'), '/event'); assert.match(r.headers.get('cache-control'), /no-store/); }   // pas de catalogue sans identification, même par lien direct
  for (const [a, b] of [['/staff', '/event/staff'], ['/staff/caisse', '/event/staff/caisse']]) { const r = await fetch(B + a, { redirect: 'manual' }); assert.equal(r.status, 302); assert.equal(r.headers.get('location'), b); }
});

test('avant l’ouverture : aucune création exposée, aucune réservation possible', async () => {
  const st = await J('/event/api/state'); assert.equal(st.body.event.phase, 'draft');
  for (const p of ['/event/api/catalogue', '/event/api/availability', '/event/api/guest/cart']) assert.equal((await J(p)).status, 401, p);   // aucune API privée avant la porte d'entrée
  const e = await entrer('Anna'); assert.equal(e.status, 403); assert.equal(e.body.code, 'not_open'); assert.equal(e.setCookie, null);   // aucune session tant que l'événement n'est pas ouvert
  assert.equal((await J('/event/api/reservations', { method: 'POST', staff: false, headers: { 'x-mg-guest': '1' }, body: { phone: '0791234567', idemKey: key() } })).status, 401);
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
  const e = await entrer('Visiteuse', { email: 'visiteuse@example.com' }); assert.equal(e.status, 201); guestCk = e.cookie;
  assert.match(e.setCookie, /HttpOnly/); assert.match(e.setCookie, /SameSite=Lax/); assert.match(e.setCookie, /Path=\/event/);
  const cat = (await GET('/event/api/catalogue')).body; const dispo = (sku) => cat.products.find((p) => p.sku === sku)?.available;
  assert.equal(dispo(SKU.un), 1); assert.equal(dispo(SKU.multi), multi.stock);
  for (const p of cat.products) { assert.ok(!('cout' in p) && !('notes_internes' in p)); assert.equal(typeof p.priceCents, 'number'); assert.ok(Number.isInteger(p.priceCents)); }
  assert.equal((await J('/event/api/admin/event/open', { method: 'POST', who: 'adm', body: { id: EVT } })).status, 409);   // pas de double ouverture
});

test('dernière paire : deux clientes simultanées (requêtes parallèles) — une seule réussit', async () => {
  const items = [{ sku: SKU.un, qty: 1 }];
  const [ea, eb] = await Promise.all([entrer('Alice'), entrer('Bianca')]);
  assert.equal((await choisir(ea.cookie, items)).status, 200); assert.equal((await choisir(eb.cookie, items)).status, 200);   // le panier ne bloque rien : les deux peuvent la choisir
  const [a, b] = await Promise.all([valider(ea.cookie), valider(eb.cookie)]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);
  const lost = a.status === 409 ? a : b; assert.equal(lost.body.code, 'unavailable'); assert.equal(lost.body.details.unavailable[0].available, 0);
  const win = a.status === 201 ? a : b; await J('/event/api/pass/cancel', { method: 'POST', staff: false, body: { token: win.body.token } });   // libère pour la suite
});

test('double clic : même clé = une seule réservation et un seul pass', async () => {
  const idemKey = key(); const e = await entrer('Chloé', { email: 'chloe@example.com' }); await choisir(e.cookie, [{ sku: SKU.multi, qty: 1 }]);
  const [a, b, c] = await Promise.all([1, 2, 3].map(() => valider(e.cookie, { idemKey })));
  assert.equal(new Set([a.body.token, b.body.token, c.body.token]).size, 1); assert.equal([a, b, c].filter((x) => x.status === 201).length, 1);
  assert.equal(db.getDb().prepare('SELECT COUNT(*) AS n FROM reservations WHERE idem_key = ?').get(idemKey).n, 1);
  const autre = await entrer('Zoé'); await choisir(autre.cookie, [{ sku: SKU.multi, qty: 1 }]);
  assert.equal((await valider(autre.cookie, { idemKey })).body.code, 'idempotency_conflict');   // la clé d'une autre session ne donne jamais accès à sa commande
  assert.equal((await J('/event/api/guest/cart', { headers: { cookie: e.cookie } })).body.cart.items.length, 0);   // la sélection est devenue la commande
  await J('/event/api/pass/cancel', { method: 'POST', staff: false, body: { token: a.body.token } });
});

test('atomicité et sélection conservée : un article manquant → refus complet, détail renvoyé', async () => {
  const dora = await entrer('Dora'); await choisir(dora.cookie, [{ sku: SKU.multi, qty: 1 }, { sku: SKU.un, qty: 1 }]);
  const autre = await reserve('Elsa', [{ sku: SKU.un, qty: 1 }]); assert.equal(autre.status, 201);   // une autre invitée prend la dernière paire avant elle
  const r = await valider(dora.cookie); assert.equal(r.status, 409);
  assert.equal(r.body.details.unavailable.length, 1); assert.equal(r.body.details.unavailable[0].sku, SKU.un);
  assert.equal((await J('/event/api/guest/cart', { headers: { cookie: dora.cookie } })).body.cart.items.length, 2);   // sa sélection est conservée telle quelle
  await J('/event/api/pass/cancel', { method: 'POST', staff: false, body: { token: autre.body.token } });
  const cat = (await GET('/event/api/catalogue')).body; assert.equal(cat.products.find((p) => p.sku === SKU.multi).available, db.getProduct(db.listProducts().find((p) => p.ref === SKU.multi).slug).stock);   // rien n'est bloqué
});

test('validation : prénom, nom, e-mail et téléphone requis, quantités invalides, clé trop courte, corps trop gros', async () => {
  // porte d'entrée : prénom, nom et e-mail obligatoires, contrôlés par le serveur (toutes les erreurs d'un coup)
  for (const [fn, o, champs] of [['', {}, ['firstName']], ['Eva', { lastName: '' }, ['lastName']], ['Eva', { email: 'pas-un-mail' }, ['email']], ['<script>alert(1)</script>', { email: '' }, ['firstName', 'email']]]) {
    const r = await entrer(fn, o); assert.equal(r.status, 422, fn); assert.deepEqual(r.body.details.fields, champs); assert.equal(r.setCookie, null);
  }
  assert.equal((await call('/event/api/guest/identify', { method: 'POST', staff: false, body: { firstName: 'Eva', lastName: 'Dupont', email: 'eva@example.com' } })).status, 403);   // sans X-MG-Guest
  const e = await entrer('Eva'); const ck = e.cookie;
  const put = (sku, qty, h = GH(ck)) => J(`/event/api/guest/cart/items/${encodeURIComponent(sku)}`, { method: 'PUT', staff: false, headers: h, body: { qty } });
  assert.equal((await put(SKU.multi, 11)).status, 422); assert.equal((await put(SKU.multi, -1)).status, 422); assert.equal((await put('SKU-INCONNU', 1)).status, 404);
  assert.equal((await put(SKU.un, 2)).body.code, 'unavailable');                                    // jamais plus que la disponibilité du moment
  assert.equal((await put(SKU.multi, 1, { cookie: ck })).status, 403);                               // écriture sans X-MG-Guest
  assert.equal((await put(SKU.multi, 1, { cookie: 'mgguest=abc.def', 'x-mg-guest': '1' })).status, 401);   // cookie forgé
  assert.equal((await valider(ck)).body.code, 'empty_selection');
  assert.equal((await put(SKU.multi, 1)).status, 200); assert.equal((await put(SKU.multi, 0)).body.cart.items.length, 0); assert.equal((await put(SKU.multi, 1)).status, 200);
  assert.equal((await valider(ck, { phone: '12' })).body.code, 'invalid_phone');   // téléphone invalide refusé (vide : celui de la porte d'entrée est repris, 11/12/2026)
  assert.equal((await valider(ck, { notifyPref: 'whatsapp', sameNumber: false, whatsapp: '1' })).body.code, 'invalid_whatsapp');
  assert.equal((await valider(ck, { idemKey: 'court' })).status, 422);
  assert.equal((await valider(ck, { cartVersion: 999 })).body.code, 'cart_changed');                 // la cliente confirme exactement ce qu'elle voit
  const gros = await fetch(B + '/event/api/reservations', { method: 'POST', headers: { 'content-type': 'application/json', ...GH(ck) }, body: JSON.stringify({ x: 'a'.repeat(200000) }) }); assert.equal(gros.status, 413);
  await put(SKU.multi, 0);
});

test('réseau économe : disponibilités légères, catalogue et pass compressés, dessins non répétés', async () => {
  const av = await (await fetch(B + '/event/api/availability', { headers: { cookie: guestCk } })).text(); assert.ok(av.length < 4000, `disponibilités : ${av.length} octets`);
  const cat = await fetch(B + '/event/api/catalogue', { headers: { 'accept-encoding': 'gzip', cookie: guestCk } }); assert.equal(cat.headers.get('content-encoding'), 'gzip'); assert.equal(cat.headers.get('vary'), 'Accept-Encoding');
  const j = await cat.json(); assert.ok(j.products.length > 10); assert.equal(j.rev, JSON.parse(av).rev);   // même révision des deux côtés
  assert.equal((await fetch(B + '/event/api/catalogue', { headers: { 'accept-encoding': 'identity', cookie: guestCk } })).headers.get('content-encoding'), null);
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
  for (let i = 0; i < 3; i++) { const txt = got[i].join(''); assert.match(txt, /event: change/); assert.match(txt, /new_reservation/); assert.match(txt, /"kind":"guest"/); assert.match(txt, /"kind":"cart"/); assert.ok(!/Fanny|Dupont|example\.com|079/.test(txt), 'aucune donnée personnelle dans le flux'); }
  ctrl.forEach((c) => c.abort()); void readers;
  await J('/event/api/pass/cancel', { method: 'POST', staff: false, body: { token: r.body.token } });
});

test('parcours complet via l’API : réservation → préparation → paiement → remise ; stock de la boutique intact', async () => {
  const webAvant = db.getProduct(db.listProducts().find((p) => p.ref === SKU.multi).slug).stock;
  const r = await reserve('Gaëlle', [{ sku: SKU.multi, qty: 2 }, { sku: SKU.autre, qty: 1 }]); assert.equal(r.status, 201); const token = r.body.token;
  assert.equal(r.body.pass.display, 'reserved'); assert.equal(r.body.pass.paid, null); assert.equal(r.body.pass.expiresAt, null);   // aucune échéance avant « prête »
  assert.match(r.body.pass.ref, /^R-\d{3}$/);   // « Votre commande R-0xx est en cours de préparation »
  // la cliente ne voit jamais l'identifiant interne, l'emplacement du paquet ni les données de l'équipe
  const pass = (await J('/event/api/pass', { method: 'POST', staff: false, body: { token } })).body.pass;
  for (const k of ['id', 'pickupLocation', 'claimedByName', 'tokenHash', 'token_hash', 'email', 'phone', 'internalNote']) assert.ok(!(k in pass), `fuite : ${k}`);
  // la file de préparation
  const q = (await J('/event/api/staff/queue', { who: 'pre' })).body; const res = q.reservations.find((x) => x.firstName === 'Gaëlle'); assert.ok(res); assert.match(res.ref, /^R-\d{3}$/); assert.equal(res.items.length, 2);
  const id = res.id;
  assert.equal((await J('/event/api/staff/claim', { method: 'POST', who: 'pre', body: { id } })).status, 200);
  assert.equal((await J('/event/api/staff/claim', { method: 'POST', who: 'deux', body: { id } })).status, 409);   // pas de double prise en charge
  const tPret = Date.now(); assert.equal((await J('/event/api/staff/ready', { method: 'POST', who: 'pre', body: { id } })).status, 200);   // plus de zone à choisir (07/12/2026)
  const pr = (await J('/event/api/pass', { method: 'POST', staff: false, body: { token } })).body.pass; assert.equal(pr.display, 'ready');
  assert.ok(Math.abs(pr.expiresAt - pr.readyAt - 30 * MIN) < 5 && pr.readyAt >= tPret - 5);   // 30 minutes à partir du clic réel
  // la caisse : scan du jeton (session obligatoire), encaissement
  assert.equal((await J('/event/api/staff/resolve', { method: 'POST', who: 'pre', body: { token } })).status, 403);
  assert.equal((await J('/event/api/staff/resolve', { method: 'POST', staff: true, body: { token } })).status, 401);
  assert.equal((await J('/event/api/staff/resolve', { method: 'POST', who: 'cai', body: { token: 'x'.repeat(43) } })).status, 404);
  const sc = await J('/event/api/staff/resolve', { method: 'POST', who: 'cai', body: { token } }); assert.equal(sc.status, 200); assert.equal(sc.body.reservation.id, id); assert.equal(sc.body.reservation.pickupLocation, D.DEFAULT_ZONE);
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

test('équipe : moindre accès, WhatsApp assisté remis au geste et journalisé, « rendre » une commande, note interne, renvoi, motif de prolongation', async () => {
  const r = await reserve('Olivia', [{ sku: SKU.multi, qty: 1 }], { notifyPref: 'whatsapp' }); assert.equal(r.status, 201);
  const id = db.getDb().prepare('SELECT id FROM reservations WHERE first_name = ?').get('Olivia').id;
  const voir = async (who) => (await J('/event/api/staff/queue', { who })).body.reservations.find((x) => x.id === id);
  const pv = await voir('pre'); assert.equal(pv.email, ''); assert.equal(pv.phone, ''); assert.equal(pv.whatsapp, ''); assert.equal(pv.notifyPref, 'whatsapp');   // préparation : ni e-mail ni téléphone
  assert.ok(!/079|example\.com/.test(JSON.stringify((await J('/event/api/staff/reservation', { method: 'POST', who: 'pre', body: { id } })).body)));
  const cv = await voir('cai'); assert.equal(cv.email, 'cliente@example.com'); assert.equal(cv.phone, '079 123 45 67');
  assert.equal((await J('/event/api/staff/whatsapp/open', { method: 'POST', who: 'pre', body: { id } })).body.code, 'nothing_to_send');   // pas de message avant « prête »
  // « rendre » : seulement la personne qui l'a prise (ou l'administration) ; un collègue la reprend ensuite
  assert.equal((await J('/event/api/staff/claim', { method: 'POST', who: 'pre', body: { id } })).status, 200);
  assert.equal((await J('/event/api/staff/release', { method: 'POST', who: 'deux', body: { id } })).status, 403);
  assert.equal((await J('/event/api/staff/release', { method: 'POST', who: 'cai', body: { id } })).status, 403);   // la caisse ne prépare pas
  assert.equal((await J('/event/api/staff/release', { method: 'POST', who: 'pre', body: { id } })).status, 200);
  assert.equal((await voir('pre')).prepState, 'pending');
  assert.equal((await J('/event/api/staff/claim', { method: 'POST', who: 'deux', body: { id } })).status, 200);
  assert.equal((await J('/event/api/staff/ready', { method: 'POST', who: 'deux', body: { id, location: 'Zone C' } })).status, 200);
  // WhatsApp : le lien (donc le numéro) n'est jamais listé ; il est remis au geste « Prévenir », journalisé
  assert.ok(!JSON.stringify((await J('/event/api/staff/queue', { who: 'cai' })).body).includes('wa.me'));
  assert.equal((await J('/event/api/staff/whatsapp/open', { method: 'POST', who: 'pre', staff: false, body: { id } })).status, 403);   // sans X-MG-Staff
  const wa = await J('/event/api/staff/whatsapp/open', { method: 'POST', who: 'pre', body: { id } }); assert.equal(wa.status, 200);
  assert.match(wa.body.link, /^https:\/\/wa\.me\/41791234567\?text=/); assert.match(decodeURIComponent(wa.body.link), /Bonne nouvelle ! Votre sélection MAGALAÏ est prête\.[\s\S]*R-\d{3}/);
  assert.equal((await voir('pre')).notifications.whatsapp.status, 'opened');
  assert.equal((await J('/event/api/staff/whatsapp/mark', { method: 'POST', who: 'pre', body: { id, status: 'oops' } })).status, 422);
  const mk = await J('/event/api/staff/whatsapp/mark', { method: 'POST', who: 'pre', body: { id, status: 'sent' } }); assert.equal(mk.status, 200);
  assert.equal(mk.body.reservation.notifications.whatsapp.status, 'sent'); assert.equal(mk.body.reservation.notifications.whatsapp.by, 'PRE'); assert.equal(mk.body.reservation.phone, '');
  assert.equal(db.getDb().prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action LIKE 'notify.whatsapp_%' AND entity_id = ?").get(id).n, 2);
  assert.ok(!db.getDb().prepare("SELECT details FROM audit_log WHERE action LIKE 'notify.%' AND entity_id = ?").all(id).some((x) => /079|wa\.me/.test(x.details || '')), 'ni numéro ni lien au journal');
  // note interne et renvoi d'e-mail : caisse (et administration) seulement ; la cliente ne voit jamais la note
  assert.equal((await J('/event/api/staff/note', { method: 'POST', who: 'pre', body: { id, note: 'x' } })).status, 403);
  const nt = await J('/event/api/staff/note', { method: 'POST', who: 'cai', body: { id, note: '  Revient après   le discours ' } }); assert.equal(nt.body.reservation.internalNote, 'Revient après le discours');
  assert.ok(!('internalNote' in (await J('/event/api/pass', { method: 'POST', staff: false, body: { token: r.body.token } })).body.pass));
  assert.equal((await J('/event/api/staff/notify/resend', { method: 'POST', who: 'pre', body: { id } })).status, 403);
  const rs = await J('/event/api/staff/notify/resend', { method: 'POST', who: 'cai', body: { id } }); assert.equal(rs.status, 200); assert.equal(rs.body.queued, 1);
  // prolongation : seulement après « prête », motif journalisé, nouvelle échéance annoncée
  const avant = (await voir('cai')).expiresAt;
  const ex = await J('/event/api/staff/extend', { method: 'POST', who: 'cai', body: { id, reason: 'revient après le discours' } }); assert.equal(ex.status, 200); assert.equal(ex.body.reservation.expiresAt - avant, 15 * MIN);
  assert.match(db.getDb().prepare("SELECT details FROM audit_log WHERE action LIKE '%extend%' AND entity_id = ? ORDER BY id DESC").get(id).details, /discours/);
  assert.equal(db.getDb().prepare("SELECT COUNT(*) AS n FROM notifications WHERE reservation_id = ? AND kind = 'extended'").get(id).n >= 1, true);
  await J('/event/api/pass/cancel', { method: 'POST', staff: false, body: { token: r.body.token } });
});

test('délai passé côté serveur (horloge) : « À déballer », encore réservée ; déballage → expirée, plus d’encaissement', async () => {
  const base = Date.now(); D.setClock(() => base);
  const r = await reserve('Hélène', [{ sku: SKU.multi, qty: 1 }]); const id = db.getDb().prepare('SELECT id FROM reservations WHERE first_name = ?').get('Hélène').id; const token = r.body.token;
  await J('/event/api/staff/claim', { method: 'POST', who: 'pre', body: { id } }); await J('/event/api/staff/ready', { method: 'POST', who: 'pre', body: { id, location: 'Zone A' } });
  D.setClock(() => base + 29 * MIN); assert.equal((await J('/event/api/pass', { method: 'POST', staff: false, body: { token } })).body.pass.display, 'ready');
  D.setClock(() => base + 31 * MIN); D.expireDue();   // tâche planifiée
  const p = (await J('/event/api/pass', { method: 'POST', staff: false, body: { token } })).body.pass; assert.equal(p.display, 'unpack'); assert.equal(p.serverNow, base + 31 * MIN); assert.equal(p.expiresAt, base + 41 * MIN);
  const q = (await J('/event/api/staff/queue', { who: 'pre' })).body.reservations.find((x) => x.id === id); assert.equal(q.prepState, 'return_required'); assert.ok(q.unpackAt);   // « À déballer »
  const sc = await J('/event/api/staff/resolve', { method: 'POST', who: 'cai', body: { token } }); assert.equal(sc.body.reservation.state, 'active');   // encore réservée : « Payer maintenant » possible
  assert.equal((await J('/event/api/staff/return', { method: 'POST', who: 'pre', body: { id } })).status, 200);   // déballée
  assert.equal((await J('/event/api/pass', { method: 'POST', staff: false, body: { token } })).body.pass.display, 'expired');
  assert.equal((await J('/event/api/staff/cashin/start', { method: 'POST', who: 'cai', body: { id } })).status, 409);   // plus d'encaissement après le déballage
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

test('MAGALAÏ Live : administration seulement, invitée visible dès l’identification, e-mails masqués, chiffres sans double comptage, export', async () => {
  for (const who of ['pre', 'cai', 'deux']) assert.equal((await call('/event/api/live/snapshot', { who })).status, 403);
  assert.equal((await call('/event/api/live/snapshot')).status, 401);
  const live = async () => (await J('/event/api/live/snapshot', { who: 'adm' })).body;
  const paula = (s) => s.guests.find((x) => x.firstName === 'Paula');
  const s0 = await live();
  const e = await entrer('Paula', { lastName: 'Zoller', email: 'paula.zoller@example.com' }); assert.equal(e.status, 201);
  const s1 = await live(); assert.equal(s1.counters.guests.identified, s0.counters.guests.identified + 1);
  assert.equal(paula(s1).status, 'sans_selection'); assert.equal(paula(s1).email, 'p••••@example.com'); assert.ok(!JSON.stringify(s1).includes('paula.zoller'), 'e-mail jamais en clair dans Live');
  await choisir(e.cookie, [{ sku: SKU.multi, qty: 2 }]);
  const s2 = await live(); assert.equal(paula(s2).status, 'selection'); assert.equal(paula(s2).cartPairs, 2);
  const cart = s2.carts.find((c) => c.guest === 'Paula Zoller'); assert.equal(cart.pairs, 2); assert.equal(s2.counters.carts.open, s1.counters.carts.open + 1);
  assert.equal(s2.counters.carts.valueCents - s1.counters.carts.valueCents, cart.valueCents); assert.equal(s2.counters.revenue.caCents, s1.counters.revenue.caCents);   // un panier n'est jamais du CA
  const r = await valider(e.cookie); assert.equal(r.status, 201);
  const s3 = await live(); assert.equal(paula(s3).status, 'reservee'); assert.equal(s3.counters.carts.open, s1.counters.carts.open);   // panier converti : il quitte les paniers ouverts
  assert.equal(s3.counters.orders.reservee, s2.counters.orders.reservee + 1); assert.equal(s3.counters.pairs.reserved, s2.counters.pairs.reserved + 2);
  const id = db.getDb().prepare('SELECT id FROM reservations WHERE first_name = ?').get('Paula').id; const total = D.getStaffView(id).totalCents;
  await J('/event/api/staff/claim', { method: 'POST', who: 'pre', body: { id } }); await J('/event/api/staff/ready', { method: 'POST', who: 'pre', body: { id, location: 'Zone A' } });
  assert.equal(paula(await live()).status, 'prete');
  await J('/event/api/staff/cashin/start', { method: 'POST', who: 'cai', body: { id } });
  assert.equal((await J('/event/api/staff/cashin/confirm', { method: 'POST', who: 'cai', body: { id, method: 'cash', amountCents: total, idemKey: key() } })).status, 200);
  const s4 = await live(); assert.equal(paula(s4).status, 'payee'); assert.equal(paula(s4).paidCents, total);
  assert.equal(s4.counters.revenue.caCents - s3.counters.revenue.caCents, total); assert.equal(s4.counters.revenue.paidOrders, s3.counters.revenue.paidOrders + 1);
  assert.equal(s4.counters.pairs.sold - s3.counters.pairs.sold, 2); assert.equal(s4.counters.pairs.reserved, s3.counters.pairs.reserved - 2);
  assert.equal(s4.counters.revenue.averageCents, Math.round(s4.counters.revenue.caCents / s4.counters.revenue.paidOrders));
  assert.equal(s4.counters.conversion.identified, s4.counters.guests.identified); assert.ok(s4.counters.conversion.paidGuests >= 1);
  const o = s4.counters.orders; assert.equal(['reservee', 'preparation', 'prete', 'encaissement', 'payee', 'remise', 'expiree', 'annulee', 'remboursee'].reduce((n, k) => n + o[k], 0), o.total);   // chaque commande comptée une fois
  assert.ok(s4.stats.methods.some((m) => m.method === 'cash' && m.cents >= total));
  assert.ok(s4.stats.topSold.some((x) => x.sku === SKU.multi));
  // export (administration) : identité déclarée complète
  assert.equal((await call('/event/api/live/export/invitees.csv', { who: 'cai' })).status, 403);
  const csv = await (await call('/event/api/live/export/invitees.csv', { who: 'adm' })).text(); assert.match(csv, /Paula;Zoller;paula\.zoller@example\.com/);
  const pg = await fetch(B + '/live', { redirect: 'manual' }); assert.equal(pg.status, 302); assert.equal(pg.headers.get('location'), '/event/live');
  const html = await fetch(B + '/event/live'); assert.equal(html.status, 200); assert.match(html.headers.get('x-robots-tag'), /noindex/); assert.match(await html.text(), /live\.js/);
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
  assert.equal((await valider(r.cookie)).status, 401);   // la session de la soirée clôturée ne vaut plus rien
  assert.equal((await entrer('Kim')).status, 403);       // plus d'entrée (donc plus de réservation) après clôture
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
  let ck = null; const evAvail = async () => (await (await fetch(B + '/event/api/availability', { headers: { cookie: ck } })).json()).available[sku];
  const c = await J('/event/api/admin/event/create', { method: 'POST', who: 'adm', body: { name: 'Vente privée', slug: 'vp-lie', venue: 'Salle Faguillon', startsAt: Date.now() - 600000, endsAt: Date.now() + 5 * 3600000, mode: 'live' } }); assert.equal(c.status, 201);
  const o = await J('/event/api/admin/event/open', { method: 'POST', who: 'adm', body: { id: c.body.id } }); assert.equal(o.status, 200); assert.equal(o.body.settings.stockMode, 'shared'); assert.equal(o.body.settings.mode, 'live');
  const porte = await fetch(B + '/event/vp-lie'); assert.equal(porte.status, 200); assert.match(await porte.text(), /entree\.js/);   // le QR mène à la porte d'entrée de l'événement
  ck = (await entrer('Mia', { slug: 'vp-lie' })).cookie; assert.ok(ck);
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

test('dernière paire, en même temps : une commande EN LIGNE contre une réservation à la SOIRÉE — un seul gagnant, jamais de stock négatif', async () => {
  const p = prods().find((x) => x.stock >= 2 && x.ref !== SKU.multi && x.ref !== SKU.autre); const sku = p.ref;
  const c = await J('/event/api/admin/event/create', { method: 'POST', who: 'adm', body: { name: 'Course', slug: 'vp-course', venue: 'Salle', startsAt: Date.now() - 600000, endsAt: Date.now() + 3600000, mode: 'live' } }); assert.equal(c.status, 201);
  assert.equal((await J('/event/api/admin/event/open', { method: 'POST', who: 'adm', body: { id: c.body.id } })).status, 200);
  const ck = (await entrer('Zoé', { slug: 'vp-course' })).cookie; assert.ok(ck);
  assert.equal((await choisir(ck, [{ sku, qty: 1 }])).status, 200);
  db.getDb().prepare('UPDATE produits SET stock = 1 WHERE ref = ?').run(sku);   // il ne reste qu'une paire
  const commande = { client: { prenom: 'Camille', nom: 'Dupont', email: 'camille@example.com', tel: '079 123 45 67' }, adresse: { rue: 'Rue du Rhône 12', npa: '1204', ville: 'Genève' }, livraison: 'standard', paiement: 'twint', lignes: [{ slug: p.slug, qty: 1 }] };
  const [web, soiree] = await Promise.all([
    fetch(B + '/api/commandes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(commande) }).then((r) => r.status),
    valider(ck).then((r) => r.status),
  ]);
  assert.deepEqual([web, soiree].filter((s) => s === 201).length, 1, `site ${web} / soirée ${soiree}`);
  assert.ok([web, soiree].every((s) => s === 201 || s === 409), `site ${web} / soirée ${soiree}`);
  assert.ok(db.getProduct(p.slug).stock >= 0);
  const affiche = (await (await fetch(B + '/api/catalogue')).json()).produits.find((x) => x.ref === sku).stock; assert.equal(affiche, 0);
  const ev = (await J('/event/api/availability', { headers: { cookie: ck } })).body.available[sku] ?? 0; assert.equal(ev, 0);   // absente = 0 (common.js)
  assert.notEqual((await J('/event/api/admin/event/reset-rehearsal', { method: 'POST', who: 'adm', body: { id: c.body.id } })).status, 200);   // une vraie soirée ne s'efface jamais
  assert.equal((await J('/event/api/admin/event/close', { method: 'POST', who: 'adm', body: { id: c.body.id, force: true } })).status, 200);
});

test('répétition effacée : invitées, paniers, réservations et messages de test supprimés ; les anciennes sessions ne valent plus rien', async () => {
  const c = await J('/event/api/admin/event/create', { method: 'POST', who: 'adm', body: { name: 'Répétition 2', slug: 'repet-reset', venue: 'Salle', startsAt: Date.now() - 600000, endsAt: Date.now() + 3600000, mode: 'rehearsal' } }); assert.equal(c.status, 201);
  const id = c.body.id; assert.equal((await J('/event/api/admin/event/open', { method: 'POST', who: 'adm', body: { id } })).status, 200);
  const sku = prods().find((x) => x.stock >= 2).ref;
  const r = await reserve('Romy', [{ sku, qty: 1 }]); assert.equal(r.status, 201);
  const autre = (await entrer('Sacha', { slug: 'repet-reset' })).cookie; assert.equal((await choisir(autre, [{ sku, qty: 1 }])).status, 200);
  const rid = db.getDb().prepare('SELECT id FROM reservations WHERE event_id = ? AND first_name = ?').get(id, 'Romy').id;
  assert.equal((await J('/event/api/staff/claim', { method: 'POST', who: 'pre', body: { id: rid } })).status, 200);
  assert.equal((await J('/event/api/staff/ready', { method: 'POST', who: 'pre', body: { id: rid, location: 'Zone A' } })).status, 200);
  const compte = () => Object.fromEntries(['event_sessions', 'event_carts', 'reservations'].map((t) => [t, db.getDb().prepare(`SELECT COUNT(*) n FROM ${t} WHERE event_id = ?`).get(id).n])
    .concat([['notifications', db.getDb().prepare('SELECT COUNT(*) n FROM notifications WHERE reservation_id IN (SELECT id FROM reservations WHERE event_id = ?)').get(id).n]]));
  const avant = compte(); assert.ok(avant.event_sessions >= 2 && avant.event_carts >= 2 && avant.reservations === 1 && avant.notifications >= 1, JSON.stringify(avant));
  assert.equal((await J('/event/api/admin/event/reset-rehearsal', { method: 'POST', who: 'cai', body: { id } })).status, 403);   // la caisse ne peut pas effacer
  assert.equal((await J('/event/api/admin/event/reset-rehearsal', { method: 'POST', who: 'adm', body: { id } })).status, 200);
  assert.deepEqual(compte(), { event_sessions: 0, event_carts: 0, reservations: 0, notifications: 0 });
  assert.equal((await J('/event/api/guest/cart', { headers: { cookie: autre } })).status, 401);   // session effacée : retour à la porte d'entrée
  const live = (await J('/event/api/live/snapshot', { who: 'adm' })).body; assert.equal(live.counters.guests.identified, 0); assert.equal(live.counters.orders.total, 0);
  assert.equal((await J('/event/api/admin/event/close', { method: 'POST', who: 'adm', body: { id } })).status, 200);
});
