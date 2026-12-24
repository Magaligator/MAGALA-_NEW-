// Codes promo (24/12/2026) : champ dans la page de paiement ; remise sur les pièces, recalculée par le serveur
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, commande, client } from './helpers.mjs';
import { appliquer, normaliser, PromoError, codes } from '../server/promo.mjs';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const db = freshDb();
const LISTE = [
  { code: 'BIENVENUE10', pourcent: 10 },
  { code: 'MOINS15', montant: 15, minimum: 50 },
  { code: 'ETE', pourcent: 20, debut: '2027-06-01', fin: '2027-08-31' },
  { code: 'UNIQUE', pourcent: 10, unParEmail: true },
  { code: 'DEUX', pourcent: 5, usagesMax: 2 },
  { code: 'TOUT', pourcent: 100 },
];
const ap = (c, sous, o = {}) => appliquer(c, sous, { liste: LISTE, maintenant: new Date('2026-12-24T10:00:00Z'), ...o });
const refus = (c, sous, re, o) => assert.throws(() => ap(c, sous, o), (e) => e instanceof PromoError && re.test(e.message));

test('le code est reconnu sans tenir compte des majuscules ni des espaces', () => {
  assert.equal(normaliser(' bien venue10 '), 'BIENVENUE10');
  assert.deepEqual(ap('bienvenue10', 98), { code: 'BIENVENUE10', libelle: '−10 %', remise: 9.8 });
});
test('montant fixe, minimum d’achats, code inconnu, vide', () => {
  assert.equal(ap('MOINS15', 98).remise, 15); assert.equal(ap('MOINS15', 98).libelle, '−CHF 15');
  refus('MOINS15', 39, /dès CHF 50/); refus('NOPE', 98, /pas valide/); refus('', 98, /Saisissez/);
});
test('dates de validité', () => { refus('ETE', 98, /pas encore valable/); assert.equal(ap('ETE', 100, { maintenant: new Date('2027-07-01T10:00:00Z') }).remise, 20); refus('ETE', 98, /expiré/, { maintenant: new Date('2027-09-01T10:00:00Z') }); });
test('usages : maximum global et une fois par e-mail', () => {
  refus('DEUX', 98, /plus disponible/, { usages: () => 2 }); assert.ok(ap('DEUX', 98, { usages: () => 1 }).remise > 0);
  refus('UNIQUE', 98, /déjà été utilisé/, { email: 'a@b.ch', usages: (c, e) => (e ? 1 : 0) }); assert.ok(ap('UNIQUE', 98, { email: 'a@b.ch', usages: () => 0 }).remise > 0);
});
test('la remise ne rend jamais la commande gratuite (CHF 1 minimum de pièces)', () => { assert.equal(ap('TOUT', 98).remise, 97); });
test('fichier : codes lus, code suspendu (actif:false) ignoré, fichier illisible = aucun code', () => {
  const d = mkdtempSync(path.join(tmpdir(), 'promo-')); const f = path.join(d, 'c.json');
  writeFileSync(f, JSON.stringify({ codes: [{ code: 'A', pourcent: 5 }, { code: 'B', pourcent: 5, actif: false }] })); assert.deepEqual(codes(f).map((c) => c.code), ['A']);
  writeFileSync(f, '{ pas du json'); assert.deepEqual(codes(f), []);
  assert.deepEqual(codes(path.join(d, 'absent.json')), []);
});
test('le fichier livré contient NEW10 : 10 %, première commande seulement', () => {
  const c = codes(); assert.deepEqual(c.map((x) => x.code), ['NEW10']); assert.equal(c[0].pourcent, 10); assert.equal(c[0].premiereCommande, true);
  const r = appliquer('new10', 88, { liste: c, dejaClient: () => 0 }); assert.deepEqual([r.code, r.libelle, r.remise], ['NEW10', '−10 %', 8.8]);
  assert.throws(() => appliquer('NEW10', 88, { liste: c, email: 'a@b.ch', dejaClient: () => 1 }), (e) => e instanceof PromoError && /première commande/.test(e.message));
  assert.ok(appliquer('NEW10', 88, { liste: c, email: '', dejaClient: () => 1 }).remise > 0, 'sans e-mail saisi, l’aperçu passe ; la commande vérifie l’adresse');
});

