#!/usr/bin/env node
// Import du listing (57 références) dans le catalogue ET le stock existants — sans second stock, sans doublon.
//
//   node tools/import-listing.mjs                  simulation (n'écrit rien) sur la base data/magalai.db (ou DB_FILE)
//   node tools/import-listing.mjs --apply          applique, en UNE transaction, avec sauvegarde de la base avant
//   node tools/import-listing.mjs --seed           réécrit data/catalogue.json (graine d'une base neuve) — puis : node tools/build_public.mjs
//   node tools/import-listing.mjs --db fichier.db  autre base
//
// Règles de sûreté :
//  • un produit est rapproché par son nom exact, ou par un alias PROBABLE signalé (voir server/listing.mjs) ; jamais de doublon ;
//  • les identifiants (ref MG-xxx, slug), prix, photos, occasions, types, « nouveau », « vedette » et l'état actif/inactif d'un produit existant ne bougent pas ;
//  • le stock d'un produit existant n'est remplacé par la quantité du listing QUE s'il n'a jamais bougé (aucune commande, vente privée,
//    correction admin) ; sinon on garde le stock actuel et on le signale « à rapprocher » ;
//  • une quantité absente du listing n'est pas un vrai zéro : elle est signalée « stock à valider » (le produit reste inactif, rien n'est vendu) ;
//  • les 9 nouvelles références sont créées INACTIVES (aucun prix dans le listing) avec leur quantité ;
//  • refus d'appliquer si une vente privée est ouverte (le stock est alors partagé en direct), sauf --force.
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rapprocher, fromListing, nouveauProduit } from '../server/listing.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const LISTING = path.join(ROOT, 'data/private/listing-2026-11-28/catalogue.json');
const IMPORT_RAISON = 'import listing 2026-11-28';
const TOTAL_ATTENDU = 194;

const listing = JSON.parse(readFileSync(LISTING, 'utf8'));
const connu = listing.filter((e) => e.stock != null);
const total = connu.reduce((s, e) => s + e.stock, 0);
console.log(`Listing : ${listing.length} références, ${connu.length} quantités renseignées, total ${total} unités (attendu : ${TOTAL_ATTENDU}) ${total === TOTAL_ATTENDU ? '✓' : '✗ ÉCART'}`);
if (total !== TOTAL_ATTENDU || listing.length !== 57 || connu.length !== 54) { console.error('Le listing ne correspond pas au contrôle 57 références / 54 quantités / 194 unités : arrêt.'); process.exit(2); }

// Photos retouchées fournies (public/magalai-bijoux/images) : seules les deux pièces dont la correspondance est proposée par le listing reçoivent leurs vraies photos
// (Hermès BO-L025 → BO-002-x ; Daniela/Camila BO-L018 → BO-003-x, spirale argentée). Magali (BO-L038) : le modèle multicolore BO-001-x (confirmé par elle : « les boucles d'oreilles de Magali »).
const PHOTOS_REELLES = {
  'BO-L025': ['BO-002-1', 'BO-002-2', 'BO-002-3'],
  'BO-L018': ['BO-003-1', 'BO-003-2', 'BO-003-3'],
  'BO-L038': ['BO-001-1', 'BO-001-2', 'BO-001-3'],   // Magali : les boucles multicolores de Magali (confirmé par elle le 28/11)
};
const imagesReelles = (sku) => PHOTOS_REELLES[sku]?.map((f, i) => ({ id: i === 0 ? 'ensemble' : `vue-${i}`, label: i === 0 ? 'Vue d’ensemble' : `Vue ${i}`, src: `magalai-bijoux/images/${f}.webp` }));

