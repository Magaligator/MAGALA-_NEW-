// SMS automatiques de la vente privée : numéros, alphabet GSM, envoi Twilio (simulé), simulation, 3 tentatives, et les 6 messages (panier, prêt, rappel, prolongation, expiration, paiement).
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
import * as sms from '../server/sms.mjs';

config.outboxDir = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-sms-')), 'outbox');
const T0 = Date.parse('2026-12-11T20:30:00+01:00'); const MIN = 60000;
let now = T0; D.setClock(() => now);
const db = freshDb();
db.upsertProduct({ slug: 'camila', nom: 'Camila', collection: 'eclatantes', type: 'pendantes', prix: 79, stock: 9, description: 'x', personnalite: 'y', images: [] });
const SKU = db.getProduct('camila').ref;
const mkStaff = (u, roles) => { const id = A.createStaff({ username: u, displayName: u, roles, password: 'motdepasse-test' }); return db.getDb().prepare('SELECT * FROM staff_users WHERE id = ?').get(id); };
const admin = mkStaff('adm', ['administration']), caisse = mkStaff('caisse', ['caisse']);
const evId = D.createEvent({ name: 'Vente privée', venue: 'Salle Faguillon', startsAt: T0 - 3600000, endsAt: T0 + 6 * 3600000, mode: 'rehearsal' }, admin); D.openEvent(evId, admin);
let k = 0; const key = () => `sms-key-${String(++k).padStart(8, '0')}`;
const reserve = (extra = {}) => D.createReservation({ firstName: 'Léa', lastName: 'Martin', email: 'lea@example.com', phone: '079 111 22 33', requireContact: true, items: [{ sku: SKU, qty: 1 }], idemKey: key(), ...extra });
const rows = (type) => db.getDb().prepare('SELECT * FROM sms WHERE type = ? ORDER BY id').all(type);
const all = () => db.getDb().prepare('SELECT * FROM sms ORDER BY id').all();
const clear = () => db.getDb().exec('DELETE FROM sms');
const resRow = (id) => db.getDb().prepare('SELECT * FROM reservations WHERE id = ?').get(id);
const settle = () => new Promise((r) => setTimeout(r, 30));

test('numéros : suisses sans indicatif, avec +41, 0041, espaces ; refus du reste', () => {
  assert.equal(sms.normalizePhone('079 111 22 33'), '+41791112233');
  assert.equal(sms.normalizePhone('079 8510079'), '+41798510079');
  assert.equal(sms.normalizePhone('+41 79 953 12 97'), '+41799531297');
  assert.equal(sms.normalizePhone('0041 79 111 22 33'), '+41791112233');
  assert.equal(sms.normalizePhone('+33 6 12 34 56 78'), '+33612345678');
  assert.equal(sms.normalizePhone('12'), ''); assert.equal(sms.normalizePhone(''), ''); assert.equal(sms.normalizePhone(null), '');
  assert.equal(sms.normalizePhone('abc'), '');
});

test('alphabet GSM : plus d’accents ni de tréma (sinon 70 caractères par SMS)', () => {
  const t = sms.gsm('MAGALAÏ : Léa, c’est prêt — à bientôt… œuvre « ok » ç');
  assert.match(t, /^[\x20-\x7e]+$/); assert.equal(t, "MAGALAI : Lea, c'est pret - a bientot... oeuvre \"ok\" c");
});

test('mode simulation (défaut) : le SMS est journalisé « simule », rien ne part', async () => {
  clear(); config.sms.mode = 'outbox';
  sms.queue({ to: '079 111 22 33', text: 'test', type: 't' });
  const r = await sms.flush(); assert.equal(r.simules, 1); assert.equal(all()[0].statut, 'simule'); assert.equal(all()[0].destinataire, '+41791112233');
});

test('Twilio : appel REST correct (URL, authentification, To / From / Body)', async () => {
  clear(); config.sms.mode = 'twilio'; Object.assign(config.sms.twilio, { accountSid: 'ACtest123', authToken: 'secret-token', from: 'MAGALAI' });
  const calls = []; sms.transport.fetch = async (url, opt) => { calls.push({ url, opt }); return { ok: true, status: 201, json: async () => ({ sid: 'SM123' }) }; };
  sms.queue({ to: '079 111 22 33', text: 'Léa, prêt ! 😀', type: 't', ref: 'R1' });
  const r = await sms.flush(); assert.equal(r.envoyes, 1);
  const c = calls[0]; assert.equal(c.url, 'https://api.twilio.com/2010-04-01/Accounts/ACtest123/Messages.json'); assert.equal(c.opt.method, 'POST');
  assert.equal(c.opt.headers.Authorization, 'Basic ' + Buffer.from('ACtest123:secret-token').toString('base64'));
  const body = new URLSearchParams(c.opt.body); assert.equal(body.get('To'), '+41791112233'); assert.equal(body.get('From'), 'MAGALAI'); assert.equal(body.get('Body'), 'Lea, pret !');
  assert.equal(all()[0].statut, 'envoye'); assert.equal(all()[0].sid, 'SM123');
});

