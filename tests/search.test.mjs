import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { search, parse, suggestNoms } from '../public/assets/js/search.js';
import { state } from '../public/assets/js/store.js';
const cat = JSON.parse(readFileSync(new URL('../data/catalogue.json', import.meta.url), 'utf8'));
state.cat = cat; const P = cat.produits; const slugs = (r) => r.items.map((p) => p.slug);

test('« zircon vert » trouve les pièces à zircons verts', () => { const r = search('zircon vert', P); assert.deepEqual(slugs(r), ['camila', 'mete', 'yara']); assert.deepEqual(r.filtres.map((f) => f.l), ['Zircon', 'Vert']); });
test('« boucles d’oreilles soirée » comprend l’occasion', () => { const r = search('boucles d’oreilles soirée', P); assert.ok(r.items.length > 10); assert.ok(r.items.every((p) => p.occasions.includes('soiree'))); });
test('« créoles dorées » = type + couleur', () => { const r = search('créoles dorées', P); assert.ok(r.items.length >= 3); assert.ok(r.items.every((p) => p.type === 'creoles' && p.couleurs.includes('or'))); });
test('budget : « cadeau moins de 40 »', () => { const r = search('cadeau moins de 40', P); assert.ok(r.items.length && r.items.every((p) => p.prix <= 40 && p.occasions.includes('cadeau'))); });
test('recherche par prénom, avec ou sans accent, et faute de frappe', () => {
  assert.equal(search('camila', P).items[0].slug, 'camila'); assert.equal(search('mete', P).items[0].slug, 'mete'); assert.equal(search('jesica', P).items[0].slug, 'jessica'); assert.equal(search('nathalie', P).items[0].slug, 'nathalie'); assert.equal(search('seli', P).items[0].slug, 'seli'); assert.equal(suggestNoms('Pas')[0].slug, 'pascaline');
});
test('matière : argent 925 et plaqué or rose', () => { assert.ok(search('argent 925', P).items.every((p) => /argent 925|argent/i.test(p.matiere))); assert.equal(parse('or rose').filtres[0].v, 'or rose'); });
test('aucun résultat exact → idées proches (relaxé)', () => { const r = search('zircon vert soirée audacieuses', P); assert.equal(r.relaxe, true); assert.ok(r.items.length > 0); });
test('requête vide ou incompréhensible ne plante pas', () => { assert.equal(search('', P).items.length, P.length); assert.ok(Array.isArray(search('qqqqzzzz', P).items)); });
