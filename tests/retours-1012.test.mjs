// Retours du 10/12/2026 — vendeuses sans case d'accord + barre du panier, étapes cochées, articles qui défilent,
// espace administrateur unique (une connexion ouvre la boutique ET la soirée).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (f) => readFileSync(path.join(ROOT, f), 'utf8');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'magalai-1012-'));
process.env.DB_FILE = path.join(tmp, 'test.db'); process.env.ADMIN_PASSWORD = 'secret-test-1012';
const { start } = await import('../server/server.mjs');
const { config } = await import('../server/config.mjs');
config.outboxDir = path.join(tmp, 'outbox');
await import('../server/db.mjs');
const A = await import('../server/event/auth.mjs');
const { COMPTES } = await import('../tools/demo-jeu.mjs');
let srv, B;
const cookies = (r) => (r.headers.getSetCookie?.() || [r.headers.get('set-cookie')]).map((c) => c.split(';')[0]);
const post = (p, body, cookie = '') => fetch(B + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg-staff': '1', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
before(async () => {
  srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`;
  for (const [u, nom, roles] of COMPTES) A.createStaff({ username: u, displayName: nom, roles, password: `${nom}10x` });
});
after(() => { srv.server.closeAllConnections?.(); srv.server.close(); });

test('espace administrateur unique : magali se connecte une fois (boutique OU soirée) et ouvre les deux ; une vendeuse n’ouvre pas la boutique', async () => {
  const r = await post('/api/admin/connexion', { identifiant: 'magali', motDePasse: 'Magali10x' }); assert.equal(r.status, 200);
  const ck = cookies(r); assert.ok(ck.some((c) => c.startsWith('mgadm=')) && ck.some((c) => c.startsWith('mgstaff=')));
  const cookie = ck.join('; ');
  assert.equal((await fetch(B + '/api/admin/tableau', { headers: { cookie } })).status, 200);
  assert.equal((await fetch(B + '/event/api/admin/overview', { headers: { cookie } })).status, 200);
  assert.equal((await post('/api/admin/connexion', { identifiant: 'claire', motDePasse: 'Claire10x' })).status, 403);
  assert.equal((await post('/api/admin/connexion', { identifiant: 'magali', motDePasse: 'faux' })).status, 401);
  assert.equal((await post('/api/admin/connexion', { motDePasse: 'secret-test-1012' })).status, 200, 'le mot de passe de la boutique reste accepté');
  const s = await post('/event/api/staff/login', { username: 'magali', password: 'Magali10x' });
  assert.ok(cookies(s).some((c) => c.startsWith('mgadm=')), 'connexion par la soirée : la boutique est ouverte aussi');
  const v = await post('/event/api/staff/login', { username: 'claire', password: 'Claire10x' });
  assert.ok(!cookies(v).some((c) => c.startsWith('mgadm=') && c.length > 6), 'vendeuse : pas d’accès boutique');
  const out = await post('/api/admin/deconnexion', {}, cookie); assert.ok(cookies(out).some((c) => c === 'mgstaff='), 'quitter ferme les deux');
  const a = rd('public/assets/js/admin.js'); const sc = rd('public/assets/js/event/staff-common.js');
  assert.ok(a.includes('adm-espaces') && a.includes('/event/admin') && a.includes("identifiant: $('#uid')") && !a.includes('viewVente'));
  assert.ok(sc.includes('st-espaces') && sc.includes('href="/admin"'));
});

test('vendeuses : plus de case d’accord, ajout direct, barre « Valider la commande », étapes cochées, articles qui défilent', () => {
  const v = rd('public/assets/js/event/vente.js'); const sc = rd('public/assets/js/event/staff-common.js'); const css = rd('public/assets/css/event-staff.css');
  assert.ok(!/accord/.test(v) && !rd('server/event/vente.mjs').includes('consent_required'));
  assert.ok(v.includes('vt-barre-panier') && v.includes('aller-valider') && v.includes('Ajouter au panier') && v.includes('à la caisse et à l’administration'));
  assert.ok(sc.includes('etapesCmdHtml') && sc.includes("'orange'") && sc.includes("'vert'") && rd('public/assets/js/event/caisse.js').includes('etapesCmdHtml(r)'));
  assert.ok(css.includes('.st-etapes-cmd .orange') && css.includes('.pr-grand .st-articles { max-height') && css.includes('grid-template-columns: auto minmax(0, 1fr) auto'));
});
