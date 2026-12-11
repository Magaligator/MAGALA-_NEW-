// Vérifications dans un vrai Chrome au format téléphone (390 × 844) — cahier des charges v1.0.
//   npm run test:navigateur            (Chrome doit être installé ; autre emplacement : CHROME_PATH=…)
// Tout se passe dans un dossier temporaire : base SQLite, e-mails (outbox), profil Chrome et captures d'écran.
// Rien n'est écrit dans le projet ; les comptes de test ont des mots de passe aléatoires, jamais affichés.
import { mkdtempSync, mkdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { launch, sleep } from './cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TMP = mkdtempSync(path.join(os.tmpdir(), 'magalai-navigateur-')); const OUT = path.join(TMP, 'captures'); mkdirSync(OUT);
process.env.DB_FILE = path.join(TMP, 'test.db'); process.env.PAYMENT_MODE = 'twint-manuel';
process.env.ADMIN_PASSWORD = randomBytes(12).toString('hex');
const { config } = await import('../../server/config.mjs'); config.outboxDir = path.join(TMP, 'outbox');
const { start } = await import('../../server/server.mjs');
const D = await import('../../server/event/domain.mjs');
const A = await import('../../server/event/auth.mjs');
const db = await import('../../server/db.mjs');

// ------------------------------------------------------------------ serveur, comptes, répétition
const srv = await start({ port: 0, quiet: true }); const B = `http://127.0.0.1:${srv.port}`;
const PW = {}; const compte = (u, roles) => { PW[u] = randomBytes(12).toString('hex'); A.createStaff({ username: u, displayName: u[0].toUpperCase() + u.slice(1), roles, password: PW[u] }); return db.getDb().prepare('SELECT * FROM staff_users WHERE username = ?').get(u); };
const adm = compte('magali', ['administration']); compte('ines', ['caisse']); compte('jean', ['preparation']);
const EVT = D.createEvent({ name: 'Répétition générale', slug: 'repetition', venue: 'Salle Faguillon, Cologny', startsAt: Date.now() - 3600000, endsAt: Date.now() + 8 * 3600000, mode: 'rehearsal' }, adm);
D.openEvent(EVT, adm);
const remiseAZero = () => D.resetRehearsal(EVT, adm);

// serveur statique (version sans serveur, comme GitHub Pages) : fichiers de public/ uniquement, aucune API
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
const statique = createServer((req, res) => {
  const p = path.join(ROOT, 'public', decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(path.join(ROOT, 'public')) || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }); res.end(readFileSync(p));
});
await new Promise((r) => statique.listen(0, '127.0.0.1', r)); const S = `http://127.0.0.1:${statique.address().port}`;

// ------------------------------------------------------------------ outils
const res = []; let section = '';
const ok = (n, c, x = '') => res.push(`${c ? 'OK ' : 'KO '} [${section}] ${n}${x ? ' — ' + x : ''}`);
const texte = (p) => p.eval('return document.body.innerText');
const capture = (p, nom, full = true) => p.shot(path.join(OUT, nom), full);
async function login(p, u, next) {
  await p.goto(`${B}/event/staff?next=${encodeURIComponent(next)}`); await p.waitFor('#u');
  await p.type('#u', u); await p.type('#p', PW[u]); await p.eval("document.querySelector('#p').form.requestSubmit()");
  await p.waitUrl(new RegExp('^' + next + '$')); await sleep(800);
}
async function entrer(p, prenom, nom, email) {
  await p.goto(B + '/event/repetition'); await p.waitFor('#porte:not([hidden])');
  await p.type('#prenom', prenom); await p.type('#nom', nom); await p.type('#email', email);
  await p.click('#acceder'); await p.waitUrl(/^\/event\/boutique$/); await p.waitFor('.ev-carte [data-add]');
}
async function invitee(firstName, lastName, email, skus = []) {   // invitées supplémentaires par l'API, comme leurs téléphones
  const r = await fetch(B + '/event/api/guest/identify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg-guest': '1' }, body: JSON.stringify({ firstName, lastName, email, phone: '079 555 66 77' }) });
  const ck = r.headers.get('set-cookie').split(';')[0];
  for (const sku of skus) await fetch(B + `/event/api/guest/cart/items/${sku}`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-mg-guest': '1', cookie: ck }, body: JSON.stringify({ qty: 1 }) });
}
const pages = [];
async function page(br, opts) { const p = await br.newPage(opts); pages.push(p); return p; }

