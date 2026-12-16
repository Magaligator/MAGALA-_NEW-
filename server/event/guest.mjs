// Vente privée — invitées : identification OBLIGATOIRE (prénom, nom, e-mail) puis panier tenu par le serveur.
//  · Session opaque : jeton aléatoire de 256 bits dans un cookie HttpOnly signé ; seul son condensé (sha256) est en base.
//  · L'identité est DÉCLARATIVE : aucune fusion entre sessions, aucun accès à d'autres commandes sur simple correspondance d'e-mail.
//  · Le panier ne bloque JAMAIS le stock : seule la validation (createReservation) réserve, en une transaction.
//  · Activité enregistrée : identification, présence sur la page (au plus une fois par minute), panier, réservation — aucun suivi de navigation.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { getDb } from '../db.mjs';
import { config } from '../config.mjs';
import * as D from './domain.mjs';
import { couleurDe, couleurEpuisee } from '../../public/assets/js/teintes.js';

const { EventError, nowMs, tx, norm, NAME_RE, EMAIL_RE, cleanTxt } = D;
export const COOKIE = 'mgguest';
const SESSION_MS = 18 * 3600 * 1000;               // une soirée entière, même après minuit
const MAX_LINES = 20; const MAX_QTY = 10;
const COOKIE_RE = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`);
const sha = (s) => createHash('sha256').update(String(s)).digest('hex');
const sign = (v) => createHmac('sha256', config.sessionSecret).update(`guest|${v}`).digest('base64url');

/** Contrôle des trois champs (mêmes règles que l'écran) ; renvoie toutes les erreurs d'un coup */
/** Téléphone (11/12/2026) : obligatoire à la porte d'entrée de la cliente ; facultatif quand une vendeuse saisit la cliente */
const telOk = (v) => { const n = String(v || '').replace(/\D/g, '').length; return n >= 9 && n <= 15; };
export function checkIdentity({ firstName, lastName, email, phone }, { requirePhone = false } = {}) {
  const f = { firstName: cleanTxt(firstName, 40), lastName: cleanTxt(lastName, 40), email: cleanTxt(email, 120).toLowerCase(), phone: cleanTxt(phone, 30) };
  const bad = [];
  if (!NAME_RE.test(f.firstName)) bad.push('firstName');
  if (!NAME_RE.test(f.lastName)) bad.push('lastName');
  if (!EMAIL_RE.test(f.email) || f.email.length > 120) bad.push('email');
  if ((requirePhone || f.phone) && !telOk(f.phone)) bad.push('phone');
  if (bad.length) throw new EventError('invalid_identity', 'Merci de compléter vos informations', { status: 422, details: { fields: bad } });
  return f;
}

/** Événement auquel on peut s'identifier : celui du lien (slug) s'il est l'événement en cours, sinon l'événement en cours */
function eventFor(d, slug) {
  const cur = D.currentEvent(d);
  const ev = slug ? D.eventBySlug(d, slug) : cur;
  if (!ev) throw new EventError('no_event', 'Cette vente privée est introuvable', { status: 404 });
  const ph = D.phase(ev);
  if (ph === 'closed') throw new EventError('closed', 'La vente privée est terminée', { status: 403 });
  if (!cur || ev.id !== cur.id || ph === 'draft' || ph === 'none') throw new EventError('not_open', 'La vente privée n’est pas encore ouverte', { status: 403 });
  return ev;
}

/** Identification réussie → nouvelle session (jamais de reprise d'une autre session) */
export function identify(input) {
  const f = checkIdentity(input, { requirePhone: !!input.requirePhone });
  return tx((d) => {
    const t = nowMs(); const ev = eventFor(d, input.slug);
    const sid = randomBytes(32).toString('base64url');
    const r = d.prepare(`INSERT INTO event_sessions (token_hash, event_id, first_name, first_name_norm, last_name, last_name_norm, email, phone, identified_at, last_activity_at, expires_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(sha(sid), ev.id, f.firstName, norm(f.firstName), f.lastName, norm(f.lastName), f.email, f.phone || null, t, t, t + SESSION_MS);
    const id = Number(r.lastInsertRowid); assignRef(d, id, ev.id, input.staff || null);
    D.audit(d, input.staff ? { type: 'staff', id: input.staff.id, name: input.staff.display_name } : { type: 'customer', name: f.firstName }, input.staff ? 'vente.client_create' : 'guest.identify', 'session', id, null, ev.id);   // ni e-mail ni nom de famille dans le journal
    D.pushSignal('guest', id);
    return { cookie: `${sid}.${sign(sid)}`, maxAge: SESSION_MS / 1000, session: d.prepare('SELECT * FROM event_sessions WHERE id = ?').get(id) };
  });
}

