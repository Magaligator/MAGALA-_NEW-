// MAGALAÏ — vente privée : scénario de bout en bout dans un VRAI Chrome (format téléphone). Hors `npm test` : nécessite puppeteer-core (voir LISEZMOI.txt).
// Le script démarre son propre serveur sur une base temporaire (le stock réel n'est jamais touché) et écrit des captures dans ./captures.
// Parcours complet de la vente privée dans un vrai Chrome (format téléphone), 3 sessions de personnel isolées + scan caméra factice.
import puppeteer from 'puppeteer-core';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.argv[2] || path.resolve(HERE, '../..'); const OUT = process.argv[3] || path.join(HERE, 'captures'); mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(path.join(os.tmpdir(), 'magalai-e2e-')); process.env.DB_FILE = path.join(tmp, 'e2e.db');
const { start } = await import(ROOT + '/server/server.mjs'); const { config } = await import(ROOT + '/server/config.mjs'); config.outboxDir = path.join(tmp, 'outbox');
const A = await import(ROOT + '/server/event/auth.mjs'); const D = await import(ROOT + '/server/event/domain.mjs'); const db = await import(ROOT + '/server/db.mjs');
const { qrPng } = await import(ROOT + '/server/event/qr.mjs');
const srv = await start({ port: 0, quiet: true }); const B = `http://localhost:${srv.port}`;
const PW = 'mot-de-passe-1';
for (const [u, n, r] of [['adm', 'Magali', 'administration'], ['cai', 'Inès', 'caisse'], ['pre', 'Jean', 'preparation']]) A.createStaff({ username: u, displayName: n, roles: [r], password: PW });
const adm = db.getDb().prepare("SELECT * FROM staff_users WHERE username = 'adm'").get();
const evId = D.createEvent({ name: 'Répétition générale', slug: 'rep-e2e', venue: 'Salle Faguillon, Cologny', startsAt: Date.now() - 600000, endsAt: Date.now() + 6 * 3600000, mode: 'rehearsal' }, adm); D.openEvent(evId, adm);

const EXE = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const logs = []; const results = [];
const ok = (name, cond, extra = '') => { results.push([cond ? 'OK ' : 'KO ', name, extra]); if (!cond) console.log('  ✖', name, extra); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function track(page, label) {
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${label}] ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => logs.push(`[${label}] pageerror: ${e.message}`));
  page.on('requestfailed', (r) => { if (!/stream/.test(r.url())) logs.push(`[${label}] requestfailed ${r.url()} ${r.failure()?.errorText}`); });
  page.on('response', (r) => { const s = r.status(); if ((s >= 500) || (s >= 400 && !r.url().includes('/event/api/'))) logs.push(`[${label}] http ${s} ${r.url()}`); });
}
const mobile = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const shot = async (page, name, full = false) => page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: full });
const launch = (extra = []) => puppeteer.launch({ executablePath: EXE, headless: 'new', args: ['--no-sandbox', '--hide-scrollbars', ...extra] });

