// Diagnostic SMS / e-mail des dernières commandes (lecture seule, aucun secret affiché).
// Usage (terminal SSH, dans le dossier du site) : node tools/diag-sms.mjs
import { DatabaseSync } from 'node:sqlite';
import { config } from '../server/config.mjs';

const masque = (s) => { s = String(s || ''); return s.length > 6 ? s.slice(0, 6) + '…' : s ? '(renseigné)' : '(vide)'; };
console.log('— Réglages —');
console.log('SMS_MODE            :', config.sms.mode);
console.log('Twilio SID          :', masque(config.sms.twilio.accountSid));
console.log('Twilio Auth Token   :', config.sms.twilio.authToken ? 'renseigné' : '(vide)');
console.log('Expéditeur (FROM)   :', config.sms.twilio.from || '(vide)');
console.log('MAIL_MODE           :', config.mailMode);
console.log('PAYMENT_MODE        :', config.paymentMode);
const d = new DatabaseSync(config.dbFile, { readOnly: true });
console.log('\n— 5 derniers SMS (file d’attente) —');
for (const r of d.prepare("SELECT id, canal, destinataire, type, statut, tentatives, erreur, datetime(created_at/1000,'unixepoch','localtime') AS le FROM sms ORDER BY id DESC LIMIT 5").all()) {
  console.log(`#${r.id} ${r.le} ${r.canal} → ${String(r.destinataire).slice(0, 6)}… [${r.type}] statut=${r.statut} essais=${r.tentatives}${r.erreur ? ' ERREUR: ' + r.erreur : ''}`);
}
console.log('\n— 4 dernières commandes —');
for (const r of d.prepare('SELECT numero, statut, paiement, client, created_at FROM commandes ORDER BY id DESC LIMIT 4').all()) {
  let c = {}; try { c = JSON.parse(r.client); } catch { /* */ }
  console.log(`${r.numero} ${r.created_at} statut=${r.statut} paiement=${r.paiement} reçu par: ${c.canalRecu || '(e-mail par défaut)'} tel: ${c.tel ? String(c.tel).replace(/\d(?=\d{3})/g, '•') : '(aucun)'}`);
}
console.log('\n— 4 derniers e-mails de reçu client —');
for (const r of d.prepare("SELECT id, destinataire, statut, erreur FROM emails WHERE type = 'commande-cliente' ORDER BY id DESC LIMIT 4").all()) console.log(`#${r.id} → ${r.destinataire} statut=${r.statut}${r.erreur ? ' ERREUR: ' + r.erreur : ''}`);
d.close();
