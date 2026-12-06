#!/usr/bin/env node
// Démonstration locale des 5 interfaces (boutique, administration, équipe, vente privée, MAGALAÏ Live) — jamais en production.
//   Double-clic sur  lancer-demo-soiree.command   (ou : npm run demo)
// Une soirée fictive « vivante » est recréée à chaque lancement : invitées, paniers, commandes à toutes les étapes,
// une commande en ligne TWINT en attente. Tout est écrit dans un dossier temporaire du Mac (base, e-mails) :
// la vraie base data/magalai.db et le projet ne sont jamais touchés. Mots de passe aléatoires, affichés sur la page des liens.
// Une page « Démo MAGALAÏ » (liens + comptes) s'ouvre dans Chrome ; fermer la fenêtre Terminal arrête la démonstration.
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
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

const PW = { admin: randomBytes(6).toString('hex') };
process.env.DB_FILE = path.join(DIR, `demo-${Date.now()}.db`); process.env.PAYMENT_MODE = 'twint-manuel'; process.env.ADMIN_PASSWORD = PW.admin;
const { config } = await import('../server/config.mjs'); config.outboxDir = path.join(DIR, 'outbox');
const { start } = await import('../server/server.mjs');
const D = await import('../server/event/domain.mjs');
const A = await import('../server/event/auth.mjs');
const db = await import('../server/db.mjs');
const srv = await start({ port: PORT, host: '127.0.0.1', quiet: true });

// ------------------------------------------------------------------ comptes et soirée
const compte = (u, nom, roles) => { PW[u] = randomBytes(6).toString('hex'); A.createStaff({ username: u, displayName: nom, roles, password: PW[u] }); return db.getDb().prepare('SELECT * FROM staff_users WHERE username = ?').get(u); };
const adm = compte('magali', 'Magali', ['administration']); compte('ines', 'Inès', ['caisse']); compte('jean', 'Jean', ['preparation']);
const SLUG = 'lancement-2026';
const EVT = D.createEvent({ name: 'Vente privée MAGALAÏ', slug: SLUG, venue: 'Salle Faguillon, Cologny', startsAt: Date.now() - 45 * 60000, endsAt: Date.now() + 12 * 3600000, mode: 'rehearsal' }, adm);
D.openEvent(EVT, adm);

