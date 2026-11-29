// Ambiance « Pièces phares » étendue au site : chargée sur les pages de la boutique, jamais sur la visite 3D ni les autres maquettes.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.DB_FILE = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-amb-')), 'a.db');
let srv, B;
before(async () => { const { start } = await import('../server/server.mjs'); srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`; });
after(() => { srv.server.closeAllConnections?.(); srv.server.close(); });

test('ambiance : feuille de style et script servis', async () => {
  for (const f of ['assets/css/ambiance.css', 'assets/js/ambiance.js']) assert.equal((await fetch(`${B}/${f}`)).status, 200, f);
});
test('ambiance : chargée sur les pages de la boutique, pas sur la visite 3D ni les maquettes', async () => {
  for (const p of ['/', '/boutique', '/produit/camila', '/commande', '/histoire', '/occasions', '/livraison', '/contact', '/infos', '/boutique/nomades']) {
    assert.match(await (await fetch(B + p)).text(), /assets\/css\/ambiance\.css/, p);
  }
  for (const p of ['/visite', '/atelier', '/histoires', '/suspendues', '/event']) assert.ok(!/ambiance\.css/.test(await (await fetch(B + p)).text()), p + ' ne doit pas charger l’ambiance');
});
test('ambiance : réduction des animations et désactivation par page prévues', () => {
  const css = readFileSync(path.join(ROOT, 'public/assets/css/ambiance.css'), 'utf8'), js = readFileSync(path.join(ROOT, 'public/assets/js/ambiance.js'), 'utf8');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/); assert.match(js, /prefers-reduced-motion: reduce/); assert.match(js, /data-ambiance|dataset\.ambiance/);
});
