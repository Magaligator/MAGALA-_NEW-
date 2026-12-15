// Aligne la base (data/magalai.db) sur data/catalogue.json : textes, photos, prix, collections, pièces retirées/ajoutées.
//  Relançable. Les STOCKS déjà en base sont conservés (une pièce nouvelle reprend le stock du catalogue). Sauvegarde complète d'abord.
//  Usage : node tools/sync-catalogue-serveur.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = process.env.DB_FILE || path.join(ROOT, 'data', 'magalai.db');
if (!existsSync(FILE)) { console.log('Pas de base à aligner (sera créée au démarrage).'); process.exit(0); }
const cat = JSON.parse(readFileSync(path.join(ROOT, 'data', 'catalogue.json'), 'utf8'));

// sauvegarde avant toute modification
const raw = new DatabaseSync(FILE);
const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Zurich' }).replace(' ', '_').replace(/:/g, 'h');
const backup = path.join(path.dirname(FILE), `magalai.avant-sync-catalogue-${stamp}-${process.pid}.db`);
raw.exec(`VACUUM INTO '${backup.replace(/'/g, "''")}'`);
raw.close();
console.log('Sauvegarde :', backup);

process.env.DB_FILE = FILE;
const db = await import('../server/db.mjs');
const anciens = new Map(db.getDb().prepare('SELECT slug, prix FROM produits').all().map((r) => [r.slug, r.prix]));   // 15/12/2026 : le prix saisi dans /admin fait foi, jamais écrasé par le catalogue
const avant = [...anciens.keys()];
const slugs = new Set(cat.produits.map((p) => p.slug));
let maj = 0, neuves = 0, retirees = 0, i = 0;
for (const s of avant) if (!slugs.has(s)) { db.deleteProduct(s); retirees++; }
db.getDb().exec("UPDATE produits SET ref = 'tmp-' || slug");   // libère les références MG-xxx (unicité) avant de remettre celles du catalogue
for (const p of cat.produits) {
  i++;
  const existe = avant.includes(p.slug);
  db.upsertProduct(existe && anciens.get(p.slug) > 0 ? { ...p, prix: anciens.get(p.slug) } : p, { keepStock: true });
  db.getDb().prepare('UPDATE produits SET ordre = ? WHERE slug = ?').run(i, p.slug);
  existe ? maj++ : neuves++;
}
db.setSetting('collections', cat.collections);
const n = db.getDb().prepare('SELECT COUNT(*) AS n FROM produits WHERE actif = 1').get().n;
console.log(`Catalogue aligné : ${maj} mises à jour, ${neuves} ajoutées, ${retirees} retirées — ${n} pièces en vente.`);
