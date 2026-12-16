// Anglais et allemand : routes, balises hreflang, sitemap, moteur de traduction (16/12/2026)
import test, { before, after } from 'node:test';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeTranslator, splitLang, withLang } from '../public/assets/js/i18n-core.js';

const dico = (l) => JSON.parse(readFileSync(new URL(`../public/assets/data/i18n-${l}.json`, import.meta.url), 'utf8'));

test('splitLang / withLang : préfixes /en et /de', () => {
  assert.deepEqual(splitLang('/en/boutique/eclatantes'), { lang: 'en', path: '/boutique/eclatantes' });
  assert.deepEqual(splitLang('/de'), { lang: 'de', path: '/' });
  assert.equal(splitLang('/boutique').lang, 'fr');
  assert.equal(withLang('/', 'en'), '/en');
  assert.equal(withLang('/livraison', 'de'), '/de/livraison');
  assert.equal(withLang('/livraison', 'fr'), '/livraison');
});

test('moteur : textes, dates, motifs et inconnus restent en français', () => {
  const en = makeTranslator(dico('en'), 'en'); const de = makeTranslator(dico('de'), 'de');
  assert.equal(en('Mon panier'), 'My cart'); assert.equal(de('Mon panier'), 'Mein Warenkorb');
  assert.equal(en('53 pièces'), '53 pieces'); assert.equal(de('53 pièces'), '53 Stück');
  assert.equal(en('lun. 21 déc.'), 'Mon 21 Dec');
  assert.equal(en('Phrase jamais vue dans le dictionnaire'), 'Phrase jamais vue dans le dictionnaire');
  assert.equal(en('Les Éclatantes'), 'Les Éclatantes');   // les noms d'univers restent français
});

process.env.DB_FILE = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-i18n-')), 'i.db');
let srv, B;
before(async () => { const { start } = await import('../server/server.mjs'); srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`; });
after(() => { srv.server.closeAllConnections?.(); srv.server.close(); });

test('serveur : pages /en et /de, hreflang, langue du document, 404 et redirections', async () => {
  const get = (p) => fetch(`${B}${p}`, { redirect: 'manual' });
  const en = await get('/en'); const html = await en.text();
  assert.equal(en.status, 200); assert.match(html, /<html lang="en"/);
  assert.match(html, /hreflang="de"/); assert.match(html, /hreflang="fr-CH"/); assert.match(html, /hreflang="x-default"/);
  const de = await (await get('/de/livraison')).text(); assert.match(de, /<html lang="de"/);
  assert.equal((await get('/en/')).status, 301);
  assert.equal((await get('/en/nimportequoi')).status, 404);
  assert.equal((await get('/en/assets/css/base.css')).status, 404);
  const sm = await (await get('/sitemap.xml')).text(); assert.match(sm, /xhtml:link/); assert.match(sm, /\/de\/boutique/);
});
