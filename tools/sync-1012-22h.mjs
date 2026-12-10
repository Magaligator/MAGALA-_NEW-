// Aligne la base locale (data/magalai.db) sur data/catalogue.json à 22 h le 10/12/2026 : toutes les pièces en vente (prix manquant = 100 provisoire), photos Batch6 (relançable).
//  Sauvegarde complète d'abord. Pièces touchées : photos, collection (Kathy → Essentiels), texte (Christiane = Fifi),
//  mise en ligne (Reyhan) ou retrait (Fifi, Ornella), phrases de personnalité. Stocks intacts ; un prix n'est posé que s'il manquait (0).
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = process.env.DB_FILE || path.join(ROOT, 'data', 'magalai.db');
const cat = JSON.parse(readFileSync(path.join(ROOT, 'data', 'catalogue.json'), 'utf8'));
const SLUGS = ['fabiola', 'anissa', 'natalia', 'gihene', 'anais', 'catherine', 'nayla', 'hinda', 'aliah', 'nadine', 'solange', 'tecla', 'mystere', 'cleopatre-et-nefertiti', 'kimia', 'malaika', 'rose'];
const d = new DatabaseSync(FILE);
const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Zurich' }).replace(' ', '_').replace(':', 'h').replace(':', 'm');
const backup = path.join(path.dirname(FILE), `magalai.avant-1012-22h-${stamp}.db`);
d.exec(`VACUUM INTO '${backup.replace(/'/g, "''")}'`); console.log('Sauvegarde :', backup);
const now = new Date().toISOString(); let n = 0;
d.exec('BEGIN IMMEDIATE');
try {
  const up = d.prepare(`UPDATE produits SET images = :images, collection = :collection, type = :type, description = :description, details = :details,
    couleurs = :couleurs, occasions = :occasions, personnalite = :personnalite, actif = :actif, a_valider = :a_valider, updated_at = :ts WHERE slug = :slug`);
  for (const slug of SLUGS) {
    const p = cat.produits.find((x) => x.slug === slug); const r = d.prepare('SELECT slug FROM produits WHERE slug = ?').get(slug);
    if (!p || !r) { console.log(slug, ': absente'); continue; }
    up.run({ slug, images: JSON.stringify(p.images), collection: p.collection, type: p.type ?? null, description: p.description, details: p.details ?? null,
      couleurs: JSON.stringify(p.couleurs || []), occasions: JSON.stringify(p.occasions || []), personnalite: p.personnalite || '', actif: p.actif === false ? 0 : 1,
      a_valider: JSON.stringify(p.aValider || []), ts: now });
    const prixDb = d.prepare('SELECT prix FROM produits WHERE slug = ?').get(slug).prix;
    if (!prixDb && p.prix) d.prepare('UPDATE produits SET prix = ? WHERE slug = ?').run(p.prix, slug);   // prix manquant → prix provisoire du catalogue (jamais un vrai prix écrasé)
    n++; console.log(`${slug} : ${p.images.length} photo(s)${p.actif === false ? ' · retirée du site' : ''}`);
  }
  d.exec('COMMIT'); console.log(n, 'pièce(s) alignée(s)');
} catch (e) { d.exec('ROLLBACK'); console.error('Annulé, base inchangée :', e.message); process.exit(1); }
