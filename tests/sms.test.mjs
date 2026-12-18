// SMS automatiques de la vente privée : numéros, alphabet GSM, envoi Twilio (simulé), simulation, 3 tentatives,
// et, depuis la fusion du 11/12/2026, le canal « sms » de la file de notifications (mêmes étapes que l'e-mail) + « paiement reçu ».
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../server/migrations.mjs';
import { SCHEMA } from '../server/db.mjs';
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
const admin = mkStaff('adm', ['administration']), caisse = mkStaff('caisse', ['caisse']), prep = mkStaff('prep', ['preparation']);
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

test('notifications : un SMS à chaque étape (en préparation, prête, prolongée, « à déballer », échéance), jamais deux fois', async () => {
  config.sms.mode = 'outbox'; sms.transport.fetch = async () => { throw new Error('aucun appel réseau en simulation'); };
  clear(); now = T0;
  const id = reserve().reservationId; const ref = resRow(id).ref;
  const canaux = (kind) => db.getDb().prepare('SELECT channel, status, error FROM notifications WHERE reservation_id = ? AND kind = ? ORDER BY channel').all(id, kind);
  assert.deepEqual(canaux('created').map((n) => n.channel), ['email', 'sms']);
  // 1) panier validé : « en préparation »
  await N.processOutbox();
  const s1 = rows('vp-sms-created'); assert.equal(s1.length, 1);
  assert.equal(s1[0].destinataire, '+41791112233'); assert.equal(s1[0].ref, ref); assert.equal(s1[0].statut, 'simule');
  assert.match(s1[0].texte, /^MAGALAI : merci Lea, votre commande .* est en preparation/); assert.match(s1[0].texte, /\/event\/pass#/); assert.match(s1[0].texte, /^[\x20-\x7e]+$/);
  const n1 = canaux('created').find((n) => n.channel === 'sms'); assert.equal(n1.status, 'sent'); assert.match(n1.error, /Simulation/);
  // 2) prête (clic de la préparation)
  now = T0 + 20 * MIN; D.claim(id, prep); D.markReady(id, 'Zone A', prep); await N.processOutbox(); await N.processOutbox();
  assert.equal(rows('vp-sms-ready').length, 1); assert.match(rows('vp-sms-ready')[0].texte, /est prete ! Elle vous est reservee pendant \d+ min/);
  // 3) prolongation accordée à la caisse
  D.extend(id, caisse); await N.processOutbox(); await N.processOutbox();
  assert.equal(rows('vp-sms-extended').length, 1); assert.match(rows('vp-sms-extended')[0].texte, /prolongee jusqu'a \d\dh\d\d|prolongee jusqu'a \d\d:\d\d/);
  // 4) délai de retrait passé : « vous attend encore » (= le rappel)
  now = resRow(id).expires_at + MIN; D.expireDue(); await N.processOutbox(); await N.processOutbox();
  assert.equal(rows('vp-sms-unpack').length, 1); assert.match(rows('vp-sms-unpack')[0].texte, /vous attend encore. Il vous reste \d+ min/);
  // 5) remise en stock par la préparation : échéance
  D.returnToStock(id, prep); await N.processOutbox(); await N.processOutbox();
  assert.equal(rows('vp-sms-expired').length, 1); assert.match(rows('vp-sms-expired')[0].texte, /arrivee a echeance/);
  assert.equal(all().length, 5, 'un SMS par étape, aucun doublon');
  assert.ok(all().every((m) => /^[\x20-\x7e]+$/.test(m.texte)), 'alphabet GSM : 160 caractères par SMS');
});

test('encaissement : SMS « paiement reçu » au numéro de la cliente, une seule fois (ni la facture ni son renvoi n’en ajoutent)', async () => {
  clear(); now = T0 + 200 * MIN;
  const idb = reserve({ firstName: 'Inès' }).reservationId;
  assert.equal(N.smsPaiement(idb), null, 'rien avant le paiement');
  D.startCashin(idb, caisse); D.confirmPayment({ id: idb, method: 'cash', amountCents: 7900, idemKey: key() }, caisse);
  N.smsPaiement(idb); await settle();
  const p = rows('vp-sms-paiement'); assert.equal(p.length, 1); assert.match(p[0].texte, /merci Ines, paiement de CHF 79\.00 recu pour la commande R-/); assert.equal(p[0].destinataire, '+41791112233');
  N.smsPaiement(idb); N.sendInvoice(idb, caisse); N.sendInvoice(idb, caisse, { resend: true }); await settle();
  assert.equal(rows('vp-sms-paiement').length, 1, 'jamais deux fois');
});

test('échec définitif d’un SMS : notification « failed » (alerte du Live), la commande continue', async () => {
  clear(); now = T0 + 300 * MIN; config.sms.mode = 'twilio'; Object.assign(config.sms.twilio, { accountSid: 'ACtest', authToken: 'x', from: 'MAGALAI' });
  sms.transport.fetch = async () => ({ ok: false, status: 400, json: async () => ({ code: 21211, message: 'Invalid To number' }) });
  try {
    const id = reserve({ firstName: 'Zoé' }).reservationId;
    for (let i = 0; i < 4; i++) await N.processOutbox();
    const n = db.getDb().prepare("SELECT status, error FROM notifications WHERE reservation_id = ? AND channel = 'sms'").get(id);
    assert.equal(n.status, 'failed'); assert.match(n.error, /21211/); assert.equal(resRow(id).state, 'active');
    assert.equal(D.getStaffView(id).notifications.sms.status, 'failed');
  } finally { config.sms.mode = 'outbox'; Object.assign(config.sms.twilio, { accountSid: '', authToken: '', from: '' }); }
});

test('sans numéro valable : aucun SMS en file, e-mail inchangé', async () => {
  clear(); now = T0 + 320 * MIN;
  const id = D.createReservation({ firstName: 'Sans', email: 'sans@example.com', items: [{ sku: SKU, qty: 1 }], idemKey: key() }).reservationId;
  assert.deepEqual(db.getDb().prepare('SELECT channel FROM notifications WHERE reservation_id = ?').all(id).map((n) => n.channel), ['email']);
  await N.processOutbox(); assert.equal(all().length, 0);
});

test('migrations : 007-sms après 004-plateforme ; une base passée par l’ancienne « 004-sms » de main est rattrapée', () => {
  const v = db.getDb().prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((r) => r.version);
  assert.ok(v.includes('004') && v.includes('007'));
  assert.ok(!readdirSync(new URL('../server/migrations/', import.meta.url)).includes('004-sms.sql'), 'un seul fichier 004');
  // base « main » : 001–003 puis l'ancienne 004-sms (enregistrée sous 004), sans les tables de la plateforme
  const old = new DatabaseSync(':memory:'); old.exec(SCHEMA);
  old.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)');
  for (const f of ['001-evenement.sql', '002-stock-lie.sql', '003-parcours-client.sql']) { old.exec(readFileSync(new URL('../server/migrations/' + f, import.meta.url), 'utf8')); old.prepare('INSERT INTO schema_migrations VALUES (?, 0)').run(f.slice(0, 3)); }
  old.exec("CREATE TABLE sms (id INTEGER PRIMARY KEY AUTOINCREMENT, destinataire TEXT NOT NULL, texte TEXT NOT NULL, type TEXT, ref TEXT, statut TEXT NOT NULL DEFAULT 'en_attente', erreur TEXT, sid TEXT, tentatives INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, sent_at INTEGER); ALTER TABLE reservations ADD COLUMN sms_reminder_at INTEGER;");
  old.prepare("INSERT INTO schema_migrations VALUES ('004', 0)").run();
  const applied = applyMigrations(old);
  assert.deepEqual(applied, ['004-plateforme.sql', '005-vendeuses-deballer-factures-retours.sql', '006-couleur-choisie.sql', '007-sms.sql', '008-whatsapp-twilio.sql', '009-telephone-entree.sql', '010-correction-vendues.sql', '011-vendues-par-couleur.sql', '012-abonnes.sql', '013-couleurs-epuisees.sql', '014-journal.sql', '015-journal-publication.sql', '016-journal-photo-ecrin-boutons.sql', '017-journal-photo-cheveux-courts.sql']);
  const cols = old.prepare('PRAGMA table_info(notifications)').all().map((c) => c.name); assert.ok(cols.includes('sms_id'));
  assert.deepEqual(applyMigrations(old), [], 'relançable');
});