/** Référence individuelle (C-001…) attribuée dès l'identification — imprimée dans le QR de la cliente ; ne réserve aucun stock */
function assignRef(d, id, eventId, staff) {
  const n = d.prepare('SELECT COUNT(*) AS n FROM event_sessions WHERE event_id = ? AND ref IS NOT NULL').get(eventId).n + 1;
  d.prepare("UPDATE event_sessions SET ref = ?, created_by = ?, seller_id = ?, seller_name = ? WHERE id = ?").run(`C-${String(n).padStart(3, '0')}`, staff ? 'staff' : 'guest', staff?.id ?? null, staff?.display_name ?? null, id);
}
/** Lien du QR de la cliente : ouvre sa fiche dans l'écran des vendeuses (réservé au personnel connecté) */
export const clientQrText = (ref) => `${(process.env.EVENT_PUBLIC_URL || config.publicUrl || `http://localhost:${config.port}`).replace(/\/$/, '').replace(/\/event(\/[a-z0-9-]*)?\/?$/, '')}/event/staff/vente?c=${encodeURIComponent(ref)}`;
/** Session valide pour l'événement EN COURS, ou null (jeton inconnu, signature fausse, expirée, révoquée, autre événement) */
export function sessionFromCookie(value) {
  const [sid, sig] = String(value || '').split('.'); if (!sid || !sig) return null;
  try { const good = Buffer.from(sign(sid)); const got = Buffer.from(sig); if (good.length !== got.length || !timingSafeEqual(good, got)) return null; } catch { return null; }
  const d = getDb(); const s = d.prepare('SELECT * FROM event_sessions WHERE token_hash = ?').get(sha(sid));
  if (!s || s.revoked_at || s.expires_at <= nowMs()) return null;
  const cur = D.currentEvent(d); if (!cur || cur.id !== s.event_id) return null;
  return s;
}
export const guestOf = (req) => sessionFromCookie(COOKIE_RE.exec(req.headers.cookie || '')?.[1]);
export function requireGuest(req) {
  const s = guestOf(req);
  if (!s) throw new EventError('identification_required', 'Merci de vous identifier pour accéder à la vente privée', { status: 401 });
  return s;
}
/** Présence : au plus une écriture par minute et par session */
export function touch(s) {
  const t = nowMs(); if (t - s.last_activity_at < 60000) return;
  getDb().prepare('UPDATE event_sessions SET last_activity_at = ? WHERE id = ? AND last_activity_at < ?').run(t, s.id, t - 60000);
}
export function logout(s) {
  if (!s) return;
  tx((d) => { d.prepare('UPDATE event_sessions SET revoked_at = ? WHERE id = ?').run(nowMs(), s.id); D.audit(d, { type: 'customer', name: s.first_name }, 'guest.logout', 'session', s.id, null, s.event_id); D.pushSignal('guest', s.id); });
}
/** Correction EXPLICITE par l'invitée de son identité déclarée (les commandes déjà validées gardent leur copie) */
export function updateIdentity(s, input) {
  const f = checkIdentity(input);
  return tx((d) => {
    const phone = input.phone !== undefined ? (f.phone || null) : (s.phone || null);   // téléphone gardé s'il n'est pas renvoyé
    d.prepare('UPDATE event_sessions SET first_name = ?, first_name_norm = ?, last_name = ?, last_name_norm = ?, email = ?, phone = ?, last_activity_at = ? WHERE id = ?').run(f.firstName, norm(f.firstName), f.lastName, norm(f.lastName), f.email, phone, nowMs(), s.id);
    D.audit(d, { type: 'customer', name: f.firstName }, 'guest.update', 'session', s.id, null, s.event_id); D.pushSignal('guest', s.id);
    return d.prepare('SELECT * FROM event_sessions WHERE id = ?').get(s.id);
  });
}
export const guestPublic = (s) => ({ firstName: s.first_name, lastName: s.last_name, email: s.email, phone: s.phone || '', identifiedAt: s.identified_at, ref: s.ref || null });

