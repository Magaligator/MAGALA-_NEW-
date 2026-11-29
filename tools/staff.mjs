#!/usr/bin/env node
// Comptes du personnel de la vente privée (préparation · caisse · administration)
//   node tools/staff.mjs create <identifiant> "<Nom affiché>" <rôles> [mot-de-passe]    rôles : preparation,caisse,administration (séparés par des virgules)
//   node tools/staff.mjs list
//   node tools/staff.mjs password <identifiant> [mot-de-passe]
//   node tools/staff.mjs disable <identifiant>   |   enable <identifiant>
// Sans mot de passe fourni, un mot de passe aléatoire est généré et affiché UNE seule fois.
import { randomBytes } from 'node:crypto';
import { openDb, getDb } from '../server/db.mjs';
import { createStaff, updateStaff, listStaff } from '../server/event/auth.mjs';

const [cmd, ...a] = process.argv.slice(2);
const gen = () => randomBytes(10).toString('base64url').slice(0, 14);
const CLI = { id: null, display_name: 'outil en ligne de commande' };
openDb();
try {
  if (cmd === 'create') {
    const [username, displayName, roles, pw] = a; if (!username || !roles) throw new Error('Usage : create <identifiant> "<Nom affiché>" <rôles> [mot-de-passe]');
    const password = pw || gen(); createStaff({ username, displayName: displayName || username, roles: roles.split(','), password }, CLI);
    console.log(`Compte créé : ${username}  (${roles})${pw ? '' : `\nMot de passe (à noter maintenant, il ne sera plus affiché) : ${password}`}`);
  } else if (cmd === 'list') {
    for (const u of listStaff()) console.log(`${String(u.id).padStart(3)}  ${u.username.padEnd(18)} ${u.displayName.padEnd(20)} ${u.roles.join(',').padEnd(34)} ${u.active ? 'actif' : 'DÉSACTIVÉ'}`);
  } else if (cmd === 'password' || cmd === 'disable' || cmd === 'enable') {
    const u = getDb().prepare('SELECT * FROM staff_users WHERE username = ?').get((a[0] || '').toLowerCase()); if (!u) throw new Error('Compte introuvable');
    if (cmd === 'password') { const password = a[1] || gen(); updateStaff(u.id, { password }, CLI); console.log(`Mot de passe changé pour ${u.username}.${a[1] ? '' : `\nNouveau mot de passe (noter maintenant) : ${password}`}\nLes sessions ouvertes de ce compte sont fermées.`); }
    else { updateStaff(u.id, { active: cmd === 'enable' }, CLI); console.log(`${u.username} : ${cmd === 'enable' ? 'activé' : 'désactivé (sessions fermées)'}.`); }
  } else console.log('Commandes : create · list · password · disable · enable (voir l’en-tête de ce fichier).');
} catch (e) { console.error('Erreur :', e.message); process.exitCode = 1; }
