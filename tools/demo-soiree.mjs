#!/usr/bin/env node
// Démonstration locale des 5 interfaces (boutique, administration, équipe, vente privée, MAGALAÏ Live) — jamais en production.
//   Double-clic sur  lancer-demo-soiree.command   (ou : npm run demo)
// Une soirée fictive « vivante » est recréée à chaque lancement : invitées, paniers, commandes à toutes les étapes,
// une commande en ligne TWINT en attente. Tout est écrit dans un dossier temporaire du Mac (base, e-mails) :
// la vraie base data/magalai.db et le projet ne sont jamais touchés. Mots de passe aléatoires, affichés sur la page des liens.
// Une page « Démo MAGALAÏ » (liens + comptes) s'ouvre dans Chrome ; fermer la fenêtre Terminal arrête la démonstration.
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

if (process.env.NODE_ENV === 'production') { console.error('Refusé : la démonstration n’est pas destinée à la production.'); process.exit(1); }
const PORT = Number(process.env.PORT) || 4321; const B = `http://127.0.0.1:${PORT}`;
const DIR = path.join(os.tmpdir(), 'magalai-demo-soiree'); mkdirSync(DIR, { recursive: true });
const HUB = path.join(DIR, 'demo-magalai.html');
const OUVRIR = process.argv.includes('--ouvrir');
const ouvrir = (f) => execFile('open', ['-a', 'Google Chrome', f], (e) => { if (e) execFile('open', [f], () => {}); });

// déjà lancée (autre fenêtre Terminal) : on rouvre simplement sa page des liens
if (await fetch(B + '/healthz').then((r) => r.ok, () => false)) {
  console.log(`La démonstration tourne déjà sur ${B}.`);
  if (existsSync(HUB)) { console.log(`Page des liens : ${HUB}`); if (OUVRIR) ouvrir(HUB); } else console.log('Fermez l’autre fenêtre Terminal de la démonstration, puis relancez.');
  process.exit(0);
}

// mots de passe de l'équipe (MDP_MAGALI, MDP_CLAIRE…) : fichier .env du projet, ignoré par git — lus avant la configuration du serveur
try { for (const l of readFileSync(new URL('../.env', import.meta.url), 'utf8').split(/\r?\n/)) { const m = /^\s*(MDP_[A-Z]+)\s*=\s*(.*?)\s*$/.exec(l); if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ''); } } catch { /* pas de .env : mots de passe aléatoires */ }
const PW = { admin: process.env.MDP_MAGALI || randomBytes(6).toString('hex') };
process.env.DB_FILE = path.join(DIR, `demo-${Date.now()}.db`); process.env.PAYMENT_MODE = 'twint-manuel'; process.env.ADMIN_PASSWORD = PW.admin;
const { config } = await import('../server/config.mjs'); config.outboxDir = path.join(DIR, 'outbox');
const { start } = await import('../server/server.mjs');
const { preparerSoiree, pageLiens, LIENS, mdpDe } = await import('./demo-jeu.mjs');
const srv = await start({ port: PORT, host: '127.0.0.1', quiet: true });

// ------------------------------------------------------------------ comptes, soirée fictive et page des liens (communs avec Render)
const { PW: comptes, SLUG } = await preparerSoiree({ B, motDePasse: (u) => mdpDe(u, randomBytes(6).toString('hex')) });
Object.assign(PW, comptes);
const heure = new Date().toLocaleString('fr-CH', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
writeFileSync(HUB, pageLiens({ B, titre: 'MAGALAÏ — démonstration locale', sousTitre: `Lancée ${heure} · soirée fictive « ${SLUG} » · données de test`, secret: (id) => PW[id],
  note: `Ces liens fonctionnent <b>tant que la fenêtre Terminal de la démonstration reste ouverte</b> sur ce Mac (la fermer arrête tout).
Chaque lancement recrée la même soirée fictive avec de <b>nouveaux mots de passe</b> : ceux ci-dessous valent pour ce lancement seulement.
Rien n’est écrit dans le projet ni dans la vraie base ; aucun e-mail ne part (ils sont simulés).` }));

console.log(`\nMAGALAÏ — démonstration locale prête sur ${B}   (fermer cette fenêtre ou Ctrl+C pour arrêter)\n`);
for (const [, nom, p, , id] of LIENS) console.log(`  ${nom.padEnd(36)} ${B}${p}${id ? `   [${id === 'admin' ? '' : id + ' / '}${PW[id]}]` : ''}`);
console.log(`\nPage des liens : ${HUB}`);
if (OUVRIR) ouvrir(HUB);
const arret = () => { srv.server.closeAllConnections?.(); srv.server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 1500).unref(); };
process.on('SIGINT', arret); process.on('SIGTERM', arret); process.on('SIGHUP', arret);
