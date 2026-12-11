-- Migration 007 — SMS automatiques de la vente privée (11/12/2026).
-- Reprise de la migration « 004-sms » de main, renumérotée : 004 était déjà « plateforme » sur la branche (même numéro = une des deux ignorée).
-- Les SMS passent par la file « notifications » (3ᵉ canal, à côté de l'e-mail et du WhatsApp assisté) : plus besoin des marqueurs sms_* sur reservations.
CREATE TABLE IF NOT EXISTS sms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  destinataire TEXT NOT NULL,
  texte TEXT NOT NULL,
  type TEXT,
  ref TEXT,
  statut TEXT NOT NULL DEFAULT 'en_attente',   -- en_attente | envoye | simule | erreur | abandonne
  erreur TEXT,
  sid TEXT,
  tentatives INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  sent_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_sms_statut ON sms(statut);

-- notifications : canal « sms » autorisé + lien vers le SMS envoyé (SQLite : la contrainte CHECK impose de reconstruire la table)
CREATE TABLE notifications_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reservation_id INTEGER NOT NULL REFERENCES reservations(id),
  kind TEXT NOT NULL,                        -- created | ready | unpack | extended | expired
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'sms')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed', 'opened', 'skipped')),
  dedup_key TEXT NOT NULL UNIQUE,
  attempts INTEGER NOT NULL DEFAULT 0,
  email_id INTEGER,
  sms_id INTEGER,
  error TEXT,                                -- message d'erreur NON sensible
  actor_name TEXT,                           -- WhatsApp assisté : qui a ouvert le message
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
INSERT INTO notifications_new (id, reservation_id, kind, channel, status, dedup_key, attempts, email_id, error, actor_name, created_at, updated_at)
  SELECT id, reservation_id, kind, channel, status, dedup_key, attempts, email_id, error, actor_name, created_at, updated_at FROM notifications;
DROP TABLE notifications;
ALTER TABLE notifications_new RENAME TO notifications;
CREATE INDEX idx_notif_res ON notifications(reservation_id);
CREATE INDEX idx_notif_status ON notifications(status);
