// Listing (57 références, 194 unités) : analyse des caractéristiques, graine du catalogue, outil d'import en base (rapprochement, ventes protégées, idempotence),
// absence de données internes dans le public, slider « Pièces phares ».
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'magalai-listing-'));
process.env.DB_FILE = path.join(tmp, 'srv.db'); process.env.ADMIN_PASSWORD = 'secret-test';
const { parseDetails, rapprocher, fromListing } = await import('../server/listing.mjs');
const listing = JSON.parse(readFileSync(path.join(ROOT, 'data/private/listing-2026-11-28/catalogue.json'), 'utf8'));
const cat = JSON.parse(readFileSync(path.join(ROOT, 'data/catalogue.json'), 'utf8'));

test('listing : 57 références, 54 quantités renseignées, 194 unités, ligne 16 absente', () => {
  assert.equal(listing.length, 57);
  assert.equal(listing.filter((e) => e.stock != null).length, 54);
  assert.equal(listing.reduce((s, e) => s + (e.stock ?? 0), 0), 194);
  assert.ok(!listing.some((e) => e.source_row === 16));
});

test('analyse des détails : seulement ce que le listing dit', () => {
  const mete = parseDetails('Zircon, fleurs, diamètre 35 mm, blanc, turquoise, rose, vert');
  assert.equal(mete.matiere, 'Zircon'); assert.equal(mete.dimensions, 'Diamètre 35 mm'); assert.deepEqual(mete.couleurs, ['blanc', 'rose', 'bleu', 'vert']);
  const elisabeth = parseDetails('Rhodium (orthographe source : Rodhum), zircon, 4 g');
  assert.equal(elisabeth.matiere, 'Rhodium, Zircon'); assert.equal(elisabeth.poids, '4 g'); assert.deepEqual(elisabeth.couleurs, []);
  const natalia = parseDetails('Ronde avec pics, argent, argent plaqué or 14k ou or rose 14k, 4 g');
  assert.ok(!natalia.couleurs.includes('rose'), '« or rose 14 k » est un métal, pas une couleur de pierre');
  assert.equal(natalia.poids, '4 g');
  assert.equal(parseDetails('Pierre en ivoire (nature à confirmer), cauri').matiere, 'Ivoire (nature à confirmer), Cauris');
  const vide = parseDetails(null); assert.equal(vide.matiere, null); assert.equal(vide.details, null); assert.deepEqual(vide.couleurs, []);
  assert.equal(parseDetails('Grande boucle').poids, null);
});

