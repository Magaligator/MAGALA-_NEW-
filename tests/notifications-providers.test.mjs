import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { backup, DatabaseSync } from 'node:sqlite';

import { config } from '../server/config.mjs';
import { notificationConfig } from '../server/notification-config.mjs';
import * as db from '../server/db.mjs';
import * as D from '../server/event/domain.mjs';
import * as A from '../server/event/auth.mjs';
import * as N from '../server/event/notify.mjs';
import { start } from '../server/server.mjs';

test('vente privée, WhatsApp et Resend simulés, expiration et facture conservées en SQLite', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'magalai-notifications-'));
  const originalFetch = globalThis.fetch;
  let server;
  t.after(() => {
    globalThis.fetch = originalFetch;
    server?.closeAllConnections();
    server?.close();
    D.setClock(null);
    db.closeDb();
    rmSync(dir, { recursive: true, force: true });
  });
  config.dbFile = path.join(dir, 'event.db');
  config.mailMode = 'resend';
  notificationConfig.resendKey = 'resend-test-mock';
  config.eventNotifyEmails = ['boutique@example.com'];
  notificationConfig.autoExpirePickup = true;
  Object.assign(notificationConfig.whatsappCloud, {
    enabled: true, token: 'meta-test-mock', phoneId: '123', version: 'v27.0',
    appSecret: 'webhook-secret-test', verifyToken: 'verify-token-test',
  });
  const calls = { mail: [], whatsapp: [] };
  const firstAttempts = new Set();
  let refuseReady = false;
  globalThis.fetch = async (url, opts) => {
    if (url === 'https://api.resend.com/emails') {
      const request = JSON.parse(opts.body);
      const key = opts.headers['Idempotency-Key'];
      calls.mail.push({ request, key });
      if (request.subject.includes('en préparation') && !firstAttempts.has(key)) {
        firstAttempts.add(key);
        return Response.json({}, { status: 503 });
      }
      return Response.json({ id: 'email-' + calls.mail.length });
    }
    if (url === 'https://graph.facebook.com/v27.0/123/messages') {
      const request = JSON.parse(opts.body);
      const id = 'wa-' + (calls.whatsapp.length + 1);
      calls.whatsapp.push({ request, id });
      if (refuseReady && request.template.name === 'magalai_commande_prete') return Response.json({}, { status: 400 });
      return Response.json({ messages: [{ id }] });
    }
    if (String(url).startsWith('http://127.0.0.1:')) return originalFetch(url, opts);
    throw new Error('Requête inattendue dans le test');
  };

  let clock = Date.parse('2026-12-11T20:15:00+01:00');
  D.setClock(() => clock);
  const started = await start({ port: 0, quiet: true });
  server = started.server;
  config.publicUrl = 'http://127.0.0.1:' + started.port;
  const api = (route, opts) => fetch(config.publicUrl + '/event/api/' + route, opts);
  const post = (route, payload, headers = {}) => api(route, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(payload),
  });
  const makeStaff = async (name, role) => {
    const id = A.createStaff({ username: name, displayName: name, roles: [role], password: 'mot-de-passe-test' });
    const login = await post('staff/login', { username: name, password: 'mot-de-passe-test' });
    assert.equal(login.status, 200);
    return { id, cookie: login.headers.get('set-cookie').split(';')[0], staff: { cookie: login.headers.get('set-cookie').split(';')[0], 'x-mg-staff': '1' } };
  };
  const admin = await makeStaff('admin-test', 'administration');
  const prep = await makeStaff('prep-test', 'preparation');
  const cashier = await makeStaff('caisse-test', 'caisse');
  const actor = db.getDb().prepare('SELECT * FROM staff_users WHERE id = ?').get(admin.id);
  const eventId = D.createEvent({ name: 'Test notifications', venue: 'Salle test', startsAt: clock - 60000, endsAt: clock + 8 * 3600000 }, actor);
  D.openEvent(eventId, actor);
  const product = db.listProducts().find((p) => p.stock >= 2);
  const available = () => db.getProductPublic(product.slug).stock;
  const initial = available();
  const settle = async (isDone) => {
    for (let i = 0; i < 50; i++) {
      await N.processOutbox();
      if (isDone()) return;
      await pause(20);
    }
    assert.fail('La file n’a pas atteint l’état attendu');
  };
  const byWhatsapp = (template) => calls.whatsapp.filter(({ request }) => request.template.name === template);
  const reserve = async (firstName) => {
    const guest = { 'x-mg-guest': '1' };
    const email = firstName.toLowerCase() + '@example.com';
    const identify = await post('guest/identify', { firstName, lastName: 'Test', email }, guest);
    assert.equal(identify.status, 201);
    guest.cookie = identify.headers.get('set-cookie').split(';')[0];
    const cart = await api('guest/cart', {
      method: 'PUT', headers: { ...guest, 'content-type': 'application/json' },
      body: JSON.stringify({ items: [{ sku: product.ref, qty: 1 }] }),
    });
    assert.equal(cart.status, 200);
    const reserved = await post('reservations', { phone: '079 111 22 33', notifyPref: 'whatsapp', idemKey: 'reserver-notifs-' + firstName }, guest);
    assert.equal(reserved.status, 201);
    const { token } = await reserved.json();
    const r = db.getDb().prepare('SELECT id, ref FROM reservations WHERE email = ?').get(email);
    return { ...r, token, email };
  };
  const markReady = async ({ id }) => {
    assert.equal((await post('staff/claim', { id }, prep.staff)).status, 200);
    assert.equal((await post('staff/ready', { id }, prep.staff)).status, 200);
  };
  const first = await reserve('Alice');
  assert.equal(available(), initial - 1);
  await settle(() => calls.mail.filter(({ request }) => request.to.includes(first.email)).length === 2);
  const retries = calls.mail.filter(({ request }) => request.to.includes(first.email));
  assert.equal(retries[0].key, retries[1].key);
  assert.equal(byWhatsapp('magalai_reservation').length, 1);
  await markReady(first);
  await settle(() => byWhatsapp('magalai_commande_prete').length === 1);
  const ready = byWhatsapp('magalai_commande_prete')[0];
  assert.equal(ready.request.to, '41791112233');
  assert.equal(ready.request.template.components[0].parameters[1].text, '20:45');

  const hookUrl = 'webhooks/whatsapp';
  assert.equal(await (await api(hookUrl + '?hub.mode=subscribe&hub.verify_token=verify-token-test&hub.challenge=54321')).text(), '54321');
  const payload = { object: 'whatsapp_business_account', entry: [{ changes: [{
    field: 'messages', value: { metadata: { phone_number_id: '123' }, statuses: [{ id: ready.id, status: 'delivered' }] },
  }] }] };
  assert.equal((await post(hookUrl, payload)).status, 403);
  const signature = 'sha256=' + createHmac('sha256', 'webhook-secret-test').update(JSON.stringify(payload)).digest('hex');
  assert.equal((await post(hookUrl, payload, { 'x-hub-signature-256': signature })).status, 200);
  assert.ok(D.getStaffView(first.id).notifications.whatsapp.deliveredAt);

  clock += 30 * 60000;
  D.expireDue();
  await settle(() => byWhatsapp('magalai_rappel_retrait').length === 1);
  assert.equal((await (await post('pass', { token: first.token })).json()).pass.display, 'unpack');
  assert.equal((await post('staff/return', { id: first.id }, prep.staff)).status, 409);
  clock += 10 * 60000;
  D.expireDue();
  await settle(() => byWhatsapp('magalai_reservation_expiree').length === 1);
  assert.equal((await (await post('pass', { token: first.token })).json()).pass.display, 'expired');
  assert.equal((await post('staff/cashin/start', { id: first.id }, cashier.staff)).status, 409);
  assert.equal(available(), initial - 1);
  assert.equal((await post('staff/return', { id: first.id }, prep.staff)).status, 200);
  assert.equal(available(), initial);

  refuseReady = true;
  const second = await reserve('Marie');
  await markReady(second);
  await settle(() => D.getStaffView(second.id).notifications.whatsapp.status === 'failed');
  // La préparation peut reprendre la main sans recréer la commande ni modifier le stock.
  const fallback = await post('staff/whatsapp/open', { id: second.id }, prep.staff);
  assert.equal(fallback.status, 200);
  assert.match((await fallback.json()).link, /^https:\/\/wa\.me\/41791112233\?text=/);
  assert.equal((await post('staff/whatsapp/mark', { id: second.id, status: 'sent' }, prep.staff)).status, 200);
  await settle(() => calls.mail.some(({ request }) => request.to.includes(second.email) && request.subject.includes('est prête')));
  assert.equal((await post('staff/cashin/start', { id: second.id }, cashier.staff)).status, 200);
  const payment = { id: second.id, method: 'cash', amountCents: Math.round(product.prix * 100), idemKey: 'paiement-notification-1' };
  assert.equal((await post('staff/cashin/confirm', payment, cashier.staff)).status, 200);
  assert.equal((await (await post('staff/cashin/confirm', payment, cashier.staff)).json()).replay, true);
  await settle(() => calls.mail.some(({ request }) => request.to.includes(second.email) && request.attachments?.length) && byWhatsapp('magalai_facture').length === 1);
  const invoiceEmails = calls.mail.filter(({ request }) => request.to.includes(second.email) && request.attachments?.length);
  assert.equal(invoiceEmails.length, 1);
  const pdf = Buffer.from(invoiceEmails[0].request.attachments[0].content, 'base64');
  assert.match(pdf.subarray(0, 8).toString(), /^%PDF-/);
  const url = byWhatsapp('magalai_facture')[0].request.template.components[0].parameters[2].text;
  assert.deepEqual(Buffer.from(await (await originalFetch(url)).arrayBuffer()), pdf);
  assert.equal((await post('staff/handover', { id: second.id }, cashier.staff)).status, 200);

  await N.processOutbox();
  const copied = path.join(dir, 'backup.db');
  await backup(db.getDb(), copied);
  const snapshot = new DatabaseSync(copied, { readOnly: true });
  try { assert.equal(snapshot.prepare('PRAGMA integrity_check').get().integrity_check, 'ok'); }
  finally { snapshot.close(); }
  db.closeDb();
  db.openDb();
  assert.equal(available(), initial - 1);
  assert.equal(D.getStaffView(first.id).state, 'expired');
  assert.equal(D.getStaffView(second.id).payState, 'paid');
  assert.equal(D.getStaffView(second.id).handoverState, 'handed_over');
  assert.deepEqual(Buffer.from(await (await originalFetch(url)).arrayBuffer()), pdf);
});