const ck = {}; let n = 0; const cle = () => `demo-soiree-cle-${String(++n).padStart(6, '0')}`;
async function J(p, { method = 'GET', body, cookie, staff = false, guest = false } = {}) {
  const r = await fetch(B + p, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...(staff ? { 'x-mg-staff': '1' } : {}), ...(guest ? { 'x-mg-guest': '1' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) console.log(`  (jeu d'essai) ${method} ${p} → ${r.status} ${j.code || ''}`); return { status: r.status, body: j, headers: r.headers };
}
for (const u of ['jean', 'ines']) ck[u] = (await J('/event/api/staff/login', { method: 'POST', body: { username: u, password: PW[u] } })).headers.get('set-cookie').split(';')[0];
const equipe = (u, p, body) => J('/event/api/staff/' + p, { method: 'POST', body, cookie: ck[u], staff: true });
async function invitee(prenom, nom, skus, valider) {
  const g = await J('/event/api/guest/identify', { method: 'POST', guest: true, body: { firstName: prenom, lastName: nom, email: `${prenom.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()}.${nom.toLowerCase()}@example.com`, slug: SLUG } });
  const c = g.headers.get('set-cookie').split(';')[0];
  for (const s of skus) await J(`/event/api/guest/cart/items/${s}`, { method: 'PUT', guest: true, cookie: c, body: { qty: 1 } });
  if (valider) await J('/event/api/reservations', { method: 'POST', guest: true, cookie: c, body: { idemKey: cle(), ...valider } });
  return { cookie: c, id: valider ? db.getDb().prepare('SELECT id FROM reservations WHERE event_id = ? AND first_name = ?').get(EVT, prenom)?.id : null };
}
const nina = await invitee('Nina', 'Rossi', [], null);   // identifiée, sans sélection
const dispo = (await J('/event/api/catalogue', { cookie: nina.cookie })).body.products.filter((p) => p.available >= 3).map((p) => p.sku);
const sku = (i) => dispo[i % dispo.length];
const lea = await invitee('Léa', 'Rochat', [sku(0), sku(1)], { phone: '079 210 33 44', notifyPref: 'email', sameNumber: true });   // payée et remise
await equipe('jean', 'claim', { id: lea.id }); await equipe('jean', 'ready', { id: lea.id, location: 'Zone A' });
const total = (await equipe('ines', 'reservation', { id: lea.id })).body.reservation?.totalCents;
await equipe('ines', 'cashin/start', { id: lea.id }); await equipe('ines', 'cashin/confirm', { id: lea.id, method: 'card', amountCents: total, idemKey: cle() });
await equipe('ines', 'invoice/send', { id: lea.id }); await equipe('ines', 'handover', { id: lea.id });
const maya = await invitee('Maya', 'Keller', [sku(2)], { phone: '079 444 55 66', notifyPref: 'whatsapp', sameNumber: true });   // prête, WhatsApp à envoyer
await equipe('jean', 'claim', { id: maya.id }); await equipe('jean', 'ready', { id: maya.id, location: 'Zone B' });
const jade = await invitee('Jade', 'Martin', [sku(3)], { phone: '078 555 66 77', notifyPref: 'email', sameNumber: true });   // en préparation
await equipe('jean', 'claim', { id: jade.id });
await invitee('Sofia', 'Bianchi', [sku(4), sku(5)], { phone: '076 123 45 67', notifyPref: 'whatsapp', sameNumber: true });   // à préparer
await invitee('Clara', 'Meier', [sku(6), sku(7)], null);   // sélection en cours, pas validée
const prod = (await (await fetch(B + '/api/catalogue')).json()).produits.find((x) => x.stock > 2);   // boutique en ligne : commande TWINT en attente
await fetch(B + '/api/commandes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client: { prenom: 'Lou', nom: 'Martin', email: 'lou.martin@example.com', tel: '079 123 45 67' }, adresse: { rue: 'Rue du Rhône 12', npa: '1204', ville: 'Genève' }, livraison: 'standard', paiement: 'twint', lignes: [{ slug: prod.slug, qty: 1 }] }) });

// ------------------------------------------------------------------ page des liens
const LIENS = [
  ['A', 'Boutique en ligne', '/', 'Ce que voient les clientes du site. La commande se règle par TWINT.', null],
  ['B', 'Administration de la boutique', '/admin', 'Pièces, stock, galerie, commandes — « Paiements TWINT à valider ».', ['mot de passe', PW.admin]],
  ['D', 'Vente privée — écran des invitées', `/event/${SLUG}`, 'Ce qu’ouvre le QR code. Pour jouer une 2ᵉ invitée : fenêtre de navigation privée (⌘⇧N).', null],
  ['C', 'Équipe — préparation', '/event/staff/preparation', 'Prendre en charge, « Commande prête », WhatsApp assisté. Sans e-mail ni téléphone des clientes.', ['jean', PW.jean]],
  ['C', 'Équipe — caisse', '/event/staff/caisse', 'Scanner un pass, encaisser, prolonger, remettre.', ['ines', PW.ines]],
  ['B', 'Administration de la soirée', '/event/admin', 'Stock, réservations, exports, comptes, QR code, remise à zéro de la répétition.', ['magali', PW.magali]],
  ['E', 'MAGALAÏ Live', '/event/live', 'Ta soirée en direct : invitées, paniers, commandes, alertes, chiffres.', ['magali', PW.magali]],
];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const heure = new Date().toLocaleString('fr-CH', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
writeFileSync(HUB, `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Démo MAGALAÏ — les 5 interfaces</title>
<style>body{margin:0;background:#FBF7F1;color:#2a1a1d;font:16px/1.5 Georgia,serif}header{background:#6E1423;color:#F1D682;padding:28px 20px;text-align:center}h1{margin:0;font-weight:400;letter-spacing:.04em}header p{margin:.4em 0 0;color:#f6ead0;font-size:14px}main{max-width:820px;margin:0 auto;padding:20px}.c{background:#fff;border:1px solid #ead9b8;border-left:4px solid #6E1423;padding:14px 16px;margin:12px 0}.c a{color:#6E1423;font-size:19px}.c small{display:block;color:#6b5a5d;margin:.2em 0}.t{display:inline-block;background:#6E1423;color:#F1D682;font:700 11px/1 sans-serif;padding:4px 7px;margin-right:8px;vertical-align:middle}.id{font:14px ui-monospace,Menlo,monospace;background:#f6efe2;padding:3px 8px;display:inline-block;margin-top:4px}.n{font-size:14px;background:#fff8e6;border:1px solid #F1D682;padding:12px 16px}</style></head><body>
<header><h1>MAGALAÏ — démonstration locale</h1><p>Lancée ${esc(heure)} · soirée fictive « ${esc(SLUG)} » · données de test</p></header><main>
<p class="n">Ces liens fonctionnent <b>tant que la fenêtre Terminal de la démonstration reste ouverte</b> sur ce Mac (la fermer arrête tout).
Chaque lancement recrée la même soirée fictive avec de <b>nouveaux mots de passe</b> : ceux ci-dessous valent pour ce lancement seulement.
Rien n’est écrit dans le projet ni dans la vraie base ; aucun e-mail ne part (ils sont simulés).</p>
${LIENS.map(([t, nom, p, aide, id]) => `<div class="c"><span class="t">${t}</span><a href="${B}${p}" target="_blank">${esc(nom)}</a><small>${esc(B + p)}</small><small>${esc(aide)}</small>${id ? `<span class="id">${id[0] === 'mot de passe' ? 'mot de passe : ' : 'identifiant : ' + esc(id[0]) + ' · mot de passe : '}${esc(id[1])}</span>` : ''}</div>`).join('\n')}
<p class="n">Dans la soirée fictive : Léa a payé et emporté ses boucles · Maya est prête (WhatsApp à envoyer) · Jade est en préparation · Sofia attend d’être préparée · Clara a un panier non validé · Nina vient d’arriver · Lou a commandé en ligne (TWINT à valider).</p>
</main></body></html>`);

console.log(`\nMAGALAÏ — démonstration locale prête sur ${B}   (fermer cette fenêtre ou Ctrl+C pour arrêter)\n`);
for (const [, nom, p, , id] of LIENS) console.log(`  ${nom.padEnd(36)} ${B}${p}${id ? `   [${id[0] === 'mot de passe' ? '' : id[0] + ' / '}${id[1]}]` : ''}`);
console.log(`\nPage des liens : ${HUB}`);
if (OUVRIR) ouvrir(HUB);
const arret = () => { srv.server.closeAllConnections?.(); srv.server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 1500).unref(); };
process.on('SIGINT', arret); process.on('SIGTERM', arret); process.on('SIGHUP', arret);