test('graine du catalogue : tout le listing, sans doublon, 194 unités, identifiants conservés', () => {
  const liees = cat.produits.filter((p) => p.refListing);
  assert.equal(liees.length, 57);
  assert.equal(new Set(liees.map((p) => p.refListing)).size, 57);
  assert.equal(new Set(cat.produits.map((p) => p.slug)).size, cat.produits.length);
  assert.equal(new Set(cat.produits.map((p) => p.ref)).size, cat.produits.length);
  // Daniela (BO-L018) : deux finitions depuis le 07/12/2026, réunies sur une seule fiche le 10/12 (stock de l'argentée reporté sur Daniela)
  const argentee = cat.produits.find((p) => p.slug === 'daniela-argentee'); assert.equal(argentee.refListing, null);
  // 11/12/2026 : une paire de Jessica retirée du stock à sa demande (5 → 4) → 193 unités en catalogue sur les 194 du listing
  // 15/12/2026 : « Cléopatre et Nefertiti » (BO-L013, 2 paires) séparées en deux fiches — Néfertiti sans ligne de listing propre, 1 paire chacune
  const nefertiti = cat.produits.find((p) => p.slug === 'nefertiti'); assert.equal(nefertiti.refListing, null);
  assert.equal(cat.produits.find((p) => p.slug === 'cleopatre').refListing, 'BO-L013');
  // 15/12/2026 : Jackie (MG-060, nouvelle pièce hors listing, 1 paire provisoire) ajoutée → 194 unités en catalogue
  const jackie = cat.produits.find((p) => p.slug === 'jackie'); assert.equal(jackie.refListing, null); assert.equal(jackie.ref, 'MG-060');
  assert.equal(liees.reduce((s, p) => s + p.stock, 0) + argentee.stock + nefertiti.stock + jackie.stock, 194);
  assert.equal(cat.produits.find((p) => p.slug === 'jessica').stock, 4);
  const alana = cat.produits.find((p) => p.slug === 'alana'); assert.equal(alana.ref, 'MG-001'); assert.equal(alana.stock, 6); assert.equal(alana.refListing, 'BO-L002');
  assert.equal(cat.produits.find((p) => p.slug === 'hermes').ref, 'MG-021');
  // Elisabeth et Nayla : prix provisoires (110 / 90 ; Lilianne 75 / Rochelle 85 ajoutées le même jour) posés le 05/12/2026 à sa demande, mises en vente
  const nouveaux = cat.produits.filter((p) => /^MG-(049|05\d)$/.test(p.ref) && !['elisabeth', 'nayla', 'lilianne', 'rochelle', 'daniela-argentee', 'rose', 'nefertiti'].includes(p.slug));
  assert.equal(nouveaux.length, 4);   // Rose retirée du site le 11/12/2026
  assert.equal(cat.produits.find((p) => p.slug === 'rose').actif, false);
  // 10/12/2026, 22 h : toutes les pièces en vente à sa demande, prix manquants = CHF 100 PROVISOIRE (toujours « prix à valider »)
  for (const p of nouveaux) { assert.equal(p.actif, true, p.nom); assert.equal(p.prix, 100, 'prix provisoire : ' + p.nom); assert.ok(p.aValider.includes('prix')); }
  // quantités inconnues : jamais présentées comme un vrai stock, produit inactif
  for (const nom of ['nadine', 'solange', 'tecla']) { const p = cat.produits.find((x) => x.slug === nom); assert.equal(p.stock, 0); assert.equal(p.actif, false); assert.ok(p.aValider.includes('stock')); }   // 11/12/2026 : retirées du site à sa demande
  // pièces déjà en vente : active et prix d'origine inchangés
  // 05/12/2026 : Claire (CHF 40, stock 2) mise en vente avec ses vraies photos ivoire → 47 (+ Elisabeth, Nayla à prix provisoire)
  // 10/12/2026 : Daniela dorée + argentée réunies en une seule fiche (Daniela argentée masquée, stock reporté) → 48
  // 10/12/2026 au soir : Fifi (= Christiane) et Ornella retirées, Reyhan mise en ligne avec ses photos → 47
  // 10/12/2026, 22 h : toutes en vente sauf Fifi, Ornella (retirées) et Daniela argentée (fusionnée) → 55
  // 11/12/2026 : Rose, Nadine, Tecla et Solange retirées à sa demande → 51
  // 15/12/2026 : Cléopâtre et Néfertiti séparées en deux fiches → 52 ; Jackie ajoutée → 53
  assert.equal(cat.produits.filter((p) => p.actif).length, 53);
  assert.deepEqual(cat.produits.filter((p) => !p.actif).map((p) => p.slug).sort(), ['daniela-argentee', 'fifi', 'nadine', 'ornella', 'rose', 'solange', 'tecla']);
});

test('collections : cinq collections, noms et accroches demandés', () => {
  assert.deepEqual(cat.collections.map((c) => [c.nom, c.accroche]), [
    ['Les Essentiels', 'L’élégance au quotidien'], ['Les Éclatantes', 'La lumière en mouvement'], ['Les Précieuses', 'La délicatesse dans chaque détail'],
    ['Les Audacieuses', 'L’expression du caractère'], ['Les Nomades', 'L’élégance comme invitation au voyage']]);
  // chaque collection mène à des produits en vente
  for (const c of cat.collections) assert.ok(cat.produits.some((p) => p.collection === c.id && p.actif), c.nom);
});

