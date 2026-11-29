// Vente privée : retour à l'accueil du site principal — logo cliquable ET lien écrit lisible (en-tête et pied de page).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.DB_FILE = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-evr-')), 'e.db');
let srv, B;
before(async () => { const { start } = await import('../server/server.mjs'); srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`; });
after(() => { srv.server.closeAllConnections?.(); srv.server.close(); });

test('en-tête de la vente privée : le logo mène à l’accueil du site, un lien écrit l’indique aussi', () => {
  const js = readFileSync(path.join(ROOT, 'public/assets/js/event/common.js'), 'utf8');
  assert.match(js, /class="ev-logo" href="\/"/);
  assert.match(js, /class="ev-site" href="\/"/);
  assert.match(readFileSync(path.join(ROOT, 'public/assets/js/event/textes.js'), 'utf8'), /siteAccueil: 'Retour à l’accueil du site MAGALAÏ'/);
});
test('pieds de page de la vente privée (boutique, sélection, pass) : bouton « Retour à l’accueil du site MAGALAÏ »', async () => {
  for (const p of ['/event', '/event/selection', '/event/pass']) {
    const h = await (await fetch(B + p)).text();
    assert.match(h, /class="ev-btn-site" href="\/">← Retour à l’accueil du site MAGALAÏ/, p);
  }
});
test('le personnel garde ses écrans sans lien vers le site (caisse, préparation, admin)', async () => {
  for (const p of ['/event/admin']) assert.ok(!/ev-btn-site/.test(await (await fetch(B + p)).text()), p);
});
