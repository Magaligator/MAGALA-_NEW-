// Retours du 07/12/2026 (soir) — vendeuses, QR de la cliente, panier partagé, facture PDF automatique, « À déballer », équipe.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const tmp = mkdtempSync(path.join(os.tmpdir(), 'magalai-vente-'));
process.env.DB_FILE = path.join(tmp, 'test.db'); process.env.ADMIN_PASSWORD = 'secret-test';
const { start } = await import('../server/server.mjs');
const { config } = await import('../server/config.mjs');
config.outboxDir = path.join(tmp, 'outbox');
const db = await import('../server/db.mjs');
const D = await import('../server/event/domain.mjs');
const A = await import('../server/event/auth.mjs');
const MIN = 60000;
let srv, B; const ck = {};
before(async () => {
  srv = await start({ port: 0, quiet: true }); B = `http://127.0.0.1:${srv.port}`;
  for (const [u, roles] of [['magali', ['administration', 'vente']], ['claire', ['vente']], ['nolann', ['caisse']], ['diego', ['preparation']]]) A.createStaff({ username: u, displayName: u[0].toUpperCase() + u.slice(1), roles, password: 'mot-de-passe-1' });
  for (const u of ['magali', 'claire', 'nolann', 'diego']) {
    const r = await fetch(B + '/event/api/staff/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: 'mot-de-passe-1' }) });
    assert.equal(r.status, 200); ck[u] = r.headers.get('set-cookie').split(';')[0];
  }
  const c = await J('/event/api/admin/event/create', { who: 'magali', body: { name: 'Répétition vendeuses', slug: 'repetition-vente', venue: 'Salle', startsAt: Date.now() - 3600000, endsAt: Date.now() + 8 * 3600000, mode: 'rehearsal' } });
  assert.equal(c.status, 201); assert.equal((await J('/event/api/admin/event/open', { who: 'magali', body: { id: c.body.id } })).status, 200);
});
after(() => { D.setClock(null); srv.server.closeAllConnections?.(); srv.server.close(); });

async function J(p, { method, body, who, headers = {} } = {}) {
  const m = method || (body ? 'POST' : 'GET');
  const r = await fetch(B + p, { method: m, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(who ? { cookie: ck[who], ...(m !== 'GET' ? { 'x-mg-staff': '1' } : {}) } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const type = r.headers.get('content-type') || '';
  return { status: r.status, headers: r.headers, body: type.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}
let n = 0; const cle = () => `vente-idem-${String(++n).padStart(10, '0')}`;
const dispo = async () => (await J('/event/api/vente/catalogue', { who: 'claire' })).body.products.filter((p) => p.available >= 2);

test('équipe : rôles du 11/12 — la vente est réservée aux vendeuses (et à Magali), la préparation et la caisse n’y ont pas accès', async () => {
  assert.equal((await J('/event/api/vente/mine', { who: 'claire' })).status, 200);
  assert.equal((await J('/event/api/vente/mine', { who: 'magali' })).status, 200);
  assert.equal((await J('/event/api/vente/mine', { who: 'diego' })).status, 403);
  assert.equal((await J('/event/api/vente/mine', { who: 'nolann' })).status, 403);
  assert.equal((await J('/event/api/vente/mine')).status, 401);
  assert.equal((await J('/event/api/admin/overview', { who: 'claire' })).status, 403);   // aucune donnée d'administration pour une vendeuse
  const r = await fetch(B + '/event/api/vente/clients', { method: 'POST', headers: { 'content-type': 'application/json', cookie: ck.claire }, body: '{}' });
  assert.equal(r.status, 403);   // anti-CSRF : en-tête de l'équipe exigé
  // 09/12/2026 : Préparation + Vente pour toute l'équipe ; Caisse : Nolann, Claire, Magali ; Administration et Live : Magali seule
  const { COMPTES } = await import('../tools/demo-jeu.mjs');
  assert.deepEqual(COMPTES.map(([u, , roles]) => [u, [...roles].sort().join('+')]), [['magali', 'administration+caisse+preparation+vente'], ['claire', 'caisse+preparation+vente'], ['nolann', 'caisse+preparation+vente'], ['diego', 'preparation+vente']]);
  // encaisser, remettre, envoyer la facture : rôle « caisse » obligatoire (ici claire n'a que « vente »)
  for (const p of ['cashin/start', 'cashin/confirm', 'cashin/fail', 'handover', 'invoice/send', 'invoice/whatsapp']) assert.equal((await J('/event/api/staff/' + p, { who: 'claire', body: { id: 1 } })).status, 403, p);
});

test('cliente seule : référence C-xxx + QR dès l’identification, sans aucune réservation ; la vendeuse la retrouve par QR, nom ou référence', async () => {
  const r = await fetch(B + '/event/api/guest/identify', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg-guest': '1' }, body: JSON.stringify({ firstName: 'Léonie', lastName: 'Martin', email: 'leonie@example.com', slug: 'repetition-vente' }) });
  assert.equal(r.status, 201); const g = r.headers.get('set-cookie').split(';')[0]; const me = await r.json();
  assert.match(me.guest.ref, /^C-\d{3}$/);
  const qr = await J('/event/api/guest/qr.svg', { headers: { cookie: g } }); assert.equal(qr.status, 200); assert.match(qr.headers.get('content-type'), /svg/); assert.match(qr.body.toString(), /<svg/);
  assert.equal(db.getDb().prepare("SELECT COUNT(*) AS n FROM reservations WHERE first_name = 'Léonie'").get().n, 0);   // aucun stock bloqué
  for (const q of ['leonie', 'MARTIN', me.guest.ref, me.guest.ref.replace('C-', 'c')]) assert.equal((await J(`/event/api/vente/clients?q=${encodeURIComponent(q)}`, { who: 'claire' })).body.results[0]?.ref, me.guest.ref, q);
  const s = await J('/event/api/vente/scan', { who: 'claire', body: { code: `https://magalai.ch/event/staff/vente?c=${me.guest.ref}` } });
  assert.equal(s.status, 200); assert.equal(s.body.client.firstName, 'Léonie'); assert.match(s.body.qrText, new RegExp(`/event/staff/vente\\?c=${me.guest.ref}$`));
  assert.equal((await J('/event/api/vente/scan', { who: 'claire', body: { code: 'https://exemple.com/autre' } })).status, 404);
  // panier PARTAGÉ : la vendeuse ajoute (avec accord), la cliente le voit dans sa sélection
  const [p] = await dispo();
  assert.equal((await J('/event/api/vente/cart', { method: 'PUT', who: 'claire', body: { id: s.body.client.id, sku: p.sku, qty: 1 } })).body.code, 'consent_required');
  const add = await J('/event/api/vente/cart', { method: 'PUT', who: 'claire', body: { id: s.body.client.id, sku: p.sku, qty: 1, consent: true } }); assert.equal(add.status, 200);
  assert.equal(add.body.client.sellerName, 'Claire');
  const cote = await J('/event/api/guest/cart', { headers: { cookie: g } }); assert.deepEqual(cote.body.cart.items.map((i) => [i.sku, i.qty]), [[p.sku, 1]]);
  assert.equal(db.getDb().prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'vente.cart'").get().n >= 1, true);
  // retirer n'exige pas d'accord
  assert.equal((await J('/event/api/vente/cart', { method: 'PUT', who: 'claire', body: { id: s.body.client.id, sku: p.sku, qty: 0 } })).status, 200);
});

test('vendeuse : saisit la cliente, ajoute, valide → préparation → prête → la vendeuse le voit → caisse → facture PDF automatique', async () => {
  const c = await J('/event/api/vente/clients', { who: 'claire', body: { firstName: 'Inès', lastName: 'Rochat', email: 'ines.rochat@example.com' } });
  assert.equal(c.status, 201); assert.match(c.body.client.ref, /^C-\d{3}$/); assert.equal(c.body.client.createdBy, 'staff'); assert.equal(c.body.client.sellerName, 'Claire');
  const id = c.body.client.id; const [p1, p2] = await dispo();
  await J('/event/api/vente/cart', { method: 'PUT', who: 'claire', body: { id, sku: p1.sku, qty: 2, consent: true } });
  await J('/event/api/vente/cart', { method: 'PUT', who: 'claire', body: { id, sku: p2.sku, qty: 1, consent: true } });
  const v = await J('/event/api/vente/validate', { who: 'claire', body: { id, phone: '079 555 44 33', notifyPref: 'email', idemKey: cle() } });
  assert.equal(v.status, 201, JSON.stringify(v.body)); const rid = v.body.reservationId;
  const o = v.body.orders.find((x) => x.id === rid); assert.equal(o.sellerName, 'Claire'); assert.equal(o.prepState, 'pending');
  assert.equal(o.items.reduce((s, i) => s + i.qty, 0), 3);
  assert.equal((await J('/event/api/vente/validate', { who: 'claire', body: { id, phone: '079 555 44 33', idemKey: cle() } })).status >= 400, true);   // panier vidé : pas de double commande
  // Magali (vendeuse elle aussi) ne voit pas la commande de Claire dans « mes commandes »
  assert.ok(!(await J('/event/api/vente/mine', { who: 'magali' })).body.orders.some((x) => x.id === rid));
  assert.equal((await J('/event/api/staff/claim', { who: 'diego', body: { id: rid } })).status, 200);
  assert.equal((await J('/event/api/staff/ready', { who: 'diego', body: { id: rid } })).status, 200);   // sans zone
  const mine = (await J('/event/api/vente/mine', { who: 'claire' })).body.orders.find((x) => x.id === rid); assert.equal(mine.prepState, 'ready');
  // encaissement (Nolann) → facture automatique
  const total = mine.totalCents;
  assert.equal((await J('/event/api/staff/cashin/start', { who: 'nolann', body: { id: rid } })).status, 200);
  const pay = await J('/event/api/staff/cashin/confirm', { who: 'nolann', body: { id: rid, method: 'card', amountCents: total, idemKey: cle() } });
  assert.equal(pay.status, 200, JSON.stringify(pay.body)); assert.equal(pay.body.invoice?.sent, true);
  const inv = (await J('/event/api/admin/invoices', { who: 'magali' })).body.invoices.find((i) => i.reservationId === rid); assert.ok(inv?.number); assert.equal(inv.sends, 1);
  const pdf = await J(`/event/api/staff/invoice.pdf?id=${rid}`, { who: 'nolann' }); assert.equal(pdf.status, 200); assert.match(pdf.headers.get('content-type'), /pdf/);
  const txt = pdf.body.toString('latin1'); assert.ok(txt.startsWith('%PDF-')); assert.match(txt, /%%EOF\s*$/);
  for (const s of [inv.number, o.ref, 'Rochat', 'info@magalai.ch', '+41 79 851 00 79', 'CHF']) assert.ok(txt.includes(s), s);
  assert.ok(!/TVA|TTC/.test(txt), 'aucune mention de TVA');
  const mail = db.getDb().prepare("SELECT * FROM emails WHERE destinataire = 'ines.rochat@example.com' AND pj IS NOT NULL ORDER BY id DESC").get();
  assert.ok(mail, 'e-mail de facture avec pièce jointe'); assert.match(mail.pj, /application\/pdf/);
  const lien = /\/event\/api\/facture\/([A-Za-z0-9_-]{32})/.exec(mail.texte + mail.html)?.[1]; assert.ok(lien, 'lien sécurisé dans l’e-mail');
  const pub = await J(`/event/api/facture/${lien}`); assert.equal(pub.status, 200); assert.ok(pub.body.toString('latin1').startsWith('%PDF-'));
  assert.equal((await J(`/event/api/facture/${'x'.repeat(32)}`)).status, 404);
  // renvoi : même facture, même numéro, aucune nouvelle ligne
  const avant = db.getDb().prepare('SELECT COUNT(*) AS n FROM invoices').get().n;
  assert.equal((await J('/event/api/admin/invoice/resend', { who: 'magali', body: { id: rid } })).status, 200);
  const apres = (await J('/event/api/admin/invoices', { who: 'magali' })).body.invoices.find((i) => i.reservationId === rid);
  assert.equal(apres.number, inv.number); assert.equal(apres.sends, 2); assert.equal(db.getDb().prepare('SELECT COUNT(*) AS n FROM invoices').get().n, avant);
  const refus = await J('/event/api/staff/return', { who: 'diego', body: { id: rid } }); assert.equal(refus.status, 409); assert.equal(refus.body.code, 'already_paid');   // payé : jamais remis en stock
  const wa = await J('/event/api/admin/invoice/whatsapp', { who: 'magali', body: { id: rid } }); assert.equal(wa.status, 200); assert.match(wa.body.link, /^https:\/\/wa\.me\/41795554433\?text=/);
  assert.equal((await J('/event/api/admin/invoices', { who: 'claire' })).status, 403);
  // retour d'une commande de la vente privée : possible seulement après la remise du paquet (réception), 3 jours
  assert.equal((await J('/api/retours/commande', { body: { ref: o.ref, email: 'ines.rochat@example.com' } })).body.code, 'pas_recue');
  assert.equal((await J('/event/api/staff/handover', { who: 'nolann', body: { id: rid } })).status, 200);
  const rc = await J('/api/retours/commande', { body: { ref: o.ref.toLowerCase(), email: 'ines.rochat@example.com' } }); assert.equal(rc.status, 200); assert.equal(rc.body.commande.source, 'event');
});

test('À déballer : message exact à l’échéance, pièces encore réservées ; « Remettre en stock » refusé si payé', async () => {
  const c = await J('/event/api/vente/clients', { who: 'claire', body: { firstName: 'Nora', lastName: 'Keller', email: 'nora.keller@example.com' } });
  const id = c.body.client.id; const [p] = await dispo(); const avant = p.available;
  await J('/event/api/vente/cart', { method: 'PUT', who: 'claire', body: { id, sku: p.sku, qty: 1, consent: true } });
  const rid = (await J('/event/api/vente/validate', { who: 'claire', body: { id, phone: '079 111 22 33', notifyPref: 'email', idemKey: cle() } })).body.reservationId;
  await J('/event/api/staff/claim', { who: 'diego', body: { id: rid } }); await J('/event/api/staff/ready', { who: 'diego', body: { id: rid } });
  const base = Date.now(); D.setClock(() => base + 45 * MIN); D.expireDue();
  try {
    const r = db.getDb().prepare('SELECT * FROM reservations WHERE id = ?').get(rid);
    assert.equal(r.state, 'active'); assert.equal(r.prep_state, 'return_required'); assert.ok(r.unpack_at);
    assert.equal(r.expires_at - r.unpack_at, 10 * MIN);
    const notif = db.getDb().prepare("SELECT * FROM notifications WHERE reservation_id = ? AND kind = 'unpack'").get(rid); assert.ok(notif, 'message « encore 10 minutes » mis en file');
    const N = await import('../server/event/notify.mjs');
    assert.match(JSON.stringify(N.messageFor('unpack', r)), /Votre sélection MAGALAÏ vous attend encore ! Il vous reste 10 minutes pour venir régler et récupérer votre commande avant que vos articles soient remis en vente\. Si vous êtes dans la file d’attente|Si vous êtes dans la file d'attente/);
    // toujours réservé : la disponibilité n'est pas revenue
    const now = (await J('/event/api/vente/catalogue', { who: 'claire' })).body.products.find((x) => x.sku === p.sku).available; assert.equal(now, avant - 1);
    // plus tard encore : pas de remise en stock automatique
    D.setClock(() => base + 120 * MIN); D.expireDue();
    assert.equal(db.getDb().prepare('SELECT state FROM reservations WHERE id = ?').get(rid).state, 'active');
    // Remettre en stock par la préparation : la pièce redevient disponible
    assert.equal((await J('/event/api/staff/return', { who: 'diego', body: { id: rid } })).status, 200);
    assert.equal((await J('/event/api/vente/catalogue', { who: 'claire' })).body.products.find((x) => x.sku === p.sku).available, avant);
  } finally { D.setClock(null); }
});

test('pages : écran des vendeuses servi (alias /vente), caméra autorisée, lien dans le hub de l’équipe', async () => {
  const r = await fetch(B + '/event/staff/vente'); assert.equal(r.status, 200); assert.match(await r.text(), /vente\.js/);
  const a = await fetch(B + '/vente', { redirect: 'manual' }); assert.equal(a.status, 302); assert.equal(a.headers.get('location'), '/event/staff/vente');
  const hub = await (await fetch(B + '/assets/js/event/staff-login.js')).text(); assert.match(hub, /\/event\/staff\/vente/);
  const { LIENS } = await import('../tools/demo-jeu.mjs'); assert.ok(LIENS.some((l) => l[2] === '/event/staff/vente'));
});