test('rapprochement : alias probables signalés, jamais de doublon', () => {
  const plan = rapprocher(listing, [{ slug: 'agnie', nom: 'Agnie', nomSource: 'Tantine Agnie' }, { slug: 'nat', nom: 'Nat', nomSource: 'Nat W' }, { slug: 'alana', nom: 'Alana', nomSource: 'Alana' }]);
  assert.equal(plan.filter((l) => l.produit).length, 3);
  assert.match(plan.find((l) => l.entry.name === 'Agnie (Tantine)').via, /alias probable/);
  assert.equal(new Set(plan.filter((l) => l.produit).map((l) => l.produit.slug)).size, 3);
  assert.ok(fromListing(listing.find((e) => e.sku === 'BO-L017')).aValider.includes('caractéristiques'));
});

// ---------------------------------------------------------------- outil d'import sur une base « d'avant »
test('import en base : simulation sans écriture, puis application protégée (ventes, quantités inconnues), idempotente', async () => {
  const dbFile = path.join(tmp, 'avant.db');
  const dbm = await import('../server/db.mjs');
  dbm.closeDb(); const db = dbm.openDb(dbFile);
  const base = { collection: 'essentielles', type: 'puces', prix: 40, description: 'provisoire', personnalite: 'x', images: [], provisoire: true };
  dbm.upsertProduct({ ...base, slug: 'alana', nom: 'Alana', nomSource: 'Alana', ref: 'MG-001', stock: 7 });
  dbm.upsertProduct({ ...base, slug: 'hermes', nom: 'Hermès', nomSource: 'Hermès', ref: 'MG-021', collection: 'eclatantes', stock: 1 });
  dbm.upsertProduct({ ...base, slug: 'nadine', nom: 'Nadine', nomSource: 'Nadine Mundeba', ref: 'MG-032', stock: 4, actif: false });
  dbm.upsertProduct({ ...base, slug: 'agnie', nom: 'Agnie', nomSource: 'Tantine Agnie', ref: 'MG-043', stock: 5 });
  dbm.adjustStock('hermes', -1, 'commande', 'CMD-TEST');            // une vraie vente : son stock ne doit pas être écrasé
  const avant = db.prepare('SELECT slug, stock, prix, actif, ref FROM produits ORDER BY slug').all();
  dbm.closeDb();
  const run = (...a) => execFileSync(process.execPath, ['tools/import-listing.mjs', '--db', dbFile, ...a], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, DB_FILE: dbFile } });

  const sim = run();
  assert.match(sim, /SIMULATION/); assert.match(sim, /53 nouveaux/);
  const d2 = (await import('node:sqlite')).DatabaseSync; const lire = () => { const d = new d2(dbFile); const r = d.prepare('SELECT slug, stock, prix, actif, ref FROM produits ORDER BY slug').all(); d.close(); return r; };
  assert.deepEqual(lire(), avant, 'la simulation n’écrit rien');

  const out = run('--apply'); assert.match(out, /Appliqué : 4 produits mis à jour, 53 créés/);
  assert.ok(readdirSync(tmp).some((f) => f.startsWith('avant.db.avant-import-')), 'sauvegarde de la base avant import');
  const d = new d2(dbFile); const P = (s) => d.prepare('SELECT * FROM produits WHERE slug = ?').get(s);
  assert.equal(P('alana').stock, 6, 'jamais bougé → quantité du listing');
  assert.equal(P('hermes').stock, 0, 'déjà vendu → stock conservé, à rapprocher');
  assert.equal(P('nadine').stock, 0); assert.equal(P('nadine').actif, 0); assert.match(P('nadine').a_valider, /stock/);
  assert.equal(P('agnie').ref_listing, 'BO-L053'); assert.equal(P('alana').ref, 'MG-001'); assert.equal(P('alana').prix, 40, 'prix existant intact');
  assert.equal(d.prepare('SELECT COUNT(*) AS n FROM produits').get().n, 57, 'aucun doublon : 57 références');
  assert.equal(d.prepare('SELECT COUNT(DISTINCT ref_listing) AS n FROM produits').get().n, 57);
  const inactifs = d.prepare('SELECT COUNT(*) AS n FROM produits WHERE actif = 0 AND prix = 0').get().n; assert.equal(inactifs, 53, 'nouvelles références : inactives, aucun prix inventé');
  assert.equal(d.prepare('SELECT SUM(stock) AS n FROM produits').get().n, 190, '194 − 4 (Hermès vendu, conservé) ; inconnues = 0');
  assert.equal(d.prepare("SELECT COUNT(*) AS n FROM mouvements_stock WHERE slug = 'hermes' AND raison LIKE 'import%'").get().n, 0);
  const mv = d.prepare('SELECT COUNT(*) AS n FROM mouvements_stock').get().n; d.close();

  run('--apply');                                                       // idempotent : rien de plus
  const d3 = new d2(dbFile); assert.equal(d3.prepare('SELECT COUNT(*) AS n FROM produits').get().n, 57); assert.equal(d3.prepare('SELECT COUNT(*) AS n FROM mouvements_stock').get().n, mv); d3.close();
});

