// MAGALAÏ Live — cockpit de la fondatrice (rôle « administration » uniquement).
// Un seul instantané, calculé côté serveur dans une transaction : chaque chiffre a une définition unique, sans double comptage.
//  · CA encaissé = paiements confirmés (un paiement remboursé passe à « refunded » et sort du CA) ; la valeur des paniers ouverts est affichée À PART.
//  · Conversion = invitées ayant au moins une commande payée ÷ invitées identifiées (le dénominateur est renvoyé avec le taux).
//  · Panier moyen = CA encaissé ÷ nombre de commandes payées.
//  · Les e-mails sont masqués ; aucune action ne modifie un panier ni ne relance une invitée automatiquement.
import { getDb, getCollections } from '../db.mjs';
import * as D from './domain.mjs';

const cents = (prix) => Math.round(Number(prix || 0) * 100);
export const maskEmail = (e) => { const [u = '', dom] = String(e || '').split('@'); return dom ? `${u.slice(0, 1)}${'•'.repeat(Math.max(1, Math.min(4, u.length - 1)))}@${dom}` : ''; };
const group = (rows, key) => { const m = new Map(); for (const r of rows) { const k = r[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);

/** Statut de commande lisible (une seule règle, partagée par les compteurs et les listes) */
export function orderStatus(r) {
  if (r.state === 'cancelled') return 'annulee';
  if (r.pay_state === 'refunded') return 'remboursee';
  if (r.handover_state === 'handed_over') return 'remise';
  if (r.pay_state === 'paid') return 'payee';
  if (r.state === 'expired') return 'expiree';
  if (r.pay_state === 'in_progress') return 'encaissement';
  if (r.unpack_at && r.state === 'active') return 'deballer';   // délai de retrait passé : encore réservée, en attente du déballage
  if (r.prep_state === 'ready') return 'prete';
  if (r.prep_state === 'preparing') return 'preparation';
  return 'reservee';
}
const ACTIVE_UNPAID = new Set(['reservee', 'preparation', 'prete', 'deballer', 'encaissement']);

/** Statut d'une invitée, déduit de ses commandes et de sa sélection */
function guestStatus(cart, rs, t, inactiveMs) {
  const st = rs.map(orderStatus);
  const enCours = rs.find((r, i) => ACTIVE_UNPAID.has(st[i]));
  if (enCours) return orderStatus(enCours);
  if (cart?.pairs) return t - cart.updatedAt > inactiveMs ? 'panier_inactif' : 'selection';
  if (st.includes('payee')) return 'payee';
  if (st.includes('remise')) return 'remise';
  if (st[0] === 'expiree') return 'expiree';
  if (st[0] === 'annulee' || st[0] === 'remboursee') return st[0];
  return 'sans_selection';
}

export function snapshot() {
  return D.tx((d) => {
    const t = D.nowMs(); D.expireInTx(d, t);
    const ev = D.currentEvent(d); if (!ev) return { event: D.publicEvent(null, t), serverNow: t };
    const set = D.settingsOf(ev); const inactiveMs = set.cartInactiveMinutes * 60000;
    const av = D.availabilityMap(d, ev.id);
    const prod = new Map(d.prepare('SELECT ref, nom, collection, prix FROM produits').all().map((p) => [p.ref, p]));
    const nom = (sku) => prod.get(sku)?.nom || sku;

    // ---- données brutes de l'événement
    const sessions = d.prepare('SELECT id, ref, seller_name, created_by, first_name, last_name, email, identified_at, last_activity_at, revoked_at FROM event_sessions WHERE event_id = ? ORDER BY identified_at DESC').all(ev.id);
    const cartRows = d.prepare("SELECT id, session_id, updated_at FROM event_carts WHERE event_id = ? AND status = 'active'").all(ev.id);
    const cartItems = group(d.prepare("SELECT ci.cart_id, ci.sku, ci.qty FROM event_cart_items ci JOIN event_carts c ON c.id = ci.cart_id WHERE c.event_id = ? AND c.status = 'active' ORDER BY ci.added_at").all(ev.id), 'cart_id');
    const resv = d.prepare('SELECT * FROM reservations WHERE event_id = ? ORDER BY id DESC').all(ev.id);
    const items = group(d.prepare('SELECT ri.reservation_id, ri.sku, ri.name, ri.collection, ri.unit_cents, ri.qty FROM reservation_items ri JOIN reservations r ON r.id = ri.reservation_id WHERE r.event_id = ? ORDER BY ri.id').all(ev.id), 'reservation_id');
    const pays = d.prepare("SELECT p.method, p.amount_cents, p.status FROM payments p JOIN reservations r ON r.id = p.reservation_id WHERE r.event_id = ? AND p.status IN ('paid', 'refunded')").all(ev.id);

    const carts = cartRows.map((c) => {
      const its = (cartItems.get(c.id) || []).map((i) => ({ sku: i.sku, name: nom(i.sku), qty: i.qty, unitCents: cents(prod.get(i.sku)?.prix), available: av.get(i.sku)?.available ?? 0 }));
      return { id: c.id, sessionId: c.session_id, updatedAt: c.updated_at, items: its, pairs: sum(its, (i) => i.qty), valueCents: sum(its, (i) => i.qty * i.unitCents), inactive: t - c.updated_at > inactiveMs };
    }).filter((c) => c.pairs > 0);
    const cartBySession = new Map(carts.map((c) => [c.sessionId, c]));
    const resBySession = group(resv.filter((r) => r.session_id), 'session_id');
    const sessName = new Map(sessions.map((s) => [s.id, `${s.first_name} ${s.last_name}`]));

    // ---- invitées
    const guests = sessions.map((s) => {
      const rs = resBySession.get(s.id) || []; const cart = cartBySession.get(s.id);
      return { id: s.id, ref: s.ref || null, sellerName: s.seller_name || null, byStaff: s.created_by === 'staff', firstName: s.first_name, lastName: s.last_name, email: maskEmail(s.email), identifiedAt: s.identified_at, lastActivityAt: s.last_activity_at, active: !s.revoked_at && t - s.last_activity_at <= inactiveMs,
        status: guestStatus(cart, rs, t, inactiveMs), cartPairs: cart?.pairs || 0, cartCents: cart?.valueCents || 0, orders: rs.map((r) => ({ id: r.id, ref: r.ref, status: orderStatus(r), totalCents: r.total_cents })),
        paidCents: sum(rs.filter((r) => r.pay_state === 'paid'), (r) => r.total_cents) };
    });

    // ---- commandes
    const orders = resv.slice(0, 400).map((r) => {
      const its = items.get(r.id) || []; const dl = D.deadlineOf(r);
      return { id: r.id, ref: r.ref, firstName: r.first_name, lastName: r.last_name || '', status: orderStatus(r), totalCents: r.total_cents, pairs: sum(its, (i) => i.qty), items: its.map((i) => ({ name: i.name, qty: i.qty })),
        createdAt: r.created_at, readyAt: r.ready_at || null, paidAt: r.paid_at || null, expiresAt: dl, remainingMs: dl ? dl - t : null, extendedCount: r.extended_count, maxExtensions: ev.max_extensions, claimedByName: r.claimed_by_name || null, sellerName: r.seller_name || null,
        pickupLocation: r.pickup_location || null, notifyPref: r.notify_pref || 'email', notifications: D.notifState(d, r.id), internalNote: r.internal_note || '', source: r.source };
    });
    const st = resv.map(orderStatus); const nb = (k) => st.filter((x) => x === k).length;
    const paidRes = resv.filter((r) => r.pay_state === 'paid');
    const caCents = sum(pays.filter((p) => p.status === 'paid'), (p) => p.amount_cents);
    const refundedCents = sum(pays.filter((p) => p.status === 'refunded'), (p) => p.amount_cents);
    const qtyOf = (rs) => sum(rs, (r) => sum(items.get(r.id) || [], (i) => i.qty));
    const payingGuests = new Set(paidRes.filter((r) => r.session_id).map((r) => r.session_id)).size;

    // ---- alertes (les plus urgentes d'abord)
    const alerts = [];
    const A = (level, type, r, extra = {}) => alerts.push({ level, type, id: r?.id ?? null, ref: r?.ref ?? null, firstName: r?.first_name ?? null, ...extra });
    for (const r of resv) {
      const s = orderStatus(r); const n = D.notifState(d, r.id);
      if (['reservee', 'preparation'].includes(s)) {
        const min = Math.floor((t - r.created_at) / 60000);
        if (min >= set.prepMaxMinutes) A('critique', 'prep_long', r, { minutes: min }); else if (min >= set.prepAlertMinutes) A('attention', 'prep_long', r, { minutes: min });
      }
      if (s === 'prete') {
        const dl = D.deadlineOf(r); if (dl && dl - t <= set.expiryWarnMinutes * 60000) A('critique', 'echeance', r, { minutes: Math.max(0, Math.ceil((dl - t) / 60000)) });
        if (r.notify_pref === 'whatsapp' && (!n.whatsapp || ['queued', 'opened'].includes(n.whatsapp.status)) && t - (r.ready_at || t) >= 120000) A('attention', 'whatsapp_a_envoyer', r, { minutes: Math.floor((t - r.ready_at) / 60000) });
      }
      if (s === 'encaissement' && r.cashin_started_at && t - r.cashin_started_at > ev.cashin_alert_minutes * 60000) A('attention', 'encaissement_long', r, { minutes: Math.round((t - r.cashin_started_at) / 60000) });
      if (r.prep_state === 'return_required') A('attention', 'a_deballer', r);
      for (const ch of ['email', 'whatsapp', 'sms']) if (n[ch]?.status === 'failed') A('critique', 'envoi_echoue', r, { channel: ch });
    }
    const wanted = new Map(); for (const c of carts) for (const i of c.items) { const w = wanted.get(i.sku) || { qty: 0, carts: 0 }; w.qty += i.qty; w.carts++; wanted.set(i.sku, w); }
    for (const [sku, w] of wanted) { const a = av.get(sku)?.available ?? 0; if (a === 0) alerts.push({ level: 'attention', type: 'stock_epuise_convoite', sku, name: nom(sku), carts: w.carts }); else if (w.carts > a) alerts.push({ level: 'info', type: 'stock_convoite', sku, name: nom(sku), available: a, carts: w.carts }); }
    const enAttente = nb('reservee'); if (enAttente >= 5) alerts.push({ level: 'attention', type: 'file_longue', n: enAttente });
    const rank = { critique: 0, attention: 1, info: 2 }; alerts.sort((a, b) => rank[a.level] - rank[b.level]);

    // ---- statistiques
    const byCol = new Map(); for (const r of paidRes) for (const i of items.get(r.id) || []) { const c = byCol.get(i.collection) || { pairs: 0, cents: 0 }; c.pairs += i.qty; c.cents += i.qty * i.unit_cents; byCol.set(i.collection, c); }
    const top = (pairs) => [...pairs.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).slice(0, 8).map(([sku, qty]) => ({ sku, name: nom(sku), qty }));
    const tally = (rs) => { const m = new Map(); for (const r of rs) for (const i of items.get(r.id) || []) m.set(i.sku, (m.get(i.sku) || 0) + i.qty); return m; };
    const selected = new Map(); for (const c of carts) for (const i of c.items) selected.set(i.sku, (selected.get(i.sku) || 0) + i.qty);
    const avgMin = (xs) => (xs.length ? Math.round(sum(xs, (x) => x) / xs.length / 6000) / 10 : null);
    const methods = new Map(); for (const p of pays.filter((x) => x.status === 'paid')) { const m = methods.get(p.method) || { n: 0, cents: 0 }; m.n++; m.cents += p.amount_cents; methods.set(p.method, m); }
    const colNames = Object.fromEntries((getCollections() || []).map((c) => [c.id, c.nom]));

    return {
      serverNow: t, event: D.publicEvent(ev, t), settings: { ...set, extensionMinutes: ev.extension_minutes, maxExtensions: ev.max_extensions },
      counters: {
        guests: { identified: sessions.length, active: guests.filter((g) => g.active).length, withoutSelection: guests.filter((g) => g.status === 'sans_selection').length },
        carts: { open: carts.length, inactive: carts.filter((c) => c.inactive).length, pairs: sum(carts, (c) => c.pairs), valueCents: sum(carts, (c) => c.valueCents) },
        orders: { total: resv.length, reservee: nb('reservee'), preparation: nb('preparation'), prete: nb('prete'), encaissement: nb('encaissement'), payee: nb('payee'), remise: nb('remise'), expiree: nb('expiree'), annulee: nb('annulee'), remboursee: nb('remboursee') },
        pairs: { reserved: qtyOf(resv.filter((r, i) => ACTIVE_UNPAID.has(st[i]))), sold: qtyOf(paidRes) },
        revenue: { caCents, refundedCents, paidOrders: paidRes.length, averageCents: paidRes.length ? Math.round(caCents / paidRes.length) : null },
        conversion: { paidGuests: payingGuests, identified: sessions.length, pct: sessions.length ? Math.round((payingGuests / sessions.length) * 1000) / 10 : null },
      },
      guests, carts: carts.map((c) => ({ ...c, guest: sessName.get(c.sessionId) || '—' })).sort((a, b) => b.updatedAt - a.updatedAt), orders, alerts,
      stats: {
        byCollection: [...byCol.entries()].map(([slug, v]) => ({ slug, name: colNames[slug] || slug || '—', ...v })).sort((a, b) => b.cents - a.cents),
        topSelected: top(selected), topReserved: top(tally(resv.filter((r, i) => ACTIVE_UNPAID.has(st[i])))), topSold: top(tally(paidRes)),
        prepAvgMinutes: avgMin(resv.filter((r) => r.ready_at).map((r) => r.ready_at - r.created_at)), pickupAvgMinutes: avgMin(paidRes.filter((r) => r.ready_at && r.paid_at && r.paid_at >= r.ready_at).map((r) => r.paid_at - r.ready_at)),
        methods: [...methods.entries()].map(([method, v]) => ({ method, ...v })),
      },
    };
  });
}

/** Export des invitées (administration) : identité déclarée complète, statut, commandes et montant payé */
export function guestsCsv() {
  const s = snapshot(); if (!s.guests) return D.toCsv([['Aucun événement en cours']]);
  const full = new Map(getDb().prepare('SELECT id, email FROM event_sessions WHERE event_id = ?').all(s.event.id).map((x) => [x.id, x.email]));
  const iso = (ms) => (ms ? new Date(ms).toISOString() : '');
  return D.toCsv([['Prénom', 'Nom', 'E-mail déclaré', 'Identifiée le', 'Dernière activité', 'Statut', 'Commandes', 'Payé (CHF)'],
    ...s.guests.map((g) => [g.firstName, g.lastName, full.get(g.id) || '', iso(g.identifiedAt), iso(g.lastActivityAt), g.status, g.orders.map((o) => o.ref).join(' '), (g.paidCents / 100).toFixed(2)])]);
}

/** Parcours de vente de la soirée en cours (09/12/2026) — vue d'ensemble pour les deux administrations (/admin et /event/admin) :
 *  1. personnes identifiées (infos personnelles seulement) · 2. au moins une sélection (et depuis combien de temps)
 *  3. paniers validés · 4. commandes en attente de paiement / payées, et par qui (cliente, moyen, personne qui a encaissé).
 *  Lecture seule ; les e-mails et téléphones ne sont jamais renvoyés ici. */
export function parcoursVente() {
  return D.tx((d) => {
    const t = D.nowMs(); D.expireInTx(d, t);
    const ev = D.currentEvent(d); if (!ev) return null;
    const sessions = d.prepare('SELECT id, first_name, last_name, identified_at FROM event_sessions WHERE event_id = ?').all(ev.id);
    const nomS = new Map(sessions.map((s) => [s.id, `${s.first_name} ${s.last_name}`.trim()]));
    const sel = d.prepare(`SELECT c.session_id, MIN(ci.added_at) AS depuis, MAX(ci.updated_at) AS maj, SUM(ci.qty) AS pieces
      FROM event_cart_items ci JOIN event_carts c ON c.id = ci.cart_id WHERE c.event_id = ? AND c.status = 'active' GROUP BY c.session_id`).all(ev.id);
    const resv = d.prepare('SELECT * FROM reservations WHERE event_id = ? ORDER BY id DESC').all(ev.id);
    const pay = new Map(d.prepare("SELECT p.reservation_id, p.method, p.operator_name, p.confirmed_at FROM payments p JOIN reservations r ON r.id = p.reservation_id WHERE r.event_id = ? AND p.status = 'paid'").all(ev.id).map((p) => [p.reservation_id, p]));
    const nomR = (r) => `${r.first_name} ${r.last_name || ''}`.trim();
    // une personne « a fait une sélection » si elle a un panier en cours OU a déjà validé un panier
    const avecSelection = new Set([...sel.map((s) => s.session_id), ...resv.filter((r) => r.session_id).map((r) => r.session_id)]);
    const ouvertes = sel.filter((s) => s.pieces > 0).map((s) => ({ nom: nomS.get(s.session_id) || '—', pieces: s.pieces, depuisMs: t - s.depuis, inactifMs: t - s.maj })).sort((a, b) => b.depuisMs - a.depuisMs);
    const valides = resv.filter((r) => r.state !== 'cancelled' || r.pay_state === 'paid');
    const st = resv.map((r) => [r, orderStatus(r)]);
    const attente = st.filter(([, s]) => ACTIVE_UNPAID.has(s)).map(([r, s]) => ({ ref: r.ref, nom: nomR(r), totalCents: r.total_cents, statut: s, depuisMs: t - r.created_at, vendeuse: r.seller_name || null }));
    const payees = resv.filter((r) => r.pay_state === 'paid').map((r) => { const p = pay.get(r.id); return { ref: r.ref, nom: nomR(r), totalCents: r.total_cents, methode: p?.method || null, encaissePar: p?.operator_name || null, at: p?.confirmed_at || r.paid_at || null, remise: r.handover_state === 'handed_over', vendeuse: r.seller_name || null }; });
    const moy = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length / 60000) : null);
    return {
      serverNow: t, evenement: { nom: ev.name, slug: ev.slug, statut: ev.status, mode: ev.mode },
      identifiees: sessions.length,
      sansSelection: sessions.filter((s) => !avecSelection.has(s.id)).length,
      avecSelection: avecSelection.size,
      selectionsEnCours: ouvertes, selectionDureeMoyenneMin: moy(ouvertes.map((o) => o.depuisMs)),
      paniersValides: valides.length, annulees: resv.filter((r) => r.state === 'cancelled' && r.pay_state !== 'paid').length, expirees: st.filter(([, s]) => s === 'expiree').length,
      attente, attenteCents: attente.reduce((a, x) => a + x.totalCents, 0),
      payees, payeesCents: payees.reduce((a, x) => a + x.totalCents, 0),
    };
  });
}