test('pass de la cliente : ses SMS visibles (texte, état, numéro masqué, mode simulation), « paiement reçu » compris', async () => {
  config.sms.mode = 'outbox'; sms.transport.fetch = async () => { throw new Error('aucun appel réseau en simulation'); };
  clear(); now = T0 + 400 * MIN;
  const r = reserve({ firstName: 'Mia' }); const id = r.reservationId;
  let p = D.getPass(r.token);
  assert.equal(p.smsMode, 'simulation'); assert.equal(p.smsNumero, '+41 79 ••• 22 33');
  assert.equal(p.sms.length, 1); assert.equal(p.sms[0].etat, 'en_cours');
  await N.processOutbox();
  p = D.getPass(r.token); assert.equal(p.sms[0].kind, 'created'); assert.equal(p.sms[0].etat, 'simule'); assert.match(p.sms[0].texte, /merci Mia, votre commande/); assert.equal(p.sms[0].numero, '+41 79 ••• 22 33');
  assert.ok(!JSON.stringify(p).includes('111 22 33') && !JSON.stringify(p).includes('+41791112233'), 'numéro complet jamais renvoyé');
  D.startCashin(id, caisse); D.confirmPayment({ id, method: 'cash', amountCents: 7900, idemKey: key() }, caisse); N.smsPaiement(id); await settle(); await sms.flush();
  p = D.getPass(r.token); assert.deepEqual(p.sms.map((m) => m.kind), ['created', 'paiement']); assert.equal(p.sms[1].etat, 'simule');
  const sans = D.createReservation({ firstName: 'Sans', email: 'sans2@example.com', items: [{ sku: SKU, qty: 1 }], idemKey: key() });
  p = D.getPass(sans.token); assert.equal(p.smsNumero, ''); assert.deepEqual(p.sms, []);
});