// ---------------------------------------------------------------- public : pas de données internes ; slider
let srv, B;
before(async () => { const { start } = await import('../server/server.mjs'); srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`; });
after(() => { srv?.server.closeAllConnections?.(); srv?.server.close(); });

test('public : aucune donnée interne du listing exposée (API, catalogue statique, dossier privé)', async () => {
  for (const t of [await (await fetch(B + '/api/catalogue')).text(), readFileSync(path.join(ROOT, 'public/assets/data/catalogue.json'), 'utf8'), readFileSync(path.join(ROOT, 'public/magalai-bijoux/featured.json'), 'utf8')]) {
    assert.ok(!/BO-L\d|aValider|refListing|review_required|source_row/.test(t));
  }
  for (const p of ['/data/private/listing-2026-11-28/catalogue.json', '/data/private/listing-2026-11-28/stock.csv', '/magalai-private-import/catalogue.json', '/private-import/stock.csv', '/data/catalogue.json']) assert.notEqual((await fetch(B + p)).status, 200, p);
  assert.ok(!existsSync(path.join(ROOT, 'public/magalai-private-import')) && !existsSync(path.join(ROOT, 'public/private-import')));
  const cataloguePublic = (await (await fetch(B + '/api/catalogue')).json()).produits;
  assert.ok(cataloguePublic.every((p) => p.actif !== false && p.prix > 0), 'aucun produit sans prix ni inactif dans le public');
});

test('slider : 9 photos WebP servies, 3 modèles (Magali, Hermesa, Daniela), un seul H1', async () => {
  const h = await (await fetch(B + '/')).text();
  assert.equal((h.match(/<h1[ >]/g) || []).length, 1);
  assert.match(h, /id="phares"/); assert.equal((h.match(/<img src="magalai-bijoux\/images\/BO-00[123]-[123]\.webp"/g) || []).length, 9);
  assert.equal((h.match(/class="ph-slide"/g) || []).length, 3);
  assert.match(h, /data-nom="Magali"[^>]*data-slug="magali"/);                  // multicolore = les boucles de Magali (confirmé par elle)
  assert.match(h, /data-nom="Hermesa"[^>]*data-slug="hermes"/); assert.match(h, /data-nom="Daniela"[^>]*data-slug="daniela"/);
  for (const n of [1, 2, 3]) for (const v of [1, 2, 3]) { const r = await fetch(`${B}/magalai-bijoux/images/BO-00${n}-${v}.webp`); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/webp'); }
  assert.equal((await fetch(B + '/assets/css/phares.css')).status, 200); assert.equal((await fetch(B + '/assets/js/phares.js')).status, 200);
  assert.equal((await fetch(B + '/produit/hermes')).status, 200); assert.equal((await fetch(B + '/produit/daniela')).status, 200);
  assert.match(h, /<title>La Maison de MAGALAÏ/);
});

test('slider : prefers-reduced-motion respecté (CSS et JS)', () => {
  const css = readFileSync(path.join(ROOT, 'public/assets/css/phares.css'), 'utf8'), js = readFileSync(path.join(ROOT, 'public/assets/js/phares.js'), 'utf8');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/); assert.match(js, /prefers-reduced-motion: reduce/);
  assert.match(js, /pointerdown/); assert.match(js, /ArrowLeft/); assert.match(js, /inert/);
});