/** Fusionne une ligne du listing dans un produit existant (objet « public ») : ne touche qu'aux champs que le listing documente. */
function fusion(p, e, { stockModifiable }) {
  const f = fromListing(e, p);
  const out = { ...p, nomSource: e.name, refListing: e.sku, aValider: f.aValider };
  if (f.collection) out.collection = f.collection;
  if (f.description) out.description = f.description;
  if (!f.sansDetails) {          // le listing décrit la pièce : ses caractéristiques REMPLACENT les provisoires (rien n'est conservé s'il n'est pas dans le listing)
    out.matiere = f.matiere; out.finition = f.finition; out.pierre = f.pierre; out.couleurs = f.couleurs;
    out.dimensions = f.dimensions; out.poids = f.poids; out.details = f.details;
  }
  if (imagesReelles(e.sku)) out.images = imagesReelles(e.sku);
  if (stockModifiable(p)) out.stock = f.stockListing ?? 0;   // quantité inconnue : 0 en base (le champ n'accepte pas « vide »), produit inactif, signalé « stock » à valider
  return out;
}

function planifier(produits, { stockModifiable }) {
  const plan = rapprocher(listing, produits);
  const ordreMax = Math.max(0, ...produits.map((p) => p.ordre || 0));
  const refNum = Math.max(0, ...produits.map((p) => Number(/^MG-(\d+)$/.exec(p.ref || '')?.[1] || 0)));
  let k = 0; const lignes = [];
  for (const { entry, produit, via } of plan) {
    if (produit) {
      const mod = stockModifiable(produit);
      const apres = fusion(produit, entry, { stockModifiable: () => mod });
      let note = '';
      if (entry.stock == null) note = mod ? 'quantité inconnue : mis à 0 et signalé « stock à valider » (le produit reste inactif)' : `quantité inconnue : stock actuel conservé (${produit.stock})`;
      else if (!mod) note = `stock déjà mouvementé : conservé (${produit.stock}) ≠ listing (${entry.stock}) → à rapprocher`;
      lignes.push({ kind: 'maj', entry, avant: produit, apres, via, note });
    } else {
      k++;
      const n = nouveauProduit(entry, `MG-${String(refNum + k).padStart(3, '0')}`, ordreMax + k);
      lignes.push({ kind: 'new', entry, apres: n, via, note: 'créé INACTIF : prix à valider' });
    }
  }
  return lignes;
}

function rapport(lignes, produits) {
  const nouveaux = lignes.filter((l) => l.kind === 'new'), maj = lignes.filter((l) => l.kind === 'maj');
  console.log(`\nRapprochement : ${maj.length} produits existants mis à jour, ${nouveaux.length} nouveaux, 0 doublon.`);
  for (const l of lignes) {
    const a = l.avant, b = l.apres;
    const st = a ? `stock ${a.stock}→${b.stock}` : `stock ${b.stock}`;
    const col = a && a.collection !== b.collection ? ` collection ${a.collection}→${b.collection}` : '';
    console.log(` ${l.kind === 'new' ? '+' : '~'} ${l.entry.sku} ${l.entry.name.padEnd(26)} ${b.ref || ''} ${st}${col}${l.via !== 'nom exact' && l.via !== 'nouveau' ? '  [' + l.via + ']' : ''}${l.note ? '  — ' + l.note : ''}`);
  }
  const apresTotal = lignes.reduce((s, l) => s + (l.apres.stock || 0), 0);
  const hors = produits.filter((p) => !lignes.some((l) => l.avant?.slug === p.slug));
  console.log(`\nStock total après import (tous produits listés) : ${apresTotal} unités${hors.length ? ` ; produits hors listing laissés tels quels : ${hors.map((p) => p.nom).join(', ')}` : ''}`);
}

