// Demandes du 28/11 (soir) : mobile 2 colonnes, livraison offerte dès 49.90, écrin cadeau 2.90, assistance + appel, contact, Websituation,
// « Occasions spéciales », échanges sous 3 jours, Express « maison ou bureau ».
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.DB_FILE = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-srv2-')), 's.db');
const rd = (f) => readFileSync(path.join(ROOT, f), 'utf8');
let srv, B;
before(async () => { const { start } = await import('../server/server.mjs'); srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`; });
after(() => { srv.server.closeAllConnections?.(); srv.server.close(); });

test('API publique : seuil 49.90, écrin cadeau 2.90, échanges 3 jours, Express « maison ou bureau »', async () => {
  const c = await (await fetch(B + '/api/catalogue')).json();
  assert.equal(c.livraison.find((m) => m.id === 'standard').gratuitDes, 49.9);
  assert.equal(c.ecrinCadeau.prix, 2.9); assert.equal(c.retours.jours, 3);
  assert.match(c.livraison.find((m) => m.id === 'express').note, /maison, au bureau ou au restaurant — vous choisissez/);   // 05/12/2026 : lieu au choix (Genève uniquement : texte d'introduction de la page Livraison)
  const stat = JSON.parse(rd('public/assets/data/catalogue.json'));
  assert.equal(stat.livraison.find((m) => m.id === 'standard').gratuitDes, 49.9); assert.equal(stat.ecrinCadeau.prix, 2.9);
});
test('plus aucune trace de « 120 CHF » ni de « 14 jours » ni d’« écrin offert » dans le site public', () => {
  const fichiers = ['public/index.html', 'public/livraison.html', 'public/infos.html', 'public/occasions.html', 'public/histoire.html', 'public/contact.html', 'public/assets/js/layout.js', 'public/assets/js/api.js', 'public/assets/js/assistant.js', 'public/assets/js/pages/home.js', 'public/assets/js/pages/produit.js', 'public/assets/js/pages/commande.js', 'server/config.mjs', 'server/seo.mjs'];
  for (const f of fichiers) { const t = rd(f); assert.ok(!/CHF 120|120 CHF|dès 120|14 jours|écrin offert|Écrin offert|Écrin signature offert/i.test(t), f); }
});
test('libellés : « Occasions spéciales », échanges sous 3 jours, pied de page (contact avec icônes, Websituation)', () => {
  const l = rd('public/assets/js/layout.js');
  assert.ok(l.includes("'Occasions spéciales'")); assert.ok(l.includes('Échanges sous 3 jours'));
  assert.ok(l.includes("icon('instagram')") && l.includes("icon('mail')") && l.includes("icon('phone')"));
  assert.match(l, /Fait par <a href="https:\/\/websituation\.ch"[^>]*>Websituation<\/a>/); assert.ok(l.includes('websituation.ch</a>'));
  assert.match(rd('public/livraison.html'), /échanges sont acceptés sous 3 jours/); assert.match(rd('public/contact.html'), /ic-ct[\s\S]{0,400}@magalal_bouclesdoreilles/);
  assert.ok(rd('public/contact.html').includes('info@magalai.ch'));
});
test('assistance : bulle de discussion + bouton Appeler +41 79 851 00 79, branchée sur les pages boutique', async () => {
  const a = rd('public/assets/js/assistant.js');
  assert.ok(a.includes('as-appel') && a.includes('as-ouvrir') && a.includes('role="dialog"') && a.includes('+41 79 851 00 79') && a.includes('info@magalai.ch'));
  assert.match(a, /seuil\(\)/); assert.match(a, /jours\(\)/);
  assert.ok(rd('public/assets/js/layout.js').includes("import './assistant.js'"));
  assert.equal((await fetch(B + '/assets/css/assistant.css')).status, 200); assert.equal((await fetch(B + '/assets/js/assistant.js')).status, 200);
});
test('mobile : deux cartes produit côte à côte', () => {
  assert.match(rd('public/assets/css/shop.css'), /@media \(max-width: 640px\) \{\s*\.grille \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(rd('public/assets/css/ambiance.css'), /html\.am \.grille, html\.am \.grille\.grille \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
});
test('accueil, section occasions : carte « Pour offrir » rouge (livraison à la maison ou au bureau)', async () => {
  const h = rd('public/assets/js/pages/home.js'); assert.ok(h.includes('occ-rouge') && h.includes('À la maison') && h.includes('Au bureau'));
  assert.match(await (await fetch(B + '/')).text(), /à la maison, au bureau ou au restaurant/);   // 05/12/2026
  assert.match(rd('public/livraison.html'), /id="express"/);
});
test('écrin cadeau : panier et commande', () => {
  assert.ok(rd('public/assets/js/layout.js').includes('data-ecrin')); const c = rd('public/assets/js/pages/commande.js');
  assert.ok(c.includes('ecrin-choix') && c.includes('ecrins: S.ecrins()'));
  assert.ok(!c.includes('packaging/ecrin.webp'), 'plus de découpe retouchée dans la commande');
});

test('accueil « Mes créations » (10/12) : 4 pièces portées par 4 mannequins (Éclatantes, Essentiels, Audacieuses, Précieuses) et « Pour offrir » au milieu', async () => {
  const h = rd('public/assets/js/pages/home.js');
  const ordre = [...h.slice(h.indexOf('const CREATIONS')).matchAll(/\{ (?:slug: '([a-z]+)'|(offrir): true)/g)].map((m) => m[1] || m[2]).slice(0, 5);
  assert.deepEqual(ordre, ['magali', 'claire', 'offrir', 'mande', 'nayla']);
  const cat = JSON.parse(rd('public/assets/data/catalogue.json')); const cols = [];
  for (const s of ['magali', 'claire', 'mande', 'nayla']) {
    const p = cat.produits.find((x) => x.slug === s); cols.push(p.collection); const im = p.images.find((i) => i.id.startsWith('porte'));
    assert.ok(im, `${s} a une photo portée`); const r = await fetch(`${B}/${im.src}`); assert.equal(r.status, 200);
  }
  assert.deepEqual(cols, ['eclatantes', 'essentielles', 'audacieuses', 'precieuses']);
  const idx = rd('public/index.html'); assert.match(idx, /<h2 id="t-occ">Mes <em>créations<\/em><\/h2>/);
});

test('13/12 : plus aucun bouton « Vente privée » sur le site (accueil, en-tête, menu mobile)', () => {
  const idx = rd('public/index.html'); assert.doesNotMatch(idx, /data-vp-accueil|Accéder à la vente privée|vp-pill/);
  const lay = rd('public/assets/js/layout.js'); assert.doesNotMatch(lay, /class="vp-pill"|class="mm-vp"/);
});

test('tarifs de livraison identiques partout : API, aperçu statique, repli du navigateur (Standard 3.90, Rapide 4.90, Express 15.00)', async () => {
  const prix = (L) => Object.fromEntries(L.map((m) => [m.id, m.prix]));
  const attendu = { standard: 3.9, rapide: 4.9, express: 15 };
  assert.deepEqual(prix((await (await fetch(B + '/api/catalogue')).json()).livraison), attendu);
  assert.deepEqual(prix(JSON.parse(rd('public/assets/data/catalogue.json')).livraison), attendu);
  const api = rd('public/assets/js/api.js'); assert.match(api, /standard[^}]*prix: 3\.9/); assert.match(api, /rapide[^}]*prix: 4\.9/); assert.match(api, /express[^}]*prix: 15,/);
  const prod = rd('public/assets/js/pages/produit.js'); assert.ok(prod.includes("prix || 3.9") && prod.includes("prix || 4.9") && prod.includes("prix || 15)"));
});

test('Express : commande avant midi (réglage, aperçu statique, fiche produit, assistance) — plus de « 14 h »', async () => {
  assert.match((await (await fetch(B + '/api/catalogue')).json()).livraison.find((m) => m.id === 'express').note, /avant midi/);
  assert.match(JSON.parse(rd('public/assets/data/catalogue.json')).livraison.find((m) => m.id === 'express').note, /avant midi/);
  assert.match(rd('public/assets/js/pages/produit.js'), /const CUTOFF = 12;/); assert.match(rd('public/assets/js/assistant.js'), /avant midi/);
  for (const f of ['server/config.mjs', 'public/assets/js/api.js', 'public/assets/js/assistant.js', 'public/assets/js/pages/produit.js', 'public/livraison.html', 'public/assets/js/layout.js']) assert.ok(!/avant 14 ?h|CUTOFF = 14/.test(rd(f)), f);
});

test('15/12 : /admin → Commandes, clic sur une ligne = fenêtre de détail', () => {
  const js = rd('public/assets/js/admin.js');
  assert.match(js, /function openCommande\(o(, info = '')?\)/);
  assert.match(js, /tr\.cmd-ligne'\)\.forEach\(\(tr\) => \(tr\.onclick/);
  assert.match(js, /closest\('select, a'\)/, 'le menu de statut de la ligne n’ouvre pas la fenêtre');
  for (const t of ['Cliente', 'Livraison', 'Pièces', 'Sous-total', 'Écrins cadeau', 'E-mails liés', 'Imprimer']) assert.ok(js.includes(t), t);
  assert.match(rd('public/admin/index.html'), /\.cmd-detail thead th \{ position: static; \}/);
});
