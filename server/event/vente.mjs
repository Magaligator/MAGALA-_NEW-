// Vente assistée (07/12/2026) — l'écran unique des vendeuses (Claire, Magali), intégré à la plateforme existante.
//  · Une cliente s'identifie seule (porte d'entrée : prénom, nom, e-mail) OU la vendeuse la saisit : même session, même référence C-xxx, même QR.
//  · La vendeuse et la cliente partagent le MÊME panier serveur (event_carts) : aucun stock n'est réservé avant la validation.
//  · Ajouter une pièce : direct, sans case d'accord depuis le 10/12/2026 (chaque ajout est journalisé). La validation passe par createReservation (même règle que la cliente).
//  · La vendeuse est associée à la cliente puis à sa commande : elle est prévenue quand la préparation marque la commande prête.
import { getDb } from '../db.mjs';
import * as D from './domain.mjs';
import * as G from './guest.mjs';

const { EventError, tx, norm } = D;
const asStaff = (u) => ({ type: 'staff', id: u.id, name: u.display_name });

/** Session (cliente) de l'événement en cours, ou erreur */
function sessionOf(d, id) {
  const s = d.prepare('SELECT * FROM event_sessions WHERE id = ?').get(Number(id));
  const ev = D.currentEvent(d);
  if (!s || !ev || s.event_id !== ev.id) throw new EventError('not_found', 'Cliente introuvable pour cette vente privée', { status: 404 });
  if (s.revoked_at) throw new EventError('revoked', 'Cette fiche cliente a été fermée', { status: 409 });
  return s;
}
/** Associe la vendeuse à la cliente si personne ne l'accompagne encore (jamais de vol silencieux d'une cliente suivie par une collègue) */
function associer(d, s, u, force = false) {
  if (s.seller_id && s.seller_id !== u.id && !force) return;
  if (s.seller_id === u.id) return;
  d.prepare('UPDATE event_sessions SET seller_id = ?, seller_name = ? WHERE id = ?').run(u.id, u.display_name, s.id);
  d.prepare("UPDATE reservations SET seller_id = ?, seller_name = ? WHERE session_id = ? AND state = 'active'").run(u.id, u.display_name, s.id);
  D.audit(d, asStaff(u), 'vente.associate', 'session', s.id, { ref: s.ref, from: s.seller_name || null }, s.event_id);
}

/** Fiche complète : identité, panier partagé, commandes (avec état de préparation), texte du QR */
export function clientView(id) {
  return tx((d) => {
    const t = D.nowMs(); D.expireInTx(d, t);
    const s = sessionOf(d, id); const ev = D.eventRow(d, s.event_id);
    const cart = G.getCart(s);
    const rs = d.prepare('SELECT * FROM reservations WHERE session_id = ? ORDER BY id DESC').all(s.id);
    const items = new Map(); for (const r of rs) items.set(r.id, d.prepare('SELECT sku, name, collection, unit_cents AS unitCents, qty, image, couleur FROM reservation_items WHERE reservation_id = ? ORDER BY id').all(r.id));
    return { client: { id: s.id, ref: s.ref, firstName: s.first_name, lastName: s.last_name, email: s.email, phone: s.phone || '', sellerId: s.seller_id ?? null, sellerName: s.seller_name || null, createdBy: s.created_by || 'guest', identifiedAt: s.identified_at, lastActivityAt: s.last_activity_at },
      cart, orders: rs.map((r) => D.staffView(r, items.get(r.id), ev, t)), qrText: s.ref ? G.clientQrText(s.ref) : null, serverNow: t };
  });
}

/** La vendeuse saisit elle-même la cliente : nouvelle session (référence + QR immédiats), vendeuse associée */
export function createClient(input, u) {
  const r = G.identify({ firstName: input.firstName, lastName: input.lastName, email: input.email, phone: input.phone, slug: null, staff: u });
  return clientView(r.session.id);
}

