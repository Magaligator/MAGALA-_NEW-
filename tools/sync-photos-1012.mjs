// Aligne les photos de la base locale (data/magalai.db) sur data/catalogue.json après les photos studio du 10/12/2026.
//  Sauvegarde complète d'abord ; ne touche QUE le champ « images » des pièces photographiées (stock, prix, textes : intacts).
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = process.env.DB_FILE || path.join(ROOT, 'data', 'magalai.db');
const cat = JSON.parse(readFileSync(path.join(ROOT, 'data', 'catalogue.json'), 'utf8'));
const SLUGS = 'alana aliah anais angie anissa blenda camila cataleya catherine christel claire cleopatre-et-nefertiti daniela elisabeth eva felicia fifi gihene hermes hinda javi jessica kathy kimia kristel laura lilianne lucette magali malaika mande mete natacha natalia nayla ramatou rochelle romnea seli sofia soraia '.trim().split(/\s+/);
const d = new DatabaseSync(FILE);
const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Zurich' }).replace(' ', '_').replace(/:\d\d$/, '').replace(':', 'h');
const backup = path.join(path.dirname(FILE), `magalai.avant-photos-${stamp}.db`);
d.exec(`VACUUM INTO '${backup.replace(/'/g, "''")}'`); console.log('Sauvegarde :', backup);
const now = new Date().toISOString(); let n = 0;
d.exec('BEGIN IMMEDIATE');
try {
  for (const slug of SLUGS) {
    const p = cat.produits.find((x) => x.slug === slug); const r = d.prepare('SELECT images, a_valider FROM produits WHERE slug = ?').get(slug); if (!p || !r) { console.log(slug, ': absente'); continue; }
    const v = JSON.stringify(p.images); if (r.images === v) continue;
    d.prepare('UPDATE produits SET images = ?, updated_at = ? WHERE slug = ?').run(v, now, slug); n++;
    let av = []; try { av = JSON.parse(r.a_valider || '[]'); } catch {}
    if (Array.isArray(av) && av.includes('photo')) d.prepare('UPDATE produits SET a_valider = ? WHERE slug = ?').run(JSON.stringify(av.filter((x) => x !== 'photo')), slug);
    console.log(`${slug} : ${p.images.length} photo(s)`);
  }
  d.exec('COMMIT'); console.log(n, 'pièce(s) mise(s) à jour');
} catch (e) { d.exec('ROLLBACK'); console.error('Annulé, base inchangée :', e.message); process.exit(1); }
