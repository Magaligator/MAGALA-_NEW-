-- Migration 004 — SMS automatiques (vente privée) : journal des SMS + marqueurs « déjà notifié » pour rappel, prolongation et expiration.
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
ALTER TABLE reservations ADD COLUMN sms_reminder_at INTEGER;                    -- SMS « rappel » (reminder_minutes après la validation)
ALTER TABLE reservations ADD COLUMN sms_expired_at INTEGER;                     -- SMS « réservation expirée »
ALTER TABLE reservations ADD COLUMN sms_ext_count INTEGER NOT NULL DEFAULT 0;   -- nombre de prolongations déjà notifiées
-- Réservations existantes : considérées comme déjà traitées (aucun SMS rétroactif au déploiement)
UPDATE reservations SET sms_reminder_at = 0, sms_expired_at = 0, sms_ext_count = COALESCE(extended_count, 0);
