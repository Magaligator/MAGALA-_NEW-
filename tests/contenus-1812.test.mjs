// Contenus « à relire » (18/12/2026) : 3e paragraphe des 5 univers, guide « Quelle paire pour quelle envie ? » (Journal + Histoire ; retiré de la Boutique le 19/12),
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
  precieuses: 'Argent 925, argent rhodié, argent plaqué or jaune ou rose 14 carats',
  audacieuses: 'Volumes sculptés, ajours, dorures franches',
  nomades: 'Inspirées des cultures africaines et d’ailleurs',
};
test('chaque univers a son 3e paragraphe (rendu serveur, lisible par Google)', async () => {
  for (const [id, debut] of Object.entries(TROISIEMES)) assert.ok((await get(`/boutique/${id}`)).includes(debut), id);
});
test('Journal : guide « Quelle paire pour quelle envie ? » avec modèles cliquables et vignettes ; plus rien dans la Boutique (19/12)', async () => {
  const h = await get('/journal');
  assert.ok(h.includes('Quelle paire pour <em>quelle envie ?</em>'));
  for (const s of ['yara', 'christel', 'natalia', 'cleopatre', 'soraia']) { assert.ok(h.includes(`href="/produit/${s}"`), s); assert.ok(h.includes(`assets/img/ivoire/${s}/mini.webp`), `vignette ${s}`); }
  assert.ok(h.includes('Notre modèle :') && h.includes('Nos modèles :'));
  assert.ok(!(await get('/journal?categorie=tendances')).includes('Quelle paire pour'), 'pas sur les pages filtrées du Journal');
  for (const p of ['/boutique', '/boutique/eclatantes']) assert.ok(!(await get(p)).includes('Quelle paire pour'), `le guide n’est plus sur ${p}`);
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
test('Boutique EN/DE : plus de guide (19/12)', async () => {
  assert.ok(!(await get('/en/boutique')).includes('Which pair for') && !(await get('/de/boutique')).includes('Unser Modell:'));
});

test('le nom MAGALAÏ s’écrit en Brown Sugar (logo) dans les textes, jamais dans les adresses ni les balises', async () => {
  const { habillerNom } = await import('../server/marque.mjs');
  const h = habillerNom('<head><title>MAGALAÏ | Boutique</title><meta name="description" content="MAGALAÏ"></head><body><p>Bienvenue chez MAGALAÏ. Écrivez à info@magalai.ch ou sur magalai.ch ou @magalai_bouclesdoreilles.</p><script>var x="MAGALAÏ"</script><h1 aria-label="MAGALAÏ">Le Journal <em>MAGALAÏ</em></h1></body>');
  assert.ok(h.includes('<title>MAGALAÏ | Boutique</title>') && h.includes('<meta name="description" content="MAGALAÏ">'), 'balises du head intactes');
  assert.ok(h.includes('chez <span class="mg">MAGALAÏ</span>.'), 'nom dans le texte');
  assert.ok(h.includes('<em><span class="mg">MAGALAÏ</span></em>'));
  assert.ok(h.includes('info@magalai.ch ou sur magalai.ch ou @magalai_bouclesdoreilles'), 'adresses intactes');
  assert.ok(h.includes('var x="MAGALAÏ"') && h.includes('aria-label="MAGALAÏ"'), 'scripts et attributs intacts');
  assert.equal(habillerNom(h), h, 'idempotent');
  const acc = await (await fetch(B + '/histoire')).text();
  assert.ok(acc.includes('<span class="mg">MAGALAÏ</span>'));
});
test('menu : Boutique, Occasions, Livraison à gauche ; Histoire et Journal à droite avec langues et icônes', () => {
  const l = readFileSync(path.join(ROOT, 'public/assets/js/layout.js'), 'utf8');
  const g = l.slice(l.indexOf('<nav class="nav"'), l.indexOf('<nav class="nav nav-droite"'));
  assert.ok(g.includes("'occasions'") && g.includes("'livraison'") && !g.includes("'histoire'") && !g.includes('journalLien'));
  assert.match(l, /<nav class="nav nav-droite"[^>]*>\$\{a\('histoire'[^}]*\}\$\{journalLien\(active\)\}<\/nav>/);
});

test('Journal : photo de l’écrin (soirée) pour « nettoyer », boutons sans le nom, univers comme sur l’accueil', async () => {
  const h = await get('/journal/nettoyer-entretenir-boucles-oreilles');
  assert.ok(h.includes('soiree-lancement-magalai-11-decembre-2026-04-ecrin-rouge-800.webp') && !h.includes('pochette-velours'));
  assert.match(h, /class="btn jr-cta-btn"[^>]*>Retrouvez les boucles<\/a>/);
  assert.match(await get('/journal/tendances-boucles-oreilles-2027'), /jr-cta-btn"[^>]*>Explorez les inspirations<\/a>/);
  const j = await get('/journal');
  assert.ok(j.includes('id="collections"') && j.includes('class="col-carte"') && j.includes('pour chacune') && j.includes('maison.css') && !j.includes('jr-univers-grille'));
  assert.ok(!(await get('/journal/boucles-oreilles-mariage')).includes('jr-hero'), 'l’en-tête flottant n’existe que sur /journal');
});

test('Journal : l’article « cheveux courts » a la photo d’Anaïs', async () => {
  const h = await get('/journal/boucles-oreilles-cheveux-courts');
  assert.match(h, /class="jr-couv"><div[^>]*><img src="\/assets\/img\/ivoire\/anais\/porte-1/);
});

test('Journal : l’article « lunettes » a la photo d’Hinda', async () => {
  assert.match(await get('/journal/boucles-oreilles-avec-lunettes'), /class="jr-couv"><div[^>]*><img src="\/assets\/img\/ivoire\/hinda\/porte-2/);
});
