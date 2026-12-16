// MAGALAÏ — vente privée : règles métier (stock, réservations, préparation, caisse, administration).
// Tout passe par des transactions SQLite (BEGIN IMMEDIATE) : aucune double vente, aucun stock négatif.
//   physique = allocated - sold          (unités non vendues de l'allocation événementielle)
//   réservé  = réservations actives      (y compris encaissement en cours)
//   disponible = physique - réservé
// Les états sont séparés : réservation · préparation · paiement · remise. Montants en centimes entiers.
import { EventEmitter } from 'node:events';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { getDb } from '../db.mjs';
import { config } from '../config.mjs';
import { teintes, couleurDe, imagesVisibles } from '../../public/assets/js/teintes.js';
import { normalizePhone } from '../sms.mjs';

export const bus = new EventEmitter(); bus.setMaxListeners(200);
let clock = () => Date.now();
export const setClock = (fn) => { clock = fn || (() => Date.now()); };
export const nowMs = () => clock();

export class EventError extends Error {
  constructor(code, message, { status = 409, details = null } = {}) { super(message || code); this.code = code; this.status = status; this.details = details; }
}
export const ROLES = ['preparation', 'caisse', 'vente', 'administration'];   // vente : vendeuses (vente assistée) — 07/12/2026
/** « À déballer » : minutes annoncées à la cliente pour venir régler (information ; aucune remise en stock automatique à leur fin) */
export const UNPACK_MINUTES = 10;
/** Emplacement unique (caché) : les zones de retrait ne sont plus montrées dans les interfaces (07/12/2026) */
export const DEFAULT_ZONE = 'Retrait';
export const METHODS = ['card', 'twint', 'cash'];
export const TIMINGS = ['now', 'later', 'help'];

const sha = (s) => createHash('sha256').update(String(s)).digest('hex');
export const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// ------------------------------------------------------------------ transactions + signaux
let pending = [];
export function tx(fn) {
  const d = getDb();
  d.exec('BEGIN IMMEDIATE');
  let out;
  try { out = fn(d); d.exec('COMMIT'); } catch (e) { pending = []; try { d.exec('ROLLBACK'); } catch { /* */ } throw e; }
  const q = pending; pending = [];
  for (const s of q) bus.emit('change', s);
  return out;
}
const signal = (kind, id = null) => pending.push({ kind, id, at: nowMs() });
/** Signal temps réel émis APRÈS la validation de la transaction en cours (aucune donnée personnelle : type + identifiant) */
export const pushSignal = (kind, id = null) => signal(kind, id);

