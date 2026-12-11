import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './helpers.mjs';
import { config } from '../server/config.mjs';
import * as mail from '../server/mail.mjs';
const db = freshDb();

test('mode resend : appel API Resend (URL, Bearer, from/to/subject) puis statut envoye', async () => {
  const calls = []; const orig = mail.transport.fetch;
  mail.transport.fetch = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200, text: async () => '{"id":"x"}' }; };
  const old = { mode: config.mailMode, key: config.resend.apiKey }; config.mailMode = 'resend'; config.resend.apiKey = 're_test';
  try {
    mail.queue(mail.templates.contact({ nom: 'A', email: 'a@b.ch', sujet: 'Inscription newsletter', message: 'x' }));
    const r = await mail.flush();
    assert.equal(r.envoyes, 1);
    assert.equal(calls[0].url, 'https://api.resend.com/emails');
    assert.equal(calls[0].init.headers.Authorization, 'Bearer re_test');
    const b = JSON.parse(calls[0].init.body);
    assert.equal(b.to[0], 'info@magalai.ch'); assert.match(b.from, /info@magalai\.ch/); assert.match(b.subject, /Message du site/);
    assert.equal(db.listEmails()[0].statut, 'envoye');
  } finally { mail.transport.fetch = orig; config.mailMode = old.mode; config.resend.apiKey = old.key; }
});

test('mode resend : erreur API => statut erreur, renvoi possible', async () => {
  const orig = mail.transport.fetch;
  mail.transport.fetch = async () => ({ ok: false, status: 403, text: async () => 'domain not verified' });
  const old = { mode: config.mailMode, key: config.resend.apiKey }; config.mailMode = 'resend'; config.resend.apiKey = 're_test';
  try {
    mail.queue(mail.templates.stockEpuise(db.getProduct('alma')));
    const r = await mail.flush();
    assert.equal(r.erreurs, 1);
    const e = db.listEmails()[0]; assert.equal(e.statut, 'erreur'); assert.match(e.erreur, /403/);
  } finally { mail.transport.fetch = orig; config.mailMode = old.mode; config.resend.apiKey = old.key; }
});

test('mode resend : la facture PDF part en pièce jointe (fusion du 11/12/2026)', async () => {
  const calls = []; const orig = mail.transport.fetch;
  mail.transport.fetch = async (url, init) => { calls.push(JSON.parse(init.body)); return { ok: true, status: 200, text: async () => '{"id":"y"}' }; };
  const old = { mode: config.mailMode, key: config.resend.apiKey }; config.mailMode = 'resend'; config.resend.apiKey = 're_test';
  try {
    mail.queue({ to: 'lea@example.com', subject: 'Votre facture', text: 'x', type: 'vp-facture', attachments: [{ name: 'Facture-MAGALAI-2026-0001.pdf', mime: 'application/pdf', data: Buffer.from('%PDF-1.4 test') }] });
    await mail.flush();
    const a = calls.at(-1).attachments; assert.equal(a.length, 1); assert.equal(a[0].filename, 'Facture-MAGALAI-2026-0001.pdf');
    assert.equal(Buffer.from(a[0].content, 'base64').toString(), '%PDF-1.4 test');
  } finally { mail.transport.fetch = orig; config.mailMode = old.mode; config.resend.apiKey = old.key; }
});
