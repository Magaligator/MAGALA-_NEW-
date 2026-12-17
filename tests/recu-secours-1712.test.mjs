// Reçu e-mail de marque (logo, récapitulatif) et e-mail de secours si le SMS échoue (17/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { freshDb, client, adresse } from './helpers.mjs';
import { config } from '../server/config.mjs';
import { processOrder } from '../server/api.mjs';
import * as sms from '../server/sms.mjs';
import * as mail from '../server/mail.mjs';

config.outboxDir = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-secours-')), 'outbox');
config.publicUrl = 'https://www.magalai.ch';
const db = freshDb();
db.adjustStock('nala', 50, 'test', 'secours');
const cmd = (c = {}) => ({ client: { ...client, ...c }, adresse, livraison: 'standard', paiement: 'demo', lignes: [{ slug: 'nala', qty: 2 }] });
const nbMail = () => db.getDb().prepare("SELECT COUNT(*) AS n FROM emails WHERE type = 'commande-cliente'").get().n;
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

test('reçu e-mail : logo, numéro, lignes, total, livraison et lien de suivi', () => {
  const { commande } = db.createOrder(cmd());
  const m = mail.templates.commandeCliente(commande);
  assert.match(m.html, /assets\/img\/email\/logo-entete\.png/);
  assert.match(m.html, new RegExp(commande.numero));
  assert.match(m.html, /Votre sélection/); assert.match(m.html, /Total/);
  assert.match(m.html, new RegExp(`merci\\?n=${commande.numero}&amp;t=|merci\\?n=${commande.numero}&t=`));
  assert.match(m.text, new RegExp(commande.numero)); assert.match(m.text, /TOTAL/);
});

test('mode twilio : si le SMS échoue, le reçu part par e-mail (secours)', async () => {
  const modeAvant = config.sms.mode; const f = sms.transport.fetch;
  config.sms.mode = 'twilio'; config.sms.twilio = { accountSid: 'ACtest', authToken: 'x', from: 'MAGALAI' };
  sms.transport.fetch = async () => ({ ok: false, status: 400, json: async () => ({ code: 21612, message: 'refusé' }) });
  const err = console.error; console.error = () => {};
  try {
    const avant = nbMail();
    processOrder(cmd({ canalRecu: 'sms', tel: '079 123 45 67' }));
    await attendre(200);
    assert.equal(nbMail(), avant + 1, 'e-mail de secours envoyé');
    const m = db.getDb().prepare("SELECT statut, erreur FROM sms WHERE type = 'commande-recu' ORDER BY id DESC").get();
    assert.equal(m.statut, 'erreur'); assert.match(m.erreur, /21612/);
  } finally { console.error = err; sms.transport.fetch = f; config.sms.mode = modeAvant; }
});
