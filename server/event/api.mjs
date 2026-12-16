// API de la vente privée : /event/api/*   (public : catalogue, réservation, pass · personnel : préparation, caisse, administration)
import { gzipSync } from 'node:zlib';
import { json, adminCookie, adminCookieClear } from '../api.mjs';
import { config, clientIp } from '../config.mjs';
import { getDb, getCollections, rowToProduct } from '../db.mjs';
import { nomSvg } from '../catalogue.mjs';
import * as mail from '../mail.mjs';
import * as D from './domain.mjs';
import * as A from './auth.mjs';
import { qrSvg, qrPng } from './qr.mjs';
import * as N from './notify.mjs';
import * as G from './guest.mjs';
import * as L from './live.mjs';
import * as V from './vente.mjs';

const { EventError } = D;
/** Invitée identifiée (cookie mgguest) ; les écritures exigent en plus l'en-tête X-MG-Guest (anti requêtes intersites, en plus de SameSite) */
function guest(req, { write = false } = {}) {
  const s = G.requireGuest(req);
  if (write && req.headers['x-mg-guest'] !== '1') throw new EventError('csrf', 'Requête non autorisée', { status: 403 });
  return s;
}
const guestCookie = (value, maxAge) => `${G.COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/event; Max-Age=${maxAge}${secureCookie() ? '; Secure' : ''}`;
const COOKIE_RE = new RegExp(`(?:^|;\\s*)${A.COOKIE}=([^;]+)`);
const secureCookie = () => !config.dev && config.siteUrl.startsWith('https://');

// Lecture du corps JSON. Un corps trop gros est consommé puis jeté (jamais de socket coupée en cours d'échange : le client
// recevrait une erreur réseau au lieu d'un 413) ; au-delà d'un plafond absolu, la connexion est fermée.
const HARD_CAP = 2_000_000;
async function readJson(req, limit = 100_000) {
  const chunks = []; let size = 0; let big = false;
  for await (const c of req) {
    size += c.length;
    if (size > HARD_CAP) { req.destroy(); throw new EventError('too_large', 'Requête trop volumineuse', { status: 413 }); }
    if (size > limit) { big = true; chunks.length = 0; } else if (!big) chunks.push(c);
  }
  if (big) throw new EventError('too_large', 'Requête trop volumineuse', { status: 413 });
  const raw = Buffer.concat(chunks);
  if (!raw.length) return {};
  try { return JSON.parse(raw.toString('utf8')); } catch { throw new EventError('bad_json', 'JSON invalide', { status: 400 }); }
}
// Limiteur de débit. Au salon, toutes les invitées peuvent partager la même connexion (même IP) :
// les limites par IP ne servent qu'à stopper un flot anormal ; la finesse se fait par jeton (id).
const hits = new Map();
function limited(req, key, max, windowMs, id = '') {
  const k = `${key}:${id || clientIp(req)}`; const t = Date.now();
  const arr = (hits.get(k) || []).filter((x) => t - x < windowMs); arr.push(t); hits.set(k, arr);
  if (hits.size > 5000) for (const [kk, v] of hits) if (!v.length || t - v[v.length - 1] > windowMs * 2) hits.delete(kk);
  return arr.length > max;
}
const staffOf = (req) => A.sessionUser(COOKIE_RE.exec(req.headers.cookie || '')?.[1]);
/** Vérifie la session ET le rôle (côté serveur). Les écritures exigent l'en-tête X-MG-Staff (anti requêtes intersites). */
/** Moindre accès : la préparation (sans rôle caisse ni administration) ne reçoit ni e-mail ni téléphone de la cliente */
const vue = (v, u) => (v && !A.hasRole(u, 'caisse', 'vente') ? { ...v, email: '', phone: '', whatsapp: '' } : v);   // vendeuses : elles saisissent elles-mêmes ces coordonnées
function guard(req, roles, { write = false } = {}) {
  const u = staffOf(req); A.requireRole(u, ...roles);
  if (write && req.headers['x-mg-staff'] !== '1') throw new EventError('csrf', 'Requête non autorisée', { status: 403 });
  return u;
}
/** Ajoute le dessin Brown Sugar du prénom de chaque création (affichage du pass) — omis si la page le possède déjà (interrogations répétées) */
const withSvg = (pass, svg = true) => (svg ? { ...pass, items: pass.items.map((i) => ({ ...i, nomSvg: nomSvg(i.base || i.name) })) } : pass);
const showProvisional = () => D.showProvisionalImages(D.currentEvent());
/** Réponse JSON compressée (gzip) quand elle est volumineuse et que le client l'accepte : indispensable sur un Wi-Fi partagé */
function jsonZ(req, res, status, body) {
  const s = JSON.stringify(body);
  if (s.length < 1200 || !/\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) return json(res, status, body);
  const z = gzipSync(s, { level: 6 });
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding', 'Content-Length': z.length });
  return res.end(z);
}