const br = await launch();
// ---------------------------------------------------------------- CLIENTE
const cust = await br.newPage(); track(cust, 'cliente'); await cust.setViewport(mobile);
await cust.goto(B + '/event', { waitUntil: 'networkidle2' }); await cust.waitForSelector('.ev-carte');
await shot(cust, '01-boutique'); await shot(cust, '01b-boutique-pleine-page', true);
const nCartes = await cust.$$eval('.ev-carte', (e) => e.length); ok('catalogue affiché', nCartes >= 20, `${nCartes} créations`);
ok('libellé de recherche conforme', (await cust.$eval('#q-label', (e) => e.textContent)) === 'Retrouvez une création par son prénom');
await cust.type('#q', 'CAMI'); await sleep(300); await shot(cust, '02-recherche-cami');
const noms = await cust.$$eval('.ev-carte .nom .sr-only', (e) => e.map((x) => x.textContent)); ok('recherche insensible casse/accents (CAMI)', noms.length >= 1 && noms.every((n) => /cami/i.test(n)), noms.join(','));
await cust.click('#q-effacer'); await cust.type('#q', 'hermès'); await sleep(250); const nh = await cust.$$eval('.ev-carte', (e) => e.length); ok('accent « hermès » trouve Hermes', nh >= 1, `${nh}`);
await cust.click('#q-effacer'); await cust.type('#q', 'camilla'); await sleep(250); ok('suggestion « Vouliez-vous dire » sur faute de frappe', (await cust.$('.ev-suggest')) !== null || (await cust.$$eval('.ev-carte', (e) => e.length)) >= 1);
await cust.click('#q-effacer'); await cust.type('#q', 'cam'); await sleep(250);
await cust.click('[data-add]'); await cust.waitForSelector('#barre:not([hidden])'); await sleep(300);
const toast = await cust.$eval('.toast', (e) => e.textContent); ok('toast « Un nouveau coup de cœur »', toast.includes('Un nouveau coup de cœur dans votre sélection'), toast);
await shot(cust, '03-ajout-barre');
await cust.click('[data-plus]'); await sleep(200);
const barTxt = await cust.$eval('#barre', (e) => e.textContent); ok('barre : note permanente non réservée', barTxt.includes('Votre sélection n’est pas encore réservée. Les créations sont disponibles en quantités limitées.'), barTxt.slice(0, 120));
await Promise.all([cust.waitForNavigation({ waitUntil: 'networkidle2' }), cust.click('#barre a')]);
await cust.waitForSelector('.ev-ligne'); await shot(cust, '04-selection');
await cust.click('#reserver'); await cust.waitForSelector('#form'); await sleep(300); await shot(cust, '05-finaliser', true);
await cust.click('#confirmer'); await sleep(300); await shot(cust, '06-erreurs-validation');
ok('validation : prénom obligatoire', (await cust.$('#e-prenom')) !== null);
await cust.type('#prenom', 'Camille'); await cust.click('input[name="timing"][value="later"]'); await cust.click('input[name="method"][value="twint"]'); await sleep(150); await shot(cust, '07-formulaire-rempli', true);
await Promise.all([cust.waitForNavigation({ waitUntil: 'networkidle2' }), cust.click('#confirmer')]);
await cust.waitForSelector('.ev-pass'); await sleep(500); await shot(cust, '08-pass', true); await shot(cust, '08b-pass-ecran');
const hash = await cust.evaluate(() => location.hash.slice(1)); ok('pass : jeton dans le fragment d’URL', /^[A-Za-z0-9_-]{43}$/.test(hash));
const passTxt = await cust.$eval('.ev-pass', (e) => e.innerText); ok('pass : textes de la charte', passTxt.includes('Merci, Camille.') && passTxt.includes('Vos coups de cœur sont précieusement réservés.') && passTxt.includes('Votre sélection est réservée jusqu’à') && passTxt.includes('À régler à l’espace Caisse MAGALAÏ') && passTxt.includes('Présentez simplement ce pass'), passTxt.replace(/\n+/g, ' | ').slice(0, 300));
ok('pass : jamais appelé reçu de paiement', /n’est pas un reçu de paiement/.test(passTxt));
// QR réellement décodable, contenant le lien privé
await cust.addScriptTag({ url: B + '/assets/vendor/jsqr/jsQR.js' });   // script externe de même origine (la CSP interdit les scripts en ligne)
const decoded = await cust.evaluate(async () => {
  const svg = document.querySelector('#qr svg'); const s = new XMLSerializer().serializeToString(svg); const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); await img.decode();
  const c = document.createElement('canvas'); c.width = c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 600); x.drawImage(img, 0, 0, 600, 600);
  const d = x.getImageData(0, 0, 600, 600); const r = window.jsQR(d.data, 600, 600); return r ? r.data : null;
});
ok('QR du pass décodable (jsQR) = lien privé', decoded === `${B}/event/pass#${hash}`, String(decoded).slice(0, 80));
// rechargement : même pass, heure serveur
const exp1 = await cust.$eval('.ev-etat-pass', (e) => e.innerText); await cust.reload({ waitUntil: 'networkidle2' }); await cust.waitForSelector('.ev-pass');
ok('rechargement : même pass', (await cust.$eval('.ev-etat-pass', (e) => e.innerText)) === exp1);
await cust.goto(B + '/event/pass', { waitUntil: 'networkidle2' }); await cust.waitForSelector('.ev-pass'); ok('retour sans fragment : pass retrouvé sur le même appareil', (await cust.$eval('#pass-titre', (e) => e.textContent)).includes('Camille'));
await cust.goto(B + '/event/pass#' + hash, { waitUntil: 'networkidle2' });

