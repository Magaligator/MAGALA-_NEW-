// 01/01/2027 — panier : plus de liste de codes postaux Express ; message « non couvert » seulement à la saisie de l'adresse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const lire = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
test('le panier et la page de commande n’affichent plus la liste des NPA Express', () => {
  assert.doesNotMatch(lire('../public/assets/js/layout.js'), /Express : Genève \(NPA/);
  assert.doesNotMatch(lire('../public/assets/js/pages/commande.js'), /Express \(CHF 15, le jour même\) : Genève, NPA/);
});
test('hors zone : message « pas couverte » avec demande spéciale, Rapide ou Standard', () => {
  const c = lire('../public/assets/js/pages/commande.js');
  assert.match(c, /n’est pas couverte par la livraison Express/); assert.match(c, /sur demande spéciale/); assert.match(c, /Rapide ou Standard/);
});
test('le panier défile d’un seul bloc : articles d’abord, livraison en dessous', () => {
  const css = lire('../public/assets/css/retouches.css');
  assert.match(css, /\.tiroir \{ overflow-y: auto/); assert.match(css, /\.tiroir \.tiroir-corps \{ flex: none; overflow: visible/);
});