test('commande avec code promo : remise sur les pièces seulement, total, ligne enregistrée', () => {
  // code inconnu : commande refusée avec un message pour le champ, rien n'est modifié
  assert.throws(() => db.createOrder(commande([{ slug: 'nala', qty: 1 }], { codePromo: 'BIENVENUE10' })), (e) => e.code === 'promo' && /pas valide/.test(e.message) && !!e.fields.codePromo);
  assert.equal(db.getProduct('nala').stock, 5);
  db.upsertProduct({ ...db.getProduct('nala'), stock: 50 });
  const sans = db.createOrder(commande([{ slug: 'nala', qty: 1 }])).commande;
  assert.equal(sans.remise, 0); assert.equal(sans.codePromo, ''); assert.equal(sans.total, 98 + sans.frais);
  const f = path.join(mkdtempSync(path.join(tmpdir(), 'promo-')), 'c.json');
  writeFileSync(f, JSON.stringify({ codes: [{ code: 'BIENVENUE10', pourcent: 10, usagesMax: 2 }, { code: 'UNIQUE', pourcent: 10, unParEmail: true }, { code: 'NEUF', pourcent: 10, premiereCommande: true }] })); process.env.CODES_PROMO_FICHIER = f;
  try {
    const r = db.createOrder(commande([{ slug: 'nala', qty: 1 }], { codePromo: ' bienvenue10 ', ecrins: 1 })).commande;
    assert.equal(r.codePromo, 'BIENVENUE10'); assert.equal(r.remise, 9.8); assert.equal(r.sousTotal, 98);
    assert.equal(r.total, Math.round((98 - 9.8 + r.frais + r.ecrins * r.ecrinPrix) * 100) / 100, 'la remise ne porte ni sur la livraison ni sur l’écrin');
    assert.equal(db.usagesCode('BIENVENUE10'), 1);
    // aperçu : mêmes montants que la commande, prix lus en base
    assert.deepEqual(db.previewPromo('bienvenue10', [{ slug: 'nala', qty: 1, prix: 1 }]), { code: 'BIENVENUE10', libelle: '−10 %', remise: 9.8, sousTotal: 98 });
    // limite d'usages : la 2e commande passe, la 3e est refusée
    db.createOrder(commande([{ slug: 'nala', qty: 1 }], { codePromo: 'BIENVENUE10' }));
    assert.throws(() => db.createOrder(commande([{ slug: 'nala', qty: 1 }], { codePromo: 'BIENVENUE10' })), (e) => e.code === 'promo' && /plus disponible/.test(e.message));
    // première commande seulement : camille@example.com a déjà commandé ci-dessus
  assert.throws(() => db.createOrder(commande([{ slug: 'nala', qty: 1 }], { codePromo: 'NEUF' })), (e) => e.code === 'promo' && /première commande/.test(e.message));
  assert.equal(db.createOrder({ ...commande([{ slug: 'nala', qty: 1 }]), client: { ...client, email: 'nouvelle@example.com' }, codePromo: 'NEUF' }).commande.remise, 9.8);
  // une fois par adresse e-mail
    db.createOrder(commande([{ slug: 'nala', qty: 1 }], { codePromo: 'UNIQUE' }));
    assert.throws(() => db.createOrder(commande([{ slug: 'nala', qty: 1 }], { codePromo: 'UNIQUE' })), (e) => e.code === 'promo' && /déjà été utilisé/.test(e.message));
    // une commande annulée libère l'usage
    const o = db.listOrders().find((x) => x.codePromo === 'UNIQUE'); db.setOrderStatus(o.id, 'annulee');
    assert.equal(db.createOrder(commande([{ slug: 'nala', qty: 1 }], { codePromo: 'UNIQUE' })).commande.codePromo, 'UNIQUE');
    // remplacement d'une pièce par l'administration : la remise reste acquise
    const r2 = db.createOrder(commande([{ slug: 'lucie', qty: 1 }])).commande; assert.equal(r2.remise, 0);
  } finally { delete process.env.CODES_PROMO_FICHIER; }
});
