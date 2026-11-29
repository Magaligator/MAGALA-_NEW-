import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { freshDb } from './helpers.mjs';
import { config } from '../server/config.mjs';
import * as mail from '../server/mail.mjs';
const db = freshDb();
config.outboxDir = mkdtempSync(path.join(os.tmpdir(), 'magalai-outbox-'));

test('« plus en stock » est adressé à info@magalai.ch', () => {
  const m = mail.templates.stockEpuise(db.getProduct('alma'), { enAttente: 2 });
  assert.equal(m.to, 'info@magalai.ch'); assert.match(m.subject, /Plus en stock : Alma/); assert.match(m.text, /2 cliente/);
});

test('boîte non activée : les e-mails sont rangés en fichiers .eml dans outbox/', async () => {
  mail.queue(mail.templates.stockEpuise(db.getProduct('alma')));
  const r = await mail.flush();
  assert.equal(r.fichiers, 1);
  const f = readdirSync(config.outboxDir).find((x) => x.endsWith('.eml')); assert.ok(f);
  const eml = readFileSync(path.join(config.outboxDir, f), 'utf8');
  assert.match(eml, /^To: info@magalai.ch/m); assert.match(eml, /Content-Type: multipart\/alternative/);
  assert.equal(db.listEmails()[0].statut, 'fichier');
});

test('client SMTP : dialogue complet (AUTH, MAIL FROM, RCPT TO, DATA) contre un faux serveur', async () => {
  const seen = []; let data = '';
  const srv = net.createServer((s) => {
    let inData = false; let buf = '';
    s.write('220 test ESMTP\r\n');
    s.on('data', (d) => {
      buf += d.toString();
      for (;;) {
        if (inData) { const i = buf.indexOf('\r\n.\r\n'); if (i < 0) return; data = buf.slice(0, i); buf = buf.slice(i + 5); inData = false; s.write('250 OK queued\r\n'); continue; }
        const i = buf.indexOf('\r\n'); if (i < 0) return; const line = buf.slice(0, i); buf = buf.slice(i + 2); seen.push(line);
        if (/^EHLO/.test(line)) s.write('250-test\r\n250 AUTH LOGIN\r\n');
        else if (/^AUTH LOGIN/.test(line)) s.write('334 VXNlcm5hbWU6\r\n');
        else if (seen.at(-2) === 'AUTH LOGIN') s.write('334 UGFzc3dvcmQ6\r\n');
        else if (/^MAIL FROM|^RCPT TO/.test(line)) s.write('250 OK\r\n');
        else if (line === 'DATA') { inData = true; s.write('354 go\r\n'); }
        else if (line === 'QUIT') { s.write('221 bye\r\n'); s.end(); }
        else s.write('235 authenticated\r\n');
      }
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  await mail.smtpSend({ host: '127.0.0.1', port: srv.address().port, secure: false, user: 'info@magalai.ch', pass: 'secret', from: 'MAGALAÏ <info@magalai.ch>' },
    { to: 'cliente@example.com', subject: 'Votre commande MAGALAÏ', text: 'Merci', html: '<p>Merci</p>' });
  srv.close();
  assert.ok(seen.some((l) => l === 'MAIL FROM:<info@magalai.ch>')); assert.ok(seen.some((l) => l === 'RCPT TO:<cliente@example.com>'));
  assert.match(data, /^Subject: Votre commande MAGALAÏ|^Subject: =\?UTF-8\?B\?/m);
  assert.match(Buffer.from(data.split('base64')[1].split('--')[0].replace(/\s/g, ''), 'base64').toString(), /Merci/);
});

test('un échec SMTP marque le message en erreur (nouvel essai possible)', async () => {
  config.mailMode = 'smtp'; config.smtp = { host: '127.0.0.1', port: 1, secure: false, user: '', pass: '' };
  mail.queue(mail.templates.contact({ nom: 'A', email: 'a@b.ch', sujet: 's', message: 'm' }));
  const r = await mail.flush(); assert.equal(r.erreurs, 1);
  assert.equal(db.listEmails()[0].statut, 'erreur'); config.mailMode = 'outbox';
});