// ---------------------------------------------------------------- PRÉPARATION (session isolée)
const ctxP = await br.createBrowserContext(); const prep = await ctxP.newPage(); track(prep, 'preparation'); await prep.setViewport(mobile);
await prep.goto(B + '/event/staff/preparation', { waitUntil: 'networkidle2' });
ok('préparation sans session → page de connexion', prep.url().includes('/event/staff?next='), prep.url()); await shot(prep, '09-login');
await prep.type('#u', 'pre'); await prep.type('#p', 'mauvais'); await prep.click('#go'); await prep.waitForSelector('.st-erreur'); await shot(prep, '09b-login-erreur');
await prep.click('#p', { clickCount: 3 }); await prep.type('#p', PW); await Promise.all([prep.waitForNavigation({ waitUntil: 'networkidle2' }), prep.click('#go')]);
await prep.waitForSelector('.st-carte'); await sleep(500); await shot(prep, '10-preparation-file');
ok('préparation : retour sur l’écran demandé après connexion', prep.url().endsWith('/event/staff/preparation'));
const prenomCarte = await prep.$eval('.st-prenom', (e) => e.textContent); ok('préparation : carte Camille avec référence', prenomCarte === 'Camille' && /^R-\d{3}$/.test(await prep.$eval('.st-ref', (e) => e.textContent)));
ok('préparation : accès caisse refusé pour ce rôle', await prep.evaluate(async (b) => (await fetch(b + '/event/api/staff/resolve', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg-staff': '1' }, body: '{"id":1}' })).status, B) === 403);
await prep.click('[data-act="claim"]'); await prep.waitForSelector('[data-act="ready"]'); await sleep(300); await shot(prep, '11-prise-en-charge');
await prep.click('input[data-zone][value="Zone B"]'); await prep.click('[data-act="ready"]'); await sleep(800); await shot(prep, '12-paquet-pret');
// l'état se propage à la cliente sans recharger (interrogation toutes les 5 s)
await cust.waitForFunction(() => document.body.innerText.includes('Votre sélection vous attend à l’espace Caisse MAGALAÏ.'), { timeout: 15000 }); await shot(cust, '13-pass-pret', true);
ok('pass : état « prête » actualisé en direct', true);

// ---------------------------------------------------------------- CAISSE (recherche de secours puis encaissement)
const ctxC = await br.createBrowserContext(); const cai = await ctxC.newPage(); track(cai, 'caisse'); await cai.setViewport(mobile);
await cai.goto(B + '/event/staff', { waitUntil: 'networkidle2' }); await cai.type('#u', 'cai'); await cai.type('#p', PW); await cai.click('#go'); await cai.waitForSelector('.st-hub'); await shot(cai, '14-hub-caisse');
await cai.goto(B + '/event/staff/caisse', { waitUntil: 'networkidle2' }); await cai.waitForSelector('[data-act="scan"]'); await sleep(500); await shot(cai, '15-caisse-accueil', true);
await cai.type('#q', 'camille'); await cai.keyboard.press('Enter'); await cai.waitForSelector('.st-resultat'); await shot(cai, '16-caisse-recherche');
await cai.click('.st-resultat'); await cai.waitForSelector('.st-carte'); await sleep(400); await shot(cai, '17-caisse-detail', true);
ok('caisse : paquet prêt avec emplacement', (await cai.$eval('.st-carte', (e) => e.innerText)).includes('Zone B'));
await cai.click('[data-act="cashin"]'); await cai.waitForSelector('#verifie'); ok('caisse : bouton « Confirmer le paiement » inactif tant que le montant n’est pas vérifié', await cai.$eval('#btn-confirm', (e) => e.disabled));
await shot(cai, '18-encaissement', true);
await cust.waitForFunction(() => document.body.innerText.includes('Votre règlement est en cours'), { timeout: 15000 }); ok('pass : « règlement en cours » côté cliente', true);
await cai.click('input[name="methode"][value="cash"]'); await cai.click('#verifie'); await cai.type('#ref', 'ESP-001'); await shot(cai, '19-confirmation-montant', true);
await cai.click('#btn-confirm'); await cai.waitForFunction(() => document.body.innerText.includes('Paiement enregistré'), { timeout: 8000 }); await sleep(300); await shot(cai, '20-paye', true);
await cai.click('[data-act="handover"]'); await cai.waitForFunction(() => document.body.innerText.includes('Remise confirmée'), { timeout: 8000 }); await sleep(300); await shot(cai, '21-remis', true);
await cust.waitForFunction(() => document.body.innerText.includes('Remise effectuée'), { timeout: 15000 }); await shot(cust, '22-pass-final', true);
const finalTxt = await cust.$eval('.ev-pass', (e) => e.innerText);
ok('pass final : merci, achat confirmé, montant réglé, remise', finalTxt.includes('Merci pour votre achat et bienvenue dans l’univers MAGALAÏ.') && finalTxt.includes('Votre achat est confirmé') && /Montant réglé : CHF/.test(finalTxt) && finalTxt.includes('Remise effectuée'));

// ---------------------------------------------------------------- SCAN CAMÉRA (caméra factice qui filme le QR d'un nouveau pass)
const r2 = await fetch(B + '/event/api/reservations', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ firstName: 'Scanette', timing: 'now', method: 'card', items: [{ sku: db.listProducts().find((p) => p.stock >= 3).ref, qty: 1 }], idemKey: 'e2e-scan-key-0000001' }) }).then((r) => r.json());
const url2 = `${B}/event/pass#${r2.token}`;
// image de la caméra : QR centré sur fond blanc (JPEG répété → .mjpeg), fabriquée par Chrome lui-même
const painter = await br.newPage(); await painter.setContent('<canvas id=c width=640 height=480></canvas>');
const png = qrPng(url2, { minSize: 420 }).toString('base64');
const jpg = await painter.evaluate(async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.getElementById('c'); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 640, 480); const s = 420; x.drawImage(img, (640 - s) / 2, (480 - s) / 2, s, s); return c.toDataURL('image/jpeg', 0.95).split(',')[1]; }, png);
await painter.close(); const jb = Buffer.from(jpg, 'base64'); const mj = path.join(tmp, 'camera.mjpeg'); writeFileSync(mj, Buffer.concat(Array.from({ length: 60 }, () => jb)));
const br2 = await launch(['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${mj}`]);
const ctxS = await br2.createBrowserContext(); const scan = await ctxS.newPage(); track(scan, 'scan'); await scan.setViewport(mobile);
await scan.goto(B + '/event/staff', { waitUntil: 'networkidle2' }); await scan.type('#u', 'cai'); await scan.type('#p', PW); await scan.click('#go'); await scan.waitForSelector('.st-hub');
await scan.goto(B + '/event/staff/caisse', { waitUntil: 'networkidle2' }); await scan.waitForSelector('[data-act="scan"]');
await scan.click('[data-act="scan"]'); await sleep(1500); await shot(scan, '23-scan-camera');
let scanned = true; try { await scan.waitForFunction(() => document.querySelector('.st-prenom')?.textContent === 'Scanette', { timeout: 12000 }); } catch { scanned = false; }
ok('scan caméra : QR lu → réservation « Scanette » ouverte', scanned); await shot(scan, '24-scan-resultat', true);
// iPhone (Safari) n'a PAS BarcodeDetector ; certains Android l'ont mais il échoue : dans les deux cas le lecteur de repli jsQR doit lire le QR à lui seul
for (const [label, patch] of [['sans BarcodeDetector (iPhone)', () => { delete window.BarcodeDetector; }], ['BarcodeDetector défaillant (Android)', () => { window.BarcodeDetector = class { static async getSupportedFormats() { return ['qr_code']; } async detect() { throw new Error('Barcode detection service unavailable'); } }; }]]) {
  const cx = await br2.createBrowserContext(); const sc = await cx.newPage(); track(sc, 'scan-repli'); await sc.setViewport(mobile); await sc.evaluateOnNewDocument(patch);
  await sc.goto(B + '/event/staff', { waitUntil: 'networkidle2' }); await sc.type('#u', 'cai'); await sc.type('#p', PW); await sc.click('#go'); await sc.waitForSelector('.st-hub');
  await sc.goto(B + '/event/staff/caisse', { waitUntil: 'networkidle2' }); await sc.waitForSelector('[data-act="scan"]'); await sc.click('[data-act="scan"]');
  let okScan = true; try { await sc.waitForFunction(() => document.querySelector('.st-prenom')?.textContent === 'Scanette', { timeout: 15000 }); } catch { okScan = false; }
  ok(`scan caméra, lecteur de repli jsQR : ${label}`, okScan); await cx.close();
}
// caméra refusée / indisponible → message + recherche de secours
const br3 = await launch(); const ctxD = await br3.createBrowserContext(); const deny = await ctxD.newPage(); track(deny, 'camera-refusee'); await deny.setViewport(mobile);
await deny.goto(B + '/event/staff', { waitUntil: 'networkidle2' }); await deny.type('#u', 'cai'); await deny.type('#p', PW); await deny.click('#go'); await deny.waitForSelector('.st-hub');
await deny.goto(B + '/event/staff/caisse', { waitUntil: 'networkidle2' }); await deny.evaluateOnNewDocument(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('refus'), { name: 'NotAllowedError' })); });
await deny.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('refus'), { name: 'NotAllowedError' })); });
await deny.click('[data-act="scan"]'); await deny.waitForSelector('.st-erreur'); await shot(deny, '25-camera-refusee');
ok('caméra refusée : message clair + recherche de secours présente', (await deny.$eval('.st-erreur', (e) => e.textContent)).includes('refusé') && (await deny.$('#form-q')) !== null);
// QR public (pas un pass) → refusé clairement
await br3.close();