// ------------------------------------------------------------------ scénarios
const SCENARIOS = {
  async invitee(br) {   // porte d'entrée obligatoire, sélection serveur, validation, pass sans échéance
    const intrus = await page(br, { label: 'sans-session' });
    await intrus.goto(B + '/event/boutique'); ok('lien direct /event/boutique sans session → porte', (await intrus.url()) === '/event', await intrus.url());
    const st = await intrus.eval("return fetch('/event/api/catalogue').then(r => r.status)"); ok('API catalogue sans session → 401', st === 401, String(st));
    const p = await page(br, { label: 'invitee' });
    await p.goto(B + '/event/repetition'); await p.waitFor('#porte:not([hidden])');
    ok('porte : pas de débordement', (await p.overflow()) <= 0, String(await p.overflow())); await capture(p, '01-porte.jpg', false);
    await p.click('#acceder'); await sleep(300);
    ok('porte : 3 erreurs si rien n’est rempli', (await p.eval("return document.querySelectorAll('[role=alert]:not(:empty), .ev-erreur:not(:empty)').length")) >= 3);
    await p.type('#prenom', 'Sofia'); await p.type('#nom', 'Bianchi'); await p.type('#email', 'sofia@example.com');
    await p.click('#acceder'); await p.waitUrl(/^\/event\/boutique$/); await p.waitFor('.ev-carte');
    ok('boutique : pas de débordement', (await p.overflow()) <= 0, String(await p.overflow())); await capture(p, '02-boutique.jpg', false);
    await p.click('.ev-carte [data-add]'); await sleep(700);
    await p.goto(B + '/event/selection'); await p.waitFor('#reserver');
    ok('sélection tenue par le serveur', (await p.eval("return fetch('/event/api/guest/cart').then(r => r.json()).then(j => j.cart.items.length)")) === 1);
    await p.click('#reserver'); await p.waitFor('#form'); await sleep(300);
    ok('coordonnées : identité reprise de la porte', /Sofia Bianchi/.test(await p.eval("return document.querySelector('#form').innerText")));
    ok('coordonnées : pas de débordement', (await p.overflow()) <= 0, String(await p.overflow())); await capture(p, '03-coordonnees.jpg');
    await p.type('#tel', '078 765 43 21'); await p.click('input[name="pref"][value="email"]'); await sleep(200);
    ok('préférence e-mail : la case WhatsApp disparaît', !(await p.eval("return !!document.querySelector('#meme')")));
    await p.click('#confirmer'); await p.waitUrl(/^\/event\/pass$/); await p.waitFor('#qr'); await sleep(600);
    const t = await texte(p);
    ok('pass : commande en préparation', /est en cours de préparation/.test(t)); ok('pass : prévenue par e-mail', /par e-mail/.test(t));
    ok('pass : aucune échéance avant « prête »', !(await p.eval("return !!document.querySelector('#compte:not([hidden]) b')")));
    ok('pass : pas de débordement', (await p.overflow()) <= 0, String(await p.overflow())); await capture(p, '04-pass.jpg');
    await p.goto(B + '/event'); ok('porte avec session → boutique', (await p.url()) === '/event/boutique', await p.url());
  },

  async equipe(br) {   // préparation sans coordonnées, rendre, prête, WhatsApp assisté ; caisse : messages, prolongation avec motif, renvoi
    const c = await page(br, { label: 'invitee' });
    await entrer(c, 'Maya', 'Keller', 'maya@example.com'); await c.click('.ev-carte [data-add]'); await sleep(500);
    await c.goto(B + '/event/selection'); await c.waitFor('#reserver'); await c.click('#reserver'); await c.waitFor('#form');
    await c.type('#tel', '079 444 55 66'); await c.click('#confirmer'); await c.waitUrl(/^\/event\/pass$/); await sleep(500);
    ok('invitée : commande validée (WhatsApp)', /par WhatsApp et par e-mail/.test(await texte(c)));
    const p = await page(br, { label: 'preparation' });
    await login(p, 'jean', '/event/staff/preparation'); await p.waitFor('[data-act="claim"]');
    ok('préparation : aucune coordonnée affichée', !/079|maya@/.test(await texte(p)));
    ok('préparation : pas de débordement', (await p.overflow()) <= 0, String(await p.overflow())); await capture(p, '10-preparation.jpg', false);
    await p.click('[data-act="claim"]'); await p.waitFor('[data-ouvrir]'); await p.click('[data-ouvrir]'); await p.waitFor('[data-act="release"]');   // 07/12 : une ligne par commande, détail agrandi
    await p.click('[data-act="release"]'); await p.waitFor('[data-act="claim"]'); ok('« Rendre » remet la commande dans la file', /Commande rendue/.test(await texte(p)));
    await p.click('[data-act="claim"]'); await p.waitFor('[data-act="ready"]'); await p.click('[data-act="ready"]'); await p.waitFor('[data-act="wa-open"]');
    ok('prête : messages + bouton WhatsApp', /Messages à la cliente/i.test(await texte(p)));
    await p.click('[data-act="wa-open"]'); await p.waitFor('a.st-wa');
    const href = await p.eval("return document.querySelector('a.st-wa').href");
    ok('WhatsApp : lien wa.me avec le numéro de l’invitée', /^https:\/\/wa\.me\/41794445566\?text=/.test(href)); ok('WhatsApp : message « prête »', /est prête/.test(decodeURIComponent(href)));
    await p.click('[data-act="wa-sent"]'); await sleep(600); ok('WhatsApp : envoi confirmé', /envoyé par Jean/.test(await texte(p))); await capture(p, '11-preparation-whatsapp.jpg');
    const k = await page(br, { label: 'caisse' });
    await login(k, 'ines', '/event/staff/caisse'); await k.waitFor('[data-open]'); await k.click('[data-open]'); await k.waitFor('[data-act="cashin"]'); await sleep(300);
    const t = await texte(k);
    ok('caisse : coordonnées visibles', /079 444 55 66/.test(t) && /maya@example\.com/.test(t));
    ok('caisse : état WhatsApp', /WhatsApp.*envoyé par Jean/.test(t)); ok('caisse : e-mail en simulation signalé', /simulation — non reçu/.test(t));
    ok('caisse : à récupérer avant (30 min)', /à récupérer avant/.test(t)); ok('caisse : pas de débordement', (await k.overflow()) <= 0, String(await k.overflow()));
    await k.type('#motif', 'revient après le discours'); await k.click('[data-act="extend"]'); await sleep(800); ok('caisse : prolongation avec motif', /Prolongation accordée/.test(await texte(k)));
    await k.click('[data-act="resend"]'); await sleep(800); ok('caisse : renvoi de l’e-mail', /remis en file/.test(await texte(k))); await capture(k, '12-caisse.jpg');
  },

  async live(br) {   // suite de « equipe » : Maya prête non payée ; + Nina sans sélection, Clara avec 2 paires
    const skus = db.getDb().prepare('SELECT ref FROM produits WHERE actif = 1 AND stock > 2 ORDER BY ordre LIMIT 2').all().map((r) => r.ref);
    await invitee('Nina', 'Rossi', 'nina.rossi@example.com'); await invitee('Clara', 'Meier', 'clara.meier@example.com', skus);
    const refuse = await page(br, { label: 'caisse' }); await login(refuse, 'ines', '/event/staff/caisse');
    await refuse.goto(B + '/event/live'); await sleep(900); ok('Live refusé au rôle caisse', /Accès non autorisé/.test(await texte(refuse)));
    const p = await page(br, { label: 'live' }); await login(p, 'magali', '/event/live'); await p.waitFor('.lv-kpis');
    const t = await texte(p); const snap = await p.eval("return fetch('/event/api/live/snapshot').then(r => r.json())");
    ok('invitées identifiées = serveur', new RegExp(`INVITÉES IDENTIFIÉES\\s*${snap.counters.guests.identified}\\b`, 'i').test(t), String(snap.counters.guests.identified));
    ok('paniers ouverts = serveur', new RegExp(`PANIERS OUVERTS\\s*${snap.counters.carts.open}\\b`, 'i').test(t), String(snap.counters.carts.open));
    ok('CA encaissé = serveur', t.includes(`CHF ${(snap.counters.revenue.caCents / 100).toFixed(2)}`));
    ok('pas de débordement', (await p.overflow()) <= 0, String(await p.overflow())); await capture(p, '20-live.jpg');
    await p.click('[data-tab="invitees"]'); await sleep(300); const ti = await texte(p);
    ok('e-mails masqués', /n••••@example\.com/.test(ti) && !/nina\.rossi/.test(ti));
    ok('statuts déduits', /Sans sélection/i.test(ti) && /Sélection en cours/i.test(ti) && /Prête, non payée/i.test(ti));
    await p.click('[data-tab="paniers"]'); await sleep(300); ok('paniers : Clara, 2 paires', /Clara Meier/.test(await texte(p)) && /2 paire\(s\)/.test(await texte(p)));
    await p.click('[data-tab="commandes"]'); await sleep(300); await p.click('[data-ouvrir]'); await sleep(300);
    await p.type('textarea[id^="note-"]', 'Cliente fidèle — offrir un écrin'); await p.click('[data-act="note"]'); await sleep(900);
    ok('note enregistrée', /Note enregistrée/.test(await texte(p))); await capture(p, '21-live-commande.jpg');
    await p.click('[data-tab="stats"]'); await sleep(300); ok('export CSV proposé', /Exporter les invitées/i.test(await texte(p)));
    ok('export CSV accessible', (await p.eval("return fetch('/event/api/live/export/invitees.csv').then(r => r.status)")) === 200);
    const prep = await page(br, { label: 'preparation' }); await login(prep, 'jean', '/event/staff/preparation');
    await prep.click('[data-tab="prets"]'); await sleep(400); ok('la note de Live est visible en préparation', /Note : Cliente fidèle — offrir un écrin/.test(await texte(prep)));
  },

  async administration(br) {   // /event/admin : QR de l'événement, export des invitées ; /admin : liens vers la vente privée
    const p = await page(br, { label: 'event-admin' }); await login(p, 'magali', '/event/admin');
    await p.click('[data-tab="paie"]'); await sleep(300); ok('export des invitées', await p.eval("return !!document.querySelector('a[href=\"/event/api/live/export/invitees.csv\"]')"));
    await p.click('[data-tab="outils"]'); await sleep(300); ok('QR : adresse attendue …/event/repetition', /doit se terminer par \/event\/repetition/.test(await texte(p)));
    const saisir = async (v) => { await p.type('#qr-url', v); await p.eval("const i = document.querySelector('#qr-url'); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true }))"); await sleep(400); };
    await saisir('https://exemple.test/autre'); ok('QR : mauvaise adresse → alerte', /ne mène pas à la porte d’entrée/.test(await texte(p)));
    await saisir('https://exemple.test/event/repetition'); ok('QR : bonne adresse → aperçu, sans alerte', !/ne mène pas/.test(await texte(p)) && await p.eval("return !!document.querySelector('.st-qr-apercu svg')"));
    ok('pas de débordement', (await p.overflow()) <= 0, String(await p.overflow())); await capture(p, '30-event-admin-qr.jpg');
    const a = await page(br, { label: 'admin', width: 1280, height: 900 }); await a.goto(B + '/admin'); await a.waitFor('#pw');
    await a.type('#pw', process.env.ADMIN_PASSWORD); await a.eval("document.querySelector('#f-login').requestSubmit()"); await sleep(1200);
    ok('/admin : liens Vente privée et Live', await a.eval("return !!document.querySelector('.adm-top a[href=\"/event/admin\"]') && !!document.querySelector('.adm-top a[href=\"/event/live\"]')"));
  },

  async twint(br) {   // boutique en ligne : TWINT seul, commande en attente, validation dans /admin
    const prod = (await (await fetch(B + '/api/catalogue')).json()).produits.find((x) => x.stock > 1);
    const stock = async () => (await (await fetch(B + '/api/catalogue')).json()).produits.find((x) => x.slug === prod.slug).stock;
    const p = await page(br, { label: 'cliente-site' });
    await p.goto(B + '/'); await p.eval(`localStorage.setItem('mg.cart', JSON.stringify([{ slug: ${JSON.stringify(prod.slug)}, qty: 1 }]))`);
    await p.goto(B + '/commande'); await p.waitFor('#btn-confirmer'); await sleep(500);
    const t = await texte(p);
    ok('TWINT seul moyen proposé, coché', (await p.eval("return [...document.querySelectorAll('input[name=paiement]')].map(i => i.value + (i.checked ? '*' : '')).join(',')")) === 'twint*');
    ok('plus de « démonstration », pied « Paiement par TWINT »', !/démonstration/i.test(t) && /Paiement par TWINT/.test(t) && !/Paiement sécurisé/.test(t));
    for (const [id, v] of [['email', 'lou.test@example.com'], ['prenom', 'Lou'], ['nom', 'Martin'], ['tel', '079 123 45 67'], ['rue', 'Rue du Rhône 12'], ['npa', '1204'], ['ville', 'Genève']]) await p.type('#' + id, v);
    ok('commande : pas de débordement', (await p.overflow()) <= 0, String(await p.overflow()));
    await p.click('#btn-confirmer'); await p.waitUrl(/^\/merci/, 10000); await sleep(800); const tm = await texte(p);
    ok('merci : en attente de paiement, instructions TWINT', /dès réception de votre paiement/.test(tm) && /Pour finaliser : TWINT/.test(tm) && /MG-\d{4}-\d{4}/.test(tm)); await capture(p, '40-merci-twint.jpg');
    const apres = await stock(); ok('pièce retenue pendant l’attente', apres === prod.stock - 1, `${prod.stock} → ${apres}`);
    const a = await page(br, { label: 'admin', width: 1280, height: 900 }); await a.goto(B + '/admin'); await a.waitFor('#pw');
    await a.type('#pw', process.env.ADMIN_PASSWORD); await a.eval("document.querySelector('#f-login').requestSubmit()"); await sleep(1200);
    await a.eval("const l = [...document.querySelectorAll('a,button')].find(e => /^\\s*Commandes/.test(e.textContent)); l && l.click()"); await sleep(800);
    ok('/admin : « Paiements TWINT à valider (1) »', /Paiements TWINT à valider \(1\)/.test(await texte(a))); await capture(a, '41-admin-twint.jpg', false);
    await a.click('[data-valider]'); await sleep(1200);
    ok('« Paiement reçu » : commande payée, bloc vide', !/Paiements TWINT à valider/.test(await texte(a)) && await a.eval("return [...document.querySelectorAll('tr[data-id] select')].some(s => s.value === 'payee')"));
    ok('le stock ne baisse pas une 2ᵉ fois', (await stock()) === apres);
  },

  async statique(br) {   // version sans serveur (GitHub Pages) : aucune commande simulée
    const cat = JSON.parse(readFileSync(path.join(ROOT, 'public/assets/data/catalogue.json'), 'utf8')); const prod = cat.produits.find((x) => x.stock > 0);
    const p = await page(br, { label: 'statique' });
    await p.goto(S + '/index.html'); await p.eval(`localStorage.setItem('mg.cart', JSON.stringify([{ slug: ${JSON.stringify(prod.slug)}, qty: 1 }])); localStorage.setItem('mg.stockLocal', '{"x":0}')`);
    await p.goto(S + '/commande.html'); await p.waitFor('#btn-confirmer'); await sleep(600); const t = await texte(p);
    ok('bandeau « bientôt disponible » + info@magalai.ch', /Commande en ligne bientôt disponible/.test(t) && /info@magalai\.ch/.test(t));
    ok('bouton « Confirmer » désactivé', await p.eval("return document.querySelector('#btn-confirmer').disabled"));
    ok('ancien stock « démo » effacé', await p.eval("return localStorage.getItem('mg.stockLocal') === null"));
    const r = await p.eval("return import('/assets/js/api.js').then(m => m.envoyerCommande({ lignes: [] }).then(() => 'accepté', (e) => e.data?.code))");
    ok('envoi refusé (aucune commande simulée)', r === 'hors_ligne', r);
  },

  async planche(br) {   // docs/verification-photos.html, ouverte comme un fichier (double-clic)
    const fichier = path.join(ROOT, 'docs/verification-photos.html'); if (!existsSync(fichier)) return ok('planche présente (npm run photos:planche)', false);
    const p = await page(br, { label: 'planche' }); const url = pathToFileURL(fichier).href;
    await p.goto(url); await sleep(1200); await p.eval("for (const i of document.images) i.loading = 'eager'; scrollTo(0, document.body.scrollHeight)"); await sleep(2500);
    const im = await p.eval('return [...document.images].map((i) => i.complete && i.naturalWidth > 0)'); ok('toutes les photos se chargent', im.every(Boolean), `${im.filter(Boolean).length}/${im.length}`);
    await p.eval("document.querySelector('.carte input[value=ok]').click()"); await p.goto(url); await sleep(800);
    ok('choix conservé après rechargement', await p.eval("return document.querySelector('.carte input[value=ok]').checked"));
    ok('pas de débordement', (await p.overflow()) <= 0, String(await p.overflow()));
    await p.eval("localStorage.removeItem('mg.verif-photos.v1')");
  },
};

