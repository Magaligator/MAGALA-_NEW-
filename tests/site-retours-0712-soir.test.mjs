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

test('10/12 au soir : Fifi → Christiane (Fifi et Ornella retirées) ; Reyhan en ligne avec ses photos studio', () => {
  const c = get('christiane'); assert.equal(c.images.length, 4); assert.ok(c.images.every((im) => im.src.startsWith('assets/img/ivoire/christiane/')));
  assert.equal(c.description, get('fifi').description); assert.equal(c.collection, 'audacieuses'); assert.equal(c.prix, 37);   // texte de Fifi, prix de Christiane ; 11/12 : Christiane = Audacieuses
  for (const s of ['fifi', 'ornella']) { assert.equal(get(s).actif, false); assert.equal(get(s).images.length, 0); }
  assert.ok(!existsSync(path.join(ROOT, 'public/assets/img/ivoire/fifi')) && !existsSync(path.join(ROOT, 'public/assets/img/produits/ornella')));
  const r = get('reyhan'); assert.equal(r.actif, true); assert.equal(r.stock, 1); assert.ok(!r.aValider.includes('photo'));
  assert.deepEqual(r.images.map((i) => i.id), ['ensemble', 'vue-1', 'porte-1']); assert.ok(!existsSync(path.join(ROOT, 'public/assets/img/produits/reyhan')));
  const k = get('kathy'); assert.equal(k.collection, 'essentielles'); assert.deepEqual(k.images.map((i) => i.id), ['ensemble', 'porte-1']);
  assert.match(readFileSync(path.join(ROOT, 'server/server.mjs'), 'utf8'), /fifi: 'christiane'/);
});

test('Eva : vues 3, 4, 5 retirées de la galerie mais fichiers conservés', () => {
  assert.deepEqual(get('eva').images.map((i) => i.id), ['ensemble', 'vue-1', 'porte-1', 'porte-2', 'porte-3']);   // 10/12 : photos studio seulement (bijou + portées)
  for (const v of [3, 4, 5]) assert.ok(existsSync(path.join(ROOT, `public/assets/img/ivoire/eva/reserve/vue-${v}.webp`)));
});

test('Daniela : une seule fiche (dorée et argentée), le stock de l’argentée lui est reporté ; la vente privée affiche « Daniela »', async () => {
  const D = await import('../server/event/domain.mjs'); const { getDb } = await import('../server/db.mjs');
  const d = getDb(); const dor = d.prepare("SELECT * FROM produits WHERE slug = 'daniela'").get(); const arg = d.prepare("SELECT * FROM produits WHERE slug = 'daniela-argentee'").get();
  assert.notEqual(dor.ref, arg.ref); assert.equal(dor.stock, 2); assert.equal(arg.stock, 0); assert.equal(arg.actif, 0);
  assert.equal(D.nomComplet(d, dor), 'Daniela');
  assert.equal(D.nomComplet(d, d.prepare("SELECT * FROM produits WHERE slug = 'eva'").get()), 'Eva');
  const h = await (await fetch(`${B}/produit/daniela`)).text(); assert.match(h, /<title>Daniela/);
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
