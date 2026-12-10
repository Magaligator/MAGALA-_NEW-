// Photos ivoire ajoutées le 07/12/2026 (dossiers « studio_magalai_images_ivoire ») : Kimia, Mété (dos), Camila,
// Daniela (dorée + argentée), Eva, Jessica, Seli (ex-« Nat », dossier « Nathalie »), Soraia (rouge).
// Même traitement que les photos ivoire du 05/12 : fond #EFE2D8 uni, sans ombre, format 4:5 (1000 × 1250), WebP léger.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cat = JSON.parse(readFileSync(path.join(ROOT, 'public/assets/data/catalogue.json'), 'utf8'));
const source = JSON.parse(readFileSync(path.join(ROOT, 'data/catalogue.json'), 'utf8'));

/** Largeur et hauteur d'un WebP (en-têtes VP8, VP8L ou VP8X), sans dépendance. */
function webpSize(file) {
  const b = readFileSync(file);
  assert.equal(b.toString('ascii', 0, 4), 'RIFF'); assert.equal(b.toString('ascii', 8, 12), 'WEBP');
  const chunk = b.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (chunk === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (chunk === 'VP8L') { const v = b.readUInt32LE(21); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; }
  throw new Error('WebP inconnu : ' + file);
}

// 07/12 au soir : Camila et Seli = 2 photos choisies ; Eva sans les vues 3-5 ; Daniela séparée en deux finitions ; Fifi reçoit les photos « Reyhan »
// 10/12 : photos studio (bijou + portée) en tête ; les photos ivoire du 07/12 restent dans la galerie (autre-1, autre-2…)
// 10/12 (2) : seulement les photos studio (anciennes photos et doublons retirés) ; Daniela = une fiche, dorée + argentée
// 10/12 au soir : Daniela dorée = une nouvelle photo (anciennes dorées retirées) ; Fifi → Christiane (mêmes 4 photos)
const attendu = { kimia: 3, mete: 3, camila: 3, daniela: 4, 'daniela-argentee': 3, eva: 5, jessica: 3, seli: 5, soraia: 8, christiane: 4 };
for (const [slug, n] of Object.entries(attendu)) {
  test(`${slug} : ${n} photos ivoire 4:5, légères, avec texte alternatif et miniature`, () => {
    const p = source.produits.find((x) => x.slug === slug);
    assert.equal(p.images.length, n);
    assert.equal(p.images[0].id, 'ensemble');
    assert.equal(new Set(p.images.map((im) => im.id)).size, n, 'identifiants de vue uniques');
    for (const im of p.images) {
      assert.ok(im.src.startsWith(`assets/img/ivoire/${slug}/`), im.src);
      const f = path.join(ROOT, 'public', im.src); assert.ok(existsSync(f), im.src);
      assert.ok(statSync(f).size < 200 * 1024, `${im.src} trop lourde`);
      assert.deepEqual(webpSize(f), [1000, 1250], `${im.src} : format 4:5 attendu`);
      assert.ok(im.label && im.label.length > 3, 'libellé = texte alternatif');
    }
    const mini = path.join(ROOT, 'public', p.images[0].src.replace('ensemble.webp', 'mini.webp'));
    assert.ok(existsSync(mini), 'miniature de carte'); assert.deepEqual(webpSize(mini), [480, 600]);
    // le catalogue public (GitHub Pages, vente privée) reprend les mêmes photos
    const pub = cat.produits.find((x) => x.slug === slug);
    if (pub) assert.deepEqual(pub.images.map((im) => im.src), p.images.map((im) => im.src));
  });
}

test('aucune photo orpheline dans les dossiers ivoire des pièces mises à jour', () => {
  for (const slug of Object.keys(attendu)) {
    const p = source.produits.find((x) => x.slug === slug);
    const utilises = new Set(p.images.map((im) => path.basename(im.src))); utilises.add('mini.webp');
    for (const f of readdirSync(path.join(ROOT, 'public/assets/img/ivoire', slug))) if (f !== 'reserve' && !f.endsWith('-480.webp')) assert.ok(utilises.has(f), `${slug}/${f} n'est pas utilisée`);   // reserve/ : photos retirées de la galerie, conservées
  }
});

test('Daniela : une seule fiche, dorée et argentée dans la galerie ; le slider « Pièces phares » garde ses photos', () => {
  const d = source.produits.find((x) => x.slug === 'daniela'); const a = source.produits.find((x) => x.slug === 'daniela-argentee');
  // 10/12 : une seule fiche, les deux finitions dans la galerie ; l'ancienne fiche argentée est masquée
  assert.ok(d.images.some((im) => /dorée/.test(im.label))); assert.ok(d.images.some((im) => /argentée/.test(im.label)));
  assert.equal(d.finition, null); assert.deepEqual(d.couleurs, ['or', 'argent']); assert.equal(a.actif, false); assert.equal(a.stock, 0);
  const home = readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert.match(home, /magalai-bijoux\/images\/BO-003-1\.webp/);
});
