#!/usr/bin/env node
// Après l'événement : minimisation des données personnelles (prénoms, jetons).
//   node tools/event-purge.mjs --tokens                 supprime les jetons des pass de l'événement clôturé (les pass ne sont plus lisibles)
//   node tools/event-purge.mjs --anonymize <jours>      efface les coordonnées des invitées (prénom → « Anonyme », nom, e-mail, téléphone, WhatsApp, notes, e-mails de la soirée) des événements clôturés depuis plus de <jours> jours (0 = tout de suite)
// Exportez d'abord les CSV nécessaires (administration → Paiements & exports). Les actions sont irréversibles et journalisées.
import { openDb, getDb } from '../server/db.mjs';
import { purgeTokens, anonymizeOlderThan } from '../server/event/domain.mjs';

const args = process.argv.slice(2); openDb();
const CLI = { id: null, display_name: 'outil en ligne de commande' };
try {
  if (args.includes('--tokens')) {
    const closed = getDb().prepare("SELECT id, name FROM events WHERE status = 'closed' ORDER BY id").all(); if (!closed.length) throw new Error('Aucun événement clôturé.');
    for (const ev of closed) console.log(`${ev.name} : ${purgeTokens(ev.id, CLI)} jeton(s) supprimé(s).`);
  } else if (args.includes('--anonymize')) {
    const days = Number(args[args.indexOf('--anonymize') + 1]); if (!Number.isFinite(days) || days < 0) throw new Error('Indiquez un nombre de jours (0 = immédiatement).');
    console.log(`${anonymizeOlderThan(days, CLI)} commande(s) anonymisée(s).`);
  } else console.log('Options : --tokens · --anonymize <jours>');
} catch (e) { console.error('Erreur :', e.message); process.exitCode = 1; }
