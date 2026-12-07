// Demandes de retour (07/12/2026) — boutique en ligne ET vente privée.
//  · Délai : 3 jours après la RÉCEPTION effective (en ligne : statut « Livrée » ; vente privée : remise du paquet).
//  · La cliente retrouve sa commande (numéro + e-mail), choisit les articles, indique le motif (insatisfaction ou article défectueux),
//    ajoute des photos (appareil photo ou galerie) et envoie. L'administration traite : aucun remboursement ni remise en stock automatique.
import { getDb } from './db.mjs';
import * as mail from './mail.mjs';

export const DELAI_JOURS = 3;
const DAY = 86400000;
const MAX_PHOTOS = 6; const MAX_PHOTO = 4 * 1024 * 1024;
export const STATUTS = { nouvelle: 'Nouvelle', en_cours: 'En cours d’examen', acceptee: 'Acceptée', refusee: 'Refusée', cloturee: 'Clôturée' };
export const MOTIFS = { insatisfaction: 'Insatisfaction', defectueux: 'Article défectueux' };

export class RetourError extends Error { constructor(code, message, status = 422) { super(message); this.code = code; this.status = status; } }
const P = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
const normEmail = (e) => String(e || '').trim().toLowerCase();

/** Retrouve une commande et ses articles ; vérifie l'e-mail et le délai de 3 jours après réception */
export function trouverCommande({ ref, email }, t = Date.now()) {
  const d = getDb(); const r = String(ref || '').trim().toUpperCase().replace(/\s+/g, ''); const em = normEmail(email);
  if (!r || !/^\S+@\S+\.\S+$/.test(em)) throw new RetourError('champs', 'Indiquez le numéro de commande et l’adresse e-mail utilisée pour la commande.');
  let cmd = null;
  if (/^MG-\d{4}-\d{1,6}$/.test(r)) {                                            // boutique en ligne
    const o = d.prepare('SELECT * FROM commandes WHERE upper(numero) = ?').get(r);
    if (o && normEmail(P(o.client, {}).email) === em) {
      const c = P(o.client, {});
      cmd = { source: 'online', ref: o.numero, firstName: c.prenom || '', lastName: c.nom || '', email: em, receivedAt: o.livree_at ? Date.parse(o.livree_at) : null, statut: o.statut,
        items: d.prepare('SELECT l.slug AS sku, l.nom AS name, l.qty, l.prix, p.ref FROM commande_lignes l LEFT JOIN produits p ON p.slug = l.slug WHERE l.commande_id = ?').all(o.id).map((x) => ({ sku: x.sku, name: x.name, qty: x.qty, ref: x.ref || null })) };
    }
  } else if (/^R-?\d{1,4}$/.test(r)) {                                          // vente privée (numéro de commande R-xxx)
    const rr = `R-${r.replace(/^R-?/, '').padStart(3, '0')}`;
    const o = d.prepare('SELECT * FROM reservations WHERE ref = ? AND lower(email) = ? ORDER BY id DESC').get(rr, em);
    if (o) cmd = { source: 'event', ref: o.ref, firstName: o.first_name, lastName: o.last_name || '', email: em, receivedAt: o.handed_over_at || null, statut: o.handover_state,
      items: d.prepare('SELECT sku, name, qty FROM reservation_items WHERE reservation_id = ? ORDER BY id').all(o.id) };
  }
  if (!cmd) throw new RetourError('introuvable', 'Aucune commande ne correspond à ce numéro et à cette adresse e-mail.', 404);
  if (!cmd.receivedAt) throw new RetourError('pas_recue', 'Cette commande n’est pas encore indiquée comme reçue. Si vous l’avez reçue, écrivez-nous à info@magalai.ch.', 409);
  const limite = cmd.receivedAt + DELAI_JOURS * DAY;
  if (t > limite) throw new RetourError('delai_depasse', `Le délai de ${DELAI_JOURS} jours après réception est dépassé pour cette commande. Écrivez-nous à info@magalai.ch : nous regarderons avec vous.`, 409);
  const ouvert = d.prepare("SELECT ref FROM return_requests WHERE source = ? AND order_ref = ? AND status IN ('nouvelle', 'en_cours')").get(cmd.source, cmd.ref);
  return { ...cmd, limite, demandeOuverte: ouvert?.ref || null };
}

