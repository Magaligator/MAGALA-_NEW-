// Efface les commandes de la boutique (commandes de test) et remet les pièces en stock.
// Usage (terminal SSH, dans le dossier du site) :
//   node tools/purge-commandes-test.mjs          → aperçu seulement, rien n'est modifié
//   node tools/purge-commandes-test.mjs --oui    → sauvegarde de la base, puis suppression (refuse s'il existe des commandes payées, sauf --meme-les-payees)
// Supprime : les commandes et leurs lignes, les SMS / e-mails liés (même numéro de commande), les abonnements créés par ces commandes.
// Remet en stock les pièces des commandes non annulées (les annulées l'ont déjà été). La numérotation repart de MG-<année>-0001.
// Ne touche PAS aux données de la vente privée (réservations de la soirée) : ce sont les boutons de /event/admin.
import { existsSync } from 'node:fs';
import { sauvegarderBase } from '../server/sauvegarde.mjs';
import { openDb, getDb, adjustStock } from '../server/db.mjs';
import { config } from '../server/config.mjs';

const oui = process.argv.includes('--oui');
const memePayees = process.argv.includes('--meme-les-payees');
openDb();
const d = getDb();
const cmds = d.prepare('SELECT id, numero, statut, paiement, total, created_at FROM commandes ORDER BY id').all();
if (!cmds.length) { console.log('Aucune commande dans la boutique : rien à effacer.'); process.exit(0); }

// Garde-fou : une vraie cliente a peut-être déjà payé. Sans --meme-les-payees, l'outil refuse d'effacer.
const payees = cmds.filter((c) => ['payee', 'preparation', 'expediee', 'livree'].includes(c.statut));
if (oui && payees.length && !memePayees) {
  console.error(`\nSTOP : ${payees.length} commande(s) payée(s) (${payees.map((c) => c.numero).join(', ')}). Ce sont peut-être de vraies commandes : rien n'est effacé.\nSi ce sont bien des tests : node tools/purge-commandes-test.mjs --oui --meme-les-payees`);
  process.exit(1);
}

const aRemettre = new Map();   // slug → quantité à remettre en stock
for (const c of cmds) {
  const lignes = d.prepare('SELECT slug, nom, qty FROM commande_lignes WHERE commande_id = ?').all(c.id);
  console.log(`${c.numero}  ${c.created_at}  statut=${c.statut}  paiement=${c.paiement}  total=${c.total} CHF  (${lignes.map((l) => `${l.qty}× ${l.nom}`).join(', ')})`);
  if (c.statut !== 'annulee') for (const l of lignes) aRemettre.set(l.slug, (aRemettre.get(l.slug) || 0) + l.qty);
}
console.log(`\n${cmds.length} commande(s). Stock à remettre : ${aRemettre.size ? [...aRemettre].map(([s, q]) => `${s} +${q}`).join(', ') : 'aucun (toutes annulées)'}`);
if (!oui) { console.log('\nAperçu seulement. Pour effacer vraiment : node tools/purge-commandes-test.mjs --oui'); process.exit(0); }

if (config.dbFile !== ':memory:' && existsSync(config.dbFile)) {
  const copie = sauvegarderBase(d, { etiquette: 'avant-purge-commandes' });   // copie dans data/sauvegardes/ (jamais effacée par le rangement automatique)
  console.log('Sauvegarde de la base :', copie);
}

d.exec('BEGIN IMMEDIATE');
try {
  for (const [slug, q] of aRemettre) {
    if (d.prepare('SELECT 1 FROM produits WHERE slug = ?').get(slug)) adjustStock(slug, q, 'suppression des commandes de test', null);
  }
  const numeros = cmds.map((c) => c.numero);
  const marques = numeros.map(() => '?').join(',');
  const sms = d.prepare(`DELETE FROM sms WHERE ref IN (${marques})`).run(...numeros).changes;
  const mails = d.prepare(`DELETE FROM emails WHERE ref IN (${marques})`).run(...numeros).changes;
  let abonnes = 0;
  try { abonnes = d.prepare(`DELETE FROM abonnes WHERE ref IN (${marques})`).run(...numeros).changes; } catch { /* table absente */ }
  d.exec('DELETE FROM commande_lignes');
  d.exec('DELETE FROM commandes');
  d.exec("DELETE FROM sqlite_sequence WHERE name = 'commandes'");
  d.exec('COMMIT');
  console.log(`Fait : ${cmds.length} commande(s), ${sms} SMS, ${mails} e-mail(s), ${abonnes} abonnement(s) effacés. Stock remis.`);
} catch (e) { try { d.exec('ROLLBACK'); } catch { /* */ } console.error('Échec, rien n\'a été modifié :', e.message); process.exit(1); }
