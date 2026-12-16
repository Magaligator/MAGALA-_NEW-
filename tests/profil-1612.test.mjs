// Coordonnées retenues sur l'appareil : enregistrer, relire, ne pas écraser, oublier (16/12/2026)
import test from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const champs = {};
globalThis.document = { getElementById: (id) => (id in champs ? champs[id] : null) };
const P = await import('../public/assets/js/profil.js');

test('rien d’enregistré : aucun pré-remplissage', () => { assert.equal(P.lire(), null); assert.equal(P.remplirCommande(), false); });
test('enregistrer puis pré-remplir la commande et les contacts, sans écraser ce qui est déjà tapé', () => {
  P.enregistrer({ email: 'a@b.ch', prenom: 'Lou', nom: 'Martin', tel: '+41790000000', rue: 'Rue 1', npa: '1204', ville: 'Genève', pays: 'Suisse', inconnu: 'x' });
  assert.equal(P.lire().inconnu, undefined);
  for (const id of ['email', 'prenom', 'nom', 'tel', 'rue', 'complement', 'npa', 'ville', 'pays', 'c-nom', 'c-mail', 'pc-nom', 'pc-mail', 'rt-mail']) champs[id] = { value: '' };
  champs.prenom.value = 'Déjà tapé';
  assert.equal(P.remplirCommande(), true);
  assert.equal(champs.email.value, 'a@b.ch'); assert.equal(champs.prenom.value, 'Déjà tapé'); assert.equal(champs.npa.value, '1204'); assert.equal(champs.complement.value, '');
  P.remplirContacts();
  assert.equal(champs['c-nom'].value, 'Lou Martin'); assert.equal(champs['pc-mail'].value, 'a@b.ch'); assert.equal(champs['rt-mail'].value, 'a@b.ch');
});
test('oublier efface tout', () => { P.oublier(); assert.equal(P.lire(), null); });