// ------------------------------------------------------------------ exécution
const ORDRE = [['invitee', true], ['equipe', true], ['live', false], ['administration', false], ['twint', false], ['statique', false], ['planche', false]];   // [scénario, remise à zéro avant]
const choisis = process.argv.slice(2).filter((a) => SCENARIOS[a]);
let br;
try {
  br = await launch(TMP);
  for (const [nom, raz] of ORDRE) {
    if (choisis.length && !choisis.includes(nom)) continue;
    section = nom;
    if (raz) { for (const p of pages) await p.goto('about:blank').catch(() => {}); remiseAZero(); }   // pages précédentes fermées : leurs sessions vont être effacées
    try { await SCENARIOS[nom](br); } catch (e) { ok('erreur', false, e.message); }
  }
} catch (e) { section = 'lancement'; ok('Chrome', false, e.message); }
finally {
  for (const p of pages) for (const l of p.logs) if (!/401 \(Unauthorized\).*\/api\/admin\/tableau/.test(l)) res.push(`   console ${l}`);
  await br?.close(); srv.server.closeAllConnections?.(); srv.server.close(); statique.close();
}
const nOk = res.filter((r) => r.startsWith('OK')).length; const nKo = res.filter((r) => r.startsWith('KO')).length;
console.log(res.join('\n')); console.log(`\n${nOk} OK / ${nKo} KO — captures : ${OUT}`);
process.exit(nKo ? 1 : 0);
