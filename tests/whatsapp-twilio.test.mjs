// 11/12/2026 : WhatsApp AUTOMATIQUE par Twilio. Dès « Commande prête », les messages de suivi partent par le canal choisi
// par la cliente (WhatsApp OU e-mail) ; WhatsApp en échec → e-mail de secours ; simulation visible sur le pass.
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

config.outboxDir = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-wa-')), 'outbox');
config.sms.mode = 'outbox';
const T0 = Date.parse('2026-12-11T20:30:00+01:00'); const MIN = 60000;
let now = T0; D.setClock(() => now);
const db = freshDb();
db.upsertProduct({ slug: 'camila', nom: 'Camila', collection: 'eclatantes', type: 'pendantes', prix: 79, stock: 20, description: 'x', personnalite: 'y', images: [] });
const SKU = db.getProduct('camila').ref;
const mk = (u, roles) => { const id = A.createStaff({ username: u, displayName: u, roles, password: 'motdepasse-test' }); return db.getDb().prepare('SELECT * FROM staff_users WHERE id = ?').get(id); };
const admin = mk('adm', ['administration']), prep = mk('prep', ['preparation']);
const evId = D.createEvent({ name: 'Vente privée', venue: 'Salle', startsAt: T0 - 3600000, endsAt: T0 + 6 * 3600000, mode: 'rehearsal' }, admin); D.openEvent(evId, admin);
let k = 0; const key = () => `whatsapp-key-${String(++k).padStart(8, "0")}`;
const reserve = (x = {}) => D.createReservation({ firstName: 'Léa', lastName: 'Martin', email: 'lea@example.com', phone: '079 111 22 33', notifyPref: 'whatsapp', requireContact: true, items: [{ sku: SKU, qty: 1 }], idemKey: key(), ...x });
const notifs = (id, kind) => db.getDb().prepare('SELECT channel, status, error FROM notifications WHERE reservation_id = ? AND kind = ? ORDER BY channel, id').all(id, kind).map((n) => `${n.channel}:${n.status}`);
const pret = async (id) => { D.claim(id, prep); D.markReady(id, '', prep); for (let i = 0; i < 4; i++) await N.processOutbox(); };
const twilio = () => { config.whatsapp.mode = 'twilio'; config.whatsapp.from = '+14155238886'; Object.assign(config.sms.twilio, { accountSid: 'ACtest', authToken: 'tok', from: 'MAGALAI' }); };
test.afterEach(() => { config.whatsapp.mode = 'simulation'; config.whatsapp.from = ''; config.whatsapp.templates.ready = ''; Object.assign(config.sms.twilio, { accountSid: '', authToken: '', from: '' }); });

