// Demandes du 07/12/2026 (soir) pour le site : fiches produits, collections en une phrase, corrections de photos.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.DB_FILE = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-soir-')), 't.db');
const { start } = await import('../server/server.mjs');
let srv, B;
before(async () => { srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`; });
after(() => { srv.server.closeAllConnections?.(); srv.server.close(); });
const cat = JSON.parse(readFileSync(path.join(ROOT, 'data/catalogue.json'), 'utf8'));
const get = (s) => cat.produits.find((p) => p.slug === s);

test('collections : une seule phrase chacune (texte demandé)', () => {
  const t = Object.fromEntries(cat.collections.map((c) => [c.id, c.texte]));
  assert.equal(t.essentielles, 'Des boucles d’oreilles intemporelles qui subliment votre quotidien.');
  assert.equal(t.eclatantes, 'Des zircons scintillants et des ornements dorés qui illuminent votre allure.');
  assert.equal(t.precieuses, 'L’élégance de l’argent 925 et de l’argent plaqué or jaune ou rose 14 carats.');
  assert.equal(t.audacieuses, 'Des pièces de caractère qui ne passent pas inaperçues.');
  assert.equal(t.nomades, 'Des créations qui vous invitent à voyager à travers les cultures du monde.');
  for (const x of Object.values(t)) assert.equal(x.split(/[.!?](\s|$)/).filter((p) => p && p.trim()).length, 1);
});

test('Reyhan → Fifi : Fifi reçoit les 3 photos ; Reyhan est masquée sans photo, stock conservé, fichiers d’origine gardés', () => {
  const f = get('fifi'); assert.equal(f.images.length, 10); assert.ok(f.images.slice(1).every((im) => im.src.startsWith('assets/img/ivoire/fifi/')));   // 10/12 : photos studio + les 4 photos du 07/12
  const r = get('reyhan'); assert.equal(r.images.length, 0); assert.equal(r.actif, false); assert.equal(r.stock, 1); assert.ok(r.aValider.includes('photo'));
  for (const v of ['ensemble', 'vue-1', 'vue-2']) assert.ok(existsSync(path.join(ROOT, `public/assets/img/produits/reyhan/${v}.webp`)));
});

test('Eva : vues 3, 4, 5 retirées de la galerie mais fichiers conservés', () => {
  assert.deepEqual(get('eva').images.map((i) => i.id), ['ensemble', 'vue-1', 'autre-1', 'autre-2', 'autre-3', 'porte-1', 'porte-2', 'porte-3']);   // 10/12 : studio + 3 photos du 07/12 + portées
  for (const v of [3, 4, 5]) assert.ok(existsSync(path.join(ROOT, `public/assets/img/ivoire/eva/reserve/vue-${v}.webp`)));
});

test('Daniela : deux finitions sélectionnables (stock et photos propres), la finition figure dans la vente privée', async () => {
  const D = await import('../server/event/domain.mjs'); const { getDb } = await import('../server/db.mjs');
  const d = getDb(); const dor = d.prepare("SELECT * FROM produits WHERE slug = 'daniela'").get(); const arg = d.prepare("SELECT * FROM produits WHERE slug = 'daniela-argentee'").get();
  assert.notEqual(dor.ref, arg.ref); assert.equal(dor.stock, 1); assert.equal(arg.stock, 1);
  assert.equal(D.nomComplet(d, dor), 'Daniela (dorée)'); assert.equal(D.nomComplet(d, arg), 'Daniela (argentée)');
  assert.equal(D.nomComplet(d, d.prepare("SELECT * FROM produits WHERE slug = 'eva'").get()), 'Eva');
  const h = await (await fetch(`${B}/produit/daniela-argentee`)).text(); assert.match(h, /<title>Daniela/);
});

test('fiche produit : livraison à titre informatif, pas de « TVA incluse », galerie 4:5 et photos portées prévues', () => {
  const js = readFileSync(path.join(ROOT, 'public/assets/js/pages/produit.js'), 'utf8');
  assert.match(js, /vous choisirez votre mode de livraison au moment de régler/);
  assert.doesNotMatch(js, /TVA incluse/); assert.doesNotMatch(js, /mini-liv vedette/);
  assert.match(js, /estPortee/); assert.match(js, /class="finitions"/);
  const admin = readFileSync(path.join(ROOT, 'public/assets/js/admin.js'), 'utf8'); assert.match(admin, /porte-1/);
  const ui = readFileSync(path.join(ROOT, 'public/assets/js/ui.js'), 'utf8'); assert.match(ui, /\^porte/);   // survol : photo portée en priorité
  const commande = readFileSync(path.join(ROOT, 'public/assets/js/pages/commande.js'), 'utf8'); assert.match(commande, /livraison/);   // le choix reste dans le tunnel de commande
});
