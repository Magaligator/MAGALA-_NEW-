#!/usr/bin/env node
// Jeu d'essai pour la RÉPÉTITION GÉNÉRALE — jamais en production.
// Crée (si absents) trois comptes de test et un événement en mode « répétition » ouvert, avec une allocation copiée du stock :
// le stock réel de la boutique n'est PAS modifié, et l'administration peut effacer toutes les données de test d'un clic.
//   node tools/event-demo.mjs
// Variante « stock lié » (bac à sable) : un événement RÉEL, déjà commencé, en stock LIÉ à la boutique — pour voir le site et la soirée se mettre à jour l'un l'autre.
//   DB_FILE=data/demo-stock-lie.db node tools/event-demo.mjs --lie     (ou : npm run event:demo-lie)
// Elle MODIFIE le stock de la base utilisée : elle refuse de tourner sans DB_FILE explicite, pour ne jamais toucher à la vraie base.
import { randomBytes } from 'node:crypto';
import { openDb, seedIfEmpty, getDb } from '../server/db.mjs';
import { createStaff } from '../server/event/auth.mjs';
import { createEvent, openEvent, currentEvent } from '../server/event/domain.mjs';

if (process.env.NODE_ENV === 'production') { console.error('Refusé : ce jeu d’essai n’est pas destiné à la production.'); process.exit(1); }
const LIE = process.argv.includes('--lie');
if (LIE && !process.env.DB_FILE) { console.error('Refusé : l’essai « stock lié » MODIFIE le stock de la base utilisée.\n  Utilisez une base de TEST :  DB_FILE=data/demo-stock-lie.db node tools/event-demo.mjs --lie   (ou : npm run event:demo-lie)'); process.exit(1); }
openDb(); seedIfEmpty();
const CLI = { id: null, display_name: 'jeu d’essai' }; const d = getDb();
const pw = () => randomBytes(9).toString('base64url');
const comptes = [['demo-admin', 'Admin test', ['administration']], ['demo-caisse', 'Caisse test', ['caisse']], ['demo-prepa', 'Préparation test', ['preparation']]];
for (const [u, n, r] of comptes) {
  if (d.prepare('SELECT 1 FROM staff_users WHERE username = ?').get(u)) { console.log(`${u} existe déjà (mot de passe inchangé).`); continue; }
  const p = pw(); createStaff({ username: u, displayName: n, roles: r, password: p }, CLI); console.log(`${u.padEnd(12)} mot de passe : ${p}`);
}
if (d.prepare("SELECT 1 FROM events WHERE status = 'open'").get()) console.log(`Un événement est déjà ouvert : ${currentEvent(d).name}.`);
else if (LIE) {
  // Événement réel (stock lié), commencé il y a 10 minutes et valable 30 jours : les invitées peuvent réserver tout de suite, même si on revient le lendemain. Ce n'est PAS l'événement du 11 décembre (qui reste en brouillon).
  const now = Date.now(); const id = createEvent({ name: 'Démo — stock lié (essai)', slug: `demo-lie-${now}`, venue: 'Salle Faguillon, Cologny', startsAt: now - 10 * 60_000, endsAt: now + 30 * 86_400_000, mode: 'live', stockMode: 'shared' }, CLI);
  openEvent(id, CLI); console.log(`Événement d'essai OUVERT, stock LIÉ (id ${id}). Réservez depuis /event, payez à la caisse, commandez sur la boutique : tout modifie le stock de CETTE base de test, que /maquettes affiche en direct.`);
} else {
  // La répétition affiche la VRAIE date de l'événement (vendredi 11 décembre 2026, dès 20 h) ; en mode répétition elle est ouverte quelle que soit la date du jour.
  const now = Date.now(); const id = createEvent({ name: 'Répétition générale', slug: `repetition-${now}`, venue: 'Salle Faguillon, Cologny', startsAt: Date.parse('2026-12-11T20:00:00+01:00'), endsAt: Date.parse('2026-12-12T01:00:00+01:00'), mode: 'rehearsal' }, CLI);
  openEvent(id, CLI); console.log(`Répétition ouverte (id ${id}) : boutique /event · préparation /event/staff/preparation · caisse /event/staff/caisse · admin /event/admin`);
}