/** Type réel d'une image (signature des premiers octets) — l'extension ou le type annoncé ne suffisent pas */
function typeImage(b) {
  if (b.length > 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'image/png';
  if (b.length > 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

/** Enregistre la demande (articles, motif, photos), prévient la boutique et accuse réception à la cliente */
export function creerDemande(input, t = Date.now()) {
  const cmd = trouverCommande(input, t);
  if (cmd.demandeOuverte) throw new RetourError('deja', `Une demande est déjà en cours pour cette commande (${cmd.demandeOuverte}). Nous vous répondons au plus vite.`, 409);
  const kind = String(input.kind || ''); if (!MOTIFS[kind]) throw new RetourError('motif', 'Choisissez le motif : insatisfaction ou article défectueux.');
  const reason = String(input.reason || '').trim().slice(0, 2000); if (reason.length < 10) throw new RetourError('raison', 'Décrivez la raison du retour en quelques mots (10 caractères au moins).');
  const dispo = new Map(cmd.items.map((i) => [i.sku, i]));
  const items = []; for (const x of Array.isArray(input.items) ? input.items : []) {
    const i = dispo.get(String(x.sku)); const q = Math.floor(Number(x.qty));
    if (!i || !(q >= 1) || q > i.qty) throw new RetourError('articles', 'Sélection d’articles invalide.');
    if (!items.some((y) => y.sku === i.sku)) items.push({ sku: i.sku, name: i.name, qty: q });
  }
  if (!items.length) throw new RetourError('articles', 'Sélectionnez au moins un article à retourner.');
  const photos = (Array.isArray(input.photos) ? input.photos : []).slice(0, MAX_PHOTOS + 1);
  if (photos.length > MAX_PHOTOS) throw new RetourError('photos', `${MAX_PHOTOS} photos au maximum.`);
  const bufs = photos.map((p) => { const b = Buffer.from(String(p?.data || '').replace(/^data:[^,]*,/, ''), 'base64'); const m = typeImage(b);
    if (!m) throw new RetourError('photos', 'Une photo n’a pas pu être lue (formats acceptés : JPEG, PNG, WebP).'); if (b.length > MAX_PHOTO) throw new RetourError('photos', 'Une photo est trop lourde (4 Mo au maximum).'); return { b, m }; });
  if (kind === 'defectueux' && !bufs.length) throw new RetourError('photos', 'Pour un article défectueux, ajoutez au moins une photo du défaut.');
  const d = getDb(); let ref;
  d.exec('BEGIN IMMEDIATE');
  try {
    const n = d.prepare('SELECT COUNT(*) AS n FROM return_requests').get().n + 1; ref = `RT-${String(n).padStart(4, '0')}`;
    const id = Number(d.prepare('INSERT INTO return_requests (ref, source, order_ref, first_name, last_name, email, kind, reason, received_at, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(ref, cmd.source, cmd.ref, cmd.firstName || '—', cmd.lastName, cmd.email, kind, reason, cmd.receivedAt, 'nouvelle', t).lastInsertRowid);
    for (const i of items) d.prepare('INSERT INTO return_items (request_id, sku, name, qty) VALUES (?,?,?,?)').run(id, i.sku, i.name, i.qty);
    for (const p of bufs) d.prepare('INSERT INTO return_photos (request_id, mime, data, created_at) VALUES (?,?,?,?)').run(id, p.m, p.b, t);
    d.exec('COMMIT');
  } catch (e) { d.exec('ROLLBACK'); throw e; }
  const x = { ref, source: cmd.source, orderRef: cmd.ref, firstName: cmd.firstName, lastName: cmd.lastName, email: cmd.email, motif: MOTIFS[kind], reason, items, photos: bufs.length };
  mail.send(mail.templates.retourProprietaire(x)); mail.send(mail.templates.retourCliente(x));
  return { ref, items, kind, photos: bufs.length };
}

// ------------------------------------------------------------------ administration
export function liste() {
  const d = getDb();
  return d.prepare('SELECT * FROM return_requests ORDER BY id DESC LIMIT 300').all().map((r) => ({
    id: r.id, ref: r.ref, source: r.source, orderRef: r.order_ref, firstName: r.first_name, lastName: r.last_name, email: r.email, kind: r.kind, reason: r.reason,
    receivedAt: r.received_at, status: r.status, adminNote: r.admin_note, createdAt: r.created_at, decidedAt: r.decided_at, decidedBy: r.decided_by,
    items: d.prepare('SELECT sku, name, qty FROM return_items WHERE request_id = ?').all(r.id),
    photos: d.prepare('SELECT id FROM return_photos WHERE request_id = ? ORDER BY id').all(r.id).map((p) => p.id),
  }));
}
export function photo(id) { return getDb().prepare('SELECT mime, data FROM return_photos WHERE id = ?').get(Number(id)) || null; }
/** Décision / suivi : statut + note interne. Ne touche ni au stock ni à aucun paiement. */
export function majDemande({ id, status, note }, qui = 'administration', t = Date.now()) {
  if (!STATUTS[status]) throw new RetourError('statut', 'Statut inconnu');
  const d = getDb(); const r = d.prepare('SELECT * FROM return_requests WHERE id = ?').get(Number(id)); if (!r) throw new RetourError('introuvable', 'Demande introuvable', 404);
  const decide = ['acceptee', 'refusee', 'cloturee'].includes(status);
  d.prepare('UPDATE return_requests SET status = ?, admin_note = ?, decided_at = CASE WHEN ? THEN ? ELSE decided_at END, decided_by = CASE WHEN ? THEN ? ELSE decided_by END WHERE id = ?')
    .run(status, note == null ? r.admin_note : String(note).slice(0, 2000), decide ? 1 : 0, t, decide ? 1 : 0, qui, r.id);
  return liste().find((x) => x.id === r.id);
}