test('échec Twilio : 3 tentatives puis abandon, sans jamais lever d’erreur', async () => {
  clear(); sms.transport.fetch = async () => ({ ok: false, status: 400, json: async () => ({ code: 21211, message: 'Invalid To number' }) });
  sms.queue({ to: '079 111 22 33', text: 'x', type: 't' });
  await sms.flush(); assert.equal(all()[0].statut, 'erreur'); assert.match(all()[0].erreur, /21211/);
  await sms.flush(); await sms.flush(); assert.equal(all()[0].statut, 'abandonne'); assert.equal(all()[0].tentatives, 3);
  const before = all()[0].tentatives; await sms.flush(); assert.equal(all()[0].tentatives, before, 'plus de tentative après abandon');
});

test('Twilio non configuré : erreur claire, aucune exception', async () => {
  clear(); Object.assign(config.sms.twilio, { accountSid: '', authToken: '', from: '' });
  sms.queue({ to: '079 111 22 33', text: 'x', type: 't' }); await sms.flush();
  assert.equal(all()[0].statut, 'erreur'); assert.match(all()[0].erreur, /non configuré/);
});

test('numéro inutilisable : aucun SMS en file (la commande n’est pas bloquée)', () => {
  clear(); assert.equal(sms.queue({ to: '12', text: 'x' }), null); assert.equal(sms.send({ to: '', text: 'x' }), null); assert.equal(all().length, 0);
});

test('parcours complet : panier validé → rappel → prolongation → expiration, puis paquet prêt et paiement', async () => {
  config.sms.mode = 'outbox'; clear(); now = T0;
  // 1) panier validé : « en préparation »
  const a = reserve(); const id = a.reservationId; N.reservationCreated(id); await settle();
  assert.equal(rows('vp-sms-reservation').length, 1); const s1 = rows('vp-sms-reservation')[0];
  assert.equal(s1.destinataire, '+41791112233'); assert.match(s1.texte, /^MAGALAI : bonjour Lea, votre commande .* est en preparation/); assert.match(s1.texte, /\/event\/pass#/); assert.match(s1.texte, /^[\x20-\x7e]+$/);
  // 2) paquet prêt à 10 minutes — une seule fois
  now = T0 + 5 * MIN; N.tick(); assert.equal(rows('vp-sms-pret').length, 0);
  now = T0 + 11 * MIN; N.tick(); await settle(); N.tick(); assert.equal(rows('vp-sms-pret').length, 1); assert.match(rows('vp-sms-pret')[0].texte, /paquet est pret/);
  // 3) rappel à 35 minutes — une seule fois
  now = T0 + 36 * MIN; N.tick(); N.tick(); await settle(); assert.equal(rows('vp-sms-rappel').length, 1); assert.match(rows('vp-sms-rappel')[0].texte, /rappel/);
  // 4) prolongation accordée à la caisse
  D.extend(id, caisse); N.tick(); N.tick(); await settle(); assert.equal(rows('vp-sms-prolongation').length, 1); assert.match(rows('vp-sms-prolongation')[0].texte, /prolongee jusqu'a/);
  // 5) expiration (45 + 15 minutes)
  now = T0 + 61 * MIN; D.expireDue(); N.tick(); N.tick(); await settle(); assert.equal(rows('vp-sms-expiration').length, 1); assert.match(rows('vp-sms-expiration')[0].texte, /a expire/);
  // 6) paiement reçu : SMS + e-mail facture
  now = T0 + 70 * MIN; const b = reserve({ firstName: 'Inès' }); const idb = b.reservationId;
  D.startCashin(idb, caisse); D.confirmPayment({ id: idb, method: 'cash', amountCents: 7900, idemKey: key() }, caisse);
  N.sendInvoice(idb, caisse); await settle();
  const p = rows('vp-sms-paiement'); assert.equal(p.length, 1); assert.match(p[0].texte, /merci Ines, paiement recu pour la commande/);
  N.sendInvoice(idb, caisse, { resend: true }); await settle(); assert.equal(rows('vp-sms-paiement').length, 1, 'un renvoi de facture ne renvoie pas le SMS');
});

test('réservations existantes au déploiement : aucun SMS rétroactif (migration 004)', () => {
  const cols = db.getDb().prepare("PRAGMA table_info(reservations)").all().map((c) => c.name);
  for (const c of ['sms_reminder_at', 'sms_expired_at', 'sms_ext_count']) assert.ok(cols.includes(c), c);
});
