// Retours du 09/12/2026 — accès de l'équipe, œil des mots de passe, « prête » après consultation, infographie, WhatsApp + reçu,
// plus de retour en haut de page, parcours de vente dans les deux administrations.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (f) => readFileSync(path.join(ROOT, f), 'utf8');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'magalai-0912-'));
process.env.DB_FILE = path.join(tmp, 'test.db'); process.env.ADMIN_PASSWORD = 'secret-test-0912';
const { start } = await import('../server/server.mjs');
const { config } = await import('../server/config.mjs');
config.outboxDir = path.join(tmp, 'outbox');
const db = await import('../server/db.mjs');
const A = await import('../server/event/auth.mjs');
const { COMPTES } = await import('../tools/demo-jeu.mjs');
let srv, B; const ck = {};
async function J(p, { method, body, who, cookie, guest = false } = {}) {
  const m = method || (body ? 'POST' : 'GET');
  const h = { ...(body ? { 'content-type': 'application/json' } : {}), ...(who ? { cookie: ck[who], ...(m !== 'GET' ? { 'x-mg-staff': '1' } : {}) } : {}), ...(cookie ? { cookie } : {}), ...(guest ? { 'x-mg-guest': '1' } : {}) };
  const r = await fetch(B + p, { method: m, headers: h, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, headers: r.headers, body: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null };
}
let n = 0; const cle = () => `essai-0912-${String(++n).padStart(10, '0')}`;
before(async () => {
  srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`;
  for (const [u, nom, roles] of COMPTES) A.createStaff({ username: u, displayName: nom, roles, password: `${nom}09x` });   // 6 caractères minimum
  for (const [u, nom] of COMPTES) { const r = await J('/event/api/staff/login', { body: { username: u, password: `${nom}09x` } }); assert.equal(r.status, 200, u); ck[u] = r.headers.get('set-cookie').split(';')[0]; }
  const c = await J('/event/api/admin/event/create', { who: 'magali', body: { name: 'Répétition 09/12', slug: 'repetition-0912', venue: 'Salle', startsAt: Date.now() - 3600000, endsAt: Date.now() + 8 * 3600000, mode: 'rehearsal' } });
  assert.equal(c.status, 201); assert.equal((await J('/event/api/admin/event/open', { who: 'magali', body: { id: c.body.id } })).status, 200);
});
after(() => { srv.server.closeAllConnections?.(); srv.server.close(); });

test('accès : tout le monde en Préparation et Vente ; Caisse pour Nolann, Claire, Magali ; Administration pour Magali seule', async () => {
  for (const u of ['magali', 'claire', 'nolann', 'diego']) { assert.equal((await J('/event/api/vente/mine', { who: u })).status, 200, `vente ${u}`); assert.equal((await J('/event/api/staff/queue', { who: u })).status, 200, `préparation ${u}`); }
  assert.equal((await J('/event/api/staff/cashin/start', { who: 'diego', body: { id: 1 } })).status, 403, 'Diego n’encaisse pas');
  for (const u of ['claire', 'nolann', 'diego']) assert.equal((await J('/event/api/admin/overview', { who: u })).status, 403, `admin ${u}`);
  assert.throws(() => A.createStaff({ username: 'court', displayName: 'Court', roles: ['vente'], password: 'abc12' }), /6 caractères/);
  A.createStaff({ username: 'essai6', displayName: 'Essai', roles: ['vente'], password: 'Rose61' });   // 6 caractères : accepté
});

test('parcours de vente : identifiées → sélection → panier validé → en attente / payée par qui ; WhatsApp gardé et reçu WhatsApp à la caisse', async () => {
  const sku = (await J('/event/api/vente/catalogue', { who: 'claire' })).body.products.filter((p) => p.available >= 3).map((p) => p.sku);
  const invitee = async (prenom) => { const r = await J('/event/api/guest/identify', { guest: true, body: { firstName: prenom, lastName: 'Essai', email: `${prenom.toLowerCase()}@example.com`, phone: '079 555 66 77', slug: 'repetition-0912' } }); assert.equal(r.status, 201); return r.headers.get('set-cookie').split(';')[0]; };
  await invitee('Alice');                                           // infos seulement
  const bea = await invitee('Bea'); await J(`/event/api/guest/cart/items/${sku[0]}`, { method: 'PUT', guest: true, cookie: bea, body: { qty: 1 } });   // sélection en cours
  const cleo = await invitee('Cleo'); const cart = (await J(`/event/api/guest/cart/items/${sku[1]}`, { method: 'PUT', guest: true, cookie: cleo, body: { qty: 1 } })).body.cart;
  const r1 = await J('/event/api/reservations', { guest: true, cookie: cleo, body: { phone: '079 111 22 33', notifyPref: 'email', sameNumber: false, whatsapp: '079 444 55 66', cartVersion: cart.version, idemKey: cle() } });
  assert.equal(r1.status, 201, JSON.stringify(r1.body));
  const dora = await invitee('Dora'); const c2 = (await J(`/event/api/guest/cart/items/${sku[2]}`, { method: 'PUT', guest: true, cookie: dora, body: { qty: 1 } })).body.cart;
  assert.equal((await J('/event/api/reservations', { guest: true, cookie: dora, body: { phone: '079 222 33 44', notifyPref: 'whatsapp', sameNumber: true, whatsapp: '079 222 33 44', cartVersion: c2.version, idemKey: cle() } })).status, 201);
  const cleoRow = db.getDb().prepare("SELECT * FROM reservations WHERE first_name = 'Cleo'").get();
  assert.equal(cleoRow.notify_pref, 'email'); assert.equal(cleoRow.whatsapp, '079 444 55 66', 'numéro WhatsApp gardé même avec le choix e-mail');
  // Dora payée par Nolann, puis reçu WhatsApp (elle a choisi WhatsApp)
  const doraId = db.getDb().prepare("SELECT id, total_cents FROM reservations WHERE first_name = 'Dora'").get();
  assert.equal((await J('/event/api/staff/cashin/start', { who: 'nolann', body: { id: doraId.id } })).status, 200);
  assert.equal((await J('/event/api/staff/cashin/confirm', { who: 'nolann', body: { id: doraId.id, method: 'twint', amountCents: doraId.total_cents, idemKey: cle() } })).status, 200);
  const wa = await J('/event/api/staff/invoice/whatsapp', { who: 'nolann', body: { id: doraId.id } });
  assert.equal(wa.status, 200); assert.match(wa.body.link, /^https:\/\/wa\.me\/41792223344\?text=/); assert.match(decodeURIComponent(wa.body.link), /facture MAGALAÏ/);
  const journal = db.getDb().prepare("SELECT actor_name, action FROM audit_log WHERE action IN ('payment.confirm', 'invoice.whatsapp') OR action LIKE 'cashin%' ORDER BY id").all();
  assert.ok(journal.some((j) => j.action === 'invoice.whatsapp' && j.actor_name === 'Nolann'), 'le journal garde qui a envoyé le reçu');
  // vue d'ensemble — administration de la soirée
  const P = (await J('/event/api/admin/overview', { who: 'magali' })).body.parcours;
  assert.equal(P.identifiees, 4); assert.equal(P.avecSelection, 3); assert.equal(P.sansSelection, 1); assert.equal(P.paniersValides, 2);
  assert.equal(P.selectionsEnCours.length, 1); assert.equal(P.selectionsEnCours[0].nom, 'Bea Essai');
  assert.deepEqual(P.attente.map((a) => a.nom), ['Cleo Essai']); assert.deepEqual(P.payees.map((p) => [p.nom, p.methode, p.encaissePar]), [['Dora Essai', 'twint', 'Nolann']]);
  assert.ok(!JSON.stringify(P).includes('@'), 'aucune adresse e-mail dans la vue d’ensemble');
  // même vue dans /admin (boutique), commande non payée comprise
  const log = await fetch(B + '/api/admin/connexion', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ motDePasse: 'secret-test-0912' }) });
  const t = await (await fetch(B + '/api/admin/tableau', { headers: { cookie: log.headers.get('set-cookie').split(';')[0] } })).json();
  assert.equal(t.ventePrivee.attente[0].ref, cleoRow.ref); assert.equal(t.ventePrivee.payees.length, 1);
});

test('écrans : œil sur les mots de passe, « prête » après consultation, infographie, formulaire complet, pas de saut de page', () => {
  const oeil = rd('public/assets/js/oeil.js'); assert.match(oeil, /Afficher le mot de passe/); assert.match(oeil, /MutationObserver/);
  for (const f of ['public/assets/js/admin.js', 'public/assets/js/event/staff-login.js', 'public/assets/js/event/admin.js']) assert.match(rd(f), /oeil\.js/, f);
  const prep = rd('public/assets/js/event/preparation.js'); assert.match(prep, /marquerConsultee/); assert.match(prep, /pretBloque\(r\)/); assert.match(prep, /kind === 'ready' && !estConsultee\(id\)/);
  const tx = rd('public/assets/js/event/textes.js');
  for (const s of ['Comment réserver vos bijoux ?', 'Choisissez vos pièces', 'Validez votre panier', 'On prépare votre commande', 'Vos bijoux sont prêts !', 'Un dernier rappel', 'Après le rappel, il vous reste 10 min avant que vos bijoux soient remis en vente.']) assert.ok(tx.includes(s), s);
  assert.match(rd('public/assets/js/event/shop.js'), /etapesHtml\(/); assert.doesNotMatch(rd('public/assets/js/event/shop.js'), /T\.introTexte/);
  const sel = rd('public/assets/js/event/selection.js');
  assert.doesNotMatch(sel, /errs\.pref/); assert.doesNotMatch(sel, /VALIDE\.wa\(/);   // 11/12 soir : aucun choix à faire (SMS + e-mail pour toutes)   // 11/12 : plus de numéro WhatsApp à part assert.match(sel, /focus\(\{ preventScroll: true \}\)/); assert.match(sel, /sig === sigSel/);
  assert.match(rd('public/assets/js/event/pass.js'), /sig !== sigPass/);
  assert.match(rd('public/assets/js/event/caisse.js'), /Envoyer le reçu sur WhatsApp/);
  assert.match(rd('render.yaml'), /key: MDP_CLAIRE\s+sync: false/);
  // les vrais mots de passe (fichier .env local, ignoré par git) ne doivent apparaître dans AUCUN fichier suivi par git
  let env = ''; try { env = rd('.env'); } catch { /* pas de .env : rien à vérifier */ }
  const vrais = [...env.matchAll(/^\s*MDP_[A-Z]+\s*=\s*(\S+)/gm)].map((m) => m[1].replace(/^["']|["']$/g, ''));
  if (vrais.length) {
    const suivis = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => f && /\.(mjs|js|json|md|ya?ml|html|css|txt|sql|command)$/.test(f));
    for (const f of suivis) { const t = rd(f); for (const v of vrais) assert.ok(!t.includes(v), `mot de passe de l’équipe trouvé dans ${f}`); }
  }
});

test('retours du 09/12 soir : panier en en-tête, case WhatsApp décochée, e-mail de suivi modifiable, espace Caisse MAGALAÏ, nouveau numéro', () => {
  const common = rd('public/assets/js/event/common.js'); const sel = rd('public/assets/js/event/selection.js'); const tx = rd('public/assets/js/event/textes.js');
  assert.ok(common.includes("icon('bag')") && common.includes('ev-panier') && tx.includes("panier: 'Mon panier'"));
  // 11/12 : e-mail et téléphone pris à l'entrée ; à la validation, seul le choix e-mail / WhatsApp (case « même numéro » et e-mail de suivi retirés)
  assert.ok(!sel.includes("champHtml('mailnotif'") && !sel.includes("id=\"meme\"") && sel.includes('guest.data?.phone'));
  assert.ok(tx.includes('l’espace Caisse MAGALAÏ') && !/Magalaï|espace caisse|à la caisse/.test(tx.split('\n').slice(5).join('\n')));
  for (const f of ['server/config.mjs', 'public/contact.html', 'public/assets/js/assistant.js']) assert.ok(rd(f).includes('+41 79 851 00 79'), f);
});
