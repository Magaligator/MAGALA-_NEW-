// Vente privée — parcours : identité + téléphone, commande « en préparation » sans échéance, « prête » sur clic réel → 30 minutes et message (e-mail + WhatsApp assisté),
// QR de commande (scan poussé à la caisse), moyen de paiement choisi à la caisse, facture envoyée + confirmation à info@magalai.ch et à la fondatrice.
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
config.whatsapp.mode = 'assiste';   // ce fichier vérifie le WhatsApp ASSISTÉ (lien wa.me) ; l'automatique Twilio : tests/whatsapp-twilio.test.mjs

config.outboxDir = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-parcours-')), 'outbox');
const T0 = Date.parse('2026-12-11T20:30:00+01:00'); const MIN = 60000;
let now = T0; D.setClock(() => now);
const db = freshDb();
db.upsertProduct({ slug: 'camila', nom: 'Camila', collection: 'eclatantes', type: 'pendantes', prix: 79, stock: 3, description: 'x', personnalite: 'y', images: [] });
const SKU = db.getProduct('camila').ref;
const mkStaff = (u, roles) => { const id = A.createStaff({ username: u, displayName: u, roles, password: 'motdepasse-test' }); return db.getDb().prepare('SELECT * FROM staff_users WHERE id = ?').get(id); };
const admin = mkStaff('adm', ['administration']), caisse = mkStaff('caisse', ['caisse']), prep = mkStaff('prep', ['preparation']);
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
  const p = D.staffView(resRow(r.reservationId), [], D.eventRow(db.getDb(), evId), now, { role: 'preparation' }); assert.equal(p.email, ''); assert.equal(p.phone, '');   // la préparation n'a pas besoin des coordonnées
  D.cancelReservation(r.reservationId, 'test', admin);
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
test('chronologie : validée → « en préparation » (e-mail) ; jamais « prête » toute seule ; clic « prête » → e-mail une seule fois + 30 min ; échéance', () => {
  now = T0 + 100 * MIN; const t0 = now;
  const r = reserve({ firstName: 'Inès', lastName: 'Roux', email: 'ines@example.com' }); const id = r.reservationId; const ref = resRow(id).ref;
  assert.equal(N.tick(), 2, 'e-mail + SMS de validation mis en file avec la commande'); assert.equal(N.tick(), 0, 'une seule fois');
  const m = emails('vp-reservation').find((x) => x.destinataire === 'ines@example.com'); assert.ok(m);
  assert.ok(m.texte.includes(`Merci pour votre sélection ! Votre commande ${ref} est en cours de préparation. Nous vous informerons dès qu’elle sera prête à être récupérée.`));
  now = t0 + 25 * MIN; assert.equal(D.getPass(D.tokenOf(resRow(id))).display, 'reserved'); assert.equal(N.tick(), 0); assert.equal(emails('vp-pret').length, 0, 'jamais « prête » automatiquement');
  D.claim(id, prep); assert.equal(D.getPass(D.tokenOf(resRow(id))).display, 'preparing');
  now = t0 + 26 * MIN; D.markReady(id, 'Zone A', prep);
  const p = D.getPass(D.tokenOf(resRow(id))); assert.equal(p.display, 'ready'); assert.equal(p.readyAt, t0 + 26 * MIN); assert.equal(p.expiresAt, t0 + 56 * MIN); assert.equal(p.pickupMinutes, 30);
  assert.equal(N.tick(), 2); assert.equal(N.tick(), 0, 'une seule fois'); const prêt = emails('vp-pret'); assert.equal(prêt.length, 1); assert.equal(prêt[0].destinataire, 'ines@example.com');   // e-mail + SMS (11/12/2026)
  // texte exact demandé le 07/12/2026
  assert.ok(prêt[0].texte.includes('Bonne nouvelle ! Votre sélection MAGALAÏ est prête. Vous pouvez dès maintenant venir régler et récupérer votre commande. Vos pièces vous sont réservées pendant 30 minutes.'));
  assert.ok(prêt[0].texte.includes(ref), 'numéro de commande rappelé');
  assert.equal(resRow(id).ready_notified_at, t0 + 26 * MIN);
  now = t0 + 55 * MIN; D.expireDue(); assert.equal(resRow(id).state, 'active');
  // délai passé : « À déballer » — toujours réservée, message « vous attend encore » (texte exact), aucune remise en vente automatique
  now = t0 + 56 * MIN; assert.equal(D.getPass(D.tokenOf(resRow(id))).display, 'unpack'); assert.equal(av().available, 2, 'la pièce reste réservée');
  assert.equal(N.tick(), 2); const att = emails('vp-deballer').find((x) => x.destinataire === 'ines@example.com');   // e-mail + SMS (11/12/2026)
  assert.ok(att.texte.includes('Votre sélection MAGALAÏ vous attend encore ! Il vous reste 10 minutes pour venir régler et récupérer votre commande avant que vos articles soient remis en vente. Si vous êtes dans la file d’attente, merci de vous adresser à un membre de notre équipe.'));
  now = t0 + 90 * MIN; D.expireDue(); assert.equal(av().available, 2, 'même après les 10 minutes : rien sans déballage'); assert.equal(N.tick(), 0, 'un seul message');
  D.returnToStock(id, prep); assert.equal(av().available, 3, 'disponibles après le déballage');
  assert.equal(N.tick(), 2); const ech = emails('vp-echeance').find((x) => x.destinataire === 'ines@example.com'); assert.ok(ech.texte.includes(`Votre réservation ${ref} est arrivée à échéance.`));   // e-mail + SMS (11/12/2026)
});
test('WhatsApp assisté : message prêt à envoyer par l’équipe (lien wa.me), état suivi, jamais deux fois ; e-mail de secours', () => {
  now = T0 + 200 * MIN;
  const r = reserve({ firstName: 'Maya', lastName: 'Keller', email: 'maya@example.com', phone: '079 444 55 66', notifyPref: 'whatsapp' }); const id = r.reservationId;
  assert.equal(resRow(id).whatsapp, '079 444 55 66'); assert.equal(resRow(id).notify_pref, 'whatsapp');
  N.tick(); D.claim(id, prep); D.markReady(id, 'Zone B', prep);
  const notifs = db.getDb().prepare("SELECT channel, kind, status FROM notifications WHERE reservation_id = ? AND kind = 'ready' ORDER BY channel").all(id);
  assert.deepEqual(notifs.map((n) => `${n.channel}:${n.status}`), ['email:queued', 'sms:queued', 'whatsapp:queued']);   // e-mail et SMS automatiques + WhatsApp à envoyer par l'équipe
  const link = N.whatsappLink(resRow(id), 'ready'); assert.match(link, /^https:\/\/wa\.me\/41794445566\?text=/);
  assert.ok(decodeURIComponent(link.split('text=')[1]).includes('Bonne nouvelle ! Votre sélection MAGALAÏ est prête.')); assert.ok(decodeURIComponent(link).includes(resRow(id).ref));
  N.markWhatsapp(id, 'opened', prep); N.markWhatsapp(id, 'sent', prep);
  const wa = db.getDb().prepare("SELECT status, actor_name FROM notifications WHERE reservation_id = ? AND channel = 'whatsapp'").all(id); assert.equal(wa.length, 1); assert.equal(wa[0].status, 'sent'); assert.equal(wa[0].actor_name, 'prep');
  assert.equal(D.getStaffView(id).notifications.whatsapp.status, 'sent');
  assert.equal(N.tick(), 2); assert.equal(N.tick(), 0);   // e-mail + SMS automatiques (le WhatsApp reste à envoyer par l’équipe)
  assert.equal(N.waNumber('+33 6 12 34 56 78'), '33612345678'); assert.equal(N.waNumber('0041 79 123 45 67'), '41791234567'); assert.equal(N.waNumber('079 123 45 67'), '41791234567');
  D.unmarkReady(id, prep); assert.equal(resRow(id).ready_at, null); assert.equal(D.getPass(D.tokenOf(resRow(id))).expiresAt, null);   // « prête » annulé : plus d'échéance
  D.cancelReservation(id, 'test', admin);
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
test('écrans cliente : porte d’entrée à trois champs, identité reprise (corrigeable), téléphone + préférence, règles « prête » puis 30 minutes', () => {
  const sel = rd('public/assets/js/event/selection.js'), tx = rd('public/assets/js/event/textes.js'), entree = rd('public/assets/js/event/entree.js');
  for (const f of ["id: 'prenom'", "id: 'nom'", "id: 'email'", "id: 'tel'", 'guest/identify', 'T.porteConfidentialite']) assert.ok(entree.includes(f), f);
  for (const f of ["champHtml('tel'", 'identiteBloc()', 'T.corrigerIdentite', 'T.prevenueSmsEmail', 'cartVersion']) assert.ok(sel.includes(f), f);
  assert.ok(!sel.includes('name="pref"'), '11/12 soir : plus de choix WhatsApp / e-mail, SMS + e-mail pour toutes');
  assert.ok(!sel.includes('T.memeNumero') && !sel.includes("champHtml('wa'"), '11/12 : WhatsApp = numéro de l’entrée, seul le choix e-mail / WhatsApp est demandé');
  assert.ok(!sel.includes('name="timing"') && !sel.includes('T.moyenTitre'), 'plus de choix du moment ni du moyen de paiement côté cliente');
  assert.ok(!sel.includes('localStorage') && !rd('public/assets/js/event/common.js').includes("'mg.event.sel'"), 'la sélection n’est plus tenue par le navigateur');
  assert.match(tx, /Bienvenue à notre vente privée/); assert.match(tx, /Accéder à la vente privée/);
  assert.match(tx, /seule la validation de votre sélection réserve vos créations/); assert.match(tx, /vos pièces vous sont alors réservées pendant \$\{retrait\} minutes/); assert.match(tx, /il vous reste 10 minutes avant que vos articles soient remis en vente/); assert.ok(!/45 minutes|pendant \$\{hold\}/.test(tx));
  const pass = rd('public/assets/js/event/pass.js'); assert.ok(pass.includes('enPreparation') && pass.includes('pretReste') && pass.includes('etapesHtml') && pass.includes('merciSelection'));
});
test('écran de caisse : QR de commande, coordonnées, facture, moyen de paiement imposé, facture obligatoire avant de passer à autre chose, scan poussé', () => {
  const c = rd('public/assets/js/event/caisse.js');
  for (const f of ['order-qr.svg', 'contactHtml(r)', 'factureHtml(r)', 'data-act="invoice"', 'staff/invoice/send', 'const verrou', "kind === 'scan'", 'staff/scan', 'Choisissez le moyen de paiement']) assert.ok(c.includes(f), f);
  assert.ok(!c.includes('r.plannedMethod'), 'aucun moyen de paiement présélectionné');
  assert.match(c, /info@magalai\.ch et magalimurithk@gmail\.com/);
  assert.ok(rd('public/assets/js/event/preparation.js').includes('order-qr.svg'));
});
