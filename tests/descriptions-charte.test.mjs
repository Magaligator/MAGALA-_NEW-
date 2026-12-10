// Charte éditoriale des descriptions (docs/CHARTE-DESCRIPTIONS.md) : garde-fou pour toutes les fiches, existantes et futures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cat = JSON.parse(readFileSync(path.join(ROOT, 'data/catalogue.json'), 'utf8'));
const mots = (t) => t.trim().split(/\s+/).length;
const phrases = (t) => (t.match(/[.!?](?:\s|$)/g) || []).length;
const source = (p) => `${p.matiere || ''} ${p.finition || ''} ${p.details || ''} ${p.pierre || ''}`.toLowerCase();

test('chaque description : 2 à 4 phrases, 35 à 70 mots', () => {
  for (const p of cat.produits) {
    assert.ok(mots(p.description) >= 35 && mots(p.description) <= 70, `${p.slug} : ${mots(p.description)} mots`);
    assert.ok(phrases(p.description) >= 2 && phrases(p.description) <= 4, `${p.slug} : ${phrases(p.description)} phrases`);
  }
});

test('aucune description identique, aucun superlatif creux, aucune allégation non vérifiable', () => {
  const enVente = cat.produits.filter((p) => p.actif !== false);   // 10/12 : Fifi (retirée) a donné son texte à Christiane
  assert.equal(new Set(enVente.map((p) => p.description)).size, enVente.length, 'descriptions en double');
  for (const p of cat.produits) {
    assert.doesNotMatch(p.description, /luxe|luxueu|haut de gamme|exceptionnel|intemporel/i, `${p.slug} : mot réservé`);
    assert.doesNotMatch(p.description, /hypoallerg|résistant à l.eau|waterproof|indestructible|garanti/i, `${p.slug} : allégation non vérifiée`);
    assert.doesNotMatch(p.description, /925|zircon naturel|oxyde de zirconium|perles? de culture|cristal/i, `${p.slug} : appellation non confirmée par les données`);
  }
});

test('les matériaux cités existent dans les données de la fiche (jamais déduits)', () => {
  const regles = [[/rhodi/i, /rhodi|rodhum/], [/plaqué/i, /plaqué/], [/acier inoxydable/i, /acier inoxydable/], [/laiton/i, /laiton/], [/cuivr/i, /cuivr/], [/finition argentée/i, /argent/]];
  for (const p of cat.produits) for (const [dansTexte, dansSource] of regles) {
    if (dansTexte.test(p.description)) assert.match(source(p), dansSource, `${p.slug} : « ${dansTexte} » cité sans source`);
  }
});

test('ivoire à confirmer : la matière n’est jamais affirmée dans le texte', () => {
  for (const p of cat.produits) if (/ivoire/i.test(source(p))) assert.doesNotMatch(p.description, /ivoire/i, p.slug);
});
