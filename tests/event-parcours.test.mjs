// Vente privée — parcours demandé le 28/11 : 4 champs client, règles des 45 minutes, message « paquet prêt » à 10 minutes,
// QR de commande (scan poussé à la caisse), moyen de paiement choisi à la caisse, facture envoyée + confirmation à info@magalai.ch et magalimurithk@gmail.com.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { freshDb } from './helpers.mjs';
import { config } from '../server/config.mjs';
import * as D from '../server/event/domain.mjs';
import * as A from '../server/event/auth.mjs';
import * as N from '../server/event/notify.mjs';

config.outboxDir = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-parcours-')), 'outbox');
const T0 = Date.parse('2026-12-11T20:30:00+01:00'); const MIN = 60000;
let now = T0; D.setClock(() => now);
const db = freshDb();
db.upsertProduct({ slug: 'camila', nom: 'Camila', collection: 'eclatantes', type: 'pendantes', prix: 79, stock: 3, description: 'x', personnalite: 'y', images: [] });
const SKU = db.getProduct('camila').ref;
const mkStaff = (u, roles) => { const id = A.createStaff({ username: u, displayName: u, roles, password: 'motdepasse-test' }); return db.getDb().prepare('SELECT * FROM staff_users WHERE id = ?').get(id); };
const admin = mkStaff('adm', ['administration']), caisse = mkStaff('caisse', ['caisse']);
const evId = D.createEvent({ name: 'Vente privée', venue: 'Salle Faguillon', startsAt: T0 - 3600000, endsAt: T0 + 6 * 3600000, mode: 'rehearsal' }, admin); D.openEvent(evId, admin);
let k = 0; const key = () => `parcours-key-${String(++k).padStart(8, '0')}`;
const client = { firstName: 'Léa', lastName: 'Martin', email: 'lea@example.com', phone: '079 111 22 33' };
const reserve = (extra = {}) => D.createReservation({ ...client, requireContact: true, items: [{ sku: SKU, qty: 1 }], idemKey: key(), ...extra });
const emails = (type) => db.getDb().prepare('SELECT * FROM emails WHERE type = ? ORDER BY id').all(type);
const resRow = (id) => db.getDb().prepare('SELECT * FROM reservations WHERE id = ?').get(id);