/** Recherche : prénom, nom, référence C-xxx, numéro de commande R-xxx ou e-mail (insensible aux accents) */
export function findClients(q) {
  const d = getDb(); const ev = D.currentEvent(d); if (!ev) return [];
  const raw = String(q || '').trim().slice(0, 60); const n = norm(raw); if (!n) return [];
  const ref = /^c-?(\d{1,4})$/i.exec(raw.replace(/\s/g, '')); const cmd = /^r-?(\d{1,4})$/i.exec(raw.replace(/\s/g, ''));
  let rows;
  if (ref) rows = d.prepare('SELECT * FROM event_sessions WHERE event_id = ? AND ref = ?').all(ev.id, `C-${ref[1].padStart(3, '0')}`);
  else if (cmd) rows = d.prepare('SELECT s.* FROM event_sessions s JOIN reservations r ON r.session_id = s.id WHERE s.event_id = ? AND r.ref = ?').all(ev.id, `R-${cmd[1].padStart(3, '0')}`);
  else rows = d.prepare(`SELECT * FROM event_sessions WHERE event_id = ? AND revoked_at IS NULL AND (first_name_norm LIKE ? OR last_name_norm LIKE ? OR (first_name_norm || ' ' || last_name_norm) LIKE ? OR lower(email) LIKE ?) ORDER BY last_activity_at DESC LIMIT 30`)
    .all(ev.id, `%${n}%`, `%${n}%`, `%${n}%`, `%${raw.toLowerCase()}%`);
  return rows.map((s) => {
    const last = d.prepare('SELECT ref, state, prep_state, pay_state, handover_state, unpack_at FROM reservations WHERE session_id = ? ORDER BY id DESC LIMIT 1').get(s.id);
    const c = d.prepare("SELECT COALESCE(SUM(ci.qty), 0) AS n FROM event_cart_items ci JOIN event_carts c ON c.id = ci.cart_id WHERE c.session_id = ? AND c.status = 'active'").get(s.id).n;
    return { id: s.id, ref: s.ref, firstName: s.first_name, lastName: s.last_name, sellerName: s.seller_name || null, cartPairs: c, lastOrder: last ? { ref: last.ref, state: last.state, prepState: last.prep_state, payState: last.pay_state, handoverState: last.handover_state, unpack: !!last.unpack_at } : null };
  });
}

/** Scan d'un QR : celui de la cliente (…/event/staff/vente?c=C-001 ou « C-001 ») ou celui d'une commande (…?o=R-012) */
export function byCode(code) {
  const txt = String(code || '').trim().slice(0, 300);
  const c = /[?&]c=(C-?\d{1,4})\b/i.exec(txt)?.[1] || (/^C-?\d{1,4}$/i.test(txt) ? txt : null);
  const o = /[?&]o=(R-?\d{1,4})\b/i.exec(txt)?.[1] || (/^R-?\d{1,4}$/i.test(txt) ? txt : null);
  const hit = findClients(c || o || '');
  if ((!c && !o) || !hit.length) throw new EventError('unknown_code', 'QR inconnu : ce n’est ni la référence d’une cliente ni un numéro de commande de cette vente privée', { status: 404 });
  return clientView(hit[0].id);
}

/** Panier partagé : quantité absolue d'une création. Ajout direct par la vendeuse (journalisé). */
export function setCartItem({ id, sku, qty, consent, couleur }, u) {
  const d = getDb(); const s = sessionOf(d, id);
  // 10/12/2026 : plus de case « accord de la cliente » — la vendeuse ajoute directement (chaque ajout reste journalisé)
  G.setItem(s, sku, qty, couleur || '');
  tx((dd) => { associer(dd, dd.prepare('SELECT * FROM event_sessions WHERE id = ?').get(s.id), u); D.audit(dd, asStaff(u), 'vente.cart', 'session', s.id, { ref: s.ref, sku: String(sku), couleur: couleur ? String(couleur).slice(0, 40) : undefined, qty: Number(qty), consent: consent === true }, s.event_id); });
  return clientView(s.id);
}

/** Validation par la vendeuse : la commande part en préparation (même règle et mêmes messages que si la cliente validait) */
export function validate({ id, phone, notifyPref, whatsapp, sameNumber, idemKey, cartVersion }, u) {
  const d = getDb(); const s = sessionOf(d, id);
  tx((dd) => associer(dd, s, u));
  const r = D.createReservation({ session: d.prepare('SELECT * FROM event_sessions WHERE id = ?').get(s.id), seller: u, phone, notifyPref, whatsapp, sameNumber: sameNumber !== false, idemKey, cartVersion, requireContact: true, phoneOptional: notifyPref !== 'sms' });   // e-mail choisi : téléphone facultatif
  return { ...clientView(s.id), reservationId: r.reservationId, replay: r.replay };
}

/** Reprendre une cliente suivie par une collègue (geste explicite, journalisé) */
export const takeOver = (id, u) => { tx((d) => associer(d, sessionOf(d, id), u, true)); return clientView(id); };

/** Commandes de la vendeuse (suivi + alerte « prête ») */
export function mine(u) {
  return tx((d) => {
    const t = D.nowMs(); D.expireInTx(d, t); const ev = D.currentEvent(d); if (!ev) return [];
    return d.prepare('SELECT * FROM reservations WHERE event_id = ? AND seller_id = ? ORDER BY id DESC LIMIT 100').all(ev.id, u.id)
      .map((r) => D.staffView(r, d.prepare('SELECT sku, name, collection, unit_cents AS unitCents, qty, image, couleur FROM reservation_items WHERE reservation_id = ? ORDER BY id').all(r.id), ev, t));
  });
}