// ------------------------------------------------------------------ panier (« Mes coups de cœur »)
const activeCart = (d, s) => d.prepare("SELECT * FROM event_carts WHERE session_id = ? AND status = 'active'").get(s.id);
function cartView(d, s) {
  const c = activeCart(d, s); if (!c) return { items: [], version: 0, updatedAt: null };
  return { items: d.prepare('SELECT sku, couleur, qty FROM event_cart_items WHERE cart_id = ? ORDER BY added_at, sku, couleur').all(c.id), version: c.version, updatedAt: c.updated_at };
}
export const getCart = (s) => cartView(getDb(), s);

/** La création fait-elle partie du catalogue de la soirée ? (renvoie sa disponibilité) */
function inCatalogue(d, ev, sku) {
  const a = D.availabilityMap(d, ev.id).get(String(sku));
  const p = d.prepare('SELECT actif FROM produits WHERE ref = ?').get(String(sku));
  if (!a || !p?.actif || a.allocated === 0) throw new EventError('unknown_sku', 'Cette création ne fait pas partie de la vente privée', { status: 404 });
  return a;
}
function writable(d, s) {
  const ev = D.eventRow(d, s.event_id); const ph = D.phase(ev);
  if (!['open', 'before'].includes(ph)) throw new EventError(ph === 'closed' ? 'closed' : 'not_open', ph === 'closed' ? 'La vente privée est terminée' : 'La vente privée n’est pas encore ouverte', { status: 403 });
  return ev;
}
function ensureCart(d, s, t) {
  let c = activeCart(d, s);
  if (!c) { const r = d.prepare("INSERT INTO event_carts (event_id, session_id, status, version, created_at, updated_at) VALUES (?,?,'active',0,?,?)").run(s.event_id, s.id, t, t); c = d.prepare('SELECT * FROM event_carts WHERE id = ?').get(Number(r.lastInsertRowid)); }
  return c;
}
const bump = (d, s, c, t) => { d.prepare('UPDATE event_carts SET version = version + 1, updated_at = ? WHERE id = ?').run(t, c.id); d.prepare('UPDATE event_sessions SET last_activity_at = ? WHERE id = ?').run(t, s.id); D.pushSignal('cart', c.id); };
const qtyOf = (v) => { const q = Math.floor(Number(v)); if (!Number.isFinite(q) || q < 0 || q > MAX_QTY) throw new EventError('invalid_quantity', `Quantité : de 0 à ${MAX_QTY} paires par création`, { status: 422 }); return q; };

