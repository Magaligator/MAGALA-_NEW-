// Contenus « à relire » (18/12/2026) : 3e paragraphe des 5 univers, guide « Quelle paire pour quelle envie ? » (Boutique + Histoire),
// section « Quelle boucle d’oreilles offrir ? » (Occasions), paragraphe Express Genève (Livraison) — en français, anglais et allemand.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.DB_FILE = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-ct-')), 'c.db'); process.env.ADMIN_PASSWORD = 'secret-test';
const { start } = await import('../server/server.mjs');
let srv, B;
const get = async (p) => (await fetch(B + p)).text();
before(async () => { srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`; });
after(() => { srv.server.closeAllConnections?.(); srv.server.close(); });

const TROISIEMES = {
  essentielles: 'Ce sont les boucles d’oreilles qu’on remet chaque matin sans réfléchir',
  eclatantes: 'Zircons, pierres scintillantes et touches dorées',
  precieuses: 'Argent 925, argent plaqué or jaune ou rose 14 carats',
  audacieuses: 'Volumes sculptés, ajours, dorures franches',
  nomades: 'Inspirées des cultures africaines et d’ailleurs',
};
test('chaque univers a son 3e paragraphe (rendu serveur, lisible par Google)', async () => {
  for (const [id, debut] of Object.entries(TROISIEMES)) assert.ok((await get(`/boutique/${id}`)).includes(debut), id);
});
test('Boutique : guide « Quelle paire pour quelle envie ? » avec modèles cliquables et vignettes', async () => {
  const h = await get('/boutique');
  assert.ok(h.includes('Quelle paire pour <em>quelle envie ?</em>'));
  for (const s of ['yara', 'christel', 'natalia', 'cleopatre', 'soraia']) { assert.ok(h.includes(`href="/produit/${s}"`), s); assert.ok(h.includes(`assets/img/ivoire/${s}/mini.webp`), `vignette ${s}`); }
  assert.ok(h.includes('Notre modèle :') && h.includes('Nos modèles :'));
  assert.ok(!(await get('/boutique/eclatantes')).includes('Quelle paire pour'), 'le guide n’est que sur la page Boutique');
});
test('Histoire (section IV) : même guide, même source', async () => {
  const h = await get('/histoire');
  assert.ok(h.includes('guide-histoire') && h.includes('href="/produit/natalia"') && h.includes('assets/img/ivoire/soraia/mini.webp'));
  const f = readFileSync(path.join(ROOT, 'public/histoire.html'), 'utf8');
  const { guidePaireHistoire } = await import('../public/assets/js/guide-paire.js');
  const cat = JSON.parse(readFileSync(path.join(ROOT, 'data/catalogue.json'), 'utf8'));
  assert.ok(f.includes(guidePaireHistoire(cat.produits, { url: (s) => `/produit/${s}`, img: (x) => x })), 'histoire.html à jour : relancer node tools/build-guide-histoire.mjs');
});
test('les cinq modèles du guide existent, en stock, dans le bon type', () => {
  const cat = JSON.parse(readFileSync(path.join(ROOT, 'data/catalogue.json'), 'utf8'));
  const p = Object.fromEntries(cat.produits.map((x) => [x.slug, x]));
  assert.equal(p.yara.type, 'creoles'); assert.equal(p.christel.type, 'puces'); assert.equal(p.natalia.type, 'pendantes'); assert.equal(p.soraia.type, 'statement');
  for (const s of ['yara', 'christel', 'natalia', 'cleopatre', 'soraia']) assert.ok(p[s].stock > 0, s);
});
test('Occasions : « Quelle boucle d’oreilles offrir ? » (FR, EN, DE)', async () => {
  const fr = await get('/occasions'); assert.ok(fr.includes('id="offrir"') && fr.includes('Fêtes de fin d’année') && fr.includes('CHF 2.90'));
  assert.ok((await get('/en/occasions')).includes('Which earrings <em>to give?</em>'));
  assert.ok((await get('/de/occasions')).includes('Welche Ohrringe <em>schenken?</em>'));
});
test('Livraison : paragraphe Express Genève (FR, EN, DE)', async () => {
  assert.ok((await get('/livraison')).includes('Boucles d’oreilles livrées à Genève le jour même : commandez avant midi un jour ouvré et un coursier livre l’après-midi'));
  assert.ok((await get('/en/livraison')).includes('a courier delivers in the afternoon, to your home, office or restaurant'));
  assert.ok((await get('/de/livraison')).includes('Für andere Adressen wählen Sie die Lieferung Rapid oder Standard.'));
});
test('Boutique EN/DE : guide traduit, « or » / « oder » intact', async () => {
  const en = await get('/en/boutique'); assert.ok(en.includes('Which pair for <em>which mood?</em>') && en.includes('Our model:') && en.includes('>or<'));
  const de = await get('/de/boutique'); assert.ok(de.includes('Unser Modell:') && de.includes('>oder<'));
});
