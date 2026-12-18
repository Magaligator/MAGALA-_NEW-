// Le Journal MAGALAÏ : import (publié le 18/12/2026 à la demande de Magali), un brouillon reste invisible, pages indexables, CTA, plan du site, administration.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'magalai-jr-'));
process.env.DB_FILE = path.join(tmp, 'j.db'); process.env.ADMIN_PASSWORD = 'secret-test';
const { start } = await import('../server/server.mjs');
const JR = await import('../server/journal.mjs');
const seed = JSON.parse(readFileSync(path.join(ROOT, 'data/journal/articles.json'), 'utf8'));
let srv, B, cookie;
const post = (p, body, h = {}) => fetch(B + p, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) });
const publier = async (slug, extra = {}) => { const a = JR.getArticle(slug); return post('/api/admin/journal-enregistrer', { ...a, ancienSlug: slug, statut: 'publie', publieLe: null, ...extra }, { cookie }); };
before(async () => { srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`; const l = await post('/api/admin/connexion', { motDePasse: 'secret-test' }); cookie = l.headers.get('set-cookie').split(';')[0]; });
after(() => { srv.server.closeAllConnections?.(); srv.server.close(); });

test('import : 15 articles publiés (demande de Magali, 18/12/2026), textes et métadonnées du cahier des charges', async () => {
  assert.equal(seed.articles.length, 15);
  const l = JR.listeAdmin(); assert.equal(l.length, 15);
  assert.ok(l.every((a) => a.statut === 'publie' && a.publieLe === JR.PUBLICATION_INITIALE), 'les 15 articles sont publiés à la date décidée');
  const h = await (await fetch(B + '/journal')).text(); assert.ok(h.includes('class="jr-hero"') && h.includes('jr-mosaique'), 'bandeau d’ouverture + cartes');
  assert.equal((await fetch(B + '/journal/boucles-oreilles-mariage')).status, 200);
  // les tests suivants vérifient le parcours « brouillon → publication » : on repasse tout en brouillon (comme si Magali dépubliait)
  (await import('../server/db.mjs')).getDb().exec("UPDATE journal_articles SET statut = 'brouillon', publie_le = NULL");
  for (const a of l) { assert.ok(a.titre && a.chapeau && a.corps && a.seoTitre && a.seoDescription && a.motCle && a.ctaLabel && a.ctaDest, a.slug); assert.ok(JR.SLUG_RE.test(a.slug)); }
  assert.equal(JR.getArticle('boucles-oreilles-forme-visage').ctaLabel, 'Trouvez les boucles qui vous ressemblent');
  assert.equal(JR.getArticle('boucles-oreilles-mariage').ctaDest, '/boutique/eclatantes');
  assert.ok(!JR.getArticle('boucles-oreilles-mariage').corps.includes('Visuels'), 'les consignes internes ne sont pas dans le texte public');
});
test('import idempotent : un deuxième passage ne crée rien et n’écrase aucune modification', async () => {
  const r = await post('/api/admin/journal-enregistrer', { ...JR.getArticle('types-boucles-oreilles'), ancienSlug: 'types-boucles-oreilles', chapeau: 'Chapeau retouché par Magali.' }, { cookie }); assert.equal(r.status, 200);
  assert.equal(JR.seedJournal(), 0);
  assert.equal(JR.getArticle('types-boucles-oreilles').chapeau, 'Chapeau retouché par Magali.');
  assert.equal(JR.listeAdmin().length, 15);
});
test('brouillons : invisibles (404), absents du plan du site, du menu d’accueil et de /journal ; /journal vide mais valide', async () => {
  for (const a of seed.articles) assert.equal((await fetch(`${B}/journal/${a.slug}`)).status, 404, a.slug);
  const idx = await fetch(B + '/journal'); assert.equal(idx.status, 200); const h = await idx.text();
  assert.match(h, /<h1 id="jr-h1">Le Journal <em><span class="mg">MAGALAÏ<\/span><\/em><\/h1>/); assert.ok(!h.includes('/journal/boucles'));
  assert.ok(!(await (await fetch(B + '/sitemap.xml')).text()).includes('/journal'));
  assert.ok(!(await (await fetch(B + '/')).text()).includes('jr-accueil'), 'aucune section vide sur l’accueil');
  assert.ok(!(await (await fetch(B + '/llms.txt')).text()).includes('Le Journal'));
});
test('aperçu : l’administration voit le brouillon (noindex), jamais le public', async () => {
  assert.equal((await fetch(`${B}/journal/boucles-oreilles-mariage`)).status, 404);
  const r = await fetch(`${B}/journal/boucles-oreilles-mariage`, { headers: { cookie } }); assert.equal(r.status, 200);
  const h = await r.text(); assert.match(h, /<meta name="robots" content="noindex, nofollow">/); assert.match(h, /brouillon non publié/); assert.match(r.headers.get('x-robots-tag'), /noindex/);
});
test('publication : l’article devient public, HTML indexable complet (H1 unique, canonical, JSON-LD BlogPosting + fil d’Ariane)', async () => {
  assert.equal((await publier('boucles-oreilles-mariage')).status, 200);
  const r = await fetch(`${B}/journal/boucles-oreilles-mariage`); assert.equal(r.status, 200); const h = await r.text();
  assert.equal((h.match(/<h1[ >]/g) || []).length, 1);
  assert.match(h, /<link rel="canonical" href="https:\/\/www\.magalai\.ch\/journal\/boucles-oreilles-mariage">/);
  assert.match(h, /<meta name="robots" content="index, follow/);
  assert.match(h, /<title>Quelles boucles d’oreilles pour un mariage \? \| MAGALAÏ<\/title>/);
  assert.match(h, /<h2 id="pour-la-mariee-penser-a-l-encolure-et-a-la-coiffure">/);
  assert.match(h, /Lors d’un mariage, les boucles d’oreilles peuvent être le détail/);   // contenu dans le HTML rendu, pas ajouté par JavaScript
  const ld = [...h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]));
  const bp = ld.find((x) => x['@type'] === 'BlogPosting'); assert.ok(bp); assert.equal(bp.headline, 'Quelles boucles d’oreilles porter pour un mariage ?'); assert.ok(bp.datePublished && bp.image[0].startsWith('https://')); assert.equal(bp.author.name, 'MAGALAÏ');
  const bc = ld.find((x) => x['@type'] === 'BreadcrumbList'); assert.deepEqual(bc.itemListElement.map((i) => i.name), ['Accueil', 'Le Journal', 'Quelles boucles d’oreilles porter pour un mariage ?']);
  assert.ok(!/hreflang="(en|de)"/.test(h), 'le Journal n’a pas de version /en ni /de');
  assert.equal((await fetch(`${B}/en/journal/boucles-oreilles-mariage`)).status, 404);
});
test('bouton de fin d’article : vrai lien, libellé exact, vers une page commerciale existante (jamais un autre article)', async () => {
  const h = await (await fetch(`${B}/journal/boucles-oreilles-mariage`)).text();
  const m = /<a class="btn jr-cta-btn" href="([^"]+)" data-cta data-slug="boucles-oreilles-mariage" data-dest="([^"]+)">([^<]+)<\/a>/.exec(h); assert.ok(m);
  assert.equal(m[1], '/boutique/eclatantes'); assert.equal(m[3], 'Découvrez les boucles pour vos grandes occasions'); assert.equal(m[2], 'collection');
  assert.equal((await fetch(B + m[1])).status, 200);
  for (const a of JR.listeAdmin()) { assert.ok(JR.destinationValide(a.ctaDest), a.slug); assert.ok(!a.ctaDest.startsWith('/journal'), a.slug); const u = new URL(a.ctaDest, 'http://x'); assert.equal((await fetch(B + u.pathname)).status, 200, a.ctaDest); }
  assert.equal(JR.destinationValide('https://exemple.com'), false); assert.equal(JR.destinationValide('//exemple.com'), false); assert.equal(JR.destinationValide('#haut'), false); assert.equal(JR.destinationValide('/admin'), false); assert.equal(JR.destinationValide('/boutique?type=creoles'), true);
});
test('publier exige un chapeau, un texte, un bouton valide et un ALT de photo ; destination externe refusée', async () => {
  const a = JR.getArticle('boucles-oreilles-chignon');
  assert.equal((await publier('boucles-oreilles-chignon', { ctaDest: 'https://autre-site.ch' })).status, 400);
  assert.equal((await publier('boucles-oreilles-chignon', { ctaLabel: '' })).status, 400);
  assert.equal((await publier('boucles-oreilles-chignon', { coverAlt: '' })).status, 400);
  assert.equal((await publier('boucles-oreilles-chignon', { slug: 'Slug Invalide' })).status, 400);
  assert.equal(JR.getArticle('boucles-oreilles-chignon').statut, 'brouillon'); assert.equal(a.statut, 'brouillon');
});
test('sélection « La sélection MAGALAÏ » : pièces réellement en stock seulement ; aucune pièce = aucun bloc', async () => {
  const h = await (await fetch(`${B}/journal/boucles-oreilles-mariage`)).text();
  assert.match(h, /La sélection <span class="mg">MAGALAÏ<\/span>/); const n = (h.match(/<article class="carte/g) || []).length; assert.ok(n >= 1 && n <= 3);
  assert.ok(!/<article class="carte epuise/.test(h));
  await post('/api/admin/journal-enregistrer', { ...JR.getArticle('boucles-oreilles-mariage'), ancienSlug: 'boucles-oreilles-mariage', statut: 'publie', selection: ['collection=inexistante'], produits: [] }, { cookie });
  assert.ok(!(await (await fetch(`${B}/journal/boucles-oreilles-mariage`)).text()).includes('jr-selection'));
});
test('tableau comparatif : responsive (conteneur défilant), en-têtes de colonnes et de lignes', async () => {
  await publier('argent-925-ou-acier-inoxydable');
  const h = await (await fetch(`${B}/journal/argent-925-ou-acier-inoxydable`)).text();
  assert.match(h, /<div class="jr-tableau"[^>]*><table><thead><tr><th>Critère<\/th><th>Argent 925<\/th><th>Acier inoxydable<\/th>/); assert.match(h, /<tbody><tr><th scope="row">Nature<\/th>/);
  assert.match(h, /<p class="jr-decouvrir"><strong>À découvrir :<\/strong>.*<a href="\/boutique\/precieuses">Les Précieuses<\/a>/);
});
test('plan du site, accueil, /journal, llms.txt : seulement les articles publiés', async () => {
  const x = await (await fetch(B + '/sitemap.xml')).text();
  assert.ok(x.includes('/journal</loc>') && x.includes('/journal/boucles-oreilles-mariage</loc>') && x.includes('/journal/argent-925-ou-acier-inoxydable</loc>')); assert.ok(!x.includes('/journal/boucles-oreilles-chignon'));
  assert.ok(!/\/(en|de)\/journal/.test(x));
  const h = await (await fetch(B + '/')).text(); assert.match(h, /jr-accueil/); assert.ok(h.includes('/journal/argent-925-ou-acier-inoxydable') && !h.includes('/journal/boucles-oreilles-chignon'));
  const idx = await (await fetch(B + '/journal')).text(); assert.match(idx, /À la une/); assert.ok(idx.includes('/journal/boucles-oreilles-mariage'));
  assert.match(await (await fetch(B + '/llms.txt')).text(), /## Le Journal[\s\S]*journal\/boucles-oreilles-mariage/);
  assert.ok(!(await (await fetch(B + '/en')).text()).includes('jr-accueil'), 'accueil anglais : pas de bandeau du Journal (articles en français)');
});
test('catégories : seules celles qui ont un article publié sont proposées ; le filtre n’est pas indexé', async () => {
  const h = await (await fetch(B + '/journal')).text();
  assert.match(h, /categorie=chaque-occasion/); assert.match(h, /categorie=secrets-du-bijou/); assert.ok(!/categorie=portraits|categorie=autour-du-monde/.test(h));
  const f = await (await fetch(B + '/journal?categorie=secrets-du-bijou')).text(); assert.match(f, /<meta name="robots" content="noindex, follow">/); assert.match(f, /<link rel="canonical" href="https:\/\/www\.magalai\.ch\/journal">/);
});
test('publication programmée : invisible avant la date, visible après, sans tâche planifiée', async () => {
  const futur = new Date(Date.now() + 3600_000).toISOString();
  assert.equal((await publier('boucles-oreilles-cheveux-courts', { statut: 'programme', publieLe: futur })).status, 200);
  assert.equal((await fetch(`${B}/journal/boucles-oreilles-cheveux-courts`)).status, 404);
  assert.ok(!(await (await fetch(B + '/sitemap.xml')).text()).includes('cheveux-courts'));
  const a = JR.getArticle('boucles-oreilles-cheveux-courts'); assert.equal(JR.estPublic(a, Date.now()), false); assert.equal(JR.estPublic(a, Date.now() + 2 * 3600_000), true);
  assert.equal((await publier('boucles-oreilles-cheveux-courts', { statut: 'programme', publieLe: null })).status, 400, 'une date est obligatoire');
});
test('dépublier et supprimer : un article publié ne se supprime pas ; un brouillon, oui', async () => {
  assert.equal((await post('/api/admin/journal-supprimer', { slug: 'boucles-oreilles-mariage' }, { cookie })).status, 409);
  await post('/api/admin/journal-enregistrer', { ...JR.getArticle('boucles-oreilles-mariage'), ancienSlug: 'boucles-oreilles-mariage', statut: 'brouillon', publieLe: null }, { cookie });
  assert.equal((await fetch(`${B}/journal/boucles-oreilles-mariage`)).status, 404);
  assert.equal((await post('/api/admin/journal-supprimer', { slug: 'boucles-oreilles-mariage' }, { cookie })).status, 200); assert.equal(JR.getArticle('boucles-oreilles-mariage'), null);
});
test('administration : accès refusé sans connexion ; liste complète avec statuts et temps de lecture', async () => {
  assert.equal((await fetch(B + '/api/admin/journal')).status, 401); assert.equal((await post('/api/admin/journal-enregistrer', { slug: 'x', titre: 'x' })).status, 401);
  const j = await (await fetch(B + '/api/admin/journal', { headers: { cookie } })).json();
  assert.equal(j.articles.length, 14); assert.equal(j.categories.length, 6); assert.ok(j.articles.every((a) => a.minutes >= 1));
});
test('pages : navigation (menu, pied de page), feuille de style, aucun traceur ajouté, photos de couverture existantes', () => {
  const lay = readFileSync(path.join(ROOT, 'public/assets/js/layout.js'), 'utf8'); assert.match(lay, /href="\/journal"/); assert.ok((lay.match(/journalLien\(/g) || []).length >= 2);
  const js = readFileSync(path.join(ROOT, 'public/assets/js/pages/journal.js'), 'utf8'); assert.match(js, /journal_cta_click/); assert.match(js, /typeof window\.gtag !== 'function'/); assert.ok(!/googletagmanager|<script/.test(js));
  for (const a of seed.articles) assert.ok(existsSync(path.join(ROOT, 'public', a.coverSrc)), a.coverSrc);
  assert.ok(!seed.articles.some((a) => /assets\/img\/photos\//.test(a.coverSrc)), 'aucune photo d’ambiance de marque tierce');
});
test('rendu du texte : échappement HTML, liens internes ou https seulement', () => {
  const { sections } = JR.renderCorps('### Titre <b>\nTexte <script>alert(1)</script> [ok](/boutique) [mal](javascript:alert(1)).\n\n- un\n- deux');
  const h = sections.flat().join('');
  assert.ok(!h.includes('<script>') && !h.includes('<b>')); assert.match(h, /<a href="\/boutique">ok<\/a>/); assert.ok(!/href="javascript/.test(h)); assert.match(h, /<ul><li>un<\/li><li>deux<\/li><\/ul>/);
});