/** Quantité ABSOLUE d'une création (0 = retirer). On ne peut pas dépasser la disponibilité du moment ; on peut toujours réduire. */
/** Couleur choisie (10/12/2026) : seulement une couleur de la pièce (« Bleu »), sinon '' */
export const couleurOf = (d, sku, couleur) => {
  if (!couleur) return ''; const p = d.prepare('SELECT images, couleurs_epuisees FROM produits WHERE ref = ?').get(String(sku)); if (!p) return '';
  if (couleurEpuisee(p, couleur)) throw new D.EventError('couleur_epuisee', `Cette couleur (${couleur}) n’est plus disponible.`, { status: 409 });
  return couleurDe(p, couleur);
};
export function setItem(s, sku, qty, couleur = '') {
  const q = qtyOf(qty);
  return tx((d) => {
    const t = nowMs(); const ev = writable(d, s); D.expireInTx(d, t);
    const c = ensureCart(d, s, t); const k = couleurOf(d, sku, couleur);
    const cur = d.prepare('SELECT qty FROM event_cart_items WHERE cart_id = ? AND sku = ? AND couleur = ?').get(c.id, String(sku), k);
    if (q === 0) { if (cur) { d.prepare('DELETE FROM event_cart_items WHERE cart_id = ? AND sku = ? AND couleur = ?').run(c.id, String(sku), k); bump(d, s, c, t); } return cartView(d, s); }
    const a = inCatalogue(d, ev, sku);
    const autres = d.prepare('SELECT COALESCE(SUM(qty), 0) AS n FROM event_cart_items WHERE cart_id = ? AND sku = ? AND couleur != ?').get(c.id, String(sku), k).n;   // les autres couleurs de la même création
    if (q > (cur?.qty || 0) && q + autres > a.available) throw new EventError('unavailable', 'Toutes les paires disponibles sont déjà dans votre sélection', { status: 409, details: { sku: String(sku), available: a.available } });
    if (!cur && d.prepare('SELECT COUNT(*) AS n FROM event_cart_items WHERE cart_id = ?').get(c.id).n >= MAX_LINES) throw new EventError('cart_full', `Au plus ${MAX_LINES} créations différentes par sélection`, { status: 422 });
    if (cur) d.prepare('UPDATE event_cart_items SET qty = ?, updated_at = ? WHERE cart_id = ? AND sku = ? AND couleur = ?').run(q, t, c.id, String(sku), k);
    else d.prepare('INSERT INTO event_cart_items (cart_id, sku, couleur, qty, added_at, updated_at) VALUES (?,?,?,?,?,?)').run(c.id, String(sku), k, q, t, t);
    if (!cur || cur.qty !== q) bump(d, s, c, t);
    return cartView(d, s);
  });
}
/** Remplace toute la sélection (« ajuster à la disponibilité », reprise d'une sélection expirée). Les créations indisponibles sont ignorées et signalées. */
export function replaceCart(s, items) {
  const list = Array.isArray(items) ? items : [];
  return tx((d) => {
    const t = nowMs(); const ev = writable(d, s); D.expireInTx(d, t);
    const c = ensureCart(d, s, t); const merged = new Map(); const skipped = [];
    for (const it of list.slice(0, 50)) { const q = qtyOf(it?.qty); if (!it?.sku || !q) continue; let col; try { col = couleurOf(d, it.sku, it.couleur); } catch { skipped.push({ sku: String(it.sku), couleur: it.couleur, available: 0 }); continue; }   // couleur épuisée : la ligne est ignorée
      const key = JSON.stringify([String(it.sku), col]); merged.set(key, Math.min(MAX_QTY, (merged.get(key) || 0) + q)); }
    if (merged.size > MAX_LINES) throw new EventError('cart_full', `Au plus ${MAX_LINES} créations différentes par sélection`, { status: 422 });
    d.prepare('DELETE FROM event_cart_items WHERE cart_id = ?').run(c.id);
    const pris = new Map();   // déjà gardé pour cette création (toutes couleurs)
    for (const [key, q] of merged) {
      const [sku, couleur] = JSON.parse(key);
      let a; try { a = inCatalogue(d, ev, sku); } catch { skipped.push({ sku, couleur, available: 0 }); continue; }
      const deja = pris.get(sku) || 0; const keep = Math.max(0, Math.min(q, a.available - deja)); if (keep < q) skipped.push({ sku, couleur, available: Math.max(0, a.available - deja) });
      if (keep > 0) { d.prepare('INSERT INTO event_cart_items (cart_id, sku, couleur, qty, added_at, updated_at) VALUES (?,?,?,?,?,?)').run(c.id, sku, couleur, keep, t, t); pris.set(sku, deja + keep); }
    }
    bump(d, s, c, t);
    return { ...cartView(d, s), skipped };
  });
}
