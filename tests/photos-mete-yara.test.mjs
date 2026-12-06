// Photos de Mété (fleurs) et Yara (serpent) : depuis le 05/12, ce sont les photos studio au fond ivoire (#EFE2D8),
// comme les autres nouvelles boucles. Toutes présentes, en WebP légers, avec un texte alternatif et une miniature de carte.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cat = JSON.parse(readFileSync(path.join(ROOT, 'public/assets/data/catalogue.json'), 'utf8'));
for (const slug of ['mete', 'yara']) {
  test(`${slug} : photos ivoire présentes, WebP < 200 Ko, texte alternatif`, () => {
    const p = cat.produits.find((x) => x.slug === slug); assert.ok(p.images.length >= 2, 'au moins une vue d’ensemble et une vue');
    for (const im of p.images) {
      const f = path.join(ROOT, 'public', im.src); assert.ok(existsSync(f), im.src); assert.ok(statSync(f).size < 200 * 1024, `${im.src} trop lourde`);
      assert.ok(im.label && im.label.length > 3, 'libellé = texte alternatif'); assert.match(im.src, /\.webp$/);
      assert.ok(im.src.startsWith(`assets/img/ivoire/${slug}/`), 'photo studio ivoire : ' + im.src);
    }
    assert.equal(p.images[0].id, 'ensemble'); assert.ok(existsSync(path.join(ROOT, 'public', p.images[0].src.replace('ensemble.webp', 'mini.webp'))), 'miniature de carte');
  });
}
