// Aligne la base locale (data/magalai.db) sur les retours du 07/12/2026 sans rien perdre :
//  sauvegarde complète d'abord, puis seulement les pièces modifiées (photos, Reyhan masquée, Daniela dorée / argentée, textes des collections).
//  Stock : jamais écrasé, SAUF Daniela, dont les 2 paires sont réparties 1 dorée + 1 argentée (total inchangé, mouvement journalisé).
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = process.env.DB_FILE || path.join(ROOT, 'data', 'magalai.db');
const cat = JSON.parse(readFileSync(path.join(ROOT, 'data', 'catalogue.json'), 'utf8'));
const d = new DatabaseSync(FILE);
const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Zurich' }).replace(' ', '_').replace(/:\d\d$/, '').replace(':', 'h');
const backup = path.join(path.dirname(FILE), `magalai.avant-sync-${stamp}.db`);
d.exec(`VACUUM INTO '${backup.replace(/'/g, "''")}'`); console.log('Sauvegarde :', backup);
const now = new Date().toISOString(); const J = (v) => (v == null ? null : typeof v === 'object' ? JSON.stringify(v) : typeof v === 'boolean' ? (v ? 1 : 0) : v);
const CHAMPS = ['images', 'actif', 'couleurs', 'description', 'finition', 'details'];
const MOD = ['camila', 'eva', 'fifi', 'seli', 'reyhan', 'daniela'];
d.exec('BEGIN IMMEDIATE');
try {
  for (const slug of MOD) {
    const p = cat.produits.find((x) => x.slug === slug); const r = d.prepare('SELECT * FROM produits WHERE slug = ?').get(slug); if (!p || !r) continue;
    const ch = CHAMPS.filter((k) => String(r[k] ?? '') !== String(J(p[k]) ?? ''));
    for (const k of ch) d.prepare(`UPDATE produits SET ${k} = ?, updated_at = ? WHERE slug = ?`).run(J(p[k]), now, slug);
    console.log(`${slug} : ${ch.join(', ') || 'rien'}`);
  }
  const dan = d.prepare("SELECT * FROM produits WHERE slug = 'daniela'").get();
  if (dan && !d.prepare("SELECT 1 FROM produits WHERE slug = 'daniela-argentee'").get()) {
    const a = cat.produits.find((x) => x.slug === 'daniela-argentee'); const total = dan.stock; const dor = Math.ceil(total / 2); const arg = total - dor;
    d.prepare('UPDATE produits SET stock = ?, updated_at = ? WHERE slug = ?').run(dor, now, 'daniela');
    d.prepare(`INSERT INTO produits (slug, ref, nom, collection, type, prix, stock, nouveau, vedette, actif, ordre, matiere, pierre, couleurs, occasions, description, personnalite, dimensions, poids, fermoir, images, created_at, updated_at, nom_source, provisoire, ref_listing, finition, details, a_valider)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(a.slug, a.ref, a.nom, a.collection, a.type, a.prix, arg, J(a.nouveau) ?? 0, J(a.vedette) ?? 0, J(a.actif) ?? 1, dan.ordre,
      a.matiere, a.pierre, J(a.couleurs), J(a.occasions), a.description, a.personnalite, a.dimensions, a.poids, a.fermoir, J(a.images), now, now, a.nomSource ?? null, J(a.provisoire) ?? 0, a.refListing ?? null, a.finition, J(a.details), J(a.aValider) ?? 0);
    const mv = d.prepare('INSERT INTO mouvements_stock (slug, delta, stock_apres, raison, ref, created_at) VALUES (?,?,?,?,?,?)');
    mv.run('daniela', dor - total, dor, 'Séparation des finitions : Daniela dorée', 'sync-0712', now); mv.run('daniela-argentee', arg, arg, 'Séparation des finitions : Daniela argentée', 'sync-0712', now);
    console.log(`Daniela : ${total} paire(s) → ${dor} dorée + ${arg} argentée`);
  }
  const cur = d.prepare("SELECT valeur FROM reglages WHERE cle = 'collections'").get()?.valeur;
  if (cur !== JSON.stringify(cat.collections)) { d.prepare("INSERT INTO reglages (cle, valeur) VALUES ('collections', ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur").run(JSON.stringify(cat.collections)); console.log('Collections : textes mis à jour'); }
  d.exec('COMMIT');
} catch (e) { d.exec('ROLLBACK'); console.error('Annulé, base inchangée :', e.message); process.exit(1); }
const s = d.prepare('SELECT COALESCE(SUM(stock),0) AS n FROM produits').get().n; console.log('Stock total après :', s);
