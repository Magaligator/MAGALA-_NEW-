// Reçu de commande au choix (SMS ou e-mail) et abonnées aux promotions/newsletter (16/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { freshDb, client, adresse } from './helpers.mjs';
import { config } from '../server/config.mjs';
import { processOrder } from '../server/api.mjs';
import * as sms from '../server/sms.mjs';

config.outboxDir = path.join(mkdtempSync(path.join(os.tmpdir(), 'magalai-canal-')), 'outbox');
config.publicUrl = 'https://www.magalai.ch';
const db = freshDb();
db.adjustStock('nala', 50, 'test', 'canal-recu');
const cmd = (c = {}, extra = {}) => ({ client: { ...client, ...c }, adresse, livraison: 'standard', paiement: 'demo', lignes: [{ slug: 'nala', qty: 1 }], ...extra });
const nbSms = () => db.getDb().prepare("SELECT COUNT(*) AS n FROM sms WHERE type = 'commande-recu'").get().n;
const nbMail = (type) => db.getDb().prepare('SELECT COUNT(*) AS n FROM emails WHERE type = ?').get(type).n;

test('par défaut le reçu part par e-mail, sans SMS ni abonnement', () => {
  const avant = nbMail('commande-cliente');
  const { commande } = db.createOrder(cmd());
  assert.equal(commande.client.canalRecu, 'email'); assert.equal(commande.client.promo, false);
  processOrder(cmd());
  assert.equal(nbMail('commande-cliente'), avant + 1); assert.equal(nbSms(), 0); assert.equal(db.listAbonnes().length, 0);
});

test('reçu par SMS : numéro obligatoire', () => {
  assert.throws(() => db.createOrder(cmd({ canalRecu: 'sms', tel: '' })), (e) => !!e.fields?.['client.tel']);
});

test('reçu par SMS : SMS mis en file avec numéro, total et lien de suivi (simulation : l’e-mail part aussi)', () => {
  const avant = nbMail('commande-cliente');
  const r = processOrder(cmd({ canalRecu: 'sms', tel: '079 123 45 67' }));
  const m = db.getDb().prepare("SELECT * FROM sms WHERE type = 'commande-recu'").get();
  assert.equal(m.destinataire, '+41791234567');
  assert.match(m.texte, new RegExp(r.commande.numero)); assert.match(m.texte, /98\.00 CHF/); assert.match(m.texte, /https:\/\/www\.magalai\.ch\/merci\?n=/);
  assert.ok(!/[^\x00-\x7f]/.test(m.texte), 'texte compatible GSM');
  assert.equal(nbMail('commande-cliente'), avant + 1);
});

test('mode twilio : le reçu SMS remplace l’e-mail cliente', () => {
  const ancien = config.sms.mode; config.sms.mode = 'twilio';
  try {
    const avant = nbMail('commande-cliente'); const s = nbSms();
    processOrder(cmd({ canalRecu: 'sms', tel: '+41 79 123 45 68' }));
    assert.equal(nbSms(), s + 1); assert.equal(nbMail('commande-cliente'), avant);
  } finally { config.sms.mode = ancien; }
});

test('case promotions : abonnement sur le canal choisi, sans doublon', () => {
  processOrder(cmd({ promo: true, email: 'Lea@Example.com' }));
  processOrder(cmd({ promo: true, email: 'lea@example.com' }));
  processOrder(cmd({ promo: true, canalRecu: 'sms', tel: '079 555 66 77' }));
  const a = db.listAbonnes();
  assert.deepEqual(a.map((x) => [x.canal, x.adresse]).sort(), [['email', 'lea@example.com'], ['sms', '+41795556677']].sort());
});

test('inscription newsletter du pied de page : une abonnée e-mail, réinscription possible', () => {
  db.addAbonne({ canal: 'email', adresse: 'news@example.com', source: 'newsletter' });
  db.getDb().prepare("UPDATE abonnes SET desinscrit_at = 1 WHERE adresse = 'news@example.com'").run();
  db.addAbonne({ canal: 'email', adresse: 'NEWS@example.com', source: 'newsletter' });
  const n = db.listAbonnes().filter((x) => x.adresse === 'news@example.com');
  assert.equal(n.length, 1); assert.equal(n[0].desinscrit_at, null);
});

test('texte SMS : paiement TWINT rappelé tant que la commande n’est pas payée', () => {
  const t = sms.texteRecuCommande({ numero: 'MG-2026-0001', total: 98, statut: 'en_attente_paiement', token: 'abc', client: { prenom: 'Léa' } });
  assert.match(t, /TWINT/); assert.match(t, /MG-2026-0001/);
});