// ----------------------------------------------------------------- mode graine (fichier)
if (flag('--seed')) {
  const file = path.join(ROOT, 'data/catalogue.json');
  const cat = JSON.parse(readFileSync(file, 'utf8'));
  const lignes = planifier(cat.produits, { stockModifiable: () => true });
  rapport(lignes, cat.produits);
  const par = new Map(lignes.filter((l) => l.kind === 'maj').map((l) => [l.avant.slug, l.apres]));
  cat.produits = [...cat.produits.map((p) => par.get(p.slug) || p), ...lignes.filter((l) => l.kind === 'new').map((l) => l.apres)];
  const copie = path.join(ROOT, 'data/catalogue.avant-listing-2026-11-28.json'); if (!existsSync(copie)) writeFileSync(copie, readFileSync(file));   // jamais écrasée : c'est la version d'avant le listing
  writeFileSync(file, JSON.stringify(cat, null, 2) + '\n');
  console.log(`\n✓ ${file} réécrit (ancienne version : catalogue.avant-listing-2026-11-28.json).`);
  process.exit(0);
}

// ----------------------------------------------------------------- mode base de données
process.env.DB_FILE = path.resolve(opt('--db') || process.env.DB_FILE || path.join(ROOT, 'data/magalai.db'));
const dbm = await import('../server/db.mjs');
if (!existsSync(process.env.DB_FILE)) { console.error(`Base introuvable : ${process.env.DB_FILE} (lancez d'abord le site une fois, ou utilisez --seed pour une base neuve).`); process.exit(1); }
const db = dbm.openDb(process.env.DB_FILE); dbm.seedIfEmpty();
const produits = dbm.listProducts({ all: true });
const mouvementsPropres = db.prepare('SELECT slug, COUNT(*) AS n FROM mouvements_stock WHERE raison <> ? GROUP BY slug').all(IMPORT_RAISON);
const bouge = new Set(mouvementsPropres.map((r) => r.slug));
const ouverts = db.prepare("SELECT COUNT(*) AS n FROM events WHERE status = 'open'").get().n;
console.log(`Base : ${process.env.DB_FILE} — ${produits.length} produits, ${bouge.size} avec des mouvements de stock réels, ${ouverts} vente(s) privée(s) ouverte(s).`);
const lignes = planifier(produits, { stockModifiable: (p) => !bouge.has(p.slug) });
rapport(lignes, produits);

if (!flag('--apply')) { console.log('\nSIMULATION — rien n’a été écrit. Relancez avec --apply pour appliquer.'); process.exit(0); }
if (ouverts && !flag('--force')) { console.error('\nUne vente privée est OUVERTE : le stock est partagé en direct. Fermez-la ou ajoutez --force en connaissance de cause.'); process.exit(3); }

const sauvegarde = `${process.env.DB_FILE}.avant-import-${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)}`;
db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
copyFileSync(process.env.DB_FILE, sauvegarde);
console.log(`\nSauvegarde de la base : ${sauvegarde}`);
db.exec('BEGIN IMMEDIATE');
try {
  let touches = 0, crees = 0;
  for (const l of lignes) {
    const prev = l.avant;
    if (l.kind === 'new') { dbm.upsertProduct(l.apres); crees++; if (l.apres.stock) db.prepare('INSERT INTO mouvements_stock (slug, delta, stock_apres, raison, ref, created_at) VALUES (?,?,?,?,?,?)').run(l.apres.slug, l.apres.stock, l.apres.stock, IMPORT_RAISON, l.entry.sku, dbm.now()); continue; }
    const { stock: stockCible, ...reste } = l.apres;
    dbm.upsertProduct({ ...reste, stock: prev.stock }, { keepStock: true });
    if (stockCible !== prev.stock) dbm.adjustStock(prev.slug, stockCible - prev.stock, IMPORT_RAISON, l.entry.sku);
    touches++;
  }
  const total = db.prepare("SELECT COALESCE(SUM(p.stock),0) AS n FROM produits p WHERE p.ref_listing IS NOT NULL").get().n;
  db.exec('COMMIT');
  console.log(`✓ Appliqué : ${touches} produits mis à jour, ${crees} créés (inactifs). Stock total des références du listing : ${total} unités.`);
} catch (e) { db.exec('ROLLBACK'); console.error('Échec, rien n’a été modifié :', e.message); process.exit(1); }
