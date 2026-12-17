// Page « Occasions spéciales » = galerie de la marque, mise à jour en direct depuis l'admin.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, existsSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'magalai-gal-'));
process.env.DB_FILE = path.join(tmp, 'g.db'); process.env.ADMIN_PASSWORD = 'secret-test';
const { start } = await import('../server/server.mjs'); const { config } = await import('../server/config.mjs');
config.galerieDir = path.join(tmp, 'galerie');
let srv, B, cookie;
const rd = (f) => readFileSync(path.join(ROOT, f), 'utf8');
const post = (p, body, h = {}) => fetch(B + p, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) });
const webp = () => Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 1, 0, 0]), Buffer.from('WEBP'), Buffer.alloc(400, 7)]).toString('base64');
before(async () => { srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`; const l = await post('/api/admin/connexion', { motDePasse: 'secret-test' }); cookie = l.headers.get('set-cookie').split(';')[0]; });
after(() => { srv.server.closeAllConnections?.(); srv.server.close(); });

test('galerie publique : photos de départ, empreinte, aucun champ interne', async () => {
  const j = await (await fetch(B + '/api/galerie')).json();
  assert.ok(j.items.length >= 6); assert.ok(typeof j.version === 'string' && j.version.length > 3);
  for (const it of j.items) { assert.ok(it.src.startsWith('assets/img/')); assert.ok(!('provisoire' in it) && !('actif' in it) && !('ordre' in it)); }
  const same = await (await fetch(`${B}/api/galerie?v=${encodeURIComponent(j.version)}`)).json(); assert.equal(same.inchange, true); assert.ok(!same.items);
});
test('admin : ajout, modification, masquage, ordre, suppression — la galerie publique change à chaque fois', async () => {
  const v0 = (await (await fetch(B + '/api/galerie')).json()); const n0 = v0.items.length;
  assert.equal((await post('/api/admin/galerie-ajouter', { data: webp() })).status, 401, 'sans connexion : refusé');
  assert.equal((await post('/api/admin/galerie-ajouter', { data: Buffer.from('pas une image '.repeat(40)).toString('base64') }, { cookie })).status, 422, 'fichier non image refusé');
  const add = await (await post('/api/admin/galerie-ajouter', { data: webp(), titre: 'Soirée de lancement', evenement: 'Soirées', date: '2026-12-11', legende: 'Camille porte Hermès.', slug: 'hermesa', w: 800, h: 1000 }, { cookie })).json();
  assert.ok(add.photo.id); assert.ok(existsSync(path.join(config.galerieDir, path.basename(add.photo.src))), 'fichier écrit');
  let j = await (await fetch(B + '/api/galerie')).json();
  assert.equal(j.items.length, n0 + 1); assert.notEqual(j.version, v0.version);
  const it = j.items.find((x) => x.id === add.photo.id); assert.equal(it.titre, 'Soirée de lancement'); assert.equal(it.boucle?.slug, 'hermesa'); assert.equal(it.date, '2026-12-11');
  // modification, masquage
  await post('/api/admin/galerie-modifier', { id: add.photo.id, titre: 'Cocktail', evenement: 'Soirées', date: '', slug: '', legende: '', actif: false }, { cookie });
  j = await (await fetch(B + '/api/galerie')).json(); assert.ok(!j.items.some((x) => x.id === add.photo.id), 'masquée : retirée du site');
  await post('/api/admin/galerie-modifier', { id: add.photo.id, titre: 'Cocktail', actif: true }, { cookie });
  // ordre : la dernière photo monte d'un rang
  const avant = (await (await fetch(B + '/api/galerie')).json()).items.map((x) => x.id); assert.equal(avant.at(-1), add.photo.id);
  await post('/api/admin/galerie-ordre', { id: add.photo.id, delta: -1 }, { cookie });
  const apres = (await (await fetch(B + '/api/galerie')).json()).items.map((x) => x.id); assert.equal(apres.at(-2), add.photo.id);
  // le tableau de bord de l'admin voit aussi les photos masquées / provisoires
  const t = await (await fetch(B + '/api/admin/tableau', { headers: { cookie } })).json(); assert.ok(t.galerie.length >= n0 + 1); assert.ok(t.galerie.some((x) => x.provisoire));
  // suppression : ligne et fichier
  assert.equal((await post('/api/admin/galerie-supprimer', { id: add.photo.id }, { cookie })).status, 200);
  assert.ok(!existsSync(path.join(config.galerieDir, path.basename(add.photo.src)))); assert.equal((await (await fetch(B + '/api/galerie')).json()).items.length, n0);
});
test('page « Occasions spéciales » : uniquement la soirée de lancement, ancienne page d’idées remplacée', async () => {
  const h = await (await fetch(B + '/occasions')).text();
  assert.ok(!/id="gal-grille"|pages\/galerie\.js/.test(h), 'plus de galerie d’occasions : seulement les photos de la soirée de lancement'); assert.match(h, /id="soiree-lancement"/); assert.match(rd('public/assets/js/pages/soiree.js'), /initLayout\(\{ active: 'occasions' \}\)/, 'l’en-tête et le pied de page doivent rester chargés'); assert.match(h, /Occasions <em>spéciales<\/em>/);
  assert.ok(!/id="sel-cadeau"|id="scenarios"/.test(h));
  const js = rd('public/assets/js/pages/galerie.js'); assert.match(js, /setInterval\([\s\S]*?20000\)/); assert.ok(js.includes('visibilitychange') && js.includes('api/galerie'));
  assert.equal((await fetch(B + '/assets/css/galerie.css')).status, 200);
  const a = rd('public/assets/js/admin.js'); assert.ok(a.includes('viewGalerie') && a.includes('galerie-ajouter') && a.includes('Galerie'));
});