test('cliente « WhatsApp » : confirmation par e-mail, puis « prête » envoyée automatiquement par WhatsApp (Twilio), sans e-mail en double', async () => {
  twilio(); const calls = []; sms.transport.fetch = async (url, opt) => { calls.push(new URLSearchParams(opt.body)); return { ok: true, status: 201, json: async () => ({ sid: 'SMwa1' }) }; };
  now = T0; const r = reserve(); const id = r.reservationId;
  assert.deepEqual(notifs(id, 'created'), ['email:queued', 'sms:queued'], 'la confirmation reste un e-mail');
  await N.processOutbox();
  await pret(id);
  assert.deepEqual(notifs(id, 'ready'), ['sms:sent', 'whatsapp:sent']);
  const wa = calls.find((b) => b.get('To')?.startsWith('whatsapp:'));
  assert.equal(wa.get('To'), 'whatsapp:+41791112233'); assert.equal(wa.get('From'), 'whatsapp:+14155238886');
  assert.match(wa.get('Body'), /^Bonjour Léa, /, 'WhatsApp garde les accents'); assert.match(wa.get('Body'), /\/event\/pass#/);
  const p = D.getPass(r.token); const m = p.sms.find((x) => x.canal === 'whatsapp');
  assert.equal(m.kind, 'ready'); assert.equal(m.etat, 'envoye'); assert.equal(p.waMode, 'reel'); assert.equal(p.waNumero, '+41 79 ••• 22 33');
  const v = D.getStaffView(id); assert.equal(v.waAuto, true); assert.equal(v.notifications.whatsapp.auto, true); assert.equal(v.notifications.whatsapp.status, 'sent');
});

test('modèle WhatsApp approuvé configuré : ContentSid + variables (prénom, commande, minutes, lien)', async () => {
  twilio(); config.whatsapp.templates.ready = 'HXabc123'; const calls = [];
  sms.transport.fetch = async (url, opt) => { calls.push(new URLSearchParams(opt.body)); return { ok: true, status: 201, json: async () => ({ sid: 'SMwa2' }) }; };
  now = T0 + 30 * MIN; const id = reserve({ firstName: 'Inès' }).reservationId; await N.processOutbox(); await pret(id);
  const wa = calls.find((b) => b.get('To')?.startsWith('whatsapp:') && /Inès/.test(b.get('ContentVariables') || b.get('Body') || ''));
  assert.equal(wa.get('ContentSid'), 'HXabc123'); assert.equal(wa.get('Body'), null);
  const v = JSON.parse(wa.get('ContentVariables')); assert.equal(v[1], 'Inès'); assert.match(v[2], /^R-/); assert.match(v[3], /^\d+$/); assert.match(v[4], /\/event\/pass#/);
});

test('WhatsApp en échec (3 tentatives) : l’e-mail « prête » part en secours, une seule fois', async () => {
  twilio(); sms.transport.fetch = async (url, opt) => (new URLSearchParams(opt.body).get('To').startsWith('whatsapp:')
    ? { ok: false, status: 400, json: async () => ({ code: 63016, message: 'Outside the allowed window' }) } : { ok: true, status: 201, json: async () => ({ sid: 'SMok' }) });
  now = T0 + 60 * MIN; const id = reserve({ firstName: 'Zoé' }).reservationId; await N.processOutbox(); await pret(id); for (let i = 0; i < 4; i++) await N.processOutbox();
  assert.deepEqual(notifs(id, 'ready'), ['email:sent', 'sms:sent', 'whatsapp:failed']);
  assert.match(D.getStaffView(id).notifications.whatsapp.error, /63016/);
});

test('cliente « e-mail » : les suivis partent par e-mail, aucun WhatsApp', async () => {
  twilio(); sms.transport.fetch = async () => ({ ok: true, status: 201, json: async () => ({ sid: 'SM' }) });
  now = T0 + 90 * MIN; const id = reserve({ firstName: 'Emma', notifyPref: 'email' }).reservationId; await N.processOutbox(); await pret(id);
  assert.deepEqual(notifs(id, 'ready'), ['email:sent', 'sms:sent']);
});

test('simulation (défaut sans TWILIO_WHATSAPP_FROM) : rien ne part, le pass montre le message « simulation »', async () => {
  config.whatsapp.mode = 'simulation'; sms.transport.fetch = async () => { throw new Error('aucun appel réseau en simulation'); };
  now = T0 + 120 * MIN; const r = reserve({ firstName: 'Mia' }); await N.processOutbox(); await pret(r.reservationId);
  const p = D.getPass(r.token); const m = p.sms.find((x) => x.canal === 'whatsapp');
  assert.equal(m.etat, 'simule'); assert.match(m.texte, /Bonjour Mia/); assert.equal(p.waMode, 'simulation');
  assert.match(D.getStaffView(r.reservationId).notifications.whatsapp.error, /Simulation/);
});

import * as G from '../server/event/guest.mjs';
test('porte d’entrée : téléphone obligatoire pour la cliente, gardé dans la session et repris à la validation', () => {
  assert.throws(() => G.identify({ firstName: 'Nina', lastName: 'Roux', email: 'nina@example.com', requirePhone: true }), (e) => e.code === 'invalid_identity' && e.details.fields.includes('phone'));
  assert.throws(() => G.identify({ firstName: 'Nina', lastName: 'Roux', email: 'nina@example.com', phone: '12', requirePhone: true }), (e) => e.details.fields.includes('phone'));
  const g = G.identify({ firstName: 'Nina', lastName: 'Roux', email: 'nina@example.com', phone: '079 222 33 44', requirePhone: true });
  assert.equal(G.guestPublic(g.session).phone, '079 222 33 44');
  const s2 = G.updateIdentity(g.session, { firstName: 'Nina', lastName: 'Roux', email: 'autre@example.com' }); assert.equal(s2.phone, '079 222 33 44', 'gardé si non renvoyé');
  now = T0 + 150 * MIN; G.setItem(s2, SKU, 1);
  const r = D.createReservation({ session: s2, notifyPref: 'email', requireContact: true, idemKey: key() });
  assert.equal(db.getDb().prepare('SELECT phone FROM reservations WHERE id = ?').get(r.reservationId).phone, '079 222 33 44');
  // la vendeuse peut saisir une cliente sans téléphone
  assert.ok(G.identify({ firstName: 'Lou', lastName: 'Blanc', email: 'lou@example.com' }).session.id);
});

test('vendeuse : téléphone facultatif si « Par e-mail », obligatoire si « Par téléphone (SMS) »', () => {
  now = T0 + 160 * MIN;
  const g = G.identify({ firstName: 'Simone', lastName: 'Test', email: 'simone@example.com' }); G.setItem(g.session, SKU, 1);
  const s = () => db.getDb().prepare('SELECT * FROM event_sessions WHERE id = ?').get(g.session.id);
  assert.throws(() => D.createReservation({ session: s(), notifyPref: 'sms', requireContact: true, phoneOptional: false, idemKey: key() }), (e) => e.code === 'invalid_phone');
  const r = D.createReservation({ session: s(), notifyPref: 'email', requireContact: true, phoneOptional: true, idemKey: key() });
  const row = db.getDb().prepare('SELECT phone, notify_pref FROM reservations WHERE id = ?').get(r.reservationId);
  assert.equal(row.phone, null); assert.equal(row.notify_pref, 'email');
  assert.deepEqual(db.getDb().prepare('SELECT channel FROM notifications WHERE reservation_id = ?').all(r.reservationId).map((n) => n.channel), ['email']);
});
