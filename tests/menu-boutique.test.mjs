// Menu Boutique : un seul menu (collections + occasions + formes), panneau sous l'en-tête, accessible au clavier et au toucher ; aucun lien vers des sections retirées.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const js = readFileSync(path.join(ROOT, 'public/assets/js/layout.js'), 'utf8');
const css = readFileSync(path.join(ROOT, 'public/assets/css/base.css'), 'utf8');

test('menu Boutique : lien + flèche + panneau (collections, occasions, formes, tout voir)', () => {
  for (const frag of ['id="nav-boutique"', 'class="nav-main"', 'class="nav-caret"', 'aria-controls="mega-boutique"', 'Par occasion', 'Par forme', 'Voir toute la boutique', 'LABELS.occasion', 'LABELS.type']) assert.ok(js.includes(frag), frag);
});
test('menu Boutique : clavier (flèche bas, Échap), tactile (flèche), clic extérieur', () => {
  for (const frag of ["'ArrowDown'", "'Escape'", "caret.addEventListener('click'", "pointerdown", ':focus-visible', "pointerType === 'mouse'"]) assert.ok(js.includes(frag), frag);
});
test('menu Boutique : aucun lien vers les sections retirées de l’accueil (Pour vous, Visite 3D)', () => {
  const mega = js.slice(js.indexOf('id="nav-boutique"'), js.indexOf("${a('occasions'"));
  assert.ok(!/pour-vous|visite/i.test(mega));
});
test('menu Boutique : le panneau est ancré sous l’en-tête (pleine largeur), pas sur l’entrée du menu', () => {
  assert.match(css, /\.nav-item \{ position: static;/); assert.match(css, /\.mega \{ position: absolute; left: 0; right: 0; top: 100%;/);
});