// ------------------------------------------------------------------ temps réel (SSE) : les signaux ne contiennent aucune donnée personnelle
const sse = new Set();
D.bus.on('change', (s) => { const msg = `event: change\ndata: ${JSON.stringify(s)}\n\n`; for (const r of sse) { try { r.write(msg); } catch { sse.delete(r); } } });
setInterval(() => { for (const r of sse) { try { r.write(': ♥\n\n'); } catch { sse.delete(r); } } }, 25000).unref();

function fail(res, e) {
  const close = e?.status === 413 ? { Connection: 'close' } : {};   // la connexion ne doit pas être réutilisée après un corps rejeté
  if (e instanceof EventError) return json(res, e.status, { erreur: e.message, code: e.code, details: e.details }, close);
  if (e && Number.isInteger(e.status) && e.status >= 400 && e.status < 500) return json(res, e.status, { erreur: e.message, code: 'bad_request' }, close);   // corps trop gros, JSON invalide…
  console.error('[event]', e);
  return json(res, 500, { erreur: 'Erreur interne', code: 'internal' });
}

function pdfOut(res, pdf, name) {
  res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': pdf.length, 'Content-Disposition': `inline; filename="${String(name).replace(/[^\w.-]/g, '')}"`, 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' });
  return res.end(pdf);
}
/** Retourne true si la route a été traitée */
export async function handleEventApi(req, res, url) {
  const sub = url.pathname.replace(/^\/event\/api\//, '');
  const route = `${req.method} ${sub}`;
  try {
    // ---------------------------------------------------------------- public
    if (req.method === 'GET' && /^facture\/[A-Za-z0-9_-]{32}$/.test(sub)) {   // lien sécurisé envoyé à la cliente (e-mail, WhatsApp)
      if (limited(req, 'facture', 60, 60000)) return json(res, 429, { erreur: 'Trop de demandes', code: 'rate_limited' });
      const f = N.invoiceByToken(sub.slice(8)); if (!f) return json(res, 404, { erreur: 'Facture introuvable', code: 'not_found' });
      return pdfOut(res, f.pdf, `Facture-MAGALAI-${f.number}.pdf`);
    }
    if (route === 'GET state') {
      const slug = url.searchParams.get('slug'); const ev = slug ? (D.eventBySlug(getDb(), slug) || null) : D.currentEvent();
      return json(res, 200, { event: D.publicEvent(ev), current: !!ev && ev.id === D.currentEvent()?.id });
    }

    // ---------------------------------------------------------------- invitées : porte d'entrée OBLIGATOIRE puis panier serveur
    if (route === 'POST guest/identify') {
      if (limited(req, 'identify', 240, 60_000)) throw new EventError('rate_limited', 'Beaucoup de demandes en même temps. Veuillez réessayer dans un instant.', { status: 429 });
      if (req.headers['x-mg-guest'] !== '1') throw new EventError('csrf', 'Requête non autorisée', { status: 403 });
      const b = await readJson(req, 4_000);
      const r = G.identify({ firstName: b.firstName, lastName: b.lastName, email: b.email, phone: b.phone, requirePhone: true, slug: b.slug || null });
      res.setHeader('Set-Cookie', guestCookie(r.cookie, r.maxAge));
      return json(res, 201, { guest: G.guestPublic(r.session), event: D.publicEvent(D.eventRow(getDb(), r.session.event_id)) });
    }
    if (route === 'GET guest/me') {
      const s = G.guestOf(req); if (!s) return json(res, 200, { guest: null });   // sans session : 200 « guest: null » (la page renvoie vers la porte d'entrée, sans erreur dans la console)
      G.touch(s); return json(res, 200, { guest: G.guestPublic(s), cart: G.getCart(s), event: D.publicEvent(D.eventRow(getDb(), s.event_id)) }); }
    if (route === 'PUT guest/me') { const s = guest(req, { write: true }); const b = await readJson(req, 4_000); return json(res, 200, { guest: G.guestPublic(G.updateIdentity(s, b)) }); }
    if (route === 'POST guest/logout') { G.logout(G.guestOf(req)); res.setHeader('Set-Cookie', guestCookie('', 0)); return json(res, 200, { ok: true }); }
    if (route === 'GET guest/qr.svg') {   // QR individuel de la cliente (référence C-xxx) : il reste dans son interface
      const s = guest(req); if (!s.ref) return json(res, 404, { erreur: 'Référence absente', code: 'no_ref' });
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'private, no-store' }); return res.end(qrSvg(G.clientQrText(s.ref)));
    }
    if (route === 'GET guest/cart') { const s = guest(req); return json(res, 200, { cart: G.getCart(s) }); }
    if (route === 'PUT guest/cart') {
      const s = guest(req, { write: true }); if (limited(req, 'cart', 240, 60_000, `s${s.id}`)) throw new EventError('rate_limited', 'Trop de requêtes.', { status: 429 });
      const b = await readJson(req, 20_000); return json(res, 200, { cart: G.replaceCart(s, b.items) });
    }
    let gm;
    if ((gm = /^(PUT|DELETE) guest\/cart\/items\/([^/]{1,80})$/.exec(route))) {
      const s = guest(req, { write: true }); if (limited(req, 'cart', 240, 60_000, `s${s.id}`)) throw new EventError('rate_limited', 'Trop de requêtes.', { status: 429 });
      const sku = decodeURIComponent(gm[2]); const b = gm[1] === 'PUT' ? await readJson(req, 2_000) : { qty: 0 };
      return json(res, 200, { cart: G.setItem(s, sku, b.qty, b.couleur || '') });
    }
    // catalogue et disponibilités : réservés aux invitées identifiées (aucune API privée avant la porte d'entrée)
    if (route === 'GET availability') { const s = guest(req); G.touch(s); return json(res, 200, D.availability()); }
    if (route === 'GET catalogue') {
      const s = guest(req); G.touch(s);
      const c = D.eventCatalogue(showProvisional());
      return jsonZ(req, res, 200, { ...c, collections: getCollections().map((x) => ({ id: x.id, nom: x.nom, nomSvg: nomSvg(x.nom) })), products: c.products.map((p) => ({ ...p, nomSvg: nomSvg(p.nom) })) });
    }
    if (route === 'POST reservations') {
      const s = guest(req, { write: true });
      if (limited(req, 'resa', 300, 60_000)) throw new EventError('rate_limited', 'Trop de tentatives, réessayez dans un instant.', { status: 429 });
      const b = await readJson(req);
      const r = D.createReservation({ session: s, phone: b.phone, notifyPref: b.notifyPref, whatsapp: b.whatsapp, sameNumber: b.sameNumber !== false, idemKey: b.idemKey, cartVersion: b.cartVersion, requireContact: true });
      return json(res, r.replay ? 200 : 201, { token: r.token, replay: r.replay, pass: withSvg(D.getPass(r.token)) });
    }
    if (route === 'POST pass') {
      const b = await readJson(req); const tk = String(b.token || '');
      if (limited(req, 'pass-ip', 6000, 60_000) || limited(req, 'pass', 60, 60_000, tk.slice(0, 16) || 'x')) throw new EventError('rate_limited', 'Trop de requêtes.', { status: 429 });
      return jsonZ(req, res, 200, { pass: withSvg(D.getPass(tk), b.svg !== false) });
    }
    if (route === 'POST pass/cancel') {
      if (limited(req, 'cancel', 120, 60_000)) throw new EventError('rate_limited', 'Trop de requêtes.', { status: 429 });
      const b = await readJson(req); return json(res, 200, { pass: withSvg(D.customerCancel(b.token)) });
    }

    // ---------------------------------------------------------------- personnel : session
    if (route === 'POST staff/login') {
      if (limited(req, 'login', 12, 60_000)) throw new EventError('rate_limited', 'Trop de tentatives.', { status: 429 });
      const b = await readJson(req); const s = A.login(b.username, b.password);
      const pu = A.publicUser(s.user); const staffCk = `${A.COOKIE}=${s.cookie}; HttpOnly; SameSite=Strict; Path=/event; Max-Age=${s.maxAge}${secureCookie() ? '; Secure' : ''}`;
      res.setHeader('Set-Cookie', pu.roles.includes('administration') ? [staffCk, adminCookie()] : staffCk);   // administration : ouvre aussi l'admin de la boutique (espace unique, 10/12/2026)
      return json(res, 200, { user: pu });
    }
    if (route === 'POST staff/logout') { A.logout(COOKIE_RE.exec(req.headers.cookie || '')?.[1]); res.setHeader('Set-Cookie', [`${A.COOKIE}=; HttpOnly; SameSite=Strict; Path=/event; Max-Age=0`, adminCookieClear]); return json(res, 200, { ok: true }); }
    if (route === 'GET staff/session') { const u = staffOf(req); return json(res, 200, u ? { user: A.publicUser(u), event: D.publicEvent(D.currentEvent()) } : { user: null }); }   // sans session : 200 « user: null » (pas d'erreur dans la console du navigateur)
    if (route === 'GET staff/me') { const u = A.requireRole(staffOf(req), 'preparation', 'caisse', 'vente', 'administration'); return json(res, 200, { user: A.publicUser(u), event: D.publicEvent(D.currentEvent()) }); }
    if (route === 'GET staff/stream') {
      guard(req, ['preparation', 'caisse', 'administration', 'vente']);
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write('retry: 3000\n\n'); sse.add(res); req.on('close', () => sse.delete(res)); return true;
    }

    // ---------------------------------------------------------------- vente assistée (vendeuses : Claire, Magali)
    if (sub.startsWith('vente/')) {
      const u = guard(req, ['vente'], { write: req.method !== 'GET' });
      if (route === 'GET vente/catalogue') { const c = D.eventCatalogue(showProvisional()); return jsonZ(req, res, 200, { ...c, collections: getCollections().map((x) => ({ id: x.id, nom: x.nom })) }); }
      if (route === 'GET vente/availability') return json(res, 200, D.availability());
      if (route === 'GET vente/clients') return json(res, 200, { results: V.findClients(url.searchParams.get('q')) });
      if (route === 'POST vente/clients') { const b = await readJson(req, 4_000); return json(res, 201, V.createClient(b, u)); }
      if (route === 'GET vente/client') return json(res, 200, V.clientView(Number(url.searchParams.get('id'))));
      if (route === 'GET vente/client-qr.svg') { const c = V.clientView(Number(url.searchParams.get('id'))); res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'private, no-store' }); return res.end(qrSvg(c.qrText || c.client.ref || '')); }
      if (route === 'POST vente/scan') { const b = await readJson(req, 4_000); return json(res, 200, V.byCode(b.code)); }
      if (route === 'PUT vente/cart') { const b = await readJson(req, 4_000); return json(res, 200, V.setCartItem(b, u)); }
      if (route === 'POST vente/validate') { const b = await readJson(req, 4_000); return json(res, 201, V.validate(b, u)); }
      if (route === 'POST vente/take-over') { const b = await readJson(req, 2_000); return json(res, 200, V.takeOver(Number(b.id), u)); }
      if (route === 'GET vente/mine') return json(res, 200, { orders: V.mine(u) });
      return json(res, 404, { erreur: 'Route inconnue', code: 'not_found' });
    }

    // ---------------------------------------------------------------- préparation
    if (route === 'GET staff/queue') { const u = guard(req, ['preparation', 'caisse', 'vente']); const q = D.listQueue(); return jsonZ(req, res, 200, { ...q, reservations: q.reservations.map((r) => vue(r, u)) }); }
    if (route === 'POST staff/claim') { const u = guard(req, ['preparation'], { write: true }); const b = await readJson(req); return json(res, 200, { reservation: vue(D.claim(Number(b.id), u), u) }); }
    if (route === 'POST staff/ready') { const u = guard(req, ['preparation'], { write: true }); const b = await readJson(req); return json(res, 200, { reservation: vue(D.markReady(Number(b.id), b.location, u), u) }); }
    if (route === 'POST staff/release') { const u = guard(req, ['preparation'], { write: true }); const b = await readJson(req); D.releaseClaim(Number(b.id), u, { admin: A.hasRole(u, 'administration') }); return json(res, 200, { ok: true }); }
    // messages à la cliente : WhatsApp assisté (lien remis au geste, journalisé) et renvoi d'e-mail
    if (route === 'POST staff/whatsapp/open') { const u = guard(req, ['preparation', 'caisse', 'vente'], { write: true }); const b = await readJson(req); return json(res, 200, N.whatsappFor(b.id, u)); }
    if (route === 'POST staff/whatsapp/mark') {
      const u = guard(req, ['preparation', 'caisse', 'vente'], { write: true }); const b = await readJson(req);
      if (!['sent', 'failed'].includes(b.status)) throw new EventError('invalid', 'État inconnu', { status: 422 });
      N.markWhatsapp(Number(b.id), b.status, u); return json(res, 200, { reservation: vue(D.getStaffView(b.id), u) });
    }
    if (route === 'POST staff/notify/resend') { const u = guard(req, ['caisse', 'vente'], { write: true }); const b = await readJson(req); return json(res, 200, { queued: N.resend(Number(b.id), u), reservation: D.getStaffView(b.id) }); }
    if (route === 'POST staff/note') { const u = guard(req, ['caisse', 'vente'], { write: true }); const b = await readJson(req); return json(res, 200, { reservation: D.setInternalNote(Number(b.id), b.note, u) }); }
    if (route === 'POST staff/unready') { const u = guard(req, ['preparation'], { write: true }); const b = await readJson(req); D.unmarkReady(Number(b.id), u); return json(res, 200, { ok: true }); }
    if (route === 'POST staff/return') { const u = guard(req, ['preparation'], { write: true }); const b = await readJson(req); D.returnToStock(Number(b.id), u); return json(res, 200, { ok: true }); }

    // ---------------------------------------------------------------- caisse
    if (route === 'POST staff/reservation') { const u = guard(req, ['caisse', 'preparation', 'vente'], { write: true }); const b = await readJson(req); return json(res, 200, { reservation: vue(D.getStaffView(b.id), u) }); }
    if (route === 'POST staff/resolve') { const u = guard(req, ['caisse', 'vente'], { write: true }); const b = await readJson(req); return json(res, 200, { reservation: D.resolve({ token: b.token, id: b.id }, u) }); }
    if (route === 'POST staff/scan') { const u = guard(req, ['caisse', 'vente'], { write: true }); const b = await readJson(req); return json(res, 200, { reservation: D.scan({ ref: b.ref, token: b.token, id: b.id }, u) }); }
    if (route === 'GET staff/order-qr.svg') {           // QR du numéro de commande : le scanner avec un téléphone ouvre la commande à la caisse
      guard(req, ['caisse', 'preparation', 'administration', 'vente']); const r = getDb().prepare('SELECT ref FROM reservations WHERE id = ?').get(Number(url.searchParams.get('id')));
      if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
      const origin = process.env.EVENT_PUBLIC_URL ? N.baseUrl() : `http://${req.headers.host || 'localhost'}`;
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' }); return res.end(qrSvg(`${origin}/event/staff/caisse?o=${encodeURIComponent(r.ref)}`));
    }
    if (route === 'GET staff/invoice') { guard(req, ['caisse', 'preparation', 'administration', 'vente']); const inv = N.invoiceFor(url.searchParams.get('id')); return json(res, 200, { invoice: { number: inv.number, ref: inv.ref, totalCents: inv.totalCents, methode: inv.methode, client: inv.client, html: inv.html, text: inv.text } }); }
    if (route === 'POST staff/invoice/send') { const u = guard(req, ['caisse'], { write: true }); const b = await readJson(req); return json(res, 200, { reservation: N.sendInvoice(Number(b.id), u, { resend: !!b.resend }), mailMode: config.mailMode }); }
    if (route === 'GET staff/invoice.pdf') { guard(req, ['caisse', 'administration', 'vente']); return pdfOut(res, N.invoicePdfOf(Number(url.searchParams.get('id'))), `Facture-${url.searchParams.get('id')}.pdf`); }
    if (route === 'POST staff/search') { const u = guard(req, ['caisse', 'vente'], { write: true }); const b = await readJson(req); return json(res, 200, { results: D.searchReservations(b.q, u) }); }
    if (route === 'POST staff/cashin/start') { const u = guard(req, ['caisse'], { write: true }); const b = await readJson(req); return json(res, 200, { reservation: D.startCashin(Number(b.id), u) }); }
    if (route === 'POST staff/cashin/confirm') {
      const u = guard(req, ['caisse'], { write: true }); const b = await readJson(req);
      const r = D.confirmPayment({ id: Number(b.id), method: b.method, amountCents: b.amountCents, reference: b.reference, idemKey: b.idemKey }, u);
      if (!r.replay && D.currentEvent()?.mode === 'live') for (const sku of r.soldOut) {   // « plus en stock » : e-mail à la boutique si plus rien nulle part
        const p = getDb().prepare('SELECT * FROM produits WHERE ref = ?').get(sku); if (p && p.stock === 0) mail.send(mail.templates.stockEpuise(rowToProduct(p), { enAttente: 0 }));
      }
      // facture PDF automatique dès l'approbation du paiement (e-mail : PDF joint + lien sécurisé). Un échec d'envoi n'annule jamais le paiement.
      let invoice = null; let reservation = r.reservation;
      if (!r.replay) N.smsPaiement(r.reservation.id);   // SMS « paiement reçu » dès l'encaissement (11/12/2026)
      if (!r.replay) {
        try { reservation = vue(N.sendInvoice(Number(b.id), u), u); invoice = { sent: true, mailMode: config.mailMode }; }
        catch (e) { try { N.issueInvoice(Number(b.id)); } catch { /* */ } invoice = { sent: false, erreur: e.message, code: e.code }; reservation = D.getStaffView(Number(b.id)); }
      }
      return json(res, 200, { reservation, replay: r.replay, soldOut: r.soldOut, invoice });
    }
    if (route === 'POST staff/cashin/fail') { const u = guard(req, ['caisse'], { write: true }); const b = await readJson(req); return json(res, 200, { reservation: D.failPayment(Number(b.id), b.reason, u) }); }
    if (route === 'POST staff/invoice/whatsapp') { const u = guard(req, ['caisse'], { write: true }); const b = await readJson(req); return json(res, 200, N.invoiceWhatsapp(Number(b.id), u)); }
    if (route === 'POST staff/handover') { const u = guard(req, ['caisse'], { write: true }); const b = await readJson(req); return json(res, 200, { reservation: D.handover(Number(b.id), u) }); }
    if (route === 'POST staff/extend') { const u = guard(req, ['caisse', 'vente'], { write: true }); const b = await readJson(req); return json(res, 200, { reservation: D.extend(Number(b.id), u, b.reason) }); }

    // ---------------------------------------------------------------- MAGALAÏ Live (fondatrice : rôle « administration » uniquement, lecture seule)
    if (sub.startsWith('live/')) {
      const u = guard(req, [], { write: req.method !== 'GET' }); A.requireRole(u, 'administration');
      if (route === 'GET live/snapshot') return jsonZ(req, res, 200, L.snapshot());
      if (route === 'GET live/export/invitees.csv') { res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="magalai-invitees.csv"', 'Cache-Control': 'no-store' }); return res.end(L.guestsCsv()); }
      return json(res, 404, { erreur: 'Route inconnue', code: 'not_found' });
    }

    // ---------------------------------------------------------------- administration (rôle « administration » uniquement)
    if (sub.startsWith('admin/')) return await handleAdmin(req, res, url, route, sub);
    return json(res, 404, { erreur: 'Route inconnue', code: 'not_found' });
  } catch (e) { return fail(res, e); }
}

