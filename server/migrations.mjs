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

// 11/12/2026 : filet de sécurité. Une base dont la version est notée « appliquée » mais à qui il manque des colonnes/tables/index
// (migration jouée par une autre version du code, restauration partielle…) est complétée : on rejoue, de façon idempotente,
// les ALTER TABLE … ADD COLUMN et les CREATE … IF NOT EXISTS de chaque fichier. Ne supprime ni ne modifie jamais de données.
export function repairSchema(db) {
  const repaired = [...repairRebuilds(db)];
  for (const f of readdirSync(DIR).filter((x) => /^\d{3}-.*\.sql$/.test(x)).sort()) {
    const sql = readFileSync(path.join(DIR, f), 'utf8').split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');
    for (const raw of sql.split(';')) {
      const st = raw.trim().replace(/\s+/g, ' ');
      let m;
      if ((m = /^ALTER TABLE (\w+) ADD COLUMN (\w+) /i.exec(st))) {
        const cols = db.prepare(`PRAGMA table_info(${m[1]})`).all().map((c) => c.name);
        if (cols.length && !cols.includes(m[2])) { db.exec(st); repaired.push(`${m[1]}.${m[2]}`); }
      } else if (/^CREATE (TABLE|UNIQUE INDEX|INDEX) IF NOT EXISTS /i.test(st)) {
        const name = /IF NOT EXISTS (\w+)/i.exec(st)[1];
        if (!db.prepare('SELECT 1 FROM sqlite_master WHERE name = ?').get(name)) { try { db.exec(st); repaired.push(name); } catch { /* dépend d'une colonne absente : réessayé au passage suivant */ } }
      }
    }
  }
  return repaired;
}

// 11/12/2026 : les migrations 006 et 007 RECONSTRUISENT une table (clé primaire / contrainte CHECK) : une simple colonne ajoutée ne suffit pas.
// Sur le serveur, « 006 » et « 007 » étaient notées appliquées alors que les tables étaient restées à l'ancienne forme :
// l'ajout au panier échouait (colonne « couleur » absente → erreur 500), puis les SMS auraient été refusés par la contrainte CHECK.
// On reconstruit ces tables à l'identique des migrations, en conservant toutes les lignes. Idempotent.
export function repairRebuilds(db) {
  const done = [];
  const table = (t) => db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(t)?.sql || null;
  const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  const run = (label, fn) => { db.exec('BEGIN'); try { fn(); db.exec('COMMIT'); done.push(label); } catch (e) { try { db.exec('ROLLBACK'); } catch { /* */ } console.error(`[base] réparation ${label} impossible : ${e.message}`); } };
  // 006 : panier de la soirée, une ligne = création + couleur
  if (table('event_carts') && (!table('event_cart_items') || !cols('event_cart_items').includes('couleur'))) {
    run('event_cart_items(couleur)', () => {
      const avant = !!table('event_cart_items');
      db.exec('DROP TABLE IF EXISTS event_cart_items_v6');
      db.exec(`CREATE TABLE event_cart_items_v6 (cart_id INTEGER NOT NULL REFERENCES event_carts(id), sku TEXT NOT NULL, couleur TEXT NOT NULL DEFAULT '',
        qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 10), added_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (cart_id, sku, couleur))`);
      if (avant) { db.exec("INSERT OR IGNORE INTO event_cart_items_v6 (cart_id, sku, couleur, qty, added_at, updated_at) SELECT cart_id, sku, '', MIN(MAX(qty, 1), 10), added_at, updated_at FROM event_cart_items"); db.exec('DROP TABLE event_cart_items'); }
      db.exec('ALTER TABLE event_cart_items_v6 RENAME TO event_cart_items');
    });
  }
  // 007 : notifications, canal « sms » autorisé + lien sms_id
  const n = table('notifications');
  if (n && (!cols('notifications').includes('sms_id') || !/'sms'/.test(n))) {
    run('notifications(sms)', () => {
      const c = cols('notifications'); const garde = ['id', 'reservation_id', 'kind', 'channel', 'status', 'dedup_key', 'attempts', 'email_id', 'sms_id', 'error', 'actor_name', 'created_at', 'updated_at'].filter((x) => c.includes(x));
      db.exec('DROP TABLE IF EXISTS notifications_new');
      db.exec(`CREATE TABLE notifications_new (id INTEGER PRIMARY KEY AUTOINCREMENT, reservation_id INTEGER NOT NULL REFERENCES reservations(id), kind TEXT NOT NULL,
        channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'sms')), status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed', 'opened', 'skipped')),
        dedup_key TEXT NOT NULL UNIQUE, attempts INTEGER NOT NULL DEFAULT 0, email_id INTEGER, sms_id INTEGER, error TEXT, actor_name TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`);
      db.exec(`INSERT INTO notifications_new (${garde.join(', ')}) SELECT ${garde.join(', ')} FROM notifications`);
      db.exec('DROP TABLE notifications'); db.exec('ALTER TABLE notifications_new RENAME TO notifications');
      db.exec('CREATE INDEX IF NOT EXISTS idx_notif_res ON notifications(reservation_id)'); db.exec('CREATE INDEX IF NOT EXISTS idx_notif_status ON notifications(status)');
    });
  }
  return done;
}
