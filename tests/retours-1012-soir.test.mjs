// Retours du 10/12/2026 au soir : bouton vente privée seul, pastilles de couleur, guillemets, « Commande prête » grise, photos lots 3 et 5
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (f) => readFileSync(path.join(ROOT, f), 'utf8');
const cat = JSON.parse(rd('data/catalogue.json')); const get = (s) => cat.produits.find((p) => p.slug === s);

test('accueil : plus de bandeau bordeaux ; bouton « Vente privée » sous le slider (11/12) et en bas', () => {
  const h = rd('public/index.html');
  assert.doesNotMatch(h, /vp-accueil-txt|Sur invitation/);
  assert.match(h, /<div class="vp-accueil"><a class="vp-pill vp-accueil-btn" id="vp-accueil-lien"/);
  assert.ok(h.indexOf('id="vp-accueil-lien"') > h.indexOf('id="occ-track"'), 'le bouton est en bas, après « Mes créations »');
  const haut = h.indexOf('vp-accueil-haut'); assert.ok(haut > h.indexOf('id="ph-ctrl"') && haut < h.indexOf('id="reassure"'), 'un bouton juste sous le slider');
  assert.equal((h.match(/data-vp-accueil/g) || []).length, 2);
});

test('pastilles de couleur : déduites des libellés des photos, sur les cartes et la fiche', async () => {
  globalThis.document = undefined;   // ui.js n'installe l'écouteur de clic que dans un navigateur
  const { teintes } = await import('../public/assets/js/ui.js').catch(() => ({}));
  const src = rd('public/assets/js/ui.js'); assert.match(rd('public/assets/js/teintes.js'), /export function teintes/); assert.match(src, /export \{ teintes, couleurDe \} from '\.\/teintes\.js'/); assert.match(src, /data-teinte-c=/);
  assert.match(rd('public/assets/js/pages/produit.js'), /pastillesFiche\(T\)/); assert.match(rd('public/assets/js/pages/produit.js'), /couleur=\(\[a-z-\]\+\)/);
  if (teintes) {
    assert.deepEqual(teintes(get('anissa')).map((t) => t.cle), ['blanc', 'bleu', 'multi', 'noir']);
    assert.deepEqual(teintes(get('soraia')).map((t) => t.cle), ['rouge', 'noir', 'blanc']);
    assert.deepEqual(teintes(get('daniela')).map((t) => t.cle), ['or', 'argent']);
    assert.deepEqual(teintes(get('natalia')).map((t) => t.cle), ['or-rose', 'argent', 'or']);
    assert.deepEqual(teintes(get('alana')), [], 'une seule couleur : pas de pastilles');
  }
});

test('guillemets : jamais vides (phrase écrite ou bloc masqué)', () => {
  for (const s of ['elisabeth', 'lilianne', 'nayla', 'rochelle']) assert.ok(get(s).personnalite.length > 10, s);
  for (const p of cat.produits.filter((x) => x.actif !== false)) assert.ok(p.personnalite, p.slug);
  assert.match(rd('public/assets/js/pages/produit.js'), /\$\{p\.personnalite \? `<p class="personnalite">/);
  assert.match(rd('server/seo.mjs'), /\$\{p\.personnalite \? `<p class="personnalite">/);
});

test('préparation : « Commande prête » grise tant que la commande n’a pas été ouverte (clé numéro + heure)', () => {
  const p = rd('public/assets/js/event/preparation.js');
  assert.match(p, /st-btn gris plein pr-a-ouvrir" data-ouvrir=/); assert.match(p, /`\$\{r\.id\}:\$\{r\.createdAt\}`/);
  assert.match(rd('public/assets/css/event-staff.css'), /\.st-btn\.gris/);
});

test('photos lots 3 et 5 : bonnes pièces, anciennes photos retirées', () => {
  const ids = (s) => get(s).images.map((i) => i.id);
  assert.deepEqual(ids('catherine'), ['ensemble', 'vue-1', 'porte-1']);   // Kathy5 (créole dorée tressée) = Catherine
  assert.equal(get('kathy').collection, 'essentielles'); assert.ok(get('kathy').couleurs.includes('bleu')); assert.match(get('kathy').description, /marbrée/);   // Kathy = boucle marbrée bleue
  assert.deepEqual(ids('magali'), ['ensemble', 'vue-1', 'porte-1']); assert.deepEqual(ids('gihene'), ['ensemble', 'vue-1', 'vue-2', 'porte-1']);   // 22 h : la mannequin ajoutée était celle d'Anaïs
  assert.deepEqual(ids('daniela'), ['ensemble', 'argentee-1', 'argentee-2', 'porte-1']); assert.deepEqual(ids('lucette'), ['ensemble', 'vue-1', 'porte-1']);
  for (const s of ['agnie', 'fabiola', 'reyhan', 'triana']) {
    assert.deepEqual(ids(s), ['ensemble', 'vue-1', 'porte-1'], s); assert.ok(!existsSync(path.join(ROOT, 'public/assets/img/produits', s)), s);
    for (const im of get(s).images) assert.ok(existsSync(path.join(ROOT, 'public', im.src)), im.src);
  }
});

test('22 h : toutes les pièces en vente, photos Batch6, couleurs Hinda, versions 480 px et textes alternatifs', async () => {
  const ids = (s) => get(s).images.map((i) => i.id);
  assert.ok(!ids('anissa').includes('vue-3') && !ids('natalia').includes('vue-3'));
  assert.ok(ids('anais').includes('porte-1')); assert.deepEqual(ids('aliah'), ['ensemble', 'vue-1', 'vue-2', 'porte-1']);
  assert.deepEqual(get('hinda').images.map((i) => i.label), ['Vert', 'Noir', 'Noir', 'Portée — vert', 'Portée — noir']);
  for (const s of ['rose', 'nadine', 'tecla', 'solange']) assert.equal(get(s).actif, false, s + ' : retirée le 11/12');
  for (const s of ['cleopatre-et-nefertiti', 'malaika', 'kimia', 'mystere']) { assert.equal(get(s).actif, true, s); assert.equal(get(s).prix, 100, s); assert.ok(get(s).aValider.includes('prix'), s); }
  for (const p of cat.produits) for (const im of p.images) if (im.src.includes('/ivoire/')) assert.ok(existsSync(path.join(ROOT, 'public', im.src.replace(/\.webp$/, '-480.webp'))), im.src + ' : version 480 px');
  const { petite, altPhoto, teintes } = await import('../public/assets/js/ui.js');
  assert.equal(petite('/assets/img/ivoire/anissa/vue-2.webp'), '/assets/img/ivoire/anissa/vue-2-480.webp');
  assert.equal(petite('/assets/img/produits/x/ensemble.png'), '/assets/img/produits/x/ensemble.png', 'photos ajoutées dans /admin : inchangées');
  assert.deepEqual(teintes(get('hinda')).map((t) => t.cle), ['vert', 'noir']);
  assert.match(rd('server/seo.mjs'), /<image:title>\$\{esc\(altPhoto\(p, cat, i\.label\)\)\}/);
  assert.equal(typeof altPhoto, 'function');
});
