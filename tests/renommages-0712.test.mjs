// Décisions de Magali du 07/12/2026 : Daniela → Les Nomades ; « Nat » (créoles roses) → Seli, Les Essentiels ;
// Patricia → Nathalie ; texte de Camila aligné sur ses photos. Les anciennes adresses renvoient vers les nouvelles.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'magalai-renom-'));
process.env.DB_FILE = path.join(tmp, 'test.db');
const { start } = await import('../server/server.mjs');
let srv, B;
before(async () => { srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`; });
after(() => { srv.server.closeAllConnections?.(); srv.server.close(); });

const source = JSON.parse(readFileSync(path.join(ROOT, 'data/catalogue.json'), 'utf8')).produits;
const pub = JSON.parse(readFileSync(path.join(ROOT, 'public/assets/data/catalogue.json'), 'utf8')).produits;
const get = (slug) => source.find((p) => p.slug === slug);

test('catalogue : Seli et Nathalie existent, Nat et Patricia n’existent plus', () => {
  for (const s of ['nat', 'patricia']) { assert.equal(get(s), undefined, s); assert.equal(pub.find((p) => p.slug === s), undefined, s); }
  const seli = get('seli'); assert.equal(seli.nom, 'Seli'); assert.equal(seli.collection, 'essentielles'); assert.equal(seli.ref, 'MG-047'); assert.equal(seli.type, 'creoles');
  const nath = get('nathalie'); assert.equal(nath.nom, 'Nathalie'); assert.equal(nath.ref, 'MG-030'); assert.equal(nath.collection, 'precieuses');
  for (const p of [seli, nath]) for (const im of p.images) { assert.ok(im.src.includes(`/${p.slug}/`), im.src); assert.ok(existsSync(path.join(ROOT, 'public', im.src)), im.src); }
  assert.equal(new Set(source.map((p) => p.ref)).size, source.length, 'références uniques');
});

test('Daniela est dans Les Nomades, Eva reste dans Les Audacieuses', () => {
  assert.equal(get('daniela').collection, 'nomades'); assert.equal(get('eva').collection, 'audacieuses');
  assert.equal(pub.find((p) => p.slug === 'daniela').collection, 'nomades');
});

test('Camila : texte conforme à la charte et aux photos (lilas, vert olive, champagne)', () => {
  const c = get('camila'); const mots = c.description.trim().split(/\s+/).length;
  assert.ok(mots >= 35 && mots <= 70, `${mots} mots`); assert.match(c.description, /lilas/); assert.match(c.description, /vert olive/);
  assert.doesNotMatch(c.description, /bleu/); assert.deepEqual(c.couleurs, ['lilas', 'vert', 'or']);
});

test('anciennes adresses : /produit/nat → /produit/seli et /produit/patricia → /produit/nathalie (301)', async () => {
  for (const [a, b] of [['nat', 'seli'], ['patricia', 'nathalie']]) {
    const r = await fetch(`${B}/produit/${a}`, { redirect: 'manual' });
    assert.equal(r.status, 301); assert.equal(r.headers.get('location'), `/produit/${b}`);
    const h = await (await fetch(`${B}/produit/${b}`)).text();
    assert.match(h, new RegExp(`<title>${b === 'seli' ? 'Seli' : 'Nathalie'}`));
  }
});
