// Aligne la base locale (data/magalai.db) sur data/catalogue.json après les photos studio du 10/12/2026 (relançable sans risque).
//  Sauvegarde complète d'abord. Photos des pièces photographiées ; Hermès → Hermesa ; Daniela dorée + argentée → une seule fiche
//  (stock additionné, mouvement journalisé, Daniela argentée masquée). Prix et autres stocks : intacts.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = process.env.DB_FILE || path.join(ROOT, 'data', 'magalai.db');
const cat = JSON.parse(readFileSync(path.join(ROOT, 'data', 'catalogue.json'), 'utf8'));
const SLUGS = 'alana aliah anais angie anissa blenda camila cataleya catherine christel claire cleopatre-et-nefertiti elisabeth eva felicia fifi gihene hermes hinda javi jessica kathy kimia kristel laura lilianne lucette lucie magali malaika mande mete natacha natalia nathalie nayla pascaline ramatou rochelle romnea seli sofia soraia vale daniela'.trim().split(/\s+/);
const d = new DatabaseSync(FILE);
const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Zurich' }).replace(' ', '_').replace(':', 'h').replace(':', 'm');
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
  const herm = d.prepare("SELECT nom FROM produits WHERE slug = 'hermes'").get();
  if (herm && herm.nom !== 'Hermesa') { d.prepare("UPDATE produits SET nom = 'Hermesa', updated_at = ? WHERE slug = 'hermes'").run(now); console.log('Hermès → Hermesa'); }
  const dan = cat.produits.find((x) => x.slug === 'daniela'); const arg = d.prepare("SELECT stock, actif FROM produits WHERE slug = 'daniela-argentee'").get();
  if (dan && arg && (arg.actif || arg.stock > 0)) {
    const cur = d.prepare("SELECT stock FROM produits WHERE slug = 'daniela'").get().stock; const tot = cur + arg.stock;
    d.prepare('UPDATE produits SET stock = ?, finition = NULL, couleurs = ?, description = ?, details = ?, updated_at = ? WHERE slug = ?').run(tot, JSON.stringify(dan.couleurs), dan.description, dan.details, now, 'daniela');
    d.prepare("UPDATE produits SET stock = 0, actif = 0, updated_at = ? WHERE slug = 'daniela-argentee'").run(now);
    const mv = d.prepare('INSERT INTO mouvements_stock (slug, delta, stock_apres, raison, ref, created_at) VALUES (?,?,?,?,?,?)');
    if (arg.stock) { mv.run('daniela-argentee', -arg.stock, 0, 'Fusion : Daniela, une seule fiche (dorée et argentée)', 'sync-1012', now); mv.run('daniela', arg.stock, tot, 'Fusion : reçoit le stock de Daniela argentée', 'sync-1012', now); }
    console.log(`Daniela : une seule fiche, stock ${cur} + ${arg.stock} = ${tot}`);
  }
  d.exec('COMMIT'); console.log(n, 'pièce(s) mise(s) à jour');
} catch (e) { d.exec('ROLLBACK'); console.error('Annulé, base inchangée :', e.message); process.exit(1); }