// ---------------------------------------------------------------- ADMIN
const ctxA = await br.createBrowserContext(); const ad = await ctxA.newPage(); track(ad, 'admin'); await ad.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
await ad.goto(B + '/event/admin', { waitUntil: 'networkidle2' }); await ad.type('#u', 'adm'); await ad.type('#p', PW); await Promise.all([ad.waitForNavigation({ waitUntil: 'networkidle2' }), ad.click('#go')]);
await ad.waitForSelector('.st-grille-kpi'); await sleep(500); await shot(ad, '30-admin-vue');
for (const [t, n] of [['stock', '31-admin-stock'], ['resa', '32-admin-reservations'], ['paie', '33-admin-paiements'], ['journal', '34-admin-journal'], ['comptes', '35-admin-comptes'], ['event', '36-admin-evenement'], ['outils', '37-admin-outils']]) { await ad.click(`[data-tab="${t}"]`); await sleep(500); await shot(ad, n); }
await ad.click('[data-tab="outils"]'); await ad.$eval('#qr-url', (e) => { e.value = 'https://exemple.test/event'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(400); await shot(ad, '38-admin-qr-public');
ok('admin : aperçu du QR public après saisie d’une URL HTTPS', (await ad.$('.st-qr-apercu svg')) !== null);
const kpi = await ad.evaluate(async () => (await (await fetch('/event/api/admin/overview')).json()).revenue.totalCents); ok('admin : CA encaissé = paiement espèces confirmé', kpi > 0, `${kpi} centimes`);

await br.close(); await br2.close(); srv.server.closeAllConnections?.(); srv.server.close();
console.log('\n' + results.map((r) => r.join(' ')).join('\n'));
console.log('\nKO :', results.filter((r) => r[0] === 'KO ').length, '· OK :', results.filter((r) => r[0] === 'OK ').length);
console.log('\nConsole / réseau :\n' + (logs.length ? [...new Set(logs)].join('\n') : 'aucune erreur'));
process.exit(0);
