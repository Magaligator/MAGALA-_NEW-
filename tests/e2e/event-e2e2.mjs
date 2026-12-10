// MAGALAÏ — vente privée : scénario de bout en bout dans un VRAI Chrome (format téléphone). Hors `npm test` : nécessite puppeteer-core (voir LISEZMOI.txt).
// Le script démarre son propre serveur sur une base temporaire (le stock réel n'est jamais touché) et écrit des captures dans ./captures.
// Scénarios complémentaires dans Chrome : conflit sur la dernière paire, rappel 35 min / expiration, hors ligne, repli sans flux temps réel, administration.
import puppeteer from 'puppeteer-core';
import { mkdtempSync, mkdirSync } from 'node:fs';
import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.argv[2] || path.resolve(HERE, '../..'); const OUT = process.argv[3] || path.join(HERE, 'captures'); mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(path.join(os.tmpdir(), 'magalai-e2e2-')); process.env.DB_FILE = path.join(tmp, 'e2e.db');
const { start } = await import(ROOT + '/server/server.mjs'); const { config } = await import(ROOT + '/server/config.mjs'); config.outboxDir = path.join(tmp, 'outbox');
const A = await import(ROOT + '/server/event/auth.mjs'); const D = await import(ROOT + '/server/event/domain.mjs'); const db = await import(ROOT + '/server/db.mjs');
const srv = await start({ port: 0, quiet: true }); const B = `http://localhost:${srv.port}`; const PW = 'mot-de-passe-1';
for (const [u, n, r] of [['adm', 'Magali', 'administration'], ['cai', 'Inès', 'caisse'], ['pre', 'Jean', 'preparation']]) A.createStaff({ username: u, displayName: n, roles: [r], password: PW });
const adm = db.getDb().prepare("SELECT * FROM staff_users WHERE username = 'adm'").get();
const evId = D.createEvent({ name: 'Répétition générale', slug: 'rep-e2e2', venue: 'Salle Faguillon, Cologny', startsAt: Date.now() - 600000, endsAt: Date.now() + 6 * 3600000, mode: 'rehearsal' }, adm); D.openEvent(evId, adm);
const un = db.listProducts().find((p) => p.stock === 1); const multi = db.listProducts().find((p) => p.stock >= 3);
const EXE = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'; const mobile = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const logs = []; const results = []; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (name, cond, extra = '') => { results.push([cond ? 'OK ' : 'KO ', name, extra]); if (!cond) console.log('  ✖', name, extra); };
const track = (page, label) => { page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${label}] ${m.type()}: ${m.text()}`); }); page.on('pageerror', (e) => logs.push(`[${label}] pageerror: ${e.message}`)); };
const shot = (page, name, full = false) => page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: full });
const br = await puppeteer.launch({ executablePath: EXE, headless: 'new', args: ['--no-sandbox', '--hide-scrollbars'] });
const guest = async (label) => { const ctx = await br.createBrowserContext(); const p = await ctx.newPage(); track(p, label); await p.setViewport(mobile); await p.goto(B + '/event', { waitUntil: 'networkidle2' }); await p.waitForSelector('.ev-carte'); return p; };
const addByName = async (p, nom) => { await p.click('#q-effacer').catch(() => {}); await p.$eval('#q', (e) => { e.value = ''; }); await p.type('#q', nom); await sleep(250); await p.click('.ev-carte [data-add]'); await sleep(200); };
const toForm = async (p) => { await p.goto(B + '/event/selection', { waitUntil: 'networkidle2' }); await p.waitForSelector('#reserver'); await p.click('#reserver'); await p.waitForSelector('#form'); };
const fillForm = async (p, prenom) => { await p.type('#prenom', prenom); await p.click('input[name="timing"][value="now"]'); await p.click('input[name="method"][value="card"]'); };

// ---------------------------------------------------------------- 0. disponibilité en direct (interrogation légère toutes les 15 s, sans recharger la page)
const un2 = db.listProducts().filter((p) => p.stock === 1)[1];
if (un2) {
  const g = await guest('invitee-D'); await g.type('#q', un2.nom); await sleep(250);
  ok('disponibilité en direct : avant, la création est disponible', (await g.$('.ev-carte [data-add]')) !== null);
  const reqs = []; g.on('request', (r) => { if (r.url().includes('/event/api/')) reqs.push(r.url().replace(/^.*\/event\/api\//, '')); });
  const rr = await fetch(B + '/event/api/reservations', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ firstName: 'Zélie', timing: 'later', method: 'card', items: [{ sku: un2.ref, qty: 1 }], idemKey: 'e2e2-live-avail-0000001' }) });
  ok('disponibilité en direct : la dernière paire est réservée par une autre invitée', rr.status === 201);
  await g.waitForSelector('.ev-carte.epuise', { timeout: 22000 }); await sleep(300); await shot(g, '39-disponibilite-en-direct');
  const txt = await g.$eval('.ev-carte', (e) => e.innerText);
  ok('disponibilité en direct : la carte passe à « Cette création n’est plus disponible » sans recharger la page', txt.includes('Cette création n’est plus disponible') && !(await g.$('.ev-carte [data-add]')));
  ok('réseau économe : la mise à jour passe par /availability (le catalogue complet n’est pas retéléchargé)', reqs.includes('availability') && !reqs.includes('catalogue'), reqs.join(','));
  await g.close();
}

// ---------------------------------------------------------------- 1. dernière paire : deux invitées, la seconde est prévenue, sa sélection est conservée
const a = await guest('invitee-A'); const b = await guest('invitee-B');
await addByName(a, un.nom); await addByName(b, un.nom); await addByName(b, multi.nom);
await toForm(a); await fillForm(a, 'Alice'); await toForm(b); await fillForm(b, 'Bianca');
await Promise.all([a.waitForNavigation({ waitUntil: 'networkidle2' }), a.click('#confirmer')]); await a.waitForSelector('.ev-pass');
ok('dernière paire : Alice obtient son pass', (await a.$eval('#pass-titre', (e) => e.textContent)).includes('Alice'));
await b.click('#confirmer'); await b.waitForSelector('.ev-alerte', { timeout: 8000 }); await sleep(500); await shot(b, '40-conflit-derniere-paire', true);
const alerte = await b.$eval('.ev-alerte', (e) => e.innerText); ok('conflit : message de la charte + création indisponible nommée', alerte.includes('La disponibilité de cette création a changé. Veuillez ajuster votre sélection.') && alerte.includes(un.nom) && alerte.includes('Cette création n’est plus disponible'), alerte.replace(/\n/g, ' | '));
ok('conflit : aucune réservation partielle (pas de pass créé pour Bianca)', db.getDb().prepare("SELECT COUNT(*) AS n FROM reservations WHERE first_name = 'Bianca'").get().n === 0);
ok('conflit : retour à la sélection, « Réserver ma sélection » bloqué tant qu’elle n’est pas ajustée', await b.$eval('#reserver', (e) => e.disabled));
const restant = await b.$$eval('.ev-ligne', (e) => e.length); ok('conflit : la sélection est conservée (2 lignes)', restant === 2, `${restant}`);
await b.click('#ajuster'); await sleep(500); await shot(b, '41-selection-ajustee');
const apres = await b.$$eval('.ev-ligne', (e) => e.length); const infoTxt = await b.$eval('#contenu', (e) => e.innerText);
ok('ajustement : l’article indisponible est retiré, le reste conservé, nouvelle confirmation demandée', apres === 1 && infoTxt.includes('Votre sélection a été ajustée'), `${apres} ligne(s)`);
await b.click('#reserver'); await b.waitForSelector('#form'); await sleep(200);
ok('ajustement : prénom et choix conservés pour la nouvelle confirmation', (await b.$eval('#prenom', (e) => e.value)) === 'Bianca');
await Promise.all([b.waitForNavigation({ waitUntil: 'networkidle2' }), b.click('#confirmer')]); await b.waitForSelector('.ev-pass');
ok('nouvelle confirmation : pass de Bianca (créations restantes)', (await b.$eval('#pass-titre', (e) => e.textContent)).includes('Bianca'));
await b.close(); await a.close();

// ---------------------------------------------------------------- 2. rappel à 35 minutes, expiration à 45, « Vérifier mes coups de cœur »
const c = await guest('invitee-C'); await addByName(c, multi.nom); await toForm(c); await fillForm(c, 'Clara');
await Promise.all([c.waitForNavigation({ waitUntil: 'networkidle2' }), c.click('#confirmer')]); await c.waitForSelector('.ev-pass');
ok('rappel : absent au début', !(await c.$eval('#rappel', (e) => e.innerText)).trim());
const base = Date.now(); D.setClock(() => base + 36 * 60000);
await c.waitForFunction(() => /Vos coups de cœur vous attendent à l’espace Caisse MAGALAÏ\. Notre équipe sera ravie/.test(document.querySelector('#rappel')?.innerText || ''), { timeout: 12000 });
await shot(c, '42-rappel-35min', true); const rap = await c.$eval('#rappel', (e) => e.innerText); ok('rappel à 35 min : texte de la charte + heure limite', rap.includes('Heure limite'), rap.replace(/\n/g, ' | '));
D.setClock(() => base + 46 * 60000); D.expireDue();
await c.waitForFunction(() => document.body.innerText.includes('Le délai de réservation est arrivé à son terme.'), { timeout: 12000 }); await sleep(300); await shot(c, '43-expiree', true);
ok('expiration : texte de la charte + bouton « Vérifier mes coups de cœur »', (await c.$('#verifier')) !== null && (await c.$eval('.ev-pass', (e) => e.innerText)).includes('Retrouvez votre sélection pour vérifier si vos créations sont encore disponibles.'));
D.setClock(null);
await Promise.all([c.waitForNavigation({ waitUntil: 'networkidle2' }), c.click('#verifier')]); await c.waitForSelector('.ev-ligne'); await sleep(300);
ok('« Vérifier mes coups de cœur » : sélection reconstituée, soumise au stock réel', (await c.$$eval('.ev-ligne', (e) => e.length)) === 1 && (await c.$('#reserver')) !== null);

// ---------------------------------------------------------------- 3. hors ligne : bandeau, aucune confirmation fictive
await c.click('#reserver'); await c.waitForSelector('#form'); await fillForm(c, 'Clara').catch(() => {});
await c.setOfflineMode(true); await sleep(400); const bandeau = await c.$eval('#hors-ligne', (e) => ({ hidden: e.hidden, text: e.textContent }));
ok('hors ligne : bandeau explicite', !bandeau.hidden && bandeau.text.includes('Connexion interrompue'), bandeau.text);
await c.$eval('#prenom', (e) => { e.value = 'Clara'; e.dispatchEvent(new Event('input', { bubbles: true })); });
await c.click('#confirmer'); await sleep(500); await shot(c, '44-hors-ligne');
const off = await c.$eval('#contenu', (e) => e.innerText); ok('hors ligne : « Nous ne pouvons pas confirmer votre réservation pour le moment » et aucune navigation', off.includes('Nous ne pouvons pas confirmer votre réservation pour le moment. Veuillez réessayer.') && c.url().endsWith('/event/selection'), c.url());
await c.setOfflineMode(false); await sleep(400); ok('retour du réseau : bandeau retiré', await c.$eval('#hors-ligne', (e) => e.hidden));
await c.close();

// ---------------------------------------------------------------- 4. préparation : flux temps réel coupé → repli par interrogation
const ctxP = await br.createBrowserContext(); const prep = await ctxP.newPage(); track(prep, 'preparation'); await prep.setViewport(mobile);
await prep.goto(B + '/event/staff/preparation', { waitUntil: 'networkidle2' }); await prep.type('#u', 'pre'); await prep.type('#p', PW); await Promise.all([prep.waitForNavigation({ waitUntil: 'networkidle2' }), prep.click('#go')]);
await prep.waitForSelector('.st-onglets'); await shot(prep, '45-preparation-entete');
await prep.setRequestInterception(true); prep.on('request', (r) => (r.url().includes('/staff/stream') ? r.abort() : r.continue()));
await prep.reload({ waitUntil: 'networkidle2' }); await prep.waitForSelector('.st-onglets'); await sleep(1200);
ok('flux coupé : l’écran indique la reconnexion', (await prep.$eval('#st-co', (e) => e.textContent)).includes('reconnexion'), await prep.$eval('#st-co', (e) => e.textContent));
const before = await prep.$$eval('.st-carte', (e) => e.length);
const r = await fetch(B + '/event/api/reservations', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ firstName: 'Dune', timing: 'now', method: 'cash', items: [{ sku: multi.ref, qty: 1 }], idemKey: 'e2e2-poll-key-00000001' }) }); ok('réservation créée pendant la coupure du flux', r.status === 201);
await prep.waitForFunction((n) => document.querySelectorAll('.st-carte').length > n || document.body.innerText.includes('Dune'), { timeout: 12000 }, before).catch(() => {});
await prep.click('[data-tab="a-preparer"]'); await sleep(300);
ok('repli par interrogation : la nouvelle réservation apparaît sans flux temps réel', (await prep.$$eval('.st-prenom', (e) => e.map((x) => x.textContent))).includes('Dune'));
await shot(prep, '46-preparation-repli');

// ---------------------------------------------------------------- 5. administration via l'interface : détail, annulation, remboursement, comptes, réglages
const ctxA = await br.createBrowserContext(); const ad = await ctxA.newPage(); track(ad, 'admin'); await ad.setViewport({ width: 1280, height: 900 });
await ad.goto(B + '/event/admin', { waitUntil: 'networkidle2' }); await ad.type('#u', 'adm'); await ad.type('#p', PW); await Promise.all([ad.waitForNavigation({ waitUntil: 'networkidle2' }), ad.click('#go')]); await ad.waitForSelector('.st-grille-kpi');
// annulation d'une réservation active (Dune) avec motif
await ad.click('[data-tab="resa"]'); await sleep(400); await ad.type('#rq', 'dune'); await sleep(300);
await ad.click('[data-open]'); await ad.waitForSelector('#dialogue:not([hidden])'); await shot(ad, '47-admin-detail');
await ad.click('[data-d="cancel"]'); await sleep(200); ok('annulation : motif obligatoire (journalisé)', (await ad.$('#dialogue:not([hidden])')) !== null);
await ad.type('#motif', 'demande de la cliente'); await ad.click('[data-d="cancel"]'); await sleep(900);
ok('annulation : réservation annulée', db.getDb().prepare("SELECT state FROM reservations WHERE first_name = 'Dune'").get().state === 'cancelled');
// remboursement : on crée une vente payée via l'API, puis on la rembourse dans l'interface
const rp = await fetch(B + '/event/api/reservations', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ firstName: 'Rosa', timing: 'now', method: 'card', items: [{ sku: multi.ref, qty: 1 }], idemKey: 'e2e2-refund-key-0000001' }) }).then((x) => x.json());
const rid = db.getDb().prepare("SELECT id FROM reservations WHERE first_name = 'Rosa'").get().id; const cashier = db.getDb().prepare("SELECT * FROM staff_users WHERE username = 'cai'").get();
D.startCashin(rid, cashier); D.confirmPayment({ id: rid, method: 'card', amountCents: D.getStaffView(rid).totalCents, idemKey: 'e2e2-pay-key-0000000001' }, cashier);
const physAvant = D.availabilityMap(db.getDb(), evId).get(multi.ref).physical;
await sleep(600); await ad.$eval('#rq', (e) => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); }); await ad.type('#rq', 'rosa'); await sleep(300); await ad.click('[data-open]'); await ad.waitForSelector('[data-d="refund"]');
await ad.type('#motif', 'article défectueux'); await ad.click('[data-d="refund"]'); await sleep(900);
ok('remboursement : enregistré SANS remise en stock automatique', db.getDb().prepare("SELECT pay_state, restock_pending FROM reservations WHERE id = ?").get(rid).restock_pending === 1 && D.availabilityMap(db.getDb(), evId).get(multi.ref).physical === physAvant);
await ad.click('[data-tab="vue"]'); await sleep(400); await shot(ad, '48-admin-alerte-remboursement');
ok('remboursement : alerte « contrôle physique avant remise en stock »', (await ad.$eval('#contenu', (e) => e.innerText)).includes('contrôle physique'));
await ad.click('[data-act="restock"]'); await sleep(900); ok('remise en stock après contrôle', D.availabilityMap(db.getDb(), evId).get(multi.ref).physical === physAvant + 1);
// comptes
await ad.click('[data-tab="comptes"]'); await sleep(400); await ad.click('[data-act="newuser"]'); await ad.waitForSelector('#form-user');
await ad.type('#u-name', 'marie'); await ad.type('#u-disp', 'Marie'); await ad.click('input[name=role][value=caisse]'); await ad.type('#u-pw', 'court'); await ad.click('#form-user button[type=submit]'); await sleep(500);
ok('compte : mot de passe trop court refusé avec message', (await ad.$eval('#u-err', (e) => e.textContent)).includes('6 caractères'));
await ad.$eval('#u-pw', (e) => { e.value = ''; }); await ad.type('#u-pw', 'longmotdepasse'); await ad.click('#form-user button[type=submit]'); await sleep(700);
ok('compte : créé et listé', (await ad.$eval('#contenu', (e) => e.innerText)).includes('marie') && db.getDb().prepare("SELECT 1 FROM staff_users WHERE username = 'marie'").get() !== undefined);
await shot(ad, '49-admin-comptes');
// réglages de l'événement
await ad.click('[data-tab="event"]'); await sleep(400); await ad.$eval('#e-zones', (e) => { e.value = 'Vitrine 1, Vitrine 2'; }); await ad.click('#form-event button[type=submit]'); await sleep(800);
ok('réglages : zones de retrait enregistrées', JSON.parse(db.getDb().prepare('SELECT pickup_zones FROM events WHERE id = ?').get(evId).pickup_zones).join('|') === 'Vitrine 1|Vitrine 2');
await shot(ad, '50-admin-evenement');

await br.close(); srv.server.closeAllConnections?.(); srv.server.close();
console.log('\n' + results.map((x) => x.join(' ')).join('\n')); console.log('\nKO :', results.filter((x) => x[0] === 'KO ').length, '· OK :', results.filter((x) => x[0] === 'OK ').length);
console.log('\nConsole / réseau :\n' + (logs.length ? [...new Set(logs)].join('\n') : 'aucune erreur')); process.exit(0);
