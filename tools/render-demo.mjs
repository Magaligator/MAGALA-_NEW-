#!/usr/bin/env node
// Démonstration EN LIGNE des 5 interfaces, sur Render (offre gratuite) : lancée par render.yaml (`npm run render`).
// - Réglages de production (mots de passe obligatoires, TWINT manuel, cookies sécurisés), mais tout est FICTIF :
//   base et e-mails dans un dossier temporaire, recréés à chaque démarrage (Render remet tout à zéro après une veille).
// - Un mot de passe par personne, saisi par Magali dans Render (MDP_MAGALI, MDP_CLAIRE, MDP_NOLANN, MDP_DIEGO ; jamais dans le code) ;
//   /admin prend celui de Magali. DEMO_PASSWORD (facultatif) sert de repli pour un compte sans MDP_*.
// - Jamais indexé (noindex partout), bandeau « Site de démonstration » sur chaque page, page des liens sur /demo.
// Ne sert PAS pour la vraie soirée : celle-ci tourne sur Infomaniak (DEPLOIEMENT.md).
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

const PW = process.env.DEMO_PASSWORD || '';
const EQUIPE = ['magali', 'claire', 'nolann', 'diego'];
const sansMdp = EQUIPE.filter((u) => (process.env[`MDP_${u.toUpperCase()}`] || '').length < 6);
if (sansMdp.length && (PW.length < 10 || PW === 'magalai-demo')) {
  console.error(`Mots de passe manquants dans Render (Environment) : ${sansMdp.map((u) => `MDP_${u.toUpperCase()}`).join(', ')} (6 caractères minimum), ou DEMO_PASSWORD (10 caractères minimum) comme repli.`);
  process.exit(1);
}
const MDP = Object.fromEntries(EQUIPE.map((u) => [u, process.env[`MDP_${u.toUpperCase()}`] || '']));   // lus AVANT la configuration (qui chargerait un .env local)
const ADMIN_PW = MDP.magali || PW;
const PORT = process.env.PORT !== undefined && process.env.PORT !== '' ? Number(process.env.PORT) : 10000;   // Render fournit PORT
const URL_PUBLIQUE = (process.env.RENDER_EXTERNAL_URL || process.env.DEMO_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const DIR = path.join(os.tmpdir(), `magalai-render-${Date.now()}`); mkdirSync(DIR, { recursive: true });

Object.assign(process.env, {
  NODE_ENV: process.env.NODE_ENV || 'production',
  SITE_DEMO: '1', TRUST_PROXY: '1', PAYMENT_MODE: 'twint-manuel', MAIL_MODE: 'outbox',
  ADMIN_PASSWORD: ADMIN_PW, DB_FILE: path.join(DIR, 'demo.db'), DEMO_HUB_FILE: path.join(DIR, 'demo.html'),
  PUBLIC_URL: URL_PUBLIQUE, EVENT_PUBLIC_URL: `${URL_PUBLIQUE}/event/lancement-2026`,
  SESSION_SECRET: process.env.SESSION_SECRET || randomBytes(32).toString('hex'),
});
const { config } = await import('../server/config.mjs'); config.outboxDir = path.join(DIR, 'outbox');
const { start } = await import('../server/server.mjs');
const { preparerSoiree, pageLiens, LIENS } = await import('./demo-jeu.mjs');

const srv = await start({ port: PORT, host: '0.0.0.0', quiet: true });
const { SLUG } = await preparerSoiree({ B: `http://127.0.0.1:${srv.port}`, motDePasse: (u) => MDP[u] || PW });
const heure = new Date().toLocaleString('fr-CH', { timeZone: 'Europe/Zurich', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
writeFileSync(process.env.DEMO_HUB_FILE, pageLiens({
  B: URL_PUBLIQUE, titre: 'MAGALAÏ — démonstration en ligne', sousTitre: `Démarrée ${heure} · soirée fictive « ${SLUG} » · données de test`, secret: () => null,
  note: `Ce site est une <b>démonstration</b> : il n’apparaît pas dans Google et rien n’y est réel (aucun paiement, aucun e-mail envoyé).
Après 15 minutes sans visite, il se met en veille : la première ouverture prend alors environ une minute, et la soirée fictive repart de zéro.
Chaque personne se connecte avec son identifiant et son propre mot de passe (choisis dans Render) ; /admin : le mot de passe de Magali.`,
}));
console.log(`MAGALAÏ — démonstration en ligne prête : ${URL_PUBLIQUE}/demo   (port ${srv.port})`);
for (const [, nom, p, , id] of LIENS) console.log(`  ${nom.padEnd(36)} ${URL_PUBLIQUE}${p}${id && id !== 'admin' ? `   [identifiant : ${id}]` : ''}`);
const arret = () => { srv.server.closeAllConnections?.(); srv.server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 1500).unref(); };
process.on('SIGINT', arret); process.on('SIGTERM', arret);