async function handleAdmin(req, res, url, route, sub) {
  const write = req.method !== 'GET'; const u = guard(req, [], { write });   // hasRole(user) sans rôle requis → administration seulement
  A.requireRole(u, 'administration');
  const ev = D.currentEvent();
  if (route === 'GET admin/overview') return jsonZ(req, res, 200, { ...D.overview(), parcours: L.parcoursVente(), user: A.publicUser(u), qrPublicUrl: process.env.EVENT_PUBLIC_URL || null });
  if (route === 'GET admin/invoices') return json(res, 200, { invoices: N.listInvoices() });
  if (route === 'POST admin/invoice/resend') { const b = await readJson(req); return json(res, 200, { reservation: N.sendInvoice(Number(b.id), u, { resend: true }), mailMode: config.mailMode }); }
  if (route === 'POST admin/invoice/whatsapp') { const b = await readJson(req); return json(res, 200, N.invoiceWhatsapp(Number(b.id), u)); }
  if (route === 'GET admin/journal') return json(res, 200, { journal: D.journal(300) });
  if (route === 'GET admin/users') return json(res, 200, { users: A.listStaff() });
  if (route === 'POST admin/users') { const b = await readJson(req); if (b.id) { A.updateStaff(Number(b.id), b, u); } else A.createStaff(b, u); return json(res, 200, { users: A.listStaff() }); }
  if (route === 'POST admin/event/create') { const b = await readJson(req); return json(res, 201, { id: D.createEvent(b, u) }); }
  if (route === 'POST admin/event/update') { const b = await readJson(req); D.updateEvent(Number(b.id || ev?.id), b, u); return json(res, 200, D.overview()); }
  if (route === 'POST admin/event/open') { const b = await readJson(req); D.openEvent(Number(b.id || ev?.id), u, { allocation: b.allocation || null }); return json(res, 200, D.overview()); }
  if (route === 'POST admin/event/close') { const b = await readJson(req); const r = D.closeEvent(Number(b.id || ev?.id), u, { force: !!b.force }); return json(res, 200, { ...r, overview: D.overview() }); }
  if (route === 'POST admin/event/reset-rehearsal') { const b = await readJson(req); D.resetRehearsal(Number(b.id || ev?.id), u); return json(res, 200, D.overview()); }
  if (route === 'POST admin/stock-soiree') { const b = await readJson(req); D.setStockSoiree(ev.id, String(b.sku), { boutique: b.boutique, vendues: b.vendues }, u); return json(res, 200, D.overview()); }   // 16/12/2026
  if (route === 'POST admin/stock-couleurs') { const b = await readJson(req); D.setVenduesCouleurs(ev.id, String(b.sku), b.couleurs || {}, u); return json(res, 200, D.overview()); }   // 16/12/2026 : vendues par couleur
  if (route === 'POST admin/link-stock') { const b = await readJson(req); const r = D.linkRehearsalStock(Number(b.id || ev?.id), u); return json(res, 200, { ...r, overview: D.overview() }); }   // 15/12/2026 : répétition ouverte → stock lié à la boutique
  if (route === 'POST admin/prix') { const b = await readJson(req); D.setPrix(String(b.sku), b.prix, u); return json(res, 200, D.overview()); }   // 16/12/2026 : prix boutique + vente privée
  if (route === 'POST admin/allocate') { const b = await readJson(req); return json(res, 200, { stock: D.setAllocation(ev.id, String(b.sku), b.qty, u) }); }
  if (route === 'POST admin/cancel') { const b = await readJson(req); D.cancelReservation(Number(b.id), b.reason, u, { force: !!b.force }); return json(res, 200, D.overview()); }
  if (route === 'POST admin/replace-item') { const b = await readJson(req); const out = D.replaceItem(Number(b.id), { itemId: b.itemId, sku: String(b.sku || ''), prix: b.prix, qty: b.qty, reason: b.reason }, u); let facture = false; try { facture = N.refreshInvoice(Number(b.id)); } catch { /* la correction est faite ; la facture se régénère au prochain envoi */ } return json(res, 200, { ...out, invoiceRefreshed: facture, overview: D.overview() }); }   // 15/12/2026 : remplacer une pièce dans une commande
  if (route === 'POST admin/refund') { const b = await readJson(req); D.refund(Number(b.id), b.reason, u); return json(res, 200, D.overview()); }
  if (route === 'POST admin/restock') { const b = await readJson(req); if (b.restock === false) D.writeOffAfterRefund(Number(b.id), b.note, u); else D.restockAfterRefund(Number(b.id), u); return json(res, 200, D.overview()); }
  if (route === 'POST admin/manual-sale') { const b = await readJson(req); D.manualSale(b, u); return json(res, 200, D.overview()); }
  if (route === 'POST admin/anonymize') { const b = await readJson(req); return json(res, 200, { anonymized: D.anonymizeOlderThan(Number(b.days ?? 0), u) }); }
  if (route === 'POST admin/purge-tokens') { const b = await readJson(req); return json(res, 200, { purged: D.purgeTokens(Number(b.id || ev?.id), u) }); }
  let m;
  if ((m = /^admin\/export\/([a-z]+)\.csv$/.exec(sub))) {
    const csv = D.exportCsv(m[1]);
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="magalai-${m[1]}.csv"`, 'Cache-Control': 'no-store' }); return res.end(csv);
  }
  if ((m = /^admin\/qr-public\.(svg|png)$/.exec(sub))) {
    const target = url.searchParams.get('url') || process.env.EVENT_PUBLIC_URL || '';
    if (!/^https:\/\/[^\s]+$/.test(target) && !(config.dev && /^http:\/\/(localhost|127\.0\.0\.1)/.test(target))) throw new EventError('url_required', 'Renseignez l’URL HTTPS définitive du site événementiel (elle n’est pas encore connue)', { status: 422 });
    if (m[1] === 'svg') { res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Content-Disposition': 'attachment; filename="magalai-qr-public.svg"' }); return res.end(qrSvg(target)); }
    res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Disposition': 'attachment; filename="magalai-qr-public.png"' }); return res.end(qrPng(target, { minSize: 2400 }));
  }
  return json(res, 404, { erreur: 'Route inconnue', code: 'not_found' });
}