export function audit(d, actor, action, entity = null, entityId = null, details = null, eventId = null) {
  d.prepare('INSERT INTO audit_log (at, event_id, actor_type, actor_id, actor_name, action, entity, entity_id, details) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(nowMs(), eventId, actor?.type || 'system', actor?.id ?? null, actor?.name ?? null, action, entity, entityId, details == null ? null : JSON.stringify(details));
}
const SYSTEM = { type: 'system', name: 'système' };
const asStaff = (u) => ({ type: 'staff', id: u.id, name: u.display_name || u.name || u.username });

// ------------------------------------------------------------------ événement
export const eventRow = (d, id) => d.prepare('SELECT * FROM events WHERE id = ?').get(id);
export function mustEvent(d, id) { const e = eventRow(d, id); if (!e) throw new EventError('no_event', 'Événement introuvable', { status: 404 }); return e; }
/** Événement courant : l'ouvert, sinon le prochain brouillon, sinon le dernier */
export function currentEvent(d = getDb()) {
  return d.prepare("SELECT * FROM events WHERE status = 'open'").get()
    || d.prepare("SELECT * FROM events WHERE status = 'draft' ORDER BY starts_at LIMIT 1").get()
    || d.prepare('SELECT * FROM events ORDER BY id DESC LIMIT 1').get() || null;
}
/** Phase vue par le public : none | draft | before | open | closed */
export function phase(ev, t = nowMs()) {
  if (!ev) return 'none';
  if (ev.status === 'draft') return 'draft';
  if (ev.status === 'closed') return 'closed';
  if (ev.mode === 'rehearsal') return 'open';
  return t < ev.starts_at ? 'before' : t > ev.ends_at ? 'closed' : 'open';
}
export function publicEvent(ev, t = nowMs()) {
  if (!ev) return { phase: 'none', serverNow: t };
  return { id: ev.id, slug: ev.slug, name: ev.name, venue: ev.venue, timezone: ev.timezone, startsAt: ev.starts_at, endsAt: ev.ends_at, phase: phase(ev, t), rehearsal: ev.mode === 'rehearsal',
    prepMinutes: ev.ready_minutes ?? 10, pickupMinutes: ev.pickup_minutes ?? 30, expiryWarnMinutes: ev.expiry_warn_minutes ?? 5, prepAlertMinutes: ev.prep_alert_minutes ?? 10, prepMaxMinutes: ev.prep_max_minutes ?? 20, serverNow: t };
}
/** Réglages de l'événement (cahier v1.0) : préparation ≈ 10 min (objectif, jamais automatique), 30 min pour récupérer après « prête » */
export const settingsOf = (ev) => ({
  prepMinutes: ev?.ready_minutes ?? 10, pickupMinutes: ev?.pickup_minutes ?? 30, prepAlertMinutes: ev?.prep_alert_minutes ?? 10, prepMaxMinutes: ev?.prep_max_minutes ?? 20,
  cartInactiveMinutes: ev?.cart_inactive_minutes ?? 15, expiryWarnMinutes: ev?.expiry_warn_minutes ?? 5,
});
/** Avant le clic « prête », une commande n'a PAS d'échéance : on range une date très lointaine (fin de l'événement + 24 h), jamais affichée */
const noDeadline = (ev, t) => Math.max(Number(ev?.ends_at) || t, t) + 24 * 3600000;
export const eventBySlug = (d, slug) => d.prepare('SELECT * FROM events WHERE slug = ?').get(String(slug || '').toLowerCase());
export function ensureDefaultEvent() {
  return tx((d) => {
    if (d.prepare('SELECT 1 FROM events LIMIT 1').get()) return null;
    const r = d.prepare("INSERT INTO events (slug, name, venue, starts_at, ends_at, mode, status, created_at) VALUES (?,?,?,?,?,?,?,?)")
      .run('vente-privee-2026-12-11', 'Vente privée MAGALAÏ', 'Salle Faguillon, Cologny (Suisse)', Date.parse('2026-12-11T20:00:00+01:00'), Date.parse('2026-12-12T01:00:00+01:00'), 'live', 'draft', nowMs());
    d.prepare("UPDATE events SET stock_mode = 'shared' WHERE id = ?").run(Number(r.lastInsertRowid));   // événement réel : stock lié à la boutique
    audit(d, SYSTEM, 'event.create_default', 'event', Number(r.lastInsertRowid), null, Number(r.lastInsertRowid));
    return Number(r.lastInsertRowid);
  });
}
export function createEvent(f, actor) {
  return tx((d) => {
    const slug = String(f.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-') || `evenement-${nowMs()}`;
    const mode = f.mode === 'rehearsal' ? 'rehearsal' : 'live';
    // 15/12/2026 : à sa demande, une répétition créée depuis l'administration partage le stock de la boutique (stockMode 'shared') ; sans ce choix explicite elle reste en lot séparé
    const stockMode = mode === 'rehearsal' ? (f.stockMode === 'shared' ? 'shared' : 'isolated') : (f.stockMode === 'isolated' ? 'isolated' : 'shared');
    const r = d.prepare('INSERT INTO events (slug, name, venue, starts_at, ends_at, mode, stock_mode, status, hold_minutes, reminder_minutes, extension_minutes, max_extensions, help_option, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(slug, String(f.name || 'Vente privée MAGALAÏ').slice(0, 80), String(f.venue || '').slice(0, 120), Number(f.startsAt), Number(f.endsAt), mode, stockMode, 'draft',
        Number(f.holdMinutes || 45), Number(f.reminderMinutes || 35), Number(f.extensionMinutes ?? 15), Number(f.maxExtensions ?? 1), f.helpOption === false ? 0 : 1, nowMs());
    audit(d, asStaff(actor), 'event.create', 'event', Number(r.lastInsertRowid), { slug, mode, stockMode }, Number(r.lastInsertRowid));
    return Number(r.lastInsertRowid);
  });
}
export function updateEvent(id, f, actor) {
  return tx((d) => {
    const ev = mustEvent(d, id); if (ev.status === 'closed') throw new EventError('closed', 'Événement clôturé');
    const num = (v, dflt, min = 0) => (v == null || v === '' ? dflt : Math.max(min, Math.floor(Number(v))));
    d.prepare('UPDATE events SET name=?, venue=?, starts_at=?, ends_at=?, hold_minutes=?, reminder_minutes=?, extension_minutes=?, max_extensions=?, help_option=?, cashin_alert_minutes=?, pickup_zones=? WHERE id=?')
      .run(String(f.name ?? ev.name).slice(0, 80), String(f.venue ?? ev.venue ?? '').slice(0, 120), num(f.startsAt, ev.starts_at), num(f.endsAt, ev.ends_at), num(f.holdMinutes, ev.hold_minutes, 1),
        num(f.reminderMinutes, ev.reminder_minutes, 1), num(f.extensionMinutes, ev.extension_minutes), num(f.maxExtensions, ev.max_extensions), f.helpOption == null ? ev.help_option : (f.helpOption ? 1 : 0),
        num(f.cashinAlertMinutes, ev.cashin_alert_minutes, 1), Array.isArray(f.pickupZones) ? JSON.stringify(f.pickupZones.map((z) => String(z).slice(0, 30)).filter(Boolean)) : ev.pickup_zones, id);
    if (f.readyMinutes != null) d.prepare('UPDATE events SET ready_minutes = ? WHERE id = ?').run(num(f.readyMinutes, 10, 1), id);
    // délais du cahier v1.0 : retrait après « prête », alertes de préparation, panier inactif, échéance proche
    for (const [k, col, min] of [['pickupMinutes', 'pickup_minutes', 5], ['prepAlertMinutes', 'prep_alert_minutes', 1], ['prepMaxMinutes', 'prep_max_minutes', 1], ['cartInactiveMinutes', 'cart_inactive_minutes', 1], ['expiryWarnMinutes', 'expiry_warn_minutes', 1]]) {
      if (f[k] != null && f[k] !== '') d.prepare(`UPDATE events SET ${col} = ? WHERE id = ?`).run(Math.min(240, num(f[k], ev[col], min)), id);
    }
    if (f.stockMode && ev.status === 'draft' && ev.mode === 'live' && ['shared', 'isolated'].includes(f.stockMode)) d.prepare('UPDATE events SET stock_mode = ? WHERE id = ?').run(f.stockMode, id);   // modifiable seulement avant l'ouverture
    audit(d, asStaff(actor), 'event.update', 'event', id, f, id); signal('event', id);
    return eventRow(d, id);
  });
}

// ------------------------------------------------------------------ inventaire
/** Stock LIÉ : physique = stock de la boutique (en direct) ; réservé = réservations actives de l'événement, y compris « À déballer » après le délai
 *  (les pièces restent retenues jusqu'au clic « Remettre en stock » de la préparation, jamais libérées par une minuterie) ; vendu = ventes de l'événement (information) */
function sharedAvailability(d, eventId) {
  const rows = d.prepare(`SELECT p.ref AS sku, p.stock AS pool,
      COALESCE((SELECT SUM(ri.qty) FROM reservation_items ri JOIN reservations r ON r.id = ri.reservation_id WHERE r.event_id = :e AND ri.sku = p.ref AND r.state = 'active'), 0) AS reserved,
      COALESCE((SELECT SUM(ri.qty) FROM reservation_items ri JOIN reservations r ON r.id = ri.reservation_id WHERE r.event_id = :e AND ri.sku = p.ref AND r.pay_state = 'paid'), 0)
        + COALESCE((SELECT a.qty FROM event_sold_adjust a WHERE a.event_id = :e AND a.sku = p.ref), 0) AS sold   -- + corrections manuelles (16/12/2026)
    FROM produits p WHERE p.actif = 1`).all({ e: eventId });
  const m = new Map();
  for (const r of rows) m.set(r.sku, { allocated: r.pool + r.sold, sold: r.sold, reserved: r.reserved, physical: r.pool, available: Math.max(0, r.pool - r.reserved) });
  return m;
}
/** Une pièce figure au catalogue de l'événement : lot séparé = seulement si allouée ; stock lié = toutes les pièces actives, même épuisées */
const inEvent = (ev, a) => !!a && (ev?.stock_mode === 'shared' || a.allocated > 0);
export function availabilityMap(d, eventId) {
  if (eventRow(d, eventId)?.stock_mode === 'shared') return sharedAvailability(d, eventId);
  const rows = d.prepare(`SELECT i.sku, i.allocated, i.sold,
      COALESCE((SELECT SUM(ri.qty) FROM reservation_items ri JOIN reservations r ON r.id = ri.reservation_id
                WHERE r.event_id = i.event_id AND ri.sku = i.sku AND r.state = 'active'), 0) AS reserved
    FROM event_inventory i WHERE i.event_id = ?`).all(eventId);
  const m = new Map();
  for (const r of rows) { const physical = r.allocated - r.sold; m.set(r.sku, { allocated: r.allocated, sold: r.sold, reserved: r.reserved, physical, available: Math.max(0, physical - r.reserved) }); }
  return m;
}
const productBySku = (d, sku) => { const p = d.prepare('SELECT ref, slug, nom, collection, type, prix, stock, images, actif, provisoire, couleurs, matiere, pierre, finition, couleurs_epuisees FROM produits WHERE ref = ?').get(sku); return p ? { ...p, nomComplet: nomComplet(d, p) } : p; };
/** Finition affichée (« dorée », « argentée ») quand plusieurs pièces actives portent le même prénom (ex. Daniela) — sinon null */
export const LIB_FINITION = (f) => String(f || '').trim().toLowerCase().replace(/^doré$/, 'dorée').replace(/^argenté$/, 'argentée');
export function finitionDistincte(d, p) {
  if (!p?.finition) return null;
  return d.prepare('SELECT COUNT(*) AS n FROM produits WHERE lower(nom) = lower(?) AND actif = 1').get(p.nom).n > 1 ? LIB_FINITION(p.finition) : null;
}
/** Nom d'une pièce sur les commandes, l'écran de préparation, la caisse et la facture : « Daniela (dorée) » */
export const nomComplet = (d, p) => { const f = finitionDistincte(d, p); return f ? `${p.nom} (${f})` : p.nom; };
/** Photo d'une couleur (version 480 px des photos studio) — null si la pièce n'a qu'une couleur */
const imgCouleur = (p, nom) => { if (!nom) return null; try { const t = teintes(p).find((x) => x.nom === nom); const im = t && (t.vues[0] || t.porte); return im ? im.src.replace(/(\/img\/ivoire\/.+)\.webp$/, '$1-480.webp') : null; } catch { return null; } };
/** Couleurs proposées à la soirée : { nom, fond, image } (rien si la pièce n'a qu'une couleur) */
const teintesSoiree = (p, hide) => { try { return teintes(p).filter((t) => !t.epuisee).map((t) => ({ nom: t.nom, fond: t.fond, image: hide ? null : imgCouleur(p, t.nom) })); } catch { return []; } };
const imgOf = (p) => { try { const im = imagesVisibles(p)[0]; return im ? im.src.replace('ensemble.webp', 'mini.webp') : null; } catch { return null; } };
const cents = (prix) => Math.round(Number(prix) * 100);

/** Allocation à l'ouverture : live = unités retirées du stock de la boutique ; répétition = copie sans toucher au stock réel */
export function openEvent(id, actor, { allocation = null } = {}) {
  return tx((d) => {
    const ev = mustEvent(d, id);
    if (ev.status !== 'draft') throw new EventError('bad_state', 'Cet événement n’est pas en brouillon');
    if (d.prepare("SELECT 1 FROM events WHERE status = 'open'").get()) throw new EventError('already_open', 'Un autre événement est déjà ouvert');
    for (const p of ev.stock_mode === 'shared' ? [] : d.prepare('SELECT ref, stock FROM produits WHERE actif = 1').all()) {   // stock lié : rien à allouer, la boutique et l'événement partagent le même stock
      const want = allocation ? Math.max(0, Math.min(Math.floor(Number(allocation[p.ref] ?? 0)), p.stock)) : p.stock;
      d.prepare('INSERT INTO event_inventory (event_id, sku, allocated) VALUES (?,?,?) ON CONFLICT(event_id, sku) DO UPDATE SET allocated = excluded.allocated').run(id, p.ref, want);
      if (ev.mode === 'live' && want > 0) {
        d.prepare('UPDATE produits SET stock = stock - ? WHERE ref = ?').run(want, p.ref);
        d.prepare('INSERT INTO mouvements_stock (slug, delta, stock_apres, raison, ref, created_at) SELECT slug, ?, stock, ?, ?, ? FROM produits WHERE ref = ?').run(-want, 'allocation événement', ev.slug, new Date().toISOString(), p.ref);
      }
    }
    d.prepare("UPDATE events SET status = 'open', opened_at = ? WHERE id = ?").run(nowMs(), id);
    audit(d, asStaff(actor), 'event.open', 'event', id, { mode: ev.mode, stockMode: ev.stock_mode }, id); signal('event', id);
    return eventRow(d, id);
  });
}
export function setAllocation(id, sku, qty, actor) {
  return tx((d) => {
    const ev = mustEvent(d, id); if (ev.status !== 'open') throw new EventError('bad_state', 'L’événement doit être ouvert');
    if (ev.stock_mode === 'shared') throw new EventError('shared_stock', 'Le stock est lié à la boutique : modifiez-le dans l’administration de la boutique (il est partagé en direct)');
    const p = productBySku(d, sku); if (!p) throw new EventError('unknown_sku', 'SKU inconnu', { status: 404 });
    const inv = d.prepare('SELECT allocated, sold FROM event_inventory WHERE event_id = ? AND sku = ?').get(id, sku) || { allocated: 0, sold: 0 };
    const av = availabilityMap(d, id).get(sku) || { reserved: 0 };
    const target = Math.floor(Number(qty));
    if (!(target >= 0)) throw new EventError('invalid', 'Quantité invalide', { status: 422 });
    if (target < inv.sold + av.reserved) throw new EventError('below_committed', `Impossible de descendre sous ${inv.sold + av.reserved} (vendues + réservées)`, { details: { min: inv.sold + av.reserved } });
    const delta = target - inv.allocated;
    if (ev.mode === 'live' && delta !== 0) {
      if (delta > 0 && p.stock < delta) throw new EventError('web_stock_short', 'Stock boutique insuffisant pour cette allocation', { details: { webStock: p.stock } });
      d.prepare('UPDATE produits SET stock = stock - ? WHERE ref = ?').run(delta, sku);
      d.prepare('INSERT INTO mouvements_stock (slug, delta, stock_apres, raison, ref, created_at) SELECT slug, ?, stock, ?, ?, ? FROM produits WHERE ref = ?').run(-delta, 'ajustement allocation', ev.slug, new Date().toISOString(), sku);
    }
    d.prepare('INSERT INTO event_inventory (event_id, sku, allocated) VALUES (?,?,?) ON CONFLICT(event_id, sku) DO UPDATE SET allocated = excluded.allocated').run(id, sku, target);
    audit(d, asStaff(actor), 'stock.allocate', 'sku', null, { sku, from: inv.allocated, to: target }, id); signal('stock', id);
    return availabilityMap(d, id).get(sku);
  });
}
/** Onglet Stock (16/12/2026) : « Boutique » (pièces mises en vente pour la soirée, vendues comprises) et « Vendues » modifiables.
 *  Disponibles = Boutique − Vendues − réservées. Corriger « Vendues » ne crée ni n'annule AUCUN paiement (la vente de secours, elle, en crée un) ; 0 est permis.
 *  Stock lié : le stock du site devient Boutique − Vendues. Lot séparé : allocation et vendues du lot (le stock réel n'est touché qu'en mode réel). */
export const setStockSoiree = (id, sku, vals = {}, actor) => tx((d) => stockSoireeTx(d, id, sku, vals, actor));
function stockSoireeTx(d, id, sku, { boutique = null, vendues = null } = {}, actor) {
  {
    const ev = mustEvent(d, id); if (ev.status !== 'open') throw new EventError('bad_state', 'L’événement doit être ouvert pour corriger le stock');
    const p = productBySku(d, sku); if (!p) throw new EventError('unknown_sku', 'SKU inconnu', { status: 404 });
    const a = availabilityMap(d, id).get(sku) || { allocated: 0, sold: 0, reserved: 0 };
    const payees = d.prepare("SELECT COALESCE(SUM(ri.qty), 0) AS n FROM reservation_items ri JOIN reservations r ON r.id = ri.reservation_id WHERE r.event_id = ? AND ri.sku = ? AND r.pay_state = 'paid'").get(id, sku).n;
    const V = vendues == null || vendues === '' ? a.sold : Math.floor(Number(vendues));
    // 15/12/2026 : seule « Vendues » est saisie → « Boutique » est relevé automatiquement s'il ne suffit plus (vendues + retenues)
    const B = boutique == null || boutique === '' ? Math.max(a.allocated, V) : Math.floor(Number(boutique));   // 15/12 soir : seule « Vendues » saisie → « Boutique » suit pour rester ≥ Vendues
    if (!(B >= 0) || !(V >= 0)) throw new EventError('invalid', 'Quantité invalide', { status: 422 });
    // 15/12/2026 : « Vendues » peut descendre jusqu'à 0, même sous les ventes payées à la caisse : la saisie de l'administratrice fait foi (correction manuelle, journalisée)
    if (B < V) throw new EventError('below_sold', `« Boutique » ne peut pas être inférieur à « Vendues » (${V})`, { details: { min: V } });   // 15/12 soir : les commandes en cours ne bloquent plus la saisie (elle fait foi)
    const iso = new Date().toISOString();
    if (ev.stock_mode === 'shared') {
      d.prepare('INSERT INTO event_sold_adjust (event_id, sku, qty) VALUES (?,?,?) ON CONFLICT(event_id, sku) DO UPDATE SET qty = excluded.qty').run(id, sku, V - payees);
      const pool = B - V; const delta = pool - p.stock;   // le stock du site = ce qui reste à vendre
      if (delta) {
        d.prepare('UPDATE produits SET stock = ?, updated_at = ? WHERE ref = ?').run(pool, iso, sku);
        d.prepare('INSERT INTO mouvements_stock (slug, delta, stock_apres, raison, ref, created_at) VALUES (?,?,?,?,?,?)').run(p.slug, delta, pool, 'correction stock vente privée', ev.slug, iso);
      }
    } else {
      const inv = d.prepare('SELECT allocated, sold FROM event_inventory WHERE event_id = ? AND sku = ?').get(id, sku) || { allocated: 0, sold: 0 };
      const delta = B - inv.allocated;
      if (ev.mode === 'live' && delta !== 0) {
        if (delta > 0 && p.stock < delta) throw new EventError('web_stock_short', `Stock de la boutique en ligne insuffisant (${p.stock} pièce(s))`, { details: { webStock: p.stock } });
        d.prepare('UPDATE produits SET stock = stock - ?, updated_at = ? WHERE ref = ?').run(delta, iso, sku);
        d.prepare('INSERT INTO mouvements_stock (slug, delta, stock_apres, raison, ref, created_at) SELECT slug, ?, stock, ?, ?, ? FROM produits WHERE ref = ?').run(-delta, 'ajustement allocation', ev.slug, iso, sku);
      }
      d.prepare('INSERT INTO event_inventory (event_id, sku, allocated, sold) VALUES (?,?,?,?) ON CONFLICT(event_id, sku) DO UPDATE SET allocated = excluded.allocated, sold = excluded.sold').run(id, sku, B, V);
    }
    audit(d, asStaff(actor), 'stock.correct', 'sku', null, { sku, boutique: [a.allocated, B], vendues: [a.sold, V] }, id); signal('stock', id);
    return availabilityMap(d, id).get(sku);
  }
}
/** « Vendues » par couleur (16/12/2026) : pour une pièce proposée en plusieurs couleurs, on précise combien de pièces de chaque couleur ont été vendues.
 *  payées = lignes de commande payées portant cette couleur ; ajustement = saisie manuelle (peut être négative). Le total « Vendues » de la pièce
 *  (donc le stock de la boutique) en est la somme + les ventes sans couleur précisée. */
function etatCouleurs(d, id, sku, p) {
  let noms = []; try { noms = teintes(p).map((t) => t.nom); } catch { /* pièce sans photos par couleur */ }
  if (!noms.length) return null;
  const payees = new Map(d.prepare("SELECT ri.couleur AS c, SUM(ri.qty) AS n FROM reservation_items ri JOIN reservations r ON r.id = ri.reservation_id WHERE r.event_id = ? AND ri.sku = ? AND r.pay_state = 'paid' AND ri.couleur IS NOT NULL AND ri.couleur != '' GROUP BY ri.couleur").all(id, sku).map((x) => [x.c, x.n]));
  const adj = new Map(d.prepare('SELECT couleur AS c, qty FROM event_sold_couleur WHERE event_id = ? AND sku = ?').all(id, sku).map((x) => [x.c, x.qty]));
  const liste = noms.map((nom) => ({ nom, payees: payees.get(nom) || 0, adj: adj.get(nom) || 0 })).map((c) => ({ ...c, vendues: Math.max(0, c.payees + c.adj) }));
  const total = availabilityMap(d, id).get(sku)?.sold ?? 0;
  return { liste, sansCouleur: Math.max(0, total - liste.reduce((n, c) => n + c.vendues, 0)) };
}
export function setVenduesCouleurs(id, sku, par, actor) {
  return tx((d) => {
    const p = productBySku(d, sku); if (!p) throw new EventError('unknown_sku', 'SKU inconnu', { status: 404 });
    const et = etatCouleurs(d, id, sku, p); if (!et) throw new EventError('no_colours', 'Cette pièce n’a qu’une couleur', { status: 422 });
    const neuf = new Map();
    for (const c of et.liste) { const v = par?.[c.nom]; const n = v == null || v === '' ? c.vendues : Math.floor(Number(v)); if (!(n >= 0) || n > 9999) throw new EventError('invalid', `Quantité invalide pour ${c.nom}`, { status: 422 }); neuf.set(c.nom, n); }
    const V = [...neuf.values()].reduce((n, x) => n + x, 0) + et.sansCouleur;
    stockSoireeTx(d, id, sku, { vendues: V }, actor);   // met à jour « Vendues », le stock de la boutique et le journal des mouvements
    for (const c of et.liste) d.prepare('INSERT INTO event_sold_couleur (event_id, sku, couleur, qty) VALUES (?,?,?,?) ON CONFLICT(event_id, sku, couleur) DO UPDATE SET qty = excluded.qty').run(id, sku, c.nom, neuf.get(c.nom) - c.payees);
    audit(d, asStaff(actor), 'stock.couleurs', 'sku', null, { sku, vendues: Object.fromEntries(neuf) }, id); signal('stock', id);
    return etatCouleurs(d, id, sku, p);
  });
}
/** Répétition ouverte en lot séparé → stock LIÉ à la boutique (15/12/2026) : le stock de la répétition (Boutique − Vendues) devient le stock réel de la boutique,
 *  puis les deux ne font plus qu'un (corriger l'un corrige l'autre). Réservé aux répétitions : le stock d'une répétition n'a jamais été retiré de la boutique,
 *  alors qu'un événement réel en lot séparé a mis des pièces de côté (les convertir effacerait le stock en ligne). */
export function linkRehearsalStock(id, actor) {
  return tx((d) => {
    const ev = mustEvent(d, id);
    if (ev.mode !== 'rehearsal') throw new EventError('not_rehearsal', 'Réservé aux répétitions', { status: 409 });
    if (ev.stock_mode === 'shared') throw new EventError('already_shared', 'Le stock est déjà lié à la boutique', { status: 409 });
    if (ev.status !== 'open') throw new EventError('bad_state', 'La répétition doit être ouverte', { status: 409 });
    const iso = new Date().toISOString(); const changes = [];
    for (const i of d.prepare('SELECT sku, allocated, sold FROM event_inventory WHERE event_id = ?').all(id)) {
      const p = d.prepare('SELECT slug, stock FROM produits WHERE ref = ? AND actif = 1').get(i.sku); if (!p) continue;
      const pool = Math.max(0, i.allocated - i.sold);
      const payees = d.prepare("SELECT COALESCE(SUM(ri.qty), 0) AS n FROM reservation_items ri JOIN reservations r ON r.id = ri.reservation_id WHERE r.event_id = ? AND ri.sku = ? AND r.pay_state = 'paid'").get(id, i.sku).n;
      d.prepare('INSERT INTO event_sold_adjust (event_id, sku, qty) VALUES (?,?,?) ON CONFLICT(event_id, sku) DO UPDATE SET qty = excluded.qty').run(id, i.sku, i.sold - payees);   // « Vendues » reste ce qu'elle était
      if (pool !== p.stock) {
        d.prepare('UPDATE produits SET stock = ?, updated_at = ? WHERE ref = ?').run(pool, iso, i.sku);
        d.prepare('INSERT INTO mouvements_stock (slug, delta, stock_apres, raison, ref, created_at) VALUES (?,?,?,?,?,?)').run(p.slug, pool - p.stock, pool, 'stock de la répétition → boutique', ev.slug, iso);
        changes.push({ sku: i.sku, from: p.stock, to: pool });
      }
    }
    d.prepare("UPDATE events SET stock_mode = 'shared' WHERE id = ?").run(id);
    audit(d, asStaff(actor), 'stock.link_rehearsal', 'event', id, { changed: changes.length, changes: changes.slice(0, 80) }, id); signal('stock', id); signal('event', id);
    return { changed: changes.length, changes };
  });
}
/** Prix de vente (16/12/2026) : un seul prix par pièce, pour la boutique en ligne ET la vente privée.
 *  Les commandes déjà validées gardent le prix enregistré au moment de la commande. */
export function setPrix(sku, prix, actor) {
  return tx((d) => {
    const p = productBySku(d, sku); if (!p) throw new EventError('unknown_sku', 'SKU inconnu', { status: 404 });
    const v = Math.round(Number(String(prix).replace(',', '.')) * 100) / 100;
    if (!(v > 0 && v <= 100000)) throw new EventError('invalid_price', 'Prix invalide', { status: 422 });
    if (Number(p.prix) === v) return v;   // inchangé : pas de nouvelle date
    const iso = new Date().toISOString();
    d.prepare('UPDATE produits SET prix = ?, updated_at = ?, prix_modifie_le = ? WHERE ref = ?').run(v, iso, iso, sku);
    const ev = currentEvent(d);
    audit(d, asStaff(actor), 'price.update', 'sku', null, { sku, from: p.prix, to: v }, ev?.id ?? null); signal('stock', ev?.id ?? null);
    return v;
  });
}
export function closeEvent(id, actor, { force = false } = {}) {
  return tx((d) => {
    const ev = mustEvent(d, id); if (ev.status !== 'open') throw new EventError('bad_state', 'L’événement n’est pas ouvert');
    if (d.prepare("SELECT 1 FROM reservations WHERE event_id = ? AND pay_state = 'in_progress'").get(id)) throw new EventError('cashin_in_progress', 'Un encaissement est en cours : confirmez-le ou annulez-le à la caisse avant de clôturer (même en forçant)');
    if (d.prepare('SELECT 1 FROM reservations WHERE event_id = ? AND restock_pending = 1').get(id)) throw new EventError('restock_pending', 'Un remboursement attend son contrôle physique : remettez les articles en stock ou constatez l’écart avant de clôturer');
    const active = d.prepare("SELECT * FROM reservations WHERE event_id = ? AND state = 'active'").all(id);
    if (active.length && !force) throw new EventError('active_reservations', `${active.length} réservation(s) active(s) : résolvez-les ou forcez la clôture`, { details: { count: active.length } });
    for (const r of active) finishReservation(d, r, 'cancelled', nowMs(), asStaff(actor), 'clôture de l’événement');
    const returned = [];
    for (const i of d.prepare('SELECT sku, allocated, sold FROM event_inventory WHERE event_id = ?').all(id)) {
      const left = i.allocated - i.sold;
      if (left > 0 && ev.mode === 'live') {
        d.prepare('UPDATE produits SET stock = stock + ? WHERE ref = ?').run(left, i.sku);
        d.prepare('INSERT INTO mouvements_stock (slug, delta, stock_apres, raison, ref, created_at) SELECT slug, ?, stock, ?, ?, ? FROM produits WHERE ref = ?').run(left, 'retour événement', ev.slug, new Date().toISOString(), i.sku);
        d.prepare('UPDATE event_inventory SET returned_to_web = ? WHERE event_id = ? AND sku = ?').run(left, id, i.sku);
        returned.push({ sku: i.sku, qty: left });
      }
    }
    d.prepare("UPDATE events SET status = 'closed', closed_at = ? WHERE id = ?").run(nowMs(), id);
    audit(d, asStaff(actor), 'event.close', 'event', id, { returned: returned.length, forced: force }, id); signal('event', id);
    return { returned };
  });
}
/** Répétition générale : efface toutes les données de test. Lot séparé : le stock réel n'a jamais été touché ; stock lié (15/12/2026) : les pièces des ventes de test sont remises dans le stock de la boutique */
export function resetRehearsal(id, actor) {
  return tx((d) => {
    const ev = mustEvent(d, id); if (ev.mode !== 'rehearsal') throw new EventError('not_rehearsal', 'Réservé aux répétitions');
    if (ev.stock_mode === 'shared') {   // les ventes de test ont baissé le vrai stock : on le rend (payées, ou remboursées dont la remise en stock n'a pas eu lieu)
      const iso = new Date().toISOString();
      for (const r of d.prepare("SELECT ri.sku, SUM(ri.qty) AS n FROM reservation_items ri JOIN reservations r ON r.id = ri.reservation_id WHERE r.event_id = ? AND (r.pay_state = 'paid' OR (r.pay_state = 'refunded' AND r.restock_pending = 1)) GROUP BY ri.sku").all(id)) {
        d.prepare('UPDATE produits SET stock = stock + ?, updated_at = ? WHERE ref = ?').run(r.n, iso, r.sku);
        d.prepare('INSERT INTO mouvements_stock (slug, delta, stock_apres, raison, ref, created_at) SELECT slug, ?, stock, ?, ?, ? FROM produits WHERE ref = ?').run(r.n, 'effacement répétition (ventes de test rendues)', ev.slug, iso, r.sku);
      }
    }
    d.prepare('DELETE FROM notifications WHERE reservation_id IN (SELECT id FROM reservations WHERE event_id = ?)').run(id);
    d.prepare('DELETE FROM payments WHERE reservation_id IN (SELECT id FROM reservations WHERE event_id = ?)').run(id);
    d.prepare('DELETE FROM reservation_items WHERE reservation_id IN (SELECT id FROM reservations WHERE event_id = ?)').run(id);
    d.prepare('DELETE FROM event_cart_items WHERE cart_id IN (SELECT id FROM event_carts WHERE event_id = ?)').run(id);   // invitées, paniers et notifications de test aussi
    d.prepare('DELETE FROM event_carts WHERE event_id = ?').run(id);
    d.prepare('DELETE FROM reservations WHERE event_id = ?').run(id);
    d.prepare('DELETE FROM event_sessions WHERE event_id = ?').run(id);
    d.prepare('UPDATE event_inventory SET sold = 0 WHERE event_id = ?').run(id);
    audit(d, asStaff(actor), 'rehearsal.reset', 'event', id, null, id); signal('event', id);
    return true;
  });
}

// ------------------------------------------------------------------ catalogue de l'événement (côté public)
/** Photos « provisoires » : jamais montrées en mode réel (pas d'images fictives pour des produits réels) ; visibles en répétition */
export const showProvisionalImages = (ev) => { const m = process.env.EVENT_PROVISIONAL_IMAGES || 'auto'; return m === 'show' || (m === 'auto' && ev?.mode === 'rehearsal'); };
/** Révision du catalogue : change si la liste des créations, un prix, une photo ou l'état de l'événement change → le client recharge alors le catalogue complet */
const revOf = (ev, rows) => createHash('sha1').update(JSON.stringify([ev?.id ?? null, ev?.status ?? null, ev?.mode ?? null, rows])).digest('hex').slice(0, 12);
/** Disponibilités seules (≈ 1 Ko) : interrogées toutes les 15 s par les invitées, à la place du catalogue complet */
export function availability() {
  const d = getDb(); const ev = currentEvent(d);
  if (!ev || ev.status === 'draft') return { event: publicEvent(ev), available: {}, rev: revOf(ev, []) };
  expireDue();
  const av = availabilityMap(d, ev.id); const hide = (p) => p.provisoire && !showProvisionalImages(ev);
  const rows = d.prepare('SELECT ref, prix, images, provisoire, couleurs_epuisees FROM produits WHERE actif = 1 ORDER BY ordre, rowid').all().filter((p) => inEvent(ev, av.get(p.ref))).map((p) => [p.ref, cents(p.prix), hide(p) ? 0 : (imgOf(p) ? 1 : 0)]);
  const available = {}; for (const [sku] of rows) available[sku] = av.get(sku).available;
  return { event: publicEvent(ev), available, rev: revOf(ev, rows) };
}
export function eventCatalogue(showProvisional) {
  const d = getDb(); const ev = currentEvent(d);
  if (!ev || ev.status === 'draft') return { products: [], event: publicEvent(ev), rev: revOf(ev, []) };
  const av = availabilityMap(d, ev.id);
  const rows = d.prepare('SELECT ref, slug, nom, collection, type, prix, images, provisoire, couleurs, matiere, pierre, description, finition, couleurs_epuisees FROM produits WHERE actif = 1 ORDER BY ordre, rowid').all();
  const products = [];
  for (const p of rows) {
    const a = av.get(p.ref); if (!inEvent(ev, a)) continue;   // stock lié : une pièce épuisée reste affichée « épuisée » (16/12/2026)
    const hide = p.provisoire && !showProvisional;
    products.push({ sku: p.ref, slug: p.slug, nom: p.nom, finition: finitionDistincte(d, p), collection: p.collection, type: p.type, priceCents: cents(p.prix), matiere: p.matiere, pierre: p.pierre, description: p.description,
      image: hide ? null : imgOf(p), teintes: teintesSoiree(p, hide), available: a.available });
  }
  return { products, event: publicEvent(ev), rev: revOf(ev, products.map((p) => [p.sku, p.priceCents, p.image ? 1 : 0])) };
}

// ------------------------------------------------------------------ réservations
export const NAME_RE = /^[\p{L}][\p{L}\p{M}'’.\- ]{0,39}$/u;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const cleanTxt = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
export const NOTIFY_PREFS = ['email', 'whatsapp', 'sms'];   // 'sms' : choisi par la vendeuse (11/12/2026)
const IDEM_RE = /^[A-Za-z0-9_-]{16,64}$/;
const deriveToken = (idemKey, salt) => createHmac('sha256', config.sessionSecret).update(`mg-pass|${idemKey}|${salt}`).digest('base64url');
const tokenHash = (t) => sha(`tok|${t}`);

/** Notification transactionnelle mise en file DANS la transaction (outbox) ; envoyée après validation par notify.mjs.
 *  Dédupliquée : une même étape d'une même commande ne produit jamais deux messages. WhatsApp = « assisté » : l'équipe l'envoie depuis son téléphone. */
export function queueNotification(d, r, kind, { channels = null, suffix = '' } = {}) {
  const t = nowMs(); const ids = [];
  // WhatsApp automatique (11/12/2026, WHATSAPP_MODE twilio ou simulation) : à partir de « prête », les messages de suivi partent par le canal
  // choisi par la cliente — WhatsApp OU e-mail (l'e-mail de secours part si le WhatsApp échoue). La confirmation « en préparation » reste un e-mail.
  const waAuto = config.whatsapp.mode !== 'assiste';
  const parWa = waAuto && kind !== 'created' && r.notify_pref === 'whatsapp' && !!normalizePhone(r.whatsapp || r.phone);
  const chans = channels || (waAuto
    ? [r.email && !parWa ? 'email' : null, parWa ? 'whatsapp' : null, normalizePhone(r.phone) ? 'sms' : null]
    : [r.email ? 'email' : null, kind !== 'created' && kind !== 'expired' && r.notify_pref === 'whatsapp' && r.whatsapp ? 'whatsapp' : null,
      normalizePhone(r.phone) ? 'sms' : null]).filter(Boolean);   // SMS automatique (11/12/2026) : à chaque étape, si le numéro est valable
  for (const ch of chans) {
    const u = d.prepare('INSERT OR IGNORE INTO notifications (reservation_id, kind, channel, status, dedup_key, created_at, updated_at) VALUES (?,?,?,?,?,?,?)')
      .run(r.id, kind, ch, 'queued', `${kind}:${r.id}:${ch}${suffix ? ':' + suffix : ''}`, t, t);
    if (u.changes) ids.push(Number(u.lastInsertRowid));
  }
  if (ids.length) signal('notification', r.id);
  return ids;
}
function finishReservation(d, r, newState, t, actor, reason) {
  const prep = r.prep_state === 'pending' ? 'returned' : (['preparing', 'ready'].includes(r.prep_state) ? 'return_required' : r.prep_state);
  d.prepare('UPDATE reservations SET state = ?, prep_state = ?, ended_at = ?, lock_until = NULL, version = version + 1 WHERE id = ?').run(newState, prep, t, r.id);
  if (newState === 'expired' && r.ready_at) queueNotification(d, r, 'expired');   // échéance réelle (après « prête ») : message d'information, aucune relance commerciale
  d.prepare("UPDATE notifications SET status = 'skipped', updated_at = ? WHERE reservation_id = ? AND status = 'queued' AND kind IN ('ready','extended')").run(t, r.id);   // plus rien à annoncer
  if (r.pay_state === 'in_progress') d.prepare("UPDATE payments SET status = 'failed', note = COALESCE(note, ?) WHERE reservation_id = ? AND status = 'in_progress'").run(reason || newState, r.id);
  if (r.pay_state === 'in_progress') d.prepare("UPDATE reservations SET pay_state = 'failed' WHERE id = ?").run(r.id);
  audit(d, actor, `reservation.${newState}`, 'reservation', r.id, { reason: reason || null, ref: r.ref, prep }, r.event_id);
  signal(prep === 'return_required' ? 'return_required' : 'reservation', r.id);
}
/** Échéances (horloge serveur). Ne touche jamais à un encaissement en cours ni à un verrou de consultation actif.
 *  · Commande PRÊTE dont le délai de retrait est passé → « À déballer » : elle reste RÉSERVÉE (aucune remise en stock automatique),
 *    la cliente reçoit le message « Il vous reste 10 minutes… », la caisse peut encore l'encaisser ; seule la préparation la remet en stock.
 *  · Commande jamais marquée prête (cas limite : lendemain de la soirée) → échue comme avant. */
export function expireInTx(d, t = nowMs()) {
  const due = d.prepare(`SELECT * FROM reservations WHERE state = 'active' AND expires_at <= ? AND pay_state <> 'in_progress' AND unpack_at IS NULL AND (lock_until IS NULL OR lock_until <= ?)`).all(t, t);
  for (const r of due) {
    if (!r.ready_at) { finishReservation(d, r, 'expired', t, SYSTEM, 'délai de réservation écoulé'); continue; }
    d.prepare("UPDATE reservations SET prep_state = 'return_required', unpack_at = ?, expires_at = ?, version = version + 1 WHERE id = ? AND unpack_at IS NULL").run(t, t + UNPACK_MINUTES * 60000, r.id);
    const fresh = d.prepare('SELECT * FROM reservations WHERE id = ?').get(r.id);
    queueNotification(d, fresh, 'unpack');   // « Votre sélection MAGALAÏ vous attend encore ! Il vous reste 10 minutes… » (e-mail automatique + WhatsApp)
    audit(d, SYSTEM, 'reservation.unpack', 'reservation', r.id, { ref: r.ref }, r.event_id);
    signal('return_required', r.id);
  }
  return due.length;
}
export const expireDue = () => tx((d) => expireInTx(d));

/** Validation du panier → réservation (commande de la soirée).
 *  Avec `session` (parcours réel) : l'identité vient de la session (pas de ressaisie), les articles du PANIER SERVEUR, converti dans la même transaction.
 *  Sans session : appel interne (tests, outils) avec identité et articles fournis.
 *  Aucune échéance tant que l'équipe n'a pas marqué la commande « prête » (cahier v1.0 §5). */
export function createReservation(input) {
  return tx((d) => {
    const t = nowMs(); expireInTx(d, t);
    const ev = currentEvent(d); const ph = phase(ev, t);
    if (!ev || ph === 'none' || ph === 'draft') throw new EventError('no_event', 'Aucun événement ouvert', { status: 404 });
    if (ph === 'before') throw new EventError('not_started', 'La vente privée n’a pas encore commencé', { status: 403 });
    if (ph === 'closed') throw new EventError('closed', 'La vente privée est terminée', { status: 403 });
    if (!IDEM_RE.test(String(input.idemKey || ''))) throw new EventError('invalid_idem', 'Clé d’idempotence invalide', { status: 422 });
    const s = input.session || null;
    if (s && (s.event_id !== ev.id || s.revoked_at)) throw new EventError('identification_required', 'Merci de vous identifier de nouveau', { status: 401 });
    // double clic / nouvel envoi : même réservation, jamais une seconde (vérifié AVANT le panier, déjà converti lors du premier envoi)
    if (s) {
      const same = d.prepare('SELECT * FROM reservations WHERE idem_key = ?').get(input.idemKey);
      if (same) {
        if (same.session_id !== s.id) throw new EventError('idempotency_conflict', 'Cette clé a déjà servi pour une autre sélection', { status: 409 });
        return { reservationId: same.id, token: deriveToken(input.idemKey, same.token_salt), replay: true };
      }
    }
    const firstName = s ? s.first_name : String(input.firstName || '').replace(/\s+/g, ' ').trim();
    if (!NAME_RE.test(firstName)) throw new EventError('invalid_name', 'Prénom requis', { status: 422 });
    const timing = TIMINGS.includes(input.timing) ? input.timing : 'later';
    if (timing === 'help' && !ev.help_option) throw new EventError('invalid_timing', 'Option indisponible', { status: 422 });
    const method = METHODS.includes(input.method) ? input.method : 'cash';   // espace réservé : le moyen de paiement RÉEL est choisi à la caisse, jamais présélectionné
    const lastName = s ? s.last_name : cleanTxt(input.lastName, 40), email = s ? s.email : cleanTxt(input.email, 120).toLowerCase(), phone = cleanTxt(input.phone || s?.phone || '', 30);   // téléphone de la porte d'entrée par défaut (11/12/2026)
    const requireContact = input.requireContact || !!s;
    if (requireContact || lastName) { if (!NAME_RE.test(lastName)) throw new EventError('invalid_last_name', 'Nom requis', { status: 422 }); }
    if (requireContact || email) { if (!EMAIL_RE.test(email)) throw new EventError('invalid_email', 'E-mail invalide', { status: 422 }); }
    const notifyPref = NOTIFY_PREFS.includes(input.notifyPref) ? input.notifyPref : 'email';
    // téléphone : facultatif quand la vendeuse choisit l'e-mail (phoneOptional, 11/12/2026) ; obligatoire pour les SMS
    if ((requireContact && !input.phoneOptional) || notifyPref === 'sms' || phone) { if (phone.replace(/\D/g, '').length < 9) throw new EventError('invalid_phone', 'Téléphone requis', { status: 422 }); }
    // numéro WhatsApp : demandé à toutes les clientes (09/12/2026) — gardé aussi quand elle choisit l'e-mail ; obligatoire si elle choisit WhatsApp
    const waBrut = cleanTxt(input.sameNumber === false ? input.whatsapp : phone, 30);
    const whatsapp = notifyPref === 'whatsapp' || waBrut.replace(/\D/g, '').length >= 9 ? waBrut : '';
    if (notifyPref === 'whatsapp' && whatsapp.replace(/\D/g, '').length < 9) throw new EventError('invalid_whatsapp', 'Numéro WhatsApp requis', { status: 422 });
    let cart = null; let source = input.items;
    if (s) {
      cart = d.prepare("SELECT * FROM event_carts WHERE session_id = ? AND status = 'active'").get(s.id);
      if (!cart) throw new EventError('empty_selection', 'Sélection vide', { status: 422 });
      if (input.cartVersion != null && Number(input.cartVersion) !== cart.version) throw new EventError('cart_changed', 'Votre sélection a changé : vérifiez-la avant de confirmer', { status: 409 });
      source = d.prepare('SELECT sku, couleur, qty FROM event_cart_items WHERE cart_id = ? ORDER BY added_at, sku, couleur').all(cart.id);
    }
    const merged = new Map(); const parCouleur = new Map();   // disponibilité vérifiée par création ; une ligne par couleur choisie (10/12/2026)
    for (const it of Array.isArray(source) ? source : []) {
      const q = Math.floor(Number(it.qty)); if (!it.sku || !(q >= 1)) continue;
      if (q > 10) throw new EventError('invalid_quantity', 'Quantité maximale : 10 paires par création', { status: 422 });   // jamais de troncature silencieuse
      merged.set(it.sku, (merged.get(it.sku) || 0) + q);
      const k = String(it.couleur || '').slice(0, 40); const m = parCouleur.get(it.sku) || new Map(); m.set(k, (m.get(k) || 0) + q); parCouleur.set(it.sku, m);
    }
    if (!merged.size || merged.size > 20) throw new EventError('empty_selection', 'Sélection vide', { status: 422 });
    const fingerprint = sha(JSON.stringify([s ? `s${s.id}` : '', norm(firstName), norm(lastName), email, phone.replace(/\D/g, ''), timing, method, notifyPref, whatsapp, [...merged.entries()].sort(), [...parCouleur.entries()].map(([k, m]) => [k, [...m.entries()].sort()]).sort()]));
    if (!s) {
      const same = d.prepare('SELECT * FROM reservations WHERE idem_key = ?').get(input.idemKey);
      if (same) {
        if (same.idem_fingerprint !== fingerprint) throw new EventError('idempotency_conflict', 'Cette clé a déjà servi pour une autre sélection', { status: 409 });
        return { reservationId: same.id, token: deriveToken(input.idemKey, same.token_salt), replay: true };
      }
    }
    const av = availabilityMap(d, ev.id); const lines = []; const unavailable = [];
    for (const [sku, qty] of merged) {
      const p = productBySku(d, sku); const a = av.get(sku);
      if (!p || !p.actif || !a) { unavailable.push({ sku, name: p?.nom || sku, requested: qty, available: 0 }); continue; }
      if (a.available < qty) { unavailable.push({ sku, name: p.nom, requested: qty, available: a.available }); continue; }
      const parC = new Map(); for (const [c, q] of parCouleur.get(sku) || [['', qty]]) { const k = couleurDe(p, c); parC.set(k, (parC.get(k) || 0) + q); }
      for (const [c, q] of parC) lines.push({ sku, couleur: c || null, name: c ? `${p.nomComplet} — ${c}` : p.nomComplet, collection: p.collection, unit: cents(p.prix), qty: q, image: p.provisoire && !showProvisionalImages(ev) ? null : imgCouleur(p, c) || imgOf(p) });
    }
    if (unavailable.length) throw new EventError('unavailable', 'La disponibilité de certaines créations a changé', { status: 409, details: { unavailable } });   // aucune réservation partielle
    const total = lines.reduce((s, l) => s + l.unit * l.qty, 0);
    const seq = (d.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM reservations WHERE event_id = ?').get(ev.id).m) + 1;
    const ref = `R-${String(seq).padStart(3, '0')}`;
    const salt = randomBytes(16).toString('hex');   // aléa cryptographique : le jeton du pass est imprévisible
    const token = deriveToken(input.idemKey, salt);
    const res = d.prepare(`INSERT INTO reservations (event_id, seq, ref, first_name, first_name_norm, timing, payment_method_planned, help_requested, total_cents, created_at, expires_at, token_hash, token_salt, idem_key, idem_fingerprint)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(ev.id, seq, ref, firstName, norm(firstName), timing, method, timing === 'help' ? 1 : 0, total, t, noDeadline(ev, t), tokenHash(token), salt, input.idemKey, fingerprint);
    const id = Number(res.lastInsertRowid);
    for (const l of lines) d.prepare('INSERT INTO reservation_items (reservation_id, sku, name, collection, unit_cents, qty, image, couleur) VALUES (?,?,?,?,?,?,?,?)').run(id, l.sku, l.name, l.collection, l.unit, l.qty, l.image, l.couleur);
    const seller = input.seller ? { id: input.seller.id, name: input.seller.display_name } : s?.seller_id ? { id: s.seller_id, name: s.seller_name } : null;   // vendeuse associée (vente assistée)
    d.prepare('UPDATE reservations SET last_name = ?, last_name_norm = ?, email = ?, phone = ?, session_id = ?, cart_id = ?, notify_pref = ?, whatsapp = ?, seller_id = ?, seller_name = ? WHERE id = ?')
      .run(lastName || null, lastName ? norm(lastName) : null, email || null, phone || null, s?.id ?? null, cart?.id ?? null, notifyPref, whatsapp || null, seller?.id ?? null, seller?.name ?? null, id);
    if (cart) {                                         // le panier devient la commande (même transaction) ; un nouveau panier vide sera créé au prochain ajout
      d.prepare("UPDATE event_carts SET status = 'converted', converted_reservation_id = ?, updated_at = ?, version = version + 1 WHERE id = ?").run(id, t, cart.id);
      d.prepare('UPDATE event_sessions SET last_activity_at = ? WHERE id = ?').run(t, s.id);
      signal('cart', cart.id);
    }
    queueNotification(d, { id, email, phone, notify_pref: notifyPref, whatsapp }, 'created');   // « Merci pour votre sélection… » (e-mail ; la page de suivi l'affiche aussitôt)
    audit(d, input.seller ? asStaff(input.seller) : { type: 'customer', name: firstName }, 'reservation.create', 'reservation', id, { ref, totalCents: total, lines: lines.length, timing, method: input.method, notifyPref }, ev.id);
    signal('new_reservation', id);
    return { reservationId: id, token, replay: false };
  });
}

// ------------------------------------------------------------------ vues
function itemsOf(d, ids) {
  const m = new Map(); if (!ids.length) return m;
  for (const i of d.prepare(`SELECT id, reservation_id, sku, name, collection, unit_cents, qty, image, couleur FROM reservation_items WHERE reservation_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`).all(...ids)) {
    if (!m.has(i.reservation_id)) m.set(i.reservation_id, []);
    m.get(i.reservation_id).push({ id: i.id, sku: i.sku, name: i.name, collection: i.collection, unitCents: i.unit_cents, qty: i.qty, image: i.image, couleur: i.couleur || null });
  }
  return m;
}
/** Nom de la création sans la couleur (« Anissa — Bleu » → « Anissa ») */
export const sansCouleur = (i) => (i.couleur && String(i.name).endsWith(' — ' + i.couleur) ? String(i.name).slice(0, -(' — ' + i.couleur).length) : i.name);
/** Échéance réelle : seulement après le clic « prête » (avant, la commande n'expire pas) */
export const deadlineOf = (r) => (r.ready_at && r.state === 'active' ? r.expires_at : null);
/** Dernier état des notifications d'une commande, par canal (e-mail automatique, WhatsApp assisté) */
export function notifState(d, id) {
  const out = {};
  for (const n of d.prepare("SELECT channel, kind, status, error, actor_name, updated_at, sms_id FROM notifications WHERE reservation_id = ? ORDER BY id").all(id)) out[n.channel] = { kind: n.kind, status: n.status, error: n.error, by: n.actor_name, at: n.updated_at, auto: n.channel === 'whatsapp' && n.sms_id != null };
  return out;
}
/** Vue du personnel. `role` : la préparation ne reçoit ni l'e-mail ni le téléphone (moindre accès) */
export function staffView(r, items, ev, t = nowMs(), { role = 'all' } = {}) {
  const d = getDb();
  const pay = ['paid', 'refunded'].includes(r.pay_state)
    ? d.prepare("SELECT method, amount_cents, confirmed_at, reference, operator_name, source FROM payments WHERE reservation_id = ? AND status IN ('paid','refunded') ORDER BY id DESC LIMIT 1").get(r.id) : null;
  const contact = role !== 'preparation'; const deadline = deadlineOf(r);
  return { payment: pay ? { method: pay.method, amountCents: pay.amount_cents, at: pay.confirmed_at, reference: pay.reference, operator: pay.operator_name, source: pay.source } : null, id: r.id, ref: r.ref, firstName: r.first_name, lastName: r.last_name || '',
    email: contact ? r.email || '' : '', phone: contact ? r.phone || '' : '', whatsapp: contact ? r.whatsapp || '' : '', notifyPref: r.notify_pref || 'email', waAuto: config.whatsapp.mode !== 'assiste', notifications: notifState(d, r.id), internalNote: r.internal_note || '',
    readyAt: r.ready_at || null, unpackAt: r.unpack_at || null, sellerId: r.seller_id ?? null, sellerName: r.seller_name || null, readyNotifiedAt: r.ready_notified_at || null, invoiceNo: r.invoice_no || null, invoiceSentAt: r.invoice_sent_at || null, scannedAt: r.scanned_at || null, timing: r.timing, helpRequested: !!r.help_requested, plannedMethod: r.payment_method_planned, totalCents: r.total_cents,
    state: r.state, prepState: r.prep_state, payState: r.pay_state, handoverState: r.handover_state, source: r.source, pickupLocation: r.pickup_location, claimedBy: r.claimed_by ?? null, claimedByName: r.claimed_by_name, claimedAt: r.claimed_at || null,
    createdAt: r.created_at, ageMs: t - r.created_at, expiresAt: deadline, remainingMs: deadline ? deadline - t : null, endedAt: r.ended_at || null, extendedCount: r.extended_count, maxExtensions: ev?.max_extensions ?? 0, extensionMinutes: ev?.extension_minutes ?? 0,
    lockUntil: r.lock_until, cashinStartedAt: r.cashin_started_at, paidAt: r.paid_at, handedOverAt: r.handed_over_at, restockPending: !!r.restock_pending, version: r.version, items: items || [], serverNow: t };
}
const payOf = (d, id) => d.prepare("SELECT method, amount_cents, confirmed_at, reference FROM payments WHERE reservation_id = ? AND status IN ('paid','refunded') ORDER BY id DESC LIMIT 1").get(id);
/** Ce que la cliente voit : son numéro de commande (cité dans les messages), jamais l'emplacement du paquet ni les données internes.
 *  « Prête » uniquement sur clic réel de l'équipe (jamais automatiquement) ; l'échéance n'existe qu'à partir de ce moment. */
/** SMS de la commande, tels que la cliente les reçoit (11/12/2026 : rendus visibles sur son pass pour vérifier le système).
 *  Numéro masqué ; en simulation (SMS_MODE=outbox) le texte apparaît avec la mention « simulation ». */
const masqueTel = (n) => (n && n.length > 8 ? `${n.slice(0, 3)} ${n.slice(3, 5)} ••• ${n.slice(-4, -2)} ${n.slice(-2)}` : '');
function smsOf(d, r) {
  const liste = d.prepare(`SELECT n.kind, n.channel, n.status, n.error, n.created_at, s.texte, s.destinataire, s.statut, s.erreur, s.sent_at FROM notifications n
    LEFT JOIN sms s ON n.sms_id > 0 AND s.id = n.sms_id WHERE n.reservation_id = ? AND (n.channel = 'sms' OR (n.channel = 'whatsapp' AND n.sms_id IS NOT NULL)) ORDER BY n.id`).all(r.id).map((x) => {
    const etat = x.status === 'skipped' ? 'ignore' : x.statut === 'simule' ? 'simule' : x.statut === 'envoye' ? 'envoye'
      : x.status === 'failed' || x.statut === 'abandonne' ? 'echec' : 'en_cours';
    return { kind: x.kind, canal: x.channel, etat, texte: x.texte || null, numero: masqueTel(x.destinataire), at: x.sent_at || x.created_at,
      erreur: etat === 'echec' || (etat === 'en_cours' && x.statut === 'erreur') ? String(x.error || x.erreur || '').slice(0, 200) : null };
  });
  // « paiement reçu » part avec la facture, hors de la file des notifications
  const paie = d.prepare("SELECT texte, destinataire, statut, erreur, created_at, sent_at FROM sms WHERE ref = ? AND type = 'vp-sms-paiement' AND destinataire = ? ORDER BY id").all(r.ref, normalizePhone(r.phone)).map((x) => {
    const etat = x.statut === 'simule' ? 'simule' : x.statut === 'envoye' ? 'envoye' : x.statut === 'abandonne' ? 'echec' : 'en_cours';
    return { kind: 'paiement', canal: 'sms', etat, texte: x.texte, numero: masqueTel(x.destinataire), at: x.sent_at || x.created_at, erreur: x.erreur && etat !== 'envoye' && etat !== 'simule' ? String(x.erreur).slice(0, 200) : null };
  });
  return [...liste, ...paie].sort((a, b) => a.at - b.at);
}
export function customerView(d, r, ev, t = nowMs()) {
  const items = itemsOf(d, [r.id]).get(r.id) || [];
  let display;
  if (r.state === 'expired') display = 'expired';
  else if (r.state === 'cancelled') display = 'cancelled';
  else if (r.pay_state === 'refunded') display = 'refunded';
  else if (r.handover_state === 'handed_over') display = 'handed_over';
  else if (r.pay_state === 'paid') display = r.prep_state === 'ready' ? 'paid_ready' : 'paid';
  else if (r.pay_state === 'in_progress') display = 'in_progress';
  else if (r.unpack_at) display = 'unpack';   // délai de retrait passé : réservée encore, à régler au plus vite
  else display = r.prep_state === 'ready' ? 'ready' : r.prep_state === 'preparing' ? 'preparing' : 'reserved';
  const pay = payOf(d, r.id); const st = settingsOf(ev); const deadline = deadlineOf(r);
  return { ref: r.ref, firstName: r.first_name, display, items: items.map((i) => ({ sku: i.sku, name: i.name, base: sansCouleur(i), couleur: i.couleur, qty: i.qty, unitCents: i.unitCents, image: i.image })), totalCents: r.total_cents, plannedMethod: r.payment_method_planned, timing: r.timing,
    createdAt: r.created_at, readyAt: r.ready_at || null, unpackAt: r.unpack_at || null, unpackMinutes: UNPACK_MINUTES, prepMinutes: st.prepMinutes, pickupMinutes: st.pickupMinutes, expiresAt: deadline, reminderAt: deadline ? deadline - st.expiryWarnMinutes * 60000 : null, endedAt: r.ended_at || null,
    state: r.state, prepState: ['preparing', 'ready'].includes(r.prep_state) ? r.prep_state : r.unpack_at ? 'ready' : 'pending', payState: r.pay_state, handoverState: r.handover_state, notifyPref: r.notify_pref || 'email',
    paid: pay ? { amountCents: pay.amount_cents, method: pay.method, at: pay.confirmed_at } : null,
    sms: smsOf(d, r), smsMode: config.sms.mode === 'twilio' ? 'reel' : 'simulation', smsNumero: masqueTel(normalizePhone(r.phone)),
    waMode: config.whatsapp.mode === 'twilio' ? 'reel' : config.whatsapp.mode === 'assiste' ? 'assiste' : 'simulation', waNumero: r.notify_pref === 'whatsapp' ? masqueTel(normalizePhone(r.whatsapp || r.phone)) : '', serverNow: t, event: publicEvent(ev, t) };
}
export function getPass(token) {
  if (!token || typeof token !== 'string' || token.length < 20 || token.length > 120) throw new EventError('unknown_pass', 'Pass introuvable', { status: 404 });
  return tx((d) => {
    expireInTx(d);
    const r = d.prepare('SELECT * FROM reservations WHERE token_hash = ?').get(tokenHash(token));
    if (!r) throw new EventError('unknown_pass', 'Pass introuvable', { status: 404 });
    return customerView(d, r, eventRow(d, r.event_id));
  });
}
/** La cliente peut libérer sa sélection tant que rien n'est encaissé */
export function customerCancel(token) {
  return tx((d) => {
    const t = nowMs(); expireInTx(d, t);
    const r = d.prepare('SELECT * FROM reservations WHERE token_hash = ?').get(tokenHash(String(token || '')));
    if (!r) throw new EventError('unknown_pass', 'Pass introuvable', { status: 404 });
    if (r.state !== 'active' || r.pay_state !== 'unpaid') throw new EventError('not_cancellable', 'Cette réservation ne peut plus être annulée ici', { status: 409 });
    finishReservation(d, r, 'cancelled', t, { type: 'customer', name: r.first_name }, 'annulée par la cliente');
    return customerView(d, d.prepare('SELECT * FROM reservations WHERE id = ?').get(r.id), eventRow(d, r.event_id), t);
  });
}

// ------------------------------------------------------------------ file de préparation
export function listQueue(eventId = null) {
  return tx((d) => {
    const t = nowMs(); expireInTx(d, t);
    const ev = eventId ? eventRow(d, eventId) : currentEvent(d); if (!ev) return { event: publicEvent(null), reservations: [] };
    const rows = d.prepare(`SELECT * FROM reservations WHERE event_id = ? AND (prep_state = 'return_required' OR (state IN ('active','consumed') AND handover_state = 'pending' AND pay_state <> 'refunded')) AND source = 'customer'`).all(ev.id);
    const items = itemsOf(d, rows.map((r) => r.id));
    const prio = (r) => (r.prep_state === 'return_required' ? 0 : r.prep_state === 'ready' ? 90 : (r.expires_at - t < 600000 ? 5 : 10) + (r.timing === 'now' ? 0 : r.timing === 'help' ? 1 : 4));
    rows.sort((a, b) => prio(a) - prio(b) || a.expires_at - b.expires_at || a.id - b.id);
    return { event: publicEvent(ev, t), zones: JSON.parse(ev.pickup_zones || '[]'), reservations: rows.map((r) => staffView(r, items.get(r.id), ev, t)) };
  });
}
export function claim(id, actor) {
  return tx((d) => {
    const t = nowMs(); expireInTx(d, t);
    const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(id); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
    const u = d.prepare("UPDATE reservations SET prep_state = 'preparing', claimed_by = ?, claimed_by_name = ?, claimed_at = ?, version = version + 1 WHERE id = ? AND prep_state = 'pending' AND state IN ('active','consumed')").run(actor.id, actor.display_name, t, id);
    if (!u.changes) throw new EventError('already_claimed', r.prep_state === 'preparing' ? `Déjà prise en charge par ${r.claimed_by_name || 'un collègue'}` : 'Cette réservation ne peut plus être prise en charge', { details: { prepState: r.prep_state, claimedByName: r.claimed_by_name } });
    audit(d, asStaff(actor), 'prep.claim', 'reservation', id, { ref: r.ref }, r.event_id); signal('reservation', id);
    return staffView(d.prepare('SELECT * FROM reservations WHERE id = ?').get(id), itemsOf(d, [id]).get(id), eventRow(d, r.event_id), t);
  });
}
export function markReady(id, location, actor) {
  return tx((d) => {
    const t = nowMs(); expireInTx(d, t);
    const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(id); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
    const loc = String(location || '').trim().slice(0, 40) || DEFAULT_ZONE;   // zones retirées des écrans : emplacement unique par défaut
    if (r.prep_state !== 'preparing') throw new EventError('bad_prep_state', 'Le paquet doit d’abord être en préparation');
    if (!['active', 'consumed'].includes(r.state)) throw new EventError('not_active', 'La réservation n’est plus valide');
    // clic réel « Commande prête » : l'échéance démarre MAINTENANT (ready_at + délai de retrait), jamais avant
    const ev = eventRow(d, r.event_id); const until = t + settingsOf(ev).pickupMinutes * 60000;
    d.prepare("UPDATE reservations SET prep_state = 'ready', pickup_location = ?, ready_at = ?, expires_at = CASE WHEN state = 'active' THEN ? ELSE expires_at END, version = version + 1 WHERE id = ?").run(loc, t, until, id);
    const fresh = d.prepare('SELECT * FROM reservations WHERE id = ?').get(id);
    if (fresh.pay_state === 'unpaid') queueNotification(d, fresh, 'ready', { suffix: String(t) });   // e-mail automatique + WhatsApp assisté (même transaction : jamais de message sans « prête », jamais « prête » sans message)
    audit(d, asStaff(actor), 'prep.ready', 'reservation', id, { ref: r.ref, location: loc, until: fresh.state === 'active' ? until : null }, r.event_id); signal('ready', id);
    return staffView(fresh, itemsOf(d, [id]).get(id), ev, t);
  });
}
export function unmarkReady(id, actor) {
  return tx((d) => {
    const t = nowMs();
    const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(id); if (!r || r.prep_state !== 'ready' || r.handover_state === 'handed_over') throw new EventError('bad_prep_state', 'Action impossible');
    d.prepare("UPDATE reservations SET prep_state = 'preparing', pickup_location = NULL, ready_at = NULL, expires_at = CASE WHEN state = 'active' THEN ? ELSE expires_at END, version = version + 1 WHERE id = ?").run(noDeadline(eventRow(d, r.event_id), t), id);
    d.prepare("UPDATE notifications SET status = 'skipped', updated_at = ? WHERE reservation_id = ? AND kind = 'ready' AND status = 'queued'").run(t, id);
    audit(d, asStaff(actor), 'prep.unready', 'reservation', id, { ref: r.ref }, r.event_id); signal('reservation', id);
    return true;
  });
}
/** « Remettre en stock » (préparation) : confirme le déballage PHYSIQUE du paquet. C'est le seul geste qui rend les pièces disponibles.
 *  Refusé si la commande est payée ou en cours de paiement à la caisse. */
export function returnToStock(id, actor) {
  return tx((d) => {
    const t = nowMs(); const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(Number(id));
    if (r?.pay_state === 'paid') throw new EventError('already_paid', 'Cette commande est payée : ne pas la déballer', { status: 409 });
    if (!r || r.prep_state !== 'return_required') throw new EventError('bad_prep_state', 'Ce paquet n’est pas à remettre en stock');
    if (r.pay_state === 'in_progress') throw new EventError('cashin_in_progress', 'Paiement en cours à la caisse : ne pas déballer pour l’instant', { status: 409 });
    if (r.state === 'active') {                       // « À déballer » après le délai : la réservation se termine maintenant (et seulement maintenant)
      d.prepare("UPDATE reservations SET state = 'expired', prep_state = 'returned', pickup_location = NULL, ended_at = ?, lock_until = NULL, version = version + 1 WHERE id = ? AND state = 'active'").run(t, r.id);
      d.prepare("UPDATE notifications SET status = 'skipped', updated_at = ? WHERE reservation_id = ? AND status = 'queued' AND kind IN ('ready','extended','unpack')").run(t, r.id);
      queueNotification(d, { ...r, state: 'expired' }, 'expired');
      audit(d, asStaff(actor), 'reservation.expired', 'reservation', r.id, { ref: r.ref, reason: 'déballée après le délai de retrait' }, r.event_id);
    } else d.prepare("UPDATE reservations SET prep_state = 'returned', pickup_location = NULL, version = version + 1 WHERE id = ?").run(r.id);
    audit(d, asStaff(actor), 'prep.returned', 'reservation', r.id, { ref: r.ref }, r.event_id); signal('stock', r.id); signal('reservation', r.id);
    return true;
  });
}

/** « Rendre » une commande prise en charge : elle revient dans « À préparer » pour qu'un collègue la reprenne (transfert).
 *  Seule la personne qui l'a prise, ou l'administration, peut la rendre ; journalisé. */
export function releaseClaim(id, actor, { admin = false } = {}) {
  return tx((d) => {
    const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(Number(id)); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
    if (r.prep_state !== 'preparing') throw new EventError('bad_prep_state', 'Cette commande n’est pas en préparation');
    if (!admin && r.claimed_by !== actor.id) throw new EventError('not_yours', `Commande prise en charge par ${r.claimed_by_name || 'un collègue'} : seule cette personne (ou l’administration) peut la rendre`, { status: 403 });
    d.prepare("UPDATE reservations SET prep_state = 'pending', claimed_by = NULL, claimed_by_name = NULL, claimed_at = NULL, version = version + 1 WHERE id = ? AND prep_state = 'preparing'").run(r.id);
    audit(d, asStaff(actor), 'prep.release', 'reservation', r.id, { ref: r.ref, from: r.claimed_by_name }, r.event_id); signal('reservation', r.id);
    return true;
  });
}
/** Note interne (équipe, Live) : jamais montrée à la cliente ; journalisée sans son contenu */
export function setInternalNote(id, note, actor) {
  const txt = cleanTxt(note, 300);
  return tx((d) => {
    const t = nowMs(); const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(Number(id)); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
    d.prepare('UPDATE reservations SET internal_note = ?, version = version + 1 WHERE id = ?').run(txt || null, r.id);
    audit(d, asStaff(actor), 'reservation.note', 'reservation', r.id, { ref: r.ref, chars: txt.length }, r.event_id); signal('reservation', r.id);
    return staffView(d.prepare('SELECT * FROM reservations WHERE id = ?').get(r.id), itemsOf(d, [r.id]).get(r.id), eventRow(d, r.event_id), t);
  });
}

// ------------------------------------------------------------------ caisse
const VERROU_SCAN_MS = 120000;
export function resolve({ token, id }, actor) {
  return tx((d) => {
    const t = nowMs(); expireInTx(d, t);
    const r = token ? d.prepare('SELECT * FROM reservations WHERE token_hash = ?').get(tokenHash(String(token))) : d.prepare('SELECT * FROM reservations WHERE id = ?').get(Number(id));
    if (!r) throw new EventError('unknown_pass', 'Pass inconnu', { status: 404 });
    if (r.state === 'active') d.prepare('UPDATE reservations SET lock_until = ? WHERE id = ?').run(t + VERROU_SCAN_MS, r.id);   // évite l'expiration en pleine manipulation
    audit(d, asStaff(actor), 'scan', 'reservation', r.id, { by: token ? 'qr' : 'search' }, r.event_id);
    const fresh = d.prepare('SELECT * FROM reservations WHERE id = ?').get(r.id);
    return staffView(fresh, itemsOf(d, [r.id]).get(r.id), eventRow(d, r.event_id), t);
  });
}
/** Lecture simple d'une réservation (actualisation de l'écran) : ne pose aucun verrou et n'écrit pas au journal */
export function getStaffView(id) {
  return tx((d) => {
    const t = nowMs(); expireInTx(d, t);
    const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(Number(id)); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
    return staffView(r, itemsOf(d, [r.id]).get(r.id), eventRow(d, r.event_id), t);
  });
}
export function searchReservations(q, actor) {
  return tx((d) => {
    const t = nowMs(); expireInTx(d, t);
    const ev = currentEvent(d); if (!ev) return [];
    const s = String(q || '').trim(); if (!s) return [];
    const ref = /^r-?(\d{1,4})$/i.exec(s);
    const rows = ref ? d.prepare('SELECT * FROM reservations WHERE event_id = ? AND seq = ?').all(ev.id, Number(ref[1]))
      : d.prepare("SELECT * FROM reservations WHERE event_id = ? AND (first_name_norm LIKE ? OR last_name_norm LIKE ? OR (first_name_norm || ' ' || COALESCE(last_name_norm, '')) LIKE ? OR (COALESCE(last_name_norm, '') || ' ' || first_name_norm) LIKE ?) ORDER BY created_at DESC LIMIT 20").all(ev.id, `%${norm(s)}%`, `%${norm(s)}%`, `%${norm(s)}%`, `%${norm(s)}%`);
    const items = itemsOf(d, rows.map((r) => r.id));
    return rows.map((r) => staffView(r, items.get(r.id), ev, t));
  });
}
export function startCashin(id, actor) {
  return tx((d) => {
    const t = nowMs(); expireInTx(d, t);
    const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(id); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
    if (r.state === 'expired') throw new EventError('expired', 'Réservation expirée : une nouvelle réservation valide est nécessaire avant tout encaissement');
    if (r.state !== 'active') throw new EventError('not_active', 'Cette réservation n’est plus active');
    if (r.pay_state === 'paid') throw new EventError('already_paid', 'Déjà payée');
    if (r.pay_state !== 'in_progress') {
      d.prepare("UPDATE reservations SET pay_state = 'in_progress', cashin_started_at = ?, lock_until = NULL, version = version + 1 WHERE id = ?").run(t, id);
      d.prepare("INSERT INTO payments (reservation_id, method, amount_cents, status, operator_id, operator_name, started_at) VALUES (?,?,?,?,?,?,?)").run(id, r.payment_method_planned, r.total_cents, 'in_progress', actor.id, actor.display_name, t);
      audit(d, asStaff(actor), 'cashin.start', 'reservation', id, { ref: r.ref, totalCents: r.total_cents }, r.event_id); signal('cashin', id);
    }
    return staffView(d.prepare('SELECT * FROM reservations WHERE id = ?').get(id), itemsOf(d, [id]).get(id), eventRow(d, r.event_id), t);
  });
}
export function confirmPayment({ id, method, amountCents, reference, idemKey }, actor) {
  return tx((d) => {
    const t = nowMs();
    if (!METHODS.includes(method)) throw new EventError('invalid_method', 'Moyen de paiement requis', { status: 422 });
    if (!IDEM_RE.test(String(idemKey || ''))) throw new EventError('invalid_idem', 'Clé d’idempotence invalide', { status: 422 });
    const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(id); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
    const dup = d.prepare('SELECT * FROM payments WHERE idem_key = ?').get(idemKey);
    if (dup) { if (dup.reservation_id !== id) throw new EventError('idempotency_conflict', 'Clé déjà utilisée'); return { replay: true, soldOut: [], reservation: staffView(r, itemsOf(d, [id]).get(id), eventRow(d, r.event_id), t) }; }
    if (r.pay_state === 'paid') throw new EventError('already_paid', 'Déjà payée : aucun second encaissement');
    if (r.state !== 'active') throw new EventError(r.state === 'expired' ? 'expired' : 'not_active', 'Réservation non valide : encaissement impossible');
    if (r.pay_state !== 'in_progress') throw new EventError('not_in_progress', 'Commencez d’abord l’encaissement');
    if (Number(amountCents) !== r.total_cents) throw new EventError('amount_mismatch', `Le montant confirmé doit être exactement ${(r.total_cents / 100).toFixed(2)} CHF`, { status: 422 });
    const items = itemsOf(d, [id]).get(id) || []; const soldOut = []; const evRow = eventRow(d, r.event_id);
    for (const i of items) {
      if (evRow.stock_mode === 'shared') {            // stock LIÉ : la vente baisse directement le stock de la boutique en ligne (même source de vérité)
        const u = d.prepare('UPDATE produits SET stock = stock - ?, updated_at = ? WHERE ref = ? AND stock >= ?').run(i.qty, new Date().toISOString(), i.sku, i.qty);
        if (!u.changes) throw new EventError('stock_inconsistent', `Stock physique insuffisant pour ${i.name} : contrôle manuel requis`, { status: 500 });
        d.prepare('INSERT INTO mouvements_stock (slug, delta, stock_apres, raison, ref, created_at) SELECT slug, ?, stock, ?, ?, ? FROM produits WHERE ref = ?').run(-i.qty, 'vente privée', `${evRow.slug}:${r.ref}`, new Date().toISOString(), i.sku);
        if (d.prepare('SELECT stock FROM produits WHERE ref = ?').get(i.sku).stock === 0) soldOut.push(i.sku);
        continue;
      }
      const u = d.prepare('UPDATE event_inventory SET sold = sold + ? WHERE event_id = ? AND sku = ? AND allocated - sold >= ?').run(i.qty, r.event_id, i.sku, i.qty);
      if (!u.changes) throw new EventError('stock_inconsistent', `Stock physique insuffisant pour ${i.name} : contrôle manuel requis`, { status: 500 });
      const inv = d.prepare('SELECT allocated - sold AS physical FROM event_inventory WHERE event_id = ? AND sku = ?').get(r.event_id, i.sku);
      if (inv.physical === 0) soldOut.push(i.sku);
    }
    d.prepare("UPDATE payments SET method = ?, status = 'paid', reference = ?, idem_key = ?, operator_id = ?, operator_name = ?, confirmed_at = ? WHERE reservation_id = ? AND status = 'in_progress'")
      .run(method, reference ? String(reference).slice(0, 60) : null, idemKey, actor.id, actor.display_name, t, id);
    d.prepare("UPDATE reservations SET pay_state = 'paid', state = 'consumed', paid_at = ?, lock_until = NULL, prep_state = CASE WHEN prep_state = 'return_required' AND unpack_at IS NOT NULL THEN 'ready' ELSE prep_state END, version = version + 1 WHERE id = ?").run(t, id);   // payée pendant « À déballer » : le paquet est remis normalement
    audit(d, asStaff(actor), 'payment.confirm', 'reservation', id, { ref: r.ref, method, amountCents: r.total_cents }, r.event_id); signal('paid', id);
    return { replay: false, soldOut, reservation: staffView(d.prepare('SELECT * FROM reservations WHERE id = ?').get(id), items, eventRow(d, r.event_id), t) };
  });
}
export function failPayment(id, reason, actor) {
  return tx((d) => {
    const t = nowMs(); const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(id);
    if (!r || r.pay_state !== 'in_progress') throw new EventError('not_in_progress', 'Aucun encaissement en cours');
    d.prepare("UPDATE payments SET status = 'failed', note = ?, confirmed_at = ? WHERE reservation_id = ? AND status = 'in_progress'").run(String(reason || 'échec confirmé').slice(0, 120), t, id);
    audit(d, asStaff(actor), 'payment.failed', 'reservation', id, { ref: r.ref, reason }, r.event_id);
    if (r.expires_at > t || r.ready_at) d.prepare("UPDATE reservations SET pay_state = 'unpaid', cashin_started_at = NULL, version = version + 1 WHERE id = ?").run(id);   // retour à la réservation (une commande prête n'est jamais libérée ici : « À déballer » si le délai est passé)
    else { d.prepare("UPDATE reservations SET pay_state = 'unpaid' WHERE id = ?").run(id); finishReservation(d, { ...r, pay_state: 'unpaid' }, 'expired', t, asStaff(actor), 'échec de paiement après échéance'); }
    signal('reservation', id);
    return staffView(d.prepare('SELECT * FROM reservations WHERE id = ?').get(id), itemsOf(d, [id]).get(id), eventRow(d, r.event_id), t);
  });
}
export function handover(id, actor) {
  return tx((d) => {
    const t = nowMs(); const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(id); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
    if (r.handover_state === 'handed_over') throw new EventError('already_handed_over', 'Déjà remise : aucune seconde remise');
    if (r.pay_state !== 'paid') throw new EventError('not_paid', 'Paiement non confirmé');
    if (r.prep_state !== 'ready') throw new EventError('not_ready', 'Le paquet n’est pas prêt');
    const u = d.prepare("UPDATE reservations SET handover_state = 'handed_over', handed_over_at = ?, version = version + 1 WHERE id = ? AND handover_state = 'pending'").run(t, id);
    if (!u.changes) throw new EventError('already_handed_over', 'Déjà remise');
    audit(d, asStaff(actor), 'handover', 'reservation', id, { ref: r.ref }, r.event_id); signal('handover', id);
    return staffView(d.prepare('SELECT * FROM reservations WHERE id = ?').get(id), itemsOf(d, [id]).get(id), eventRow(d, r.event_id), t);
  });
}
export function extend(id, actor, reason = '') {
  return tx((d) => {
    const t = nowMs(); expireInTx(d, t);
    const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(id); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
    const ev = eventRow(d, r.event_id);
    if (r.state !== 'active') throw new EventError('not_active', 'Seule une réservation active peut être prolongée');
    if (!r.ready_at) throw new EventError('not_ready_yet', 'Aucune échéance tant que la commande n’est pas prête : rien à prolonger');
    if (r.extended_count >= ev.max_extensions) throw new EventError('extension_used', 'La prolongation a déjà été accordée');
    if (r.unpack_at) d.prepare("UPDATE reservations SET prep_state = 'ready', unpack_at = NULL, expires_at = ?, extended_count = extended_count + 1, version = version + 1 WHERE id = ?").run(t + ev.extension_minutes * 60000, id);   // prolongée depuis « À déballer » : de nouveau prête
    else d.prepare('UPDATE reservations SET expires_at = expires_at + ?, extended_count = extended_count + 1, version = version + 1 WHERE id = ?').run(ev.extension_minutes * 60000, id);
    const fresh = d.prepare('SELECT * FROM reservations WHERE id = ?').get(id);
    if (fresh.pay_state === 'unpaid') queueNotification(d, fresh, 'extended', { suffix: String(fresh.extended_count) });   // la cliente est informée de la nouvelle échéance
    audit(d, asStaff(actor), 'reservation.extend', 'reservation', id, { ref: r.ref, minutes: ev.extension_minutes, reason: cleanTxt(reason, 120) || null, until: fresh.expires_at }, r.event_id); signal('reservation', id);
    return staffView(fresh, itemsOf(d, [id]).get(id), ev, t);
  });
}

// ------------------------------------------------------------------ administration
export function cancelReservation(id, reason, actor, { force = false } = {}) {
  return tx((d) => {
    const t = nowMs(); const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(id); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
    if (r.pay_state === 'paid') throw new EventError('use_refund', 'Réservation payée : utilisez la procédure de remboursement');
    if (r.state !== 'active') throw new EventError('not_active', 'Réservation déjà terminée');
    if (r.pay_state === 'in_progress' && !force) throw new EventError('cashin_in_progress', 'Encaissement en cours : vérifiez d’abord le paiement (ou forcez)');
    finishReservation(d, r, 'cancelled', t, asStaff(actor), String(reason || 'annulation par l’administration').slice(0, 120));
    return true;
  });
}
/** Remboursement : le stock n'est PAS remis automatiquement (contrôle physique d'abord) */
export function refund(id, reason, actor) {
  return tx((d) => {
    const t = nowMs(); const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(id);
    if (!r || r.pay_state !== 'paid') throw new EventError('not_paid', 'Seule une réservation payée peut être remboursée');
    d.prepare("UPDATE payments SET status = 'refunded', refunded_at = ?, note = ? WHERE reservation_id = ? AND status = 'paid'").run(t, String(reason || '').slice(0, 120), id);
    // un paquet non encore remis ne doit plus l'être : « à déballer » s'il était préparé, sinon simplement retiré de la file
    const prep = r.handover_state === 'handed_over' ? r.prep_state : (r.prep_state === 'pending' ? 'returned' : ['preparing', 'ready'].includes(r.prep_state) ? 'return_required' : r.prep_state);
    d.prepare("UPDATE reservations SET pay_state = 'refunded', prep_state = ?, restock_pending = 1, version = version + 1 WHERE id = ?").run(prep, id);
    audit(d, asStaff(actor), 'payment.refund', 'reservation', id, { ref: r.ref, reason }, r.event_id); signal(prep === 'return_required' && prep !== r.prep_state ? 'return_required' : 'reservation', id);
    return true;
  });
}
/** Remplacement d'une pièce dans une commande (15/12/2026) : la cliente repart avec une autre pièce, éventuellement à un autre prix (ex. Aliah → Hermesa à CHF 69).
 *  Commande payée : le stock suit (l'ancienne pièce est rendue, la nouvelle retirée), le total et le paiement enregistré sont recalculés (la facture est régénérée par l'API).
 *  Commande en cours (non payée) : seuls les articles et le total changent (la pièce est retenue par la réservation).
 *  Le prix de la boutique n'est jamais modifié : le prix saisi ne vaut que pour cette ligne. */
export function replaceItem(id, { itemId, sku, prix = null, qty = null, reason = '' } = {}, actor) {
  return tx((d) => {
    const t = nowMs(); const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(id); if (!r) throw new EventError('not_found', 'Réservation introuvable', { status: 404 });
    if (r.pay_state === 'in_progress') throw new EventError('cashin_in_progress', 'Un encaissement est en cours : confirmez-le ou annulez-le à la caisse d’abord', { status: 409 });
    const payee = r.pay_state === 'paid'; const enCours = r.state === 'active' && r.pay_state === 'unpaid';
    if (!payee && !enCours) throw new EventError('not_editable', 'Cette commande ne peut plus être modifiée (annulée, expirée ou remboursée)', { status: 409 });
    if (r.restock_pending) throw new EventError('not_editable', 'Un remboursement attend son contrôle physique', { status: 409 });
    const ev = mustEvent(d, r.event_id);
    const item = d.prepare('SELECT * FROM reservation_items WHERE id = ? AND reservation_id = ?').get(Number(itemId), id); if (!item) throw new EventError('unknown_item', 'Ligne de commande introuvable', { status: 404 });
    const p = productBySku(d, String(sku)); if (!p || !p.actif) throw new EventError('unknown_sku', 'Pièce inconnue', { status: 404 });
    const n = qty == null || qty === '' ? item.qty : Math.floor(Number(qty));
    if (!(n >= 1 && n <= item.qty)) throw new EventError('invalid', `Quantité : de 1 à ${item.qty}`, { status: 422 });
    const unit = prix == null || prix === '' ? cents(p.prix) : Math.round(Number(String(prix).replace(',', '.')) * 100);
    if (!(unit > 0 && unit <= 10000000)) throw new EventError('invalid_price', 'Prix invalide', { status: 422 });
    const memePiece = p.ref === item.sku;
    if (memePiece && unit === item.unit_cents) throw new EventError('no_change', 'Rien à changer : choisissez une autre pièce ou un autre prix', { status: 422 });
    if (memePiece && n !== item.qty) throw new EventError('invalid', 'Pour une même pièce, modifiez toute la ligne', { status: 422 });
    const iso = new Date(t).toISOString(); const old = d.prepare('SELECT ref, slug, nom, stock FROM produits WHERE ref = ?').get(item.sku);
    if (!memePiece) {
      if (payee) {
        if (ev.stock_mode === 'shared') {          // stock lié : une seule source de vérité, la boutique
          if (p.stock < n) throw new EventError('stock_short', `Stock insuffisant pour ${p.nom} : ${p.stock} en stock`, { status: 409, details: { stock: p.stock } });
          d.prepare('UPDATE produits SET stock = stock - ?, updated_at = ? WHERE ref = ?').run(n, iso, p.ref);
          d.prepare('INSERT INTO mouvements_stock (slug, delta, stock_apres, raison, ref, created_at) SELECT slug, ?, stock, ?, ?, ? FROM produits WHERE ref = ?').run(-n, 'remplacement dans une commande', `${ev.slug}:${r.ref}`, iso, p.ref);
          if (old) {
            d.prepare('UPDATE produits SET stock = stock + ?, updated_at = ? WHERE ref = ?').run(n, iso, old.ref);
            d.prepare('INSERT INTO mouvements_stock (slug, delta, stock_apres, raison, ref, created_at) SELECT slug, ?, stock, ?, ?, ? FROM produits WHERE ref = ?').run(n, 'remplacement dans une commande', `${ev.slug}:${r.ref}`, iso, old.ref);
          }
        } else {                                   // lot séparé : l'événement doit être ouvert (sinon le stock non vendu est déjà reparti à la boutique)
          if (ev.status !== 'open') throw new EventError('bad_state', 'Événement clôturé en lot séparé : corrigez le stock à la main dans l’administration de la boutique', { status: 409 });
          const u = d.prepare('UPDATE event_inventory SET sold = sold + ? WHERE event_id = ? AND sku = ? AND allocated - sold >= ?').run(n, r.event_id, p.ref, n);
          if (!u.changes) throw new EventError('stock_short', `Stock insuffisant pour ${p.nom} dans le lot de l’événement`, { status: 409 });
          d.prepare('UPDATE event_inventory SET sold = MAX(0, sold - ?) WHERE event_id = ? AND sku = ?').run(n, r.event_id, item.sku);
        }
      } else {
        const a = availabilityMap(d, r.event_id).get(p.ref); if (!a || a.available < n) throw new EventError('stock_short', `${p.nom} n’est plus disponible en ${n} exemplaire(s)`, { status: 409 });
      }
    }
    const nouveau = { sku: p.ref, name: p.nomComplet, collection: p.collection, unit_cents: unit, image: p.provisoire && !showProvisionalImages(ev) ? null : imgOf(p) };
    if (n === item.qty) d.prepare('UPDATE reservation_items SET sku = ?, name = ?, collection = ?, unit_cents = ?, image = ?, couleur = NULL WHERE id = ?').run(nouveau.sku, nouveau.name, nouveau.collection, nouveau.unit_cents, nouveau.image, item.id);
    else {                                          // une partie seulement de la ligne est remplacée
      d.prepare('UPDATE reservation_items SET qty = qty - ? WHERE id = ?').run(n, item.id);
      d.prepare('INSERT INTO reservation_items (reservation_id, sku, name, collection, unit_cents, qty, image) VALUES (?,?,?,?,?,?,?)').run(id, nouveau.sku, nouveau.name, nouveau.collection, nouveau.unit_cents, n, nouveau.image);
    }
    const totalFrom = r.total_cents; const totalTo = d.prepare('SELECT COALESCE(SUM(unit_cents * qty), 0) AS s FROM reservation_items WHERE reservation_id = ?').get(id).s;
    d.prepare('UPDATE reservations SET total_cents = ?, version = version + 1 WHERE id = ?').run(totalTo, id);
    if (payee) d.prepare("UPDATE payments SET amount_cents = ? WHERE reservation_id = ? AND status = 'paid'").run(totalTo, id);
    audit(d, asStaff(actor), 'order.replace_item', 'reservation', id, { ref: r.ref, from: { sku: item.sku, name: item.name, unitCents: item.unit_cents }, to: { sku: p.ref, name: p.nomComplet, unitCents: unit }, qty: n, totalFrom, totalTo, paid: payee, motif: String(reason || '').slice(0, 120) }, r.event_id);
    signal('stock', r.event_id);
    return { reservation: staffView(d.prepare('SELECT * FROM reservations WHERE id = ?').get(id), itemsOf(d, [id]).get(id), ev, t), totalFrom, totalTo };
  });
}
export function restockAfterRefund(id, actor) {
  return tx((d) => {
    const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(id); if (!r || !r.restock_pending) throw new EventError('nothing_to_restock', 'Aucune remise en stock en attente');
    const evRow = eventRow(d, r.event_id);
    for (const i of itemsOf(d, [id]).get(id) || []) {
      if (evRow.stock_mode === 'shared') {            // stock lié : les pièces reviennent dans le stock de la boutique (donc aussi à l'événement)
        d.prepare('UPDATE produits SET stock = stock + ?, updated_at = ? WHERE ref = ?').run(i.qty, new Date().toISOString(), i.sku);
        d.prepare('INSERT INTO mouvements_stock (slug, delta, stock_apres, raison, ref, created_at) SELECT slug, ?, stock, ?, ?, ? FROM produits WHERE ref = ?').run(i.qty, 'retour vente privée (contrôlé)', `${evRow.slug}:${r.ref}`, new Date().toISOString(), i.sku);
      } else d.prepare('UPDATE event_inventory SET sold = MAX(0, sold - ?) WHERE event_id = ? AND sku = ?').run(i.qty, r.event_id, i.sku);
    }
    d.prepare('UPDATE reservations SET restock_pending = 0, version = version + 1 WHERE id = ?').run(id);
    audit(d, asStaff(actor), 'stock.restock_after_refund', 'reservation', id, { ref: r.ref }, r.event_id); signal('stock', id);
    return true;
  });
}
/** Remboursement contrôlé : les articles ne reviennent PAS en stock (abîmés, non retournés…). L'écart est journalisé. */
export function writeOffAfterRefund(id, note, actor) {
  return tx((d) => {
    const r = d.prepare('SELECT * FROM reservations WHERE id = ?').get(id); if (!r || !r.restock_pending) throw new EventError('nothing_to_restock', 'Aucun contrôle de remise en stock en attente');
    d.prepare('UPDATE reservations SET restock_pending = 0, version = version + 1 WHERE id = ?').run(id);
    audit(d, asStaff(actor), 'stock.write_off_after_refund', 'reservation', id, { ref: r.ref, note: String(note || '').slice(0, 120) }, r.event_id); signal('stock', id);
    return true;
  });
}
/** Saisie de secours (papier) : à réconcilier avant la reprise du numérique */
export function manualSale({ sku, qty, method, firstName, reference, note }, actor) {
  return tx((d) => {
    const t = nowMs(); const ev = currentEvent(d); if (!ev || ev.status !== 'open') throw new EventError('no_event', 'Aucun événement ouvert');
    const p = productBySku(d, sku); const a = availabilityMap(d, ev.id).get(sku); const q = Math.floor(Number(qty));
    if (!p || !a) throw new EventError('unknown_sku', 'SKU inconnu', { status: 404 });
    if (!METHODS.includes(method)) throw new EventError('invalid_method', 'Moyen de paiement requis', { status: 422 });
    if (!(q >= 1) || a.available < q) throw new EventError('unavailable', 'Quantité indisponible', { details: { available: a.available } });
    const seq = (d.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM reservations WHERE event_id = ?').get(ev.id).m) + 1; const total = cents(p.prix) * q;
    const fn = String(firstName || 'Vente de secours').slice(0, 40);
    const res = d.prepare(`INSERT INTO reservations (event_id, seq, ref, first_name, first_name_norm, timing, payment_method_planned, total_cents, state, prep_state, pay_state, handover_state, source, created_at, expires_at, paid_at, handed_over_at, ended_at)
      VALUES (?,?,?,?,?,?,?,?, 'consumed','returned','paid','handed_over','manual_backup', ?,?,?,?,?)`).run(ev.id, seq, `R-${String(seq).padStart(3, '0')}`, fn, norm(fn), 'later', method, total, t, t, t, t, t);
    const id = Number(res.lastInsertRowid);
    d.prepare('INSERT INTO reservation_items (reservation_id, sku, name, collection, unit_cents, qty, image) VALUES (?,?,?,?,?,?,?)').run(id, sku, p.nomComplet, p.collection, cents(p.prix), q, p.provisoire && !showProvisionalImages(ev) ? null : imgOf(p));
    d.prepare('INSERT INTO payments (reservation_id, method, amount_cents, status, operator_id, operator_name, reference, source, note, started_at, confirmed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(id, method, total, 'paid', actor.id, actor.display_name, reference || null, 'manual_backup', note || 'saisie de secours', t, t);
    if (ev.stock_mode === 'shared') {
      d.prepare('UPDATE produits SET stock = stock - ?, updated_at = ? WHERE ref = ? AND stock >= ?').run(q, new Date().toISOString(), sku, q);
      d.prepare('INSERT INTO mouvements_stock (slug, delta, stock_apres, raison, ref, created_at) SELECT slug, ?, stock, ?, ?, ? FROM produits WHERE ref = ?').run(-q, 'vente privée (saisie de secours)', `${ev.slug}:${`R-${String(seq).padStart(3, '0')}`}`, new Date().toISOString(), sku);
    } else d.prepare('UPDATE event_inventory SET sold = sold + ? WHERE event_id = ? AND sku = ?').run(q, ev.id, sku);
    audit(d, asStaff(actor), 'manual_sale', 'reservation', id, { sku, qty: q, method, totalCents: total }, ev.id); signal('stock', id);
    return id;
  });
}
export function overview() {
  return tx((d) => {
    const t = nowMs(); expireInTx(d, t);
    const ev = currentEvent(d); if (!ev) return { event: publicEvent(null), events: [] };
    const av = availabilityMap(d, ev.id);
    const names = new Map(d.prepare('SELECT ref, nom, stock, prix, prix_modifie_le, images FROM produits').all().map((p) => [p.ref, p]));
    const stock = [...av.entries()].map(([sku, a]) => ({ sku, name: names.get(sku)?.nom || sku, webStock: names.get(sku)?.stock ?? 0, priceCents: names.has(sku) ? cents(names.get(sku).prix) : null, priceChangedAt: names.get(sku)?.prix_modifie_le || null, ...a, ...((e) => e ? { couleurs: e.liste.map((c) => ({ nom: c.nom, fond: (teintes(names.get(sku)).find((t) => t.nom === c.nom) || {}).fond, vendues: c.vendues })), sansCouleur: e.sansCouleur } : {})(etatCouleurs(d, ev.id, sku, names.get(sku))) })).sort((x, y) => x.sku.localeCompare(y.sku));
    const counts = d.prepare('SELECT state, COUNT(*) AS n FROM reservations WHERE event_id = ? GROUP BY state').all(ev.id);
    const rev = d.prepare(`SELECT p.method, SUM(p.amount_cents) AS cents, COUNT(*) AS n FROM payments p JOIN reservations r ON r.id = p.reservation_id WHERE r.event_id = ? AND p.status = 'paid' GROUP BY p.method`).all(ev.id);
    const refunded = d.prepare(`SELECT COALESCE(SUM(p.amount_cents),0) AS cents, COUNT(*) AS n FROM payments p JOIN reservations r ON r.id = p.reservation_id WHERE r.event_id = ? AND p.status = 'refunded'`).get(ev.id);
    const all = d.prepare('SELECT * FROM reservations WHERE event_id = ? ORDER BY id DESC LIMIT 300').all(ev.id);
    const items = itemsOf(d, all.map((r) => r.id));
    const alerts = [];
    for (const r of all) {
      if (r.pay_state === 'in_progress' && t - r.cashin_started_at > ev.cashin_alert_minutes * 60000) alerts.push({ type: 'cashin_long', id: r.id, ref: r.ref, firstName: r.first_name, minutes: Math.round((t - r.cashin_started_at) / 60000) });
      if (r.prep_state === 'return_required') alerts.push({ type: 'return_required', id: r.id, ref: r.ref, firstName: r.first_name });
      if (r.restock_pending) alerts.push({ type: 'restock_pending', id: r.id, ref: r.ref, firstName: r.first_name });
    }
    // ---- boutique en ligne (lecture seule) : commandes du site + état du stock, pour une vue d'ensemble unique avec la soirée
    const shopRows = d.prepare('SELECT id, numero, statut, paiement, total, client, created_at FROM commandes ORDER BY id DESC LIMIT 40').all();
    const shopLines = d.prepare(`SELECT commande_id, SUM(qty) AS n FROM commande_lignes WHERE commande_id IN (${shopRows.map(() => '?').join(',') || 'NULL'}) GROUP BY commande_id`).all(...shopRows.map((o) => o.id));
    const nPieces = new Map(shopLines.map((l) => [l.commande_id, l.n]));
    const shopCounts = d.prepare('SELECT statut, COUNT(*) AS n, COALESCE(SUM(total),0) AS total FROM commandes GROUP BY statut').all();
    const caShop = shopCounts.filter((c) => c.statut !== 'annulee' && c.statut !== 'en_attente_paiement').reduce((s, c) => s + c.total, 0);
    const prodAll = d.prepare('SELECT ref, nom, stock FROM produits WHERE actif = 1 ORDER BY ordre, rowid').all();
    const shop = {
      orders: shopRows.map((o) => { let c = {}; try { c = JSON.parse(o.client) || {}; } catch { /* client illisible */ } return { numero: o.numero, statut: o.statut, paiement: o.paiement, total: o.total, createdAt: o.created_at, client: [c.prenom, c.nom].filter(Boolean).join(' '), pieces: nPieces.get(o.id) || 0 }; }),
      counts: Object.fromEntries(shopCounts.map((c) => [c.statut, c.n])), revenue: caShop,
      stock: { references: prodAll.length, units: prodAll.reduce((s, p) => s + p.stock, 0), out: prodAll.filter((p) => p.stock <= 0).map((p) => p.nom), low: prodAll.filter((p) => p.stock > 0 && p.stock <= 2).map((p) => ({ nom: p.nom, stock: p.stock })) },
    };
    const events = d.prepare('SELECT id, name, slug, mode, stock_mode AS stockMode, status, starts_at AS startsAt, ends_at AS endsAt, venue, closed_at AS closedAt FROM events ORDER BY id').all();
    const products = d.prepare('SELECT ref AS sku, nom AS name, collection, stock AS webStock, provisoire, prix, prix_modifie_le FROM produits WHERE actif = 1 ORDER BY ordre, rowid').all().map(({ prix, prix_modifie_le: m, ...p }) => ({ ...p, priceCents: cents(prix), priceChangedAt: m || null }));   // planification de l’allocation avant l’ouverture
    return { events, products, event: publicEvent(ev, t), settings: { ...settingsOf(ev), slug: ev.slug, holdMinutes: ev.hold_minutes, reminderMinutes: ev.reminder_minutes, extensionMinutes: ev.extension_minutes, maxExtensions: ev.max_extensions, helpOption: !!ev.help_option, cashinAlertMinutes: ev.cashin_alert_minutes, pickupZones: JSON.parse(ev.pickup_zones), status: ev.status, mode: ev.mode, stockMode: ev.stock_mode },
      shop, stock, counts: Object.fromEntries(counts.map((c) => [c.state, c.n])), revenue: { byMethod: rev, totalCents: rev.reduce((s, x) => s + x.cents, 0), refunded }, alerts,
      reservations: all.map((r) => staffView(r, items.get(r.id), ev, t)) };
  });
}

// ------------------------------------------------------------------ exports, conservation des données
const csvCell = (v) => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };   // neutralise les formules Excel
export const toCsv = (rows) => '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
const iso = (ms) => (ms ? new Date(ms).toISOString() : '');
export function exportCsv(kind) {
  const d = getDb(); const ev = currentEvent(d); if (!ev) return toCsv([['aucun événement']]);
  if (kind === 'reservations') {
    const rows = [['ref', 'prénom', 'créée', 'expire', 'réservation', 'préparation', 'paiement', 'remise', 'moyen prévu', 'total CHF', 'articles (SKU × qté)', 'zone', 'source']];
    const all = d.prepare('SELECT * FROM reservations WHERE event_id = ? ORDER BY seq').all(ev.id); const items = itemsOf(d, all.map((r) => r.id));
    for (const r of all) rows.push([r.ref, r.first_name, iso(r.created_at), iso(r.expires_at), r.state, r.prep_state, r.pay_state, r.handover_state, r.payment_method_planned, (r.total_cents / 100).toFixed(2), (items.get(r.id) || []).map((i) => `${i.sku}×${i.qty}`).join(' + '), r.pickup_location || '', r.source]);
    return toCsv(rows);
  }
  if (kind === 'paiements') {
    const rows = [['ref', 'prénom', 'moyen', 'montant CHF', 'statut', 'opérateur', 'référence transaction', 'confirmé', 'source']];
    for (const p of d.prepare('SELECT p.*, r.ref, r.first_name FROM payments p JOIN reservations r ON r.id = p.reservation_id WHERE r.event_id = ? ORDER BY p.id').all(ev.id)) rows.push([p.ref, p.first_name, p.method, (p.amount_cents / 100).toFixed(2), p.status, p.operator_name, p.reference, iso(p.confirmed_at), p.source]);
    return toCsv(rows);
  }
  if (kind === 'stock') {
    const rows = [['SKU', 'création', 'allouées', 'vendues', 'réservées', 'physique', 'disponibles', 'retournées à la boutique']];
    const names = new Map(d.prepare('SELECT ref, nom FROM produits').all().map((p) => [p.ref, p.nom])); const av = availabilityMap(d, ev.id);
    const ret = new Map(d.prepare('SELECT sku, returned_to_web FROM event_inventory WHERE event_id = ?').all(ev.id).map((x) => [x.sku, x.returned_to_web]));
    for (const [sku, a] of av) rows.push([sku, names.get(sku), a.allocated, a.sold, a.reserved, a.physical, a.available, ret.get(sku) || 0]);
    return toCsv(rows);
  }
  if (kind === 'journal') {
    const rows = [['date', 'acteur', 'type', 'action', 'entité', 'id', 'détails']];
    for (const a of d.prepare('SELECT * FROM audit_log WHERE event_id = ? OR event_id IS NULL ORDER BY id').all(ev.id)) rows.push([iso(a.at), a.actor_name, a.actor_type, a.action, a.entity, a.entity_id, a.details]);
    return toCsv(rows);
  }
  throw new EventError('unknown_export', 'Export inconnu', { status: 404 });
}
export function journal(limit = 200) {
  const d = getDb(); const ev = currentEvent(d);
  return d.prepare('SELECT at, actor_type, actor_name, action, entity, entity_id, details FROM audit_log WHERE event_id = ? OR event_id IS NULL ORDER BY id DESC LIMIT ?').all(ev?.id ?? -1, limit);
}
/** Supprime les jetons (les passes ne sont plus consultables) — à faire après la clôture */
export function purgeTokens(eventId, actor) {
  return tx((d) => {
    const ev = mustEvent(d, eventId); if (ev.status !== 'closed') throw new EventError('bad_state', 'Clôturez d’abord l’événement');
    const r = d.prepare('UPDATE reservations SET token_hash = NULL, token_salt = NULL, idem_key = NULL WHERE event_id = ?').run(eventId);
    audit(d, actor ? asStaff(actor) : SYSTEM, 'privacy.purge_tokens', 'event', eventId, { count: r.changes }, eventId);
    return r.changes;
  });
}
/** Politique de conservation : pour les événements clôturés depuis plus de `days` jours, efface TOUTES les coordonnées
 *  des invitées (prénom → « Anonyme » ; nom, e-mail, téléphone, WhatsApp, note interne effacés), leurs sessions, et les
 *  e-mails de la soirée qui les contiennent (destinataire et contenu). Les montants, pièces et moyens de paiement restent. */
export function anonymizeOlderThan(days, actor) {
  return tx((d) => {
    const limit = nowMs() - Math.max(0, Number(days)) * 86400000;
    const evs = "SELECT id FROM events WHERE status = 'closed' AND closed_at < ?";
    // e-mails de la soirée : d'abord, tant que l'adresse et la référence permettent de les retrouver
    const cibles = d.prepare(`SELECT ref, email FROM reservations WHERE event_id IN (${evs}) AND email IS NOT NULL AND email <> ''`).all(limit);
    const efface = d.prepare("UPDATE emails SET destinataire = 'anonyme', texte = NULL, html = NULL WHERE type LIKE 'vp-%' AND ref = ? AND (destinataire = ? OR instr(COALESCE(texte, ''), ?) > 0)");
    for (const c of cibles) efface.run(c.ref, c.email, c.email);
    const r = d.prepare(`UPDATE reservations SET first_name = 'Anonyme', first_name_norm = '', last_name = NULL, last_name_norm = NULL, email = NULL, phone = NULL, whatsapp = NULL, internal_note = NULL
      WHERE event_id IN (${evs}) AND (first_name <> 'Anonyme' OR last_name IS NOT NULL OR email IS NOT NULL OR phone IS NOT NULL OR whatsapp IS NOT NULL OR internal_note IS NOT NULL)`).run(limit);
    d.prepare(`UPDATE event_sessions SET first_name = 'Anonyme', first_name_norm = '', last_name = '', last_name_norm = '', email = '', revoked_at = COALESCE(revoked_at, ?) WHERE event_id IN (${evs}) AND (first_name <> 'Anonyme' OR email <> '')`).run(nowMs(), limit);
    d.prepare("UPDATE audit_log SET actor_name = 'Anonyme' WHERE actor_type = 'customer' AND actor_name <> 'Anonyme' AND event_id IN (SELECT id FROM events WHERE status = 'closed' AND closed_at < ?)").run(limit);
    audit(d, actor ? asStaff(actor) : SYSTEM, 'privacy.anonymize', 'event', null, { days, count: r.changes });
    return r.changes;
  });
}

// ------------------------------------------------------------------ lien de stock boutique ↔ événement (chiffres seulement, aucune donnée personnelle)
/** Vue en direct du stock partagé : ce que la boutique et l'événement voient, côte à côte (page « maquettes »). */
export function stockLive() {
  const d = getDb(); const ev = currentEvent(d); const open = ev && ev.status === 'open';
  const rows = d.prepare('SELECT ref, slug, nom, stock FROM produits WHERE actif = 1 ORDER BY ordre, rowid').all();
  const av = open ? availabilityMap(d, ev.id) : null; const shared = open && ev.stock_mode === 'shared';
  return {
    at: nowMs(),
    event: ev ? { name: ev.name, status: ev.status, mode: ev.mode, stockMode: ev.stock_mode, phase: phase(ev), startsAt: ev.starts_at } : null,
    items: rows.map((r) => { const a = av?.get(r.ref); const retenu = shared ? (a?.reserved || 0) : 0;
      return { sku: r.ref, slug: r.slug, nom: r.nom, stock: r.stock, retenu, vendu: a?.sold ?? 0, siteDisponible: Math.max(0, r.stock - retenu), eventDisponible: a ? a.available : null }; }),
  };
}


// ------------------------------------------------------------------ parcours client : jeton du pass (recalculé pour les e-mails), scan d'un QR de commande, diffusion en direct
/** Le jeton du pass est dérivé (jamais stocké en clair) : on le recalcule pour les liens des e-mails */
export const tokenOf = (r) => deriveToken(r.idem_key, r.token_salt);
export const announce = (kind, id = null) => bus.emit('change', { kind, id, at: nowMs() });
/** Scan d'un QR de commande (numéro R-012) ou d'un pass : ouvre la commande, pose le verrou de consultation et la « pousse » à tous les écrans de caisse */
export function scan({ ref, token, id }, actor) {
  let rid = id ? Number(id) : null;
  if (!rid && ref) { const ev = currentEvent(); const m = /^r-?(\d{1,4})$/i.exec(String(ref).trim()); const row = ev && m ? getDb().prepare('SELECT id FROM reservations WHERE event_id = ? AND seq = ?').get(ev.id, Number(m[1])) : null; rid = row?.id || null; }
  const view = resolve(rid ? { id: rid } : { token }, actor);
  tx((d) => { d.prepare('UPDATE reservations SET scanned_at = ? WHERE id = ?').run(nowMs(), view.id); signal('scan', view.id); });
  return view;
}
