// Base de données SQLite (node:sqlite, intégré à Node ≥ 22.13 — aucune dépendance)
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { config, ROOT, SHOP } from './config.mjs';
import { slugify } from './catalogue.mjs';
import { applyMigrations, repairSchema } from './migrations.mjs';
import { appliquer as appliquerPromo, PromoError } from './promo.mjs';
import { couleurDe, couleurEpuisee } from '../public/assets/js/teintes.js';   // couleurs d'une pièce : même règle que le site

let db;
export const now = () => new Date().toISOString();
const J = (v) => JSON.stringify(v ?? null);
const P = (s, d = null) => { try { return s == null ? d : JSON.parse(s); } catch { return d; } };

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS produits (
  slug TEXT PRIMARY KEY, ref TEXT, nom TEXT NOT NULL, collection TEXT NOT NULL, type TEXT,
  prix REAL NOT NULL, stock INTEGER NOT NULL DEFAULT 0, nouveau INTEGER NOT NULL DEFAULT 0, vedette INTEGER NOT NULL DEFAULT 0,
  actif INTEGER NOT NULL DEFAULT 1, ordre INTEGER NOT NULL DEFAULT 0,
  matiere TEXT, pierre TEXT, couleurs TEXT, occasions TEXT, description TEXT, personnalite TEXT,
  dimensions TEXT, poids TEXT, fermoir TEXT, images TEXT, created_at TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS reglages (cle TEXT PRIMARY KEY, valeur TEXT);
CREATE TABLE IF NOT EXISTS commandes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, numero TEXT UNIQUE, token TEXT NOT NULL, statut TEXT NOT NULL, paiement TEXT,
  livraison TEXT, sous_total REAL, frais REAL, total REAL, client TEXT, adresse TEXT, cadeau TEXT, note TEXT,
  created_at TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS commande_lignes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, commande_id INTEGER NOT NULL REFERENCES commandes(id), slug TEXT NOT NULL,
  nom TEXT NOT NULL, prix REAL NOT NULL, qty INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS alertes_stock (
  id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, email TEXT NOT NULL, created_at TEXT, notified_at TEXT,
  UNIQUE(slug, email)
);
CREATE TABLE IF NOT EXISTS emails (
  id INTEGER PRIMARY KEY AUTOINCREMENT, destinataire TEXT NOT NULL, sujet TEXT NOT NULL, texte TEXT, html TEXT,
  type TEXT, ref TEXT, statut TEXT NOT NULL DEFAULT 'en_attente', erreur TEXT, fichier TEXT, created_at TEXT, sent_at TEXT
);
CREATE TABLE IF NOT EXISTS mouvements_stock (
  id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, delta INTEGER NOT NULL, stock_apres INTEGER, raison TEXT, ref TEXT, created_at TEXT
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, nom TEXT, email TEXT, sujet TEXT, message TEXT, created_at TEXT
);
CREATE TABLE IF NOT EXISTS galerie (
  id INTEGER PRIMARY KEY AUTOINCREMENT, src TEXT NOT NULL, titre TEXT, legende TEXT, evenement TEXT, date_photo TEXT, slug TEXT,
  ordre INTEGER NOT NULL DEFAULT 0, actif INTEGER NOT NULL DEFAULT 1, provisoire INTEGER NOT NULL DEFAULT 0, largeur INTEGER, hauteur INTEGER, created_at TEXT, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_lignes_cmd ON commande_lignes(commande_id);
CREATE INDEX IF NOT EXISTS idx_emails_statut ON emails(statut);
`;

export function openDb(file = config.dbFile) {
  if (db) return db;
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');   // un outil en ligne de commande lancé pendant que le serveur écrit attend (au lieu d'échouer)
  db.exec(SCHEMA);
  const cols = db.prepare('PRAGMA table_info(produits)').all().map((c) => c.name);
  for (const [c, def] of [['nom_source', 'TEXT'], ['provisoire', 'INTEGER NOT NULL DEFAULT 0'], ['ref_listing', 'TEXT'], ['finition', 'TEXT'], ['details', 'TEXT'], ['a_valider', 'TEXT'], ['prix_modifie_le', 'TEXT']]) if (!cols.includes(c)) db.exec(`ALTER TABLE produits ADD COLUMN ${c} ${def}`);
  const colsC = db.prepare('PRAGMA table_info(commandes)').all().map((c) => c.name);
  for (const [c, def] of [['ecrins', 'INTEGER NOT NULL DEFAULT 0'], ['ecrin_prix', 'REAL NOT NULL DEFAULT 0'], ['abandonnee', 'INTEGER NOT NULL DEFAULT 0'], ['code_promo', 'TEXT'], ['remise', 'REAL NOT NULL DEFAULT 0']]) if (!colsC.includes(c)) db.exec(`ALTER TABLE commandes ADD COLUMN ${c} ${def}`);
  // 21/12/2026 : une commande Stripe ne retire sa pièce du stock qu'au paiement confirmé. `stock_retire` = 1 si la pièce a déjà quitté le stock pour cette commande
  // (toutes les commandes existantes : oui, sauf les annulées, dont la pièce a été remise en vente).
  if (!colsC.includes('stock_retire')) { db.exec('ALTER TABLE commandes ADD COLUMN stock_retire INTEGER NOT NULL DEFAULT 1'); db.exec("UPDATE commandes SET stock_retire = 0 WHERE statut = 'annulee'"); }
  applyMigrations(db);   // migrations versionnées (module événement, etc.)
  // 16/12/2026 : Anissa blanche épuisée — la fiche ne cite plus cette couleur (remplacements ciblés et sans effet une fois faits ; un texte retouché dans l'admin n'est pas écrasé)
  try {
    db.prepare("UPDATE produits SET description = replace(description, 'quatre harmonies : blanc, bleu, violet mélangé et noir mélangé', 'trois harmonies : bleu, violet mélangé et noir mélangé') WHERE slug = 'anissa'").run();
    db.prepare("UPDATE produits SET details = 'Géométrique; bleu, violet mélangé, noir mélangé' WHERE slug = 'anissa' AND details = 'Géométrique; blanc, bleu, violet mélangé, noir mélangé'").run();
    // Nathalie : « plaqué or 14 k » (précisé le 17/12) — seulement si la fiche porte encore l'ancien texte
    db.prepare("UPDATE produits SET matiere = 'Argent plaqué or 14 k, Zircon' WHERE slug = 'nathalie' AND matiere = 'Argent plaqué or, Zircon'").run();
    db.prepare("UPDATE produits SET details = 'Petites créoles, argent plaqué or 14 k, zircon noir, 2,8 g' WHERE slug = 'nathalie' AND details = 'Petites créoles, argent plaqué or, zircon noir, 2,8 g'").run();
    db.prepare("UPDATE produits SET description = replace(description, 'le doré de l''argent plaqué or, comme', 'le doré de l''argent plaqué or 14 k, comme') WHERE slug = 'nathalie'").run();
  } catch { /* base de test minimale */ }
  // 17/12/2026 : les adresses des fiches suivent les prénoms (Annie, Valeria, Hermèsa). Renommage sans effet une fois fait ; anciennes adresses : redirection 301 (server.mjs).
  try { renommerFiches(db); } catch (e) { console.error('[base] renommage des fiches :', e.message); }
  // 23/12/2026 : Anaïs devient Patricia — le texte des photos du Journal suit.
  try { db.prepare("UPDATE journal_articles SET cover_alt = replace(cover_alt, 'Anaïs', 'Patricia') WHERE cover_src LIKE '%/ivoire/anais/%'").run(); } catch { /* base de test minimale */ }
  for (let i = 0; i < 2; i++) { const r = repairSchema(db); if (r.length) console.log(`[base] schéma complété : ${r.join(', ')}`); else break; }   // 2 passages : un index peut dépendre d'une colonne ajoutée au 1er
  return db;
}
/** Fiches dont l'adresse (slug) change : [ancien, nouveau, prénom affiché]. Le stock, les commandes, les alertes et les photos suivent. */
export const FICHES_RENOMMEES = Object.freeze([['agnie', 'annie', null], ['vale', 'valeria', null], ['hermes', 'hermesa', 'Hermèsa'], ['mystere', 'iyao', 'Iyao'], ['anais', 'patricia', 'Patricia']]);
export function renommerFiches(d) {
  for (const [ancien, nouveau, nom] of FICHES_RENOMMEES) {
    const a = d.prepare('SELECT 1 FROM produits WHERE slug = ?').get(ancien); const n = d.prepare('SELECT 1 FROM produits WHERE slug = ?').get(nouveau);
    if (a && !n) {
      d.exec('BEGIN IMMEDIATE');
      try {
        for (const t of ['produits', 'commande_lignes', 'alertes_stock', 'mouvements_stock', 'galerie']) d.prepare(`UPDATE ${t} SET slug = ? WHERE slug = ?`).run(nouveau, ancien);
        d.exec('COMMIT');
      } catch (e) { d.exec('ROLLBACK'); throw e; }
    }
    if (nom) d.prepare("UPDATE produits SET nom = ? WHERE slug = ? AND nom <> ?").run(nom, nouveau, nom);
  }
}
export function closeDb() { try { db?.close(); } catch { /* */ } db = undefined; }
export const getDb = () => db || openDb();

// ------------------------------------------------------------------ produits
export function rowToProduct(r) {
  if (!r) return null;
  return {
    ref: r.ref, slug: r.slug, nom: r.nom, collection: r.collection, type: r.type,
    prix: r.prix, stock: r.stock, nouveau: !!r.nouveau, vedette: !!r.vedette, actif: !!r.actif, ordre: r.ordre,
    matiere: r.matiere, pierre: r.pierre, couleurs: P(r.couleurs, []), occasions: P(r.occasions, []),
    description: r.description, personnalite: r.personnalite,
    dimensions: r.dimensions, poids: r.poids, fermoir: r.fermoir, images: P(r.images, []), createdAt: r.created_at, updatedAt: r.updated_at,
    nomSource: r.nom_source, provisoire: !!r.provisoire,
    couleursEpuisees: P(r.couleurs_epuisees, []),
    finition: r.finition, details: r.details, refListing: r.ref_listing, aValider: P(r.a_valider, []), prixModifieLe: r.prix_modifie_le || null,
  };
}

export function listProducts({ all = false } = {}) {
  const rows = getDb().prepare(`SELECT * FROM produits ${all ? '' : 'WHERE actif = 1'} ORDER BY ordre, rowid`).all();
  return rows.map(rowToProduct);
}
export const getProduct = (slug) => rowToProduct(getDb().prepare('SELECT * FROM produits WHERE slug = ?').get(slug));

/** Pièces RETENUES par les réservations actives (jusqu'au paiement, au plus 30 min après « prête ») d'une vente privée à stock lié : pas encore payées, mais déjà plus achetables en ligne. */
export function heldMap(d = getDb()) {
  const rows = d.prepare(`SELECT ri.sku AS sku, SUM(ri.qty) AS held FROM reservation_items ri
    JOIN reservations r ON r.id = ri.reservation_id AND r.state = 'active'   -- « À déballer » (délai passé) reste active : retenue jusqu'au déballage réel
    JOIN events e ON e.id = r.event_id AND e.status = 'open' AND e.stock_mode = 'shared'
    GROUP BY ri.sku`).all();
  return new Map(rows.map((r) => [r.sku, r.held]));
}
/** Stock tel que la boutique doit l'AFFICHER : stock réel moins les pièces retenues par la vente privée (une seule source de vérité, en direct). */
export function withHolds(list) {
  const h = heldMap(); if (!h.size) return list;
  return list.map((p) => ({ ...p, stock: Math.max(0, p.stock - (h.get(p.ref) || 0)) }));
}
export const listProductsPublic = (opts) => withHolds(listProducts(opts));
export const getProductPublic = (slug) => { const p = getProduct(slug); return p ? withHolds([p])[0] : p; };

export function upsertProduct(p, { keepStock = false } = {}) {
  const d = getDb();
  const slug = p.slug || slugify(p.nom);
  if (!slug || !p.nom) throw new Error('Un prénom est obligatoire.');
  const prev = d.prepare('SELECT * FROM produits WHERE slug = ?').get(slug);
  const ordre = p.ordre ?? prev?.ordre ?? (d.prepare('SELECT COALESCE(MAX(ordre),0)+1 AS n FROM produits').get().n);
  const ref = p.ref || prev?.ref || `MG-${String(ordre).padStart(3, '0')}`;
  const stock = keepStock && prev ? prev.stock : Math.max(0, Math.floor(Number(p.stock ?? prev?.stock ?? 0)));
  d.prepare(`INSERT INTO produits (slug, ref, nom, collection, type, prix, stock, nouveau, vedette, actif, ordre, matiere, pierre,
      couleurs, occasions, description, personnalite, dimensions, poids, fermoir, images, nom_source, provisoire, finition, details, ref_listing, a_valider, couleurs_epuisees, created_at, updated_at)
    VALUES (:slug,:ref,:nom,:collection,:type,:prix,:stock,:nouveau,:vedette,:actif,:ordre,:matiere,:pierre,:couleurs,:occasions,
      :description,:personnalite,:dimensions,:poids,:fermoir,:images,:nom_source,:provisoire,:finition,:details,:ref_listing,:a_valider,:couleurs_epuisees,:ts,:ts)
    ON CONFLICT(slug) DO UPDATE SET ref=:ref, nom=:nom, collection=:collection, type=:type, prix=:prix, stock=:stock, nouveau=:nouveau,
      vedette=:vedette, actif=:actif, ordre=:ordre, matiere=:matiere, pierre=:pierre, couleurs=:couleurs, occasions=:occasions,
      description=:description, personnalite=:personnalite, dimensions=:dimensions, poids=:poids, fermoir=:fermoir, images=:images, nom_source=:nom_source, provisoire=:provisoire, finition=:finition, details=:details, couleurs_epuisees=:couleurs_epuisees, ref_listing=:ref_listing, a_valider=:a_valider, updated_at=:ts`)
    .run({
      slug, ref, nom: p.nom, collection: p.collection, type: p.type ?? null, prix: Number(p.prix), stock,
      nouveau: p.nouveau ? 1 : 0, vedette: p.vedette ? 1 : 0, actif: (p.actif === false || !(Number(p.prix) > 0)) ? 0 : 1, ordre,
      matiere: p.matiere ?? null, pierre: p.pierre ?? null, couleurs: J(p.couleurs ?? []), occasions: J(p.occasions ?? []),
      description: p.description ?? '', personnalite: p.personnalite ?? '',
      dimensions: p.dimensions ?? null, poids: p.poids ?? null, fermoir: p.fermoir ?? null,
      images: J(p.images ?? P(prev?.images, [])), nom_source: p.nomSource ?? prev?.nom_source ?? null,
      provisoire: (p.provisoire ?? (prev ? !!prev.provisoire : false)) ? 1 : 0, ts: now(),
      finition: p.finition !== undefined ? p.finition : (prev?.finition ?? null), details: p.details !== undefined ? p.details : (prev?.details ?? null),
      couleurs_epuisees: J(p.couleursEpuisees !== undefined ? p.couleursEpuisees : P(prev?.couleurs_epuisees, [])),
      ref_listing: p.refListing !== undefined ? p.refListing : (prev?.ref_listing ?? null), a_valider: J(p.aValider !== undefined ? p.aValider : P(prev?.a_valider, [])),
    });
  return getProduct(slug);
}

/** Prix modifié (15/12/2026) : date du dernier changement, affichée « ✓ » en vert dans l'administration */
export function marquerPrixModifie(slug) { getDb().prepare('UPDATE produits SET prix_modifie_le = ? WHERE slug = ?').run(now(), slug); }
export function deleteProduct(slug) { getDb().prepare('DELETE FROM produits WHERE slug = ?').run(slug); }

/** Ajuste le stock (delta peut être négatif) ; journalise. Renvoie { avant, apres }. */
export function adjustStock(slug, delta, raison = 'manuel', ref = null) {
  const d = getDb();
  const r = d.prepare('SELECT stock FROM produits WHERE slug = ?').get(slug);
  if (!r) throw new Error('Produit introuvable');
  const apres = Math.max(0, r.stock + delta);
  d.prepare('UPDATE produits SET stock = ?, updated_at = ? WHERE slug = ?').run(apres, now(), slug);
  d.prepare('INSERT INTO mouvements_stock (slug, delta, stock_apres, raison, ref, created_at) VALUES (?,?,?,?,?,?)')
    .run(slug, apres - r.stock, apres, raison, ref, now());
  return { avant: r.stock, apres };
}

export function setSetting(k, v) { getDb().prepare('INSERT INTO reglages (cle, valeur) VALUES (?,?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur').run(k, J(v)); }
export function getSetting(k, d = null) { const r = getDb().prepare('SELECT valeur FROM reglages WHERE cle = ?').get(k); return r ? P(r.valeur, d) : d; }

/** Premier démarrage : charge data/catalogue.json si la base est vide */
export function seedIfEmpty() {
  const d = getDb();
  const n = d.prepare('SELECT COUNT(*) AS n FROM produits').get().n;
  const file = path.join(ROOT, 'data', 'catalogue.json');
  if (!existsSync(file)) return 0;
  const cat = JSON.parse(readFileSync(file, 'utf8'));
  setSetting('collections', cat.collections);   // les collections sont définies dans data/catalogue.json
  if (n > 0) return 0;
  let i = 0;
  for (const p of cat.produits) upsertProduct({ ...p, ordre: ++i });
  return i;
}
export const getCollections = () => getSetting('collections', []);

// ------------------------------------------------------------------ galerie « Occasions spéciales » : les boucles d'oreilles portées, photos choisies (mise à jour en direct)
const rowToPhoto = (r) => ({ id: r.id, src: r.src, titre: r.titre || '', legende: r.legende || '', evenement: r.evenement || '', date: r.date_photo || '', slug: r.slug || '',
  ordre: r.ordre, actif: !!r.actif, provisoire: !!r.provisoire, w: r.largeur || null, h: r.hauteur || null, updatedAt: r.updated_at });
export const listGalerie = ({ all = false } = {}) => getDb().prepare(`SELECT * FROM galerie ${all ? '' : 'WHERE actif = 1'} ORDER BY ordre, id`).all().map(rowToPhoto);
export const getPhoto = (id) => { const r = getDb().prepare('SELECT * FROM galerie WHERE id = ?').get(Number(id)); return r ? rowToPhoto(r) : null; };
const cleanTxt = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
export function addPhoto(p) {
  const d = getDb(); const ordre = d.prepare('SELECT COALESCE(MAX(ordre), 0) + 1 AS n FROM galerie').get().n; const ts = now();
  const r = d.prepare(`INSERT INTO galerie (src, titre, legende, evenement, date_photo, slug, ordre, actif, provisoire, largeur, hauteur, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(String(p.src), cleanTxt(p.titre, 120), cleanTxt(p.legende, 400), cleanTxt(p.evenement, 80), cleanTxt(p.date, 40), cleanTxt(p.slug, 80), ordre, p.actif === false ? 0 : 1, p.provisoire ? 1 : 0, Math.floor(Number(p.w)) || null, Math.floor(Number(p.h)) || null, ts, ts);
  return getPhoto(Number(r.lastInsertRowid));
}
export function updatePhoto(id, patch) {
  const prev = getPhoto(id); if (!prev) return null;
  const v = { ...prev, ...patch };
  getDb().prepare('UPDATE galerie SET titre = ?, legende = ?, evenement = ?, date_photo = ?, slug = ?, actif = ?, provisoire = ?, updated_at = ? WHERE id = ?')
    .run(cleanTxt(v.titre, 120), cleanTxt(v.legende, 400), cleanTxt(v.evenement, 80), cleanTxt(v.date, 40), cleanTxt(v.slug, 80), v.actif === false || v.actif === 0 ? 0 : 1, patch.provisoire === undefined ? (prev.provisoire ? 1 : 0) : (patch.provisoire ? 1 : 0), now(), Number(id));
  return getPhoto(id);
}
export function deletePhoto(id) { const p = getPhoto(id); if (p) getDb().prepare('DELETE FROM galerie WHERE id = ?').run(Number(id)); return p; }
/** Monte (delta < 0) ou descend (delta > 0) une photo d'un rang */
export function movePhoto(id, delta) {
  const d = getDb(); const liste = d.prepare('SELECT id, ordre FROM galerie ORDER BY ordre, id').all(); const i = liste.findIndex((x) => x.id === Number(id)); const j = i + (delta < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= liste.length) return false;
  const ts = now(); d.prepare('UPDATE galerie SET ordre = ?, updated_at = ? WHERE id = ?').run(liste[j].ordre, ts, liste[i].id); d.prepare('UPDATE galerie SET ordre = ?, updated_at = ? WHERE id = ?').run(liste[i].ordre, ts, liste[j].id);
  if (liste[i].ordre === liste[j].ordre) { liste.splice(j, 0, liste.splice(i, 1)[0]); liste.forEach((x, k) => d.prepare('UPDATE galerie SET ordre = ? WHERE id = ?').run(k + 1, x.id)); }
  return true;
}
/** Empreinte de la galerie : change dès qu'une photo est ajoutée, retirée, masquée ou modifiée (la page publique la compare toutes les 20 s) */
export function galerieVersion() { const r = getDb().prepare("SELECT COUNT(*) AS n, COALESCE(SUM(actif), 0) AS a, COALESCE(MAX(updated_at), '') AS m, COALESCE(SUM(ordre), 0) AS o FROM galerie").get(); return `${r.n}.${r.a}.${r.o}.${r.m}`; }
/** Premier démarrage : quelques photos provisoires pour que la page ne soit pas vide (une seule fois, même si la galerie est ensuite vidée) */
export function seedGalerieIfEmpty() {
  if (getSetting('galerie_semee', false)) return 0;
  const file = path.join(ROOT, 'data', 'galerie-seed.json');
  if (!existsSync(file) || getDb().prepare('SELECT COUNT(*) AS n FROM galerie').get().n > 0) { setSetting('galerie_semee', true); return 0; }
  const items = JSON.parse(readFileSync(file, 'utf8')); for (const it of items) addPhoto({ ...it, provisoire: true });
  setSetting('galerie_semee', true); return items.length;
}

// ------------------------------------------------------------------ commandes
export class OrderError extends Error {
  constructor(message, { status = 422, fields = null, code = 'invalid' } = {}) { super(message); this.status = status; this.fields = fields; this.code = code; }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (s, max = 200) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

/** Destinations de la boutique en ligne (décision du 21/12/2026) ; tout autre pays : livraison sur offre */
export const PAYS_LIVRES = ['Suisse', 'France', 'Liechtenstein', 'Côte d’Ivoire', 'Ghana'];
/** Pays où le code postal n'est pas d'usage courant : NPA facultatif */
export const PAYS_SANS_NPA = ['Côte d’Ivoire', 'Ghana'];

export function computeShipping(modeId, sousTotal, pays = 'Suisse') {
  const m = SHOP.livraison.find((x) => x.id === modeId);
  if (!m) return null;
  const gratuit = pays === 'Suisse' && m.gratuitDes != null && sousTotal >= m.gratuitDes;   // livraison offerte : en Suisse seulement
  return { id: m.id, nom: m.nom, delai: m.delai, frais: gratuit ? 0 : m.prix };
}

/**
 * Crée une commande de façon atomique : vérifie le stock, le décrémente, enregistre.
 * Retourne { commande, epuises:[produits qui tombent à 0], bas:[produits sous le seuil d'alerte] }.
 */
/** La commande retient-elle ses pièces dans le stock ? Paiement en ligne (Stripe) : seulement une fois payée (le premier qui paie a la pièce). Autres modes : dès la création, jusqu'à l'annulation. */
export const retientStock = (paiement, statut) => statut !== 'annulee' && (paiement !== 'stripe' || ['payee', 'preparation', 'expediee', 'livree'].includes(statut));

/** « 1223 Cologny » ou « CH-1223 » saisi dans la case NPA : on garde seulement le numéro (4 à 5 chiffres) */
const npaNet = (s) => { const m = String(s || '').match(/\d{4,5}/); return m ? m[0] : String(s || '').replace(/\s/g, ''); };

/** Nombre de commandes (non annulées) déjà passées avec ce code, éventuellement avec cette adresse e-mail. */
export function usagesCode(code, email = '') {
  const d = getDb(); const k = String(code).toUpperCase();
  const vivante = "statut != 'annulee' AND abandonnee = 0 AND NOT (paiement = 'stripe' AND statut = 'en_attente_paiement')";   // une page Stripe non payée ne « consomme » pas le code : la cliente peut réessayer
  return email ? d.prepare(`SELECT COUNT(*) AS n FROM commandes WHERE code_promo = ? AND ${vivante} AND lower(json_extract(client, '$.email')) = lower(?)`).get(k, email).n
    : d.prepare(`SELECT COUNT(*) AS n FROM commandes WHERE code_promo = ? AND ${vivante}`).get(k).n;
}
/** Commandes déjà passées (et réellement engagées : ni annulées ni en attente d'un paiement Stripe) par cette adresse e-mail. */
export function commandesDe(email) {
  return getDb().prepare("SELECT COUNT(*) AS n FROM commandes WHERE statut != 'annulee' AND abandonnee = 0 AND NOT (paiement = 'stripe' AND statut = 'en_attente_paiement') AND lower(json_extract(client, '$.email')) = lower(?)").get(String(email)).n;
}
/** Aperçu d'un code promo pour un panier (sans rien enregistrer) : { code, libelle, remise } ou OrderError. Les prix viennent de la base, jamais du navigateur. */
export function previewPromo(saisi, lignes, email = '') {
  const d = getDb(); let sous = 0;
  for (const l of Array.isArray(lignes) ? lignes : []) { const p = d.prepare('SELECT prix FROM produits WHERE slug = ? AND actif = 1').get(String(l.slug || '')); if (p) sous += p.prix * Math.max(1, Math.min(20, Math.floor(Number(l.qty) || 0))); }
  sous = Math.round(sous * 100) / 100;
  try { return { ...appliquerPromo(saisi, sous, { email, usages: usagesCode, dejaClient: commandesDe }), sousTotal: sous }; }
  catch (e) { if (e instanceof PromoError) throw new OrderError(e.message, { code: 'promo', fields: { codePromo: e.message } }); throw e; }
}

export function createOrder(input) {
  const d = getDb();
  const errors = {};
  const c = input.client || {}, a = input.adresse || {};
  const client = { prenom: clean(c.prenom, 60), nom: clean(c.nom, 60), email: clean(c.email, 120).toLowerCase(), tel: clean(c.tel, 40),
    canalRecu: c.canalRecu === 'sms' ? 'sms' : 'email',   // reçu de commande par SMS ou par e-mail, au choix de la cliente (16/12/2026)
    promo: c.promo === true || c.promo === 'true' || c.promo === 1 };   // accepte les nouveautés/promotions sur ce même canal
  const adresse = { rue: clean(a.rue, 120), complement: clean(a.complement, 120), npa: npaNet(clean(a.npa, 40)), ville: clean(a.ville, 80), pays: clean(a.pays || 'Suisse', 60) };
  if (!client.prenom) errors['client.prenom'] = 'Prénom requis';
  if (!client.nom) errors['client.nom'] = 'Nom requis';
  if (!EMAIL_RE.test(client.email)) errors['client.email'] = 'E-mail invalide';
  if (!adresse.rue) errors['adresse.rue'] = 'Adresse requise';
  if (!PAYS_LIVRES.includes(adresse.pays)) errors['adresse.pays'] = 'Pour ce pays, la livraison est sur offre : écrivez à info@magalai.ch';
  if (!adresse.npa && !PAYS_SANS_NPA.includes(adresse.pays)) errors['adresse.npa'] = 'NPA requis';
  if (!adresse.ville) errors['adresse.ville'] = 'Ville requise';
  if (client.canalRecu === 'sms' && client.tel.replace(/\D/g, '').length < 9) errors['client.tel'] = 'Numéro de téléphone requis pour recevoir le reçu par SMS';
  const modeId = String(input.livraison || '');
  if (!SHOP.livraison.some((x) => x.id === modeId)) errors.livraison = 'Choisissez un mode de livraison';
  if (modeId === 'express') {   // Express CHF 15 : uniquement les codes postaux de Genève desservis ; ailleurs, la boutique établit un devis de livraison
    const zones = SHOP.livraison.find((x) => x.id === 'express')?.zones || [];
    if (zones.length && (adresse.pays !== 'Suisse' || !zones.includes(adresse.npa.replace(/\s/g, '')))) errors['adresse.npa'] = 'Cette adresse n’est pas couverte par la livraison Express. Pour une livraison Express sur demande spéciale, demandez un devis de livraison : appelez le +41 79 851 00 79 ou écrivez à info@magalai.ch, ou choisissez Rapide ou Standard.';
  }
  if (modeId === 'express' && client.tel.replace(/\D/g, '').length < 9) errors['client.tel'] = 'Téléphone requis pour la livraison express';
  const lignes = Array.isArray(input.lignes) ? input.lignes : [];
  if (!lignes.length) errors.lignes = 'Votre panier est vide';
  if (Object.keys(errors).length) throw new OrderError('Merci de vérifier le formulaire.', { fields: errors });

  const cadeau = input.cadeau ? { actif: !!input.cadeau.actif, message: clean(input.cadeau.message, 400), de: clean(input.cadeau.de, 80) } : { actif: false };
  // Paiement : hors démonstration, SEUL TWINT (manuel) est accepté → la commande reste « en attente de paiement » jusqu'à la
  // validation par la boutique. Jamais de commande « payée » sans paiement réel (« demo » et « carte » simulée refusés).
  const demoPay = config.paymentMode === 'demo';
  const stripePay = config.paymentMode === 'stripe';   // carte / TWINT via Stripe Checkout : la commande reste en attente jusqu'au webhook signé
  let paiement = input.paiement == null || input.paiement === '' ? (demoPay ? 'demo' : stripePay ? 'stripe' : 'twint') : String(input.paiement);
  if (demoPay) { if (!['demo', 'twint', 'carte', 'facture'].includes(paiement)) paiement = 'demo'; }
  else if (paiement !== (stripePay ? 'stripe' : 'twint')) throw new OrderError(stripePay ? 'Ce moyen de paiement n’est pas disponible : le règlement se fait en ligne par carte ou TWINT.' : 'Ce moyen de paiement n’est pas disponible : le règlement se fait par TWINT.', { status: 422, code: 'paiement', fields: { paiement: 'Choisissez TWINT' } });

  d.exec('BEGIN IMMEDIATE');
  try {
    const merged = new Map(); const parCouleur = new Map();   // stock vérifié par création ; une ligne de commande par couleur choisie (10/12/2026)
    for (const l of lignes) {
      const q = Math.max(1, Math.min(20, Math.floor(Number(l.qty) || 0)));
      if (!l.slug) continue;
      merged.set(l.slug, (merged.get(l.slug) || 0) + q);
      const k = String(l.couleur || '').slice(0, 40); const m = parCouleur.get(l.slug) || new Map(); m.set(k, (m.get(k) || 0) + q); parCouleur.set(l.slug, m);
    }
    const items = []; const manque = []; const held = heldMap(d);   // pièces retenues par la vente privée : indisponibles en ligne
    for (const [slug, qty] of merged) {
      const p = d.prepare('SELECT * FROM produits WHERE slug = ? AND actif = 1').get(slug);
      if (!p) { manque.push({ slug, raison: 'indisponible' }); continue; }
      for (const c of parCouleur.get(slug).keys()) if (c && couleurEpuisee(p, c)) throw new OrderError(`${p.nom} — ${c} n’est plus disponible. Retirez-la de votre panier ou choisissez une autre couleur.`, { status: 409, code: 'couleur', fields: { couleurEpuisee: { slug, nom: p.nom, couleur: c } } });
      const dispo = p.stock - (held.get(p.ref) || 0);
      if (dispo < qty) { manque.push({ slug, nom: p.nom, raison: 'stock', disponible: Math.max(0, dispo) }); continue; }
      items.push({ p, qty });
    }
    if (manque.length) throw new OrderError('Certaines pièces ne sont plus disponibles en quantité suffisante.', { status: 409, code: 'stock', fields: { manque } });

    const sousTotal = Math.round(items.reduce((s, x) => s + x.p.prix * x.qty, 0) * 100) / 100;
    const ship = computeShipping(modeId, sousTotal, adresse.pays);
    // écrin cadeau (option payante) : au plus un par paire commandée ; ne compte pas dans le seuil de livraison offerte
    const nbPaires = items.reduce((s, x) => s + x.qty, 0);
    const ecrins = Math.max(0, Math.min(nbPaires, Math.floor(Number(input.ecrins) || 0)));
    const ecrinPrix = SHOP.ecrinCadeau.prix;
    let promo = null;   // code promo (24/12/2026) : remise sur les pièces, recalculée ici ; un code refusé bloque la commande (la cliente le voit et peut le retirer)
    if (String(input.codePromo || '').trim()) {
      try { promo = appliquerPromo(input.codePromo, sousTotal, { email: client.email, usages: usagesCode, dejaClient: commandesDe }); }
      catch (e) { if (e instanceof PromoError) throw new OrderError(e.message, { code: 'promo', fields: { codePromo: e.message } }); throw e; }
    }
    const remise = promo ? promo.remise : 0;
    const total = Math.round((sousTotal - remise + ship.frais + ecrins * ecrinPrix) * 100) / 100;
    const statut = paiement === 'demo' || paiement === 'carte' ? 'payee' : 'en_attente_paiement';
    const token = randomBytes(12).toString('hex');
    const ts = now();
    const ins = d.prepare(`INSERT INTO commandes (numero, token, statut, paiement, livraison, sous_total, frais, total, client, adresse, cadeau, note, ecrins, ecrin_prix, code_promo, remise, created_at, updated_at)
      VALUES ('', ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(token, statut, paiement, modeId, sousTotal, ship.frais, total, J(client), J(adresse), J(cadeau), clean(input.note, 500), ecrins, ecrins ? ecrinPrix : 0, promo ? promo.code : null, remise, ts, ts);
    const id = Number(ins.lastInsertRowid);
    const numero = `MG-${new Date().getFullYear()}-${String(id).padStart(4, '0')}`;
    d.prepare('UPDATE commandes SET numero = ? WHERE id = ?').run(numero, id);

    const epuises = [], bas = [];
    for (const { p, qty } of items) {
      const fin = p.finition && d.prepare('SELECT COUNT(*) AS n FROM produits WHERE lower(nom) = lower(?) AND actif = 1').get(p.nom).n > 1 ? String(p.finition).toLowerCase().replace(/^doré$/, 'dorée').replace(/^argenté$/, 'argentée') : '';
      // « Daniela (dorée) » : la finition figure sur la commande ; « Anissa — Bleu » : la couleur choisie aussi (couleur inconnue = ignorée)
      const base = fin ? `${p.nom} (${fin})` : p.nom; const lignesCouleur = new Map();
      for (const [c, q] of parCouleur.get(p.slug) || [['', qty]]) { const k = couleurDe(p, c); lignesCouleur.set(k, (lignesCouleur.get(k) || 0) + q); }
      for (const [c, q] of lignesCouleur) d.prepare('INSERT INTO commande_lignes (commande_id, slug, nom, prix, qty) VALUES (?,?,?,?,?)').run(id, p.slug, c ? `${base} — ${c}` : base, p.prix, q);
      if (!retientStock(paiement, statut)) continue;   // Stripe : la pièce ne quitte le stock qu'au paiement confirmé (setOrderStatus → « payee »), pas à la validation du panier
      const { apres } = adjustStock(p.slug, -qty, 'commande', numero);
      if (apres === 0) epuises.push(rowToProduct(d.prepare('SELECT * FROM produits WHERE slug = ?').get(p.slug)));
      else if (config.lowStockAlert > 0 && apres <= config.lowStockAlert) bas.push(rowToProduct(d.prepare('SELECT * FROM produits WHERE slug = ?').get(p.slug)));
    }
    if (!retientStock(paiement, statut)) d.prepare('UPDATE commandes SET stock_retire = 0 WHERE id = ?').run(id);
    d.exec('COMMIT');
    return { commande: getOrder(id), epuises, bas };
  } catch (e) {
    try { d.exec('ROLLBACK'); } catch { /* */ }
    throw e;
  }
}

function rowToOrder(r, lignes) {
  if (!r) return null;
  return {
    id: r.id, numero: r.numero, token: r.token, statut: r.statut, paiement: r.paiement, livraison: r.livraison,
    sousTotal: r.sous_total, frais: r.frais, ecrins: r.ecrins || 0, ecrinPrix: r.ecrin_prix || 0, codePromo: r.code_promo || '', remise: r.remise || 0, total: r.total, client: P(r.client, {}), adresse: P(r.adresse, {}),
    cadeau: P(r.cadeau, {}), note: r.note, createdAt: r.created_at, updatedAt: r.updated_at, abandonnee: !!r.abandonnee, stockRetire: r.stock_retire !== 0, lignes,
  };
}
export function getOrder(id) {
  const r = getDb().prepare('SELECT * FROM commandes WHERE id = ?').get(id);
  if (!r) return null;
  return rowToOrder(r, getDb().prepare('SELECT id, slug, nom, prix, qty FROM commande_lignes WHERE commande_id = ?').all(id));
}
export function getOrderByNumero(numero) {
  const r = getDb().prepare('SELECT id FROM commandes WHERE numero = ?').get(numero);
  return r ? getOrder(r.id) : null;
}
export function listOrders(limit = 200) {
  return getDb().prepare('SELECT id FROM commandes ORDER BY id DESC LIMIT ?').all(limit).map((r) => getOrder(r.id));
}

/** Remplace une pièce dans une commande de la boutique (15/12/2026) : la cliente repart avec une autre pièce, éventuellement à un autre prix (ex. Aliah → Hermesa à CHF 69).
 *  Le stock suit (l'ancienne pièce est rendue, la nouvelle retirée) ; sous-total et total sont recalculés. Les frais de livraison et les écrins restent
 *  ceux de la commande (montants convenus avec la cliente). Le prix de la boutique n'est jamais modifié : le prix saisi ne vaut que pour cette ligne. */
export function replaceOrderLine(id, { ligneId, slug, prix = null, qty = null } = {}) {
  const d = getDb(); d.exec('BEGIN IMMEDIATE');
  try {
    const o = getOrder(id); if (!o) throw new OrderError('Commande introuvable', { status: 404, code: 'introuvable' });
    if (o.statut === 'annulee') throw new OrderError('Commande annulée : réactivez-la d’abord (changez son statut)', { status: 409, code: 'annulee' });
    const l = d.prepare('SELECT * FROM commande_lignes WHERE id = ? AND commande_id = ?').get(Number(ligneId), id); if (!l) throw new OrderError('Ligne de commande introuvable', { status: 404, code: 'ligne' });
    const p = d.prepare('SELECT * FROM produits WHERE slug = ? AND actif = 1').get(String(slug)); if (!p) throw new OrderError('Pièce inconnue ou retirée de la vente', { status: 404, code: 'piece' });
    const n = qty == null || qty === '' ? l.qty : Math.floor(Number(qty));
    if (!(n >= 1 && n <= l.qty)) throw new OrderError(`Quantité : de 1 à ${l.qty}`, { code: 'qty' });
    const nouveauPrix = prix == null || prix === '' ? p.prix : Math.round(Number(String(prix).replace(',', '.')) * 100) / 100;
    if (!(nouveauPrix > 0 && nouveauPrix <= 100000)) throw new OrderError('Prix invalide', { code: 'prix' });
    const meme = p.slug === l.slug;
    if (meme && nouveauPrix === l.prix) throw new OrderError('Rien à changer : choisissez une autre pièce ou un autre prix', { code: 'inchange' });
    if (meme && n !== l.qty) throw new OrderError('Pour une même pièce, modifiez toute la ligne', { code: 'qty' });
    const stocks = [];
    if (!meme && o.stockRetire) {   // une commande qui ne retient pas encore ses pièces (paiement en attente) ne touche pas au stock
      const dispo = p.stock - (heldMap(d).get(p.ref) || 0);   // pièces retenues par la vente privée : indisponibles
      if (dispo < n) throw new OrderError(`Stock insuffisant pour ${p.nom} : ${Math.max(0, dispo)} disponible(s)`, { status: 409, code: 'stock' });
      const nv = adjustStock(p.slug, -n, 'remplacement dans une commande', o.numero); stocks.push({ slug: p.slug, ...nv });
      if (d.prepare('SELECT 1 FROM produits WHERE slug = ?').get(l.slug)) { const an = adjustStock(l.slug, n, 'remplacement dans une commande', o.numero); stocks.push({ slug: l.slug, ...an }); }
    }
    const fin = p.finition && d.prepare('SELECT COUNT(*) AS c FROM produits WHERE lower(nom) = lower(?) AND actif = 1').get(p.nom).c > 1 ? String(p.finition).toLowerCase().replace(/^doré$/, 'dorée').replace(/^argenté$/, 'argentée') : '';
    const nom = fin ? `${p.nom} (${fin})` : p.nom;
    if (n === l.qty) d.prepare('UPDATE commande_lignes SET slug = ?, nom = ?, prix = ? WHERE id = ?').run(p.slug, nom, nouveauPrix, l.id);
    else {
      d.prepare('UPDATE commande_lignes SET qty = qty - ? WHERE id = ?').run(n, l.id);
      d.prepare('INSERT INTO commande_lignes (commande_id, slug, nom, prix, qty) VALUES (?,?,?,?,?)').run(id, p.slug, nom, nouveauPrix, n);
    }
    const sous = Math.round(d.prepare('SELECT SUM(prix * qty) AS s FROM commande_lignes WHERE commande_id = ?').get(id).s * 100) / 100;
    const total = Math.max(0, Math.round((sous - (o.remise || 0) + (o.frais || 0) + (o.ecrins || 0) * (o.ecrinPrix || 0)) * 100) / 100);   // la remise du code promo (montant fixe) reste acquise
    d.prepare('UPDATE commandes SET sous_total = ?, total = ?, updated_at = ? WHERE id = ?').run(sous, total, now(), id);
    d.exec('COMMIT');
    return { commande: getOrder(id), totalFrom: o.total, totalTo: total, stocks, de: { slug: l.slug, nom: l.nom, prix: l.prix }, vers: { slug: p.slug, nom, prix: nouveauPrix }, qty: n };
  } catch (e) { try { d.exec('ROLLBACK'); } catch { /* */ } throw e; }
}

/** 19/12/2026 : une commande Stripe n'existe « pour de bon » qu'une fois payée. Un paiement jamais terminé (page fermée, carte refusée) est annulé après `minutes`
 *  (la page Stripe expire à 1 h) : les pièces retenues reviennent en vente et la ligne disparaît de la liste des commandes (abandonnee = 1). Renvoie le nombre annulé. */
export function annulerImpayeesStripe(minutes = 120) {
  const d = getDb();
  const limite = new Date(Date.now() - minutes * 60_000).toISOString();
  const ids = d.prepare("SELECT id FROM commandes WHERE statut = 'en_attente_paiement' AND paiement = 'stripe' AND created_at < ?").all(limite).map((r) => r.id);
  for (const id of ids) { setOrderStatus(id, 'annulee'); d.prepare('UPDATE commandes SET abandonnee = 1 WHERE id = ?').run(id); }
  return ids.length;
}
/** Paiement Stripe arrivé après l'annulation automatique : la commande redevient « payée » (pièces retenues de nouveau) et reparaît dans la liste. */
export function reprendreAbandonnee(id) {
  const r = setOrderStatus(id, 'payee');
  getDb().prepare('UPDATE commandes SET abandonnee = 0 WHERE id = ?').run(id);
  return { ...r, commande: getOrder(id) || r.commande };
}

/** Une commande encore impayée peut-elle toujours être servie ? Renvoie les pièces dont le stock disponible (hors pièces retenues par la vente privée) est devenu insuffisant.
 *  Sert avant d'ouvrir (ou de rouvrir) la page de paiement : la première cliente qui paie a la pièce, les suivantes la voient indisponible. */
export function piecesIndisponibles(o) {
  const d = getDb(); const held = heldMap(d); const parPiece = new Map();
  for (const l of o.lignes) parPiece.set(l.slug, (parPiece.get(l.slug) || 0) + l.qty);
  const manque = [];
  for (const [slug, qty] of parPiece) {
    const p = d.prepare('SELECT * FROM produits WHERE slug = ?').get(slug);
    const dispo = p ? p.stock - (held.get(p.ref) || 0) : 0;
    if (!p || !p.actif || dispo < qty) manque.push({ slug, nom: p ? p.nom : slug, voulu: qty, disponible: Math.max(0, dispo) });
  }
  return manque;
}

export const ORDER_STATUTS = ['en_attente_paiement', 'payee', 'preparation', 'expediee', 'livree', 'annulee'];
/** Change le statut. Le stock suit : une commande qui retient ses pièces (voir retientStock) les a retirées du stock, une qui n'en retient plus les remet — une seule fois, grâce à `stock_retire`.
 *  Renvoie { commande, restock:[slug remis en stock], epuises:[pièces tombées à 0], bas:[pièces sous le seuil], manque:[pièces payées mais plus assez en stock] }. */
export function setOrderStatus(id, statut) {
  if (!ORDER_STATUTS.includes(statut)) throw new Error('Statut inconnu');
  const d = getDb();
  d.exec('BEGIN IMMEDIATE');
  try {
    const o = getOrder(id);
    if (!o) throw new Error('Commande introuvable');
    const restock = [], epuises = [], bas = [], manque = [];
    const doit = retientStock(o.paiement, statut);
    if (o.stockRetire && !doit) {
      for (const l of o.lignes) { adjustStock(l.slug, l.qty, 'annulation', o.numero); restock.push(l.slug); }
      d.prepare('UPDATE commandes SET stock_retire = 0 WHERE id = ?').run(id);
    } else if (!o.stockRetire && doit) {
      const raison = o.paiement === 'stripe' ? 'paiement' : 'réactivation';
      const parPiece = new Map(); for (const l of o.lignes) parPiece.set(l.slug, (parPiece.get(l.slug) || 0) + l.qty);
      for (const [slug, qty] of parPiece) {
        const p = d.prepare('SELECT * FROM produits WHERE slug = ?').get(slug);
        if (!p) continue;
        if (p.stock < qty) manque.push({ slug, nom: p.nom, voulu: qty, dispo: p.stock });   // payée alors qu'une autre cliente a payé avant : jamais de stock négatif, la boutique est prévenue
        const { apres } = adjustStock(slug, -qty, raison, o.numero);
        const fiche = () => rowToProduct(d.prepare('SELECT * FROM produits WHERE slug = ?').get(slug));
        if (apres === 0) epuises.push(fiche());
        else if (config.lowStockAlert > 0 && apres <= config.lowStockAlert) bas.push(fiche());
      }
      d.prepare('UPDATE commandes SET stock_retire = 1 WHERE id = ?').run(id);
    }
    d.prepare("UPDATE commandes SET statut = ?, updated_at = ?, livree_at = CASE WHEN ? = 'livree' THEN COALESCE(livree_at, ?) ELSE livree_at END WHERE id = ?").run(statut, now(), statut, now(), id);   // réception effective : départ du délai de retour
    d.exec('COMMIT');
    return { commande: getOrder(id), restock, epuises, bas, manque };
  } catch (e) { try { d.exec('ROLLBACK'); } catch { /* */ } throw e; }
}

// ------------------------------------------------------------------ alertes retour en stock, e-mails, messages
export function addStockAlert(slug, email) {
  const e = clean(email, 120).toLowerCase();
  if (!EMAIL_RE.test(e)) throw new OrderError('E-mail invalide', { fields: { email: 'E-mail invalide' } });
  const p = getProduct(slug);
  if (!p) throw new OrderError('Pièce introuvable', { status: 404 });
  const r = getDb().prepare('INSERT OR IGNORE INTO alertes_stock (slug, email, created_at) VALUES (?,?,?)').run(slug, e, now());
  return { nouveau: r.changes > 0, produit: p, email: e };
}
export const pendingAlerts = (slug) => getDb().prepare('SELECT * FROM alertes_stock WHERE slug = ? AND notified_at IS NULL').all(slug);
export const markAlertNotified = (id) => getDb().prepare('UPDATE alertes_stock SET notified_at = ? WHERE id = ?').run(now(), id);
export const listAlerts = () => getDb().prepare('SELECT * FROM alertes_stock ORDER BY id DESC LIMIT 300').all();

export function insertEmail(m) {
  const pj = Array.isArray(m.attachments) && m.attachments.length ? JSON.stringify(m.attachments.map((a) => ({ name: String(a.name), mime: String(a.mime || 'application/octet-stream'), b64: Buffer.from(a.data).toString('base64') }))) : null;
  const r = getDb().prepare('INSERT INTO emails (destinataire, sujet, texte, html, type, ref, statut, created_at, pj) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(m.to, m.subject, m.text || '', m.html || '', m.type || null, m.ref || null, 'en_attente', now(), pj);
  return Number(r.lastInsertRowid);
}
export const getEmail = (id) => getDb().prepare('SELECT * FROM emails WHERE id = ?').get(id);
export const listEmails = (limit = 200) => getDb().prepare('SELECT id, destinataire, sujet, type, ref, statut, erreur, fichier, created_at, sent_at FROM emails ORDER BY id DESC LIMIT ?').all(limit);
export const emailsToSend = () => getDb().prepare("SELECT * FROM emails WHERE statut IN ('en_attente','erreur') ORDER BY id").all();
export function markEmail(id, statut, { erreur = null, fichier = null } = {}) {
  getDb().prepare('UPDATE emails SET statut = ?, erreur = ?, fichier = COALESCE(?, fichier), sent_at = ? WHERE id = ?')
    .run(statut, erreur, fichier, statut === 'envoye' || statut === 'fichier' ? now() : null, id);
}
/** Abonnée aux nouveautés/promotions (canal « email » ou « sms »). Une réinscription réactive une désinscription. */
export function addAbonne({ canal, adresse, prenom = null, source = null, ref = null }) {
  const c = canal === 'sms' ? 'sms' : 'email';
  const a = clean(adresse, 120); if (!a) return false;
  getDb().prepare(`INSERT INTO abonnes (canal, adresse, prenom, source, ref, created_at) VALUES (?,?,?,?,?,?)
    ON CONFLICT(canal, adresse) DO UPDATE SET desinscrit_at = NULL, prenom = COALESCE(excluded.prenom, prenom)`).run(c, c === 'email' ? a.toLowerCase() : a, prenom ? clean(prenom, 60) : null, source, ref, now());
  return true;
}
export const listAbonnes = () => getDb().prepare('SELECT canal, adresse, prenom, source, ref, created_at, desinscrit_at FROM abonnes ORDER BY id').all();
export const listMessages = (limit = 200) => getDb().prepare('SELECT id, nom, email, sujet, message, created_at FROM messages ORDER BY id DESC LIMIT ?').all(limit);
export function addMessage(m) {
  getDb().prepare('INSERT INTO messages (nom, email, sujet, message, created_at) VALUES (?,?,?,?,?)').run(clean(m.nom, 80), clean(m.email, 120), clean(m.sujet, 120), clean(m.message, 3000), now());
}
export const listMovements = (limit = 100) => getDb().prepare('SELECT * FROM mouvements_stock ORDER BY id DESC LIMIT ?').all(limit);