test('quatre champs obligatoires pour une cliente : nom, prénom, e-mail, téléphone', () => {
  for (const bad of [{ lastName: '' }, { email: 'oups' }, { phone: '12' }, { firstName: '' }]) assert.throws(() => reserve(bad), (e) => /^invalid_/.test(e.code), JSON.stringify(bad));
  const r = reserve(); const s = D.getStaffView(r.reservationId);
  assert.equal(s.firstName, 'Léa'); assert.equal(s.lastName, 'Martin'); assert.equal(s.email, 'lea@example.com'); assert.equal(s.phone, '079 111 22 33');
});
test('la cliente ne choisit pas de moyen de paiement ; la caisse doit le saisir (jamais présélectionné côté serveur)', () => {
  const r = reserve({ method: undefined, timing: undefined }); const id = r.reservationId;
  D.startCashin(id, caisse);
  assert.throws(() => D.confirmPayment({ id, method: undefined, amountCents: 7900, idemKey: key() }, caisse), (e) => e.code === 'invalid_method');
  assert.throws(() => D.confirmPayment({ id, method: 'bitcoin', amountCents: 7900, idemKey: key() }, caisse), (e) => e.code === 'invalid_method');
  D.failPayment(id, 'test', caisse); D.cancelReservation(id, 'test', admin, { force: true });
});
test('recherche de secours par nom OU prénom OU référence', () => {
  const r = reserve({ firstName: 'Zoé', lastName: 'Dubois' }); const id = r.reservationId;
  for (const q of ['zoe', 'dubois', 'zoe dubois', 'dubois zoe', resRow(id).ref]) assert.ok(D.searchReservations(q, caisse).some((x) => x.id === id), q);
  D.cancelReservation(id, 'test', admin, { force: true });
});
test('chronologie : réservée 45 min, « prêt » dès 10 min, e-mail « paquet prêt » une seule fois, puis délai écoulé', () => {
  now = T0 + 100 * MIN; const t0 = now;
  const r = reserve({ firstName: 'Inès', lastName: 'Roux', email: 'ines@example.com' }); const id = r.reservationId;
  const created = emails('vp-reservation').filter((m) => m.destinataire === 'ines@example.com'); assert.equal(created.length, 0, 'envoyé par l’API, pas par le domaine');
  N.reservationCreated(id);
  const m = emails('vp-reservation').find((x) => x.destinataire === 'ines@example.com'); assert.ok(m);
  assert.match(m.texte, /45 minutes/); assert.match(m.texte, /ne la réserve pas|rien n’est réservé sans la validation finale/); assert.match(m.texte, /10 minutes/); assert.match(m.texte, /35 minutes/); assert.match(m.texte, /remises en vente/);
  now = t0 + 5 * MIN; assert.equal(D.getPass(D.tokenOf(resRow(id))).display, 'reserved'); assert.equal(N.tick(), 0); assert.equal(emails('vp-pret').length, 0);
  now = t0 + 10 * MIN; const p = D.getPass(D.tokenOf(resRow(id))); assert.equal(p.display, 'ready'); assert.equal(p.readyMinutes, 10); assert.equal(p.holdMinutes, 45);
  assert.equal(N.tick(), 1); assert.equal(N.tick(), 0, 'une seule fois'); const prêt = emails('vp-pret'); assert.equal(prêt.length, 1); assert.equal(prêt[0].destinataire, 'ines@example.com'); assert.match(prêt[0].texte, /35 minutes|3\d minutes/);
  now = t0 + 46 * MIN; assert.equal(D.getPass(D.tokenOf(resRow(id))).display, 'expired'); assert.equal(av().available, 3, 'les pièces sont remises en vente');
});
const av = () => D.availabilityMap(db.getDb(), evId).get(SKU);
test('QR de commande : le scan ouvre la commande et la pousse à tous les écrans de caisse', () => {
  const r = reserve({ firstName: 'Nina', lastName: 'Blanc', email: 'nina@example.com' }); const id = r.reservationId; const ref = resRow(id).ref;
  const signaux = []; const on = (s) => signaux.push(s); D.bus.on('change', on);
  const v = D.scan({ ref }, caisse); D.bus.off('change', on);
  assert.equal(v.id, id); assert.ok(v.lockUntil > D.nowMs(), 'verrou de consultation'); assert.ok(signaux.some((s) => s.kind === 'scan' && s.id === id), 'signal « scan » diffusé'); assert.ok(!JSON.stringify(signaux).includes('Nina'), 'aucune donnée personnelle dans le signal');
  assert.ok(D.getStaffView(id).scannedAt);
});
test('facture : impossible avant le paiement ; après approbation, facture au client + confirmation aux deux adresses de la boutique', () => {
  const r = reserve({ firstName: 'Camille', lastName: 'Ferrari', email: 'camille@example.com', phone: '0791234567' }); const id = r.reservationId;
  assert.throws(() => N.sendInvoice(id, caisse), (e) => e.code === 'not_paid');
  D.startCashin(id, caisse); D.confirmPayment({ id, method: 'twint', amountCents: 7900, reference: 'TWI-42', idemKey: key() }, caisse);
  const v = N.sendInvoice(id, caisse); assert.ok(v.invoiceSentAt); assert.match(v.invoiceNo, /^F-2026-\d{4}$/);
  const fac = emails('vp-facture').filter((m) => m.ref === resRow(id).ref); assert.equal(fac.length, 1); assert.equal(fac[0].destinataire, 'camille@example.com');
  for (const t of ['MAGALAÏ', 'FACTURE', 'Camille Ferrari', 'TWINT', 'CHF 79.00', 'info@magalai.ch']) assert.ok(fac[0].html.includes(t), t);
  const conf = emails('vp-confirmation').filter((m) => m.ref === resRow(id).ref); assert.deepEqual(conf.map((m) => m.destinataire).sort(), ['info@magalai.ch', 'magalimurithk@gmail.com']);
  assert.match(conf[0].sujet, /Camille Ferrari/); assert.match(conf[0].sujet, /CHF 79\.00/);
  assert.throws(() => N.sendInvoice(id, caisse), (e) => e.code === 'already_sent');
  const again = N.sendInvoice(id, caisse, { resend: true }); assert.ok(again.invoiceSentAt);
});
test('facture : sans e-mail renseigné, envoi refusé clairement', () => {
  const r = D.createReservation({ firstName: 'Sans', items: [{ sku: SKU, qty: 1 }], idemKey: key() });   // ancien parcours (prénom seul) : toujours possible côté domaine
  D.startCashin(r.reservationId, caisse); D.confirmPayment({ id: r.reservationId, method: 'cash', amountCents: 7900, idemKey: key() }, caisse);
  assert.throws(() => N.sendInvoice(r.reservationId, caisse), (e) => e.code === 'no_email');
});

// ---------------------------------------------------------------- écrans (contrôle des sources : les parcours sont vérifiés à la main dans Chrome, voir RECETTE-EVENEMENT.md)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'); const rd = (f) => readFileSync(path.join(ROOT, f), 'utf8');
test('écran cliente : quatre champs, règles des 45 minutes, plus de choix du moment ni du moyen de paiement', () => {
  const sel = rd('public/assets/js/event/selection.js'), tx = rd('public/assets/js/event/textes.js');
  for (const f of ["champHtml('prenom'", "champHtml('nom'", "champHtml('email'", "champHtml('tel'"]) assert.ok(sel.includes(f), f);
  assert.ok(!sel.includes("name=\"timing\"") && !sel.includes('T.moyenTitre'), 'plus de choix du moment ni du moyen de paiement côté cliente');
  assert.match(tx, /rien n’est réservé sans la validation finale de votre panier/); assert.match(tx, /pendant \$\{hold\} minutes/); assert.match(tx, /remises en vente et achetées par quelqu’un d’autre/);
  assert.match(tx, /lorsque vous ouvrirez votre compte sur le site MAGALAÏ/);
  const pass = rd('public/assets/js/event/pass.js'); assert.ok(pass.includes('bientotPret') && pass.includes('pretReste') && pass.includes('T.regles'));
});
test('écran de caisse : QR de commande, coordonnées, facture, moyen de paiement imposé, facture obligatoire avant de passer à autre chose, scan poussé', () => {
  const c = rd('public/assets/js/event/caisse.js');
  for (const f of ['order-qr.svg', 'contactHtml(r)', 'factureHtml(r)', 'data-act="invoice"', 'staff/invoice/send', 'const verrou', "kind === 'scan'", 'staff/scan', 'Choisissez le moyen de paiement']) assert.ok(c.includes(f), f);
  assert.ok(!c.includes('r.plannedMethod'), 'aucun moyen de paiement présélectionné');
  assert.match(c, /info@magalai\.ch et magalimurithk@gmail\.com/);
  assert.ok(rd('public/assets/js/event/preparation.js').includes('order-qr.svg'));
});
