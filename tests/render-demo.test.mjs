// Démonstration en ligne (Render) : réglages de production, données fictives, jamais indexée, mot de passe jamais affiché.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PW = 'essai-demo-2026-x';
const enfants = [];
function lancer(env) {
  const c = spawn(process.execPath, [path.join(ROOT, 'tools/render-demo.mjs')], { cwd: ROOT, env: { PATH: process.env.PATH, PORT: '0', DEMO_URL: 'https://magalai-demo.onrender.com', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  enfants.push(c); let out = '';
  const pret = new Promise((res, rej) => {
    c.stdout.on('data', (d) => { out += d; const m = /\(port (\d+)\)/.exec(out); if (m) res(`http://127.0.0.1:${m[1]}`); });
    c.stderr.on('data', (d) => { out += d; });
    c.on('exit', (code) => rej(Object.assign(new Error(out), { code })));
    setTimeout(() => rej(new Error('pas prêt : ' + out)), 20000);
  });
  return pret;
}
after(() => { for (const c of enfants) c.kill('SIGTERM'); });

test('refuse de démarrer sans mot de passe choisi (ou trop court)', async () => {
  for (const pw of [undefined, 'court', 'magalai-demo']) {
    const e = await lancer(pw ? { DEMO_PASSWORD: pw } : {}).then(() => null, (err) => err);
    assert.ok(e && e.code === 1, `doit refuser : ${pw}`); assert.match(e.message, /DEMO_PASSWORD/);
  }
});

test('démonstration : production, noindex partout, bandeau, liens sans mot de passe, comptes et soirée fictive', async () => {
  const B = await lancer({ DEMO_PASSWORD: PW });
  const h = await (await fetch(B + '/healthz')).json(); assert.equal(h.mode, 'production');
  for (const p of ['/', '/produit/seli', '/boutique/nomades', '/event/lancement-2026', '/demo']) {
    const r = await fetch(B + p); assert.equal(r.status, 200, p); assert.match(r.headers.get('x-robots-tag') || '', /noindex/, p);
    const html = await r.text(); assert.match(html, /data-demo/, `bandeau sur ${p}`); assert.ok(!html.includes(PW), `mot de passe absent de ${p}`);
  }
  assert.doesNotMatch(await (await fetch(B + '/robots.txt')).text(), /Sitemap/);
  const demo = await (await fetch(B + '/demo')).text();
  assert.match(demo, /https:\/\/magalai-demo\.onrender\.com\/event\/live/); assert.match(demo, /identifiant : magali/);
  // un seul mot de passe : boutique + comptes de l'équipe
  assert.equal((await fetch(B + '/api/admin/connexion', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ motDePasse: PW }) })).status, 200);
  const login = await fetch(B + '/event/api/staff/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'magali', password: PW }) });
  assert.equal(login.status, 200); assert.match(login.headers.get('set-cookie'), /Secure/, 'cookie sécurisé (HTTPS)');
  const ck = login.headers.get('set-cookie').split(';')[0];
  const ov = await (await fetch(B + '/event/api/admin/overview', { headers: { cookie: ck } })).json();
  assert.ok(JSON.stringify(ov).includes('lancement-2026'), 'soirée fictive ouverte');
  // paiement simulé refusé : la boutique fonctionne en TWINT manuel, comme en vrai
  const r = await fetch(B + '/api/commandes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client: { prenom: 'A', nom: 'B', email: 'a@example.com', tel: '0791234567' }, adresse: { rue: 'Rue 1', npa: '1204', ville: 'Genève' }, livraison: 'standard', paiement: 'demo', lignes: [{ slug: 'seli', qty: 1 }] }) });
  assert.notEqual(r.status, 200);
});

test('render.yaml : branche de la plateforme, offre gratuite, mot de passe demandé à la création (jamais dans le code)', () => {
  const y = readFileSync(path.join(ROOT, 'render.yaml'), 'utf8');
  assert.match(y, /branch: plateforme-vente-privee/); assert.match(y, /plan: free/); assert.match(y, /startCommand: npm run render/);
  assert.match(y, /key: DEMO_PASSWORD\s+#[^\n]*\n\s+sync: false/); assert.match(y, /healthCheckPath: \/healthz/);
  assert.match(readFileSync(path.join(ROOT, 'package.json'), 'utf8'), /"render": "node tools\/render-demo\.mjs"/);
});
