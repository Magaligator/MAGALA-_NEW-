// Migrations versionnées : les fichiers server/migrations/NNN-nom.sql sont appliqués une seule fois, dans l'ordre,
// chacun dans une transaction. La table schema_migrations garde la trace des versions appliquées.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

export function applyMigrations(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)');
  // 11/12/2026 : une base lancée avec l'ancienne « 004-sms » de main a la version 004 enregistrée sans les tables de « 004-plateforme »
  // (le numéro 004 existait des deux côtés). On l'efface pour que 004-plateforme s'applique ; les SMS arrivent ensuite avec 007-sms.
  const existe = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  if (db.prepare("SELECT 1 FROM schema_migrations WHERE version = '004'").get() && !existe('notifications') && existe('sms')) db.prepare("DELETE FROM schema_migrations WHERE version = '004'").run();
  const done = new Set(db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version));
  const applied = [];
  for (const f of readdirSync(DIR).filter((x) => /^\d{3}-.*\.sql$/.test(x)).sort()) {
    const version = f.slice(0, 3);
    if (done.has(version)) continue;
    db.exec('BEGIN');
    try {
      db.exec(readFileSync(path.join(DIR, f), 'utf8'));
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(version, Date.now());
      db.exec('COMMIT');
      applied.push(f);
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* */ }
      throw new Error(`Migration ${f} impossible : ${e.message}`);
    }
  }
  return applied;
}
