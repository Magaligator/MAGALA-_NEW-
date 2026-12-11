// 11/12/2026 : base du serveur avec 006/007 notées appliquées mais tables restées à l'ancienne forme
// → l'ajout au panier de la soirée répondait 500. repairSchema reconstruit event_cart_items (couleur) et notifications (sms), sans perte.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA } from '../server/db.mjs';
import { applyMigrations, repairSchema } from '../server/migrations.mjs';

function baseAbimee() {
  const db = new DatabaseSync(':memory:'); db.exec(SCHEMA); applyMigrations(db);
  // retour à la forme d'avant 006 et 007, versions laissées « appliquées »
  db.exec(`DROP TABLE event_cart_items; CREATE TABLE event_cart_items (cart_id INTEGER NOT NULL REFERENCES event_carts(id), sku TEXT NOT NULL, qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 10), added_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (cart_id, sku));
    DROP TABLE notifications; CREATE TABLE notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, reservation_id INTEGER NOT NULL REFERENCES reservations(id), kind TEXT NOT NULL,
      channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp')), status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed', 'opened', 'skipped')),
      dedup_key TEXT NOT NULL UNIQUE, attempts INTEGER NOT NULL DEFAULT 0, email_id INTEGER, error TEXT, actor_name TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);`);
  db.exec("INSERT INTO events (id, slug, name, starts_at, ends_at, status, created_at) VALUES (1, 'x', 'x', 0, 1, 'open', 0)");
  return db;
}

test('table du panier sans « couleur » et notifications sans « sms » : reconstruites, lignes gardées, relançable', () => {
  let db;
  db = baseAbimee(); db.exec('PRAGMA foreign_keys = OFF');
  const evCols = db.prepare('PRAGMA table_info(event_carts)').all().map((c) => c.name);
  db.prepare(`INSERT INTO event_carts (${['id', 'event_id', 'session_id', 'status', 'version', 'created_at', 'updated_at'].filter((c) => evCols.includes(c)).join(',')}) VALUES (1, 1, 1, 'active', 1, 0, 0)`).run();
  db.exec("INSERT INTO event_cart_items VALUES (1, 'MG-001', 2, 5, 5)");
  const r = repairSchema(db);
  assert.ok(r.includes('event_cart_items(couleur)') && r.includes('notifications(sms)'), r.join(','));
  assert.deepEqual(db.prepare('SELECT sku, couleur, qty FROM event_cart_items').all().map((x) => ({ ...x })), [{ sku: 'MG-001', couleur: '', qty: 2 }]);
  db.exec("INSERT INTO event_cart_items (cart_id, sku, couleur, qty, added_at, updated_at) VALUES (1, 'MG-001', 'Bleu', 1, 6, 6)");   // même création, autre couleur : accepté
  assert.ok(db.prepare('PRAGMA table_info(notifications)').all().some((c) => c.name === 'sms_id'));
  assert.match(db.prepare("SELECT sql FROM sqlite_master WHERE name = 'notifications'").get().sql, /'sms'/);
  assert.deepEqual(repairSchema(db), [], 'deuxième passage : rien à faire');
});

test('base saine : aucune reconstruction', () => {
  const db = new DatabaseSync(':memory:'); db.exec(SCHEMA); applyMigrations(db);
  assert.deepEqual(repairSchema(db), []);
});
