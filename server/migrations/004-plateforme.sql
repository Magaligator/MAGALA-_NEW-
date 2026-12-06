-- Migration 004 — plateforme (cahier des charges v1.0 du 06/12/2026).
--  · identification OBLIGATOIRE à l'entrée de la vente privée (prénom, nom, e-mail) → session opaque côté serveur ;
--  · panier tenu par le serveur (visible dans MAGALAÏ Live ; il ne réserve aucun stock) ;
--  · « commande prête » sur clic réel de l'équipe, puis 30 minutes pour la récupérer ; notifications suivies (e-mail, WhatsApp assisté).
-- Purement ADDITIVE : aucune table supprimée ni réécrite (l'ancien code fonctionne encore sur une base migrée).

-- Invitées identifiées : une session par visite. L'identité est DÉCLARATIVE (aucune fusion entre sessions, aucun accès à d'autres commandes).
CREATE TABLE event_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,          -- sha256 du jeton du cookie (le jeton n'est jamais stocké en clair)
  event_id INTEGER NOT NULL REFERENCES events(id),
  first_name TEXT NOT NULL,
  first_name_norm TEXT NOT NULL,
  last_name TEXT NOT NULL,
  last_name_norm TEXT NOT NULL,
  email TEXT NOT NULL,                       -- e-mail déclaré (non vérifié)
  identified_at INTEGER NOT NULL,
  last_activity_at INTEGER NOT NULL,         -- dernière activité UTILE (identification, panier, réservation) — pas de suivi de navigation
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX idx_sessions_event ON event_sessions(event_id, last_activity_at);

-- Panier (« Mes coups de cœur ») : ne bloque JAMAIS le stock. Un seul panier actif par session ; converti à la réservation.
CREATE TABLE event_carts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id),
  session_id INTEGER NOT NULL REFERENCES event_sessions(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'converted', 'closed')),
  version INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  converted_reservation_id INTEGER REFERENCES reservations(id)
);
CREATE UNIQUE INDEX one_active_cart ON event_carts(session_id) WHERE status = 'active';
CREATE INDEX idx_carts_event ON event_carts(event_id, status);
CREATE TABLE event_cart_items (
  cart_id INTEGER NOT NULL REFERENCES event_carts(id),
  sku TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 10),
  added_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (cart_id, sku)
);

-- Commandes de la soirée (table « reservations ») : rattachement à la session, heure « prête », préférences de notification, note interne
ALTER TABLE reservations ADD COLUMN session_id INTEGER REFERENCES event_sessions(id);
ALTER TABLE reservations ADD COLUMN cart_id INTEGER;
ALTER TABLE reservations ADD COLUMN ready_at INTEGER;          -- clic réel « commande prête » ; l'échéance (expires_at) = ready_at + pickup_minutes
ALTER TABLE reservations ADD COLUMN claimed_at INTEGER;
ALTER TABLE reservations ADD COLUMN notify_pref TEXT;          -- whatsapp | email
ALTER TABLE reservations ADD COLUMN whatsapp TEXT;             -- numéro WhatsApp (si différent du téléphone)
ALTER TABLE reservations ADD COLUMN internal_note TEXT;        -- note interne factuelle (fondatrice / équipe), jamais montrée à la cliente
CREATE INDEX idx_res_session ON reservations(session_id);

-- Réglages de l'événement (tous modifiables dans l'administration ; aucune valeur codée en dur)
ALTER TABLE events ADD COLUMN pickup_minutes INTEGER NOT NULL DEFAULT 30;        -- délai pour récupérer après « prête »
ALTER TABLE events ADD COLUMN prep_alert_minutes INTEGER NOT NULL DEFAULT 10;    -- alerte : préparation plus longue que prévu
ALTER TABLE events ADD COLUMN prep_max_minutes INTEGER NOT NULL DEFAULT 20;      -- alerte : intervention nécessaire (réservation bloquée)
ALTER TABLE events ADD COLUMN cart_inactive_minutes INTEGER NOT NULL DEFAULT 15; -- panier « inactif » (jamais « abandonné »)
ALTER TABLE events ADD COLUMN expiry_warn_minutes INTEGER NOT NULL DEFAULT 5;    -- alerte : échéance proche
ALTER TABLE events ADD COLUMN archived_at INTEGER;

-- Journal de stock : auteur et événement
ALTER TABLE mouvements_stock ADD COLUMN auteur TEXT;
ALTER TABLE mouvements_stock ADD COLUMN event_id INTEGER;

-- Notifications transactionnelles (outbox) : une ligne par message à envoyer, dédupliquée ; l'e-mail réel passe par la table « emails »
CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reservation_id INTEGER NOT NULL REFERENCES reservations(id),
  kind TEXT NOT NULL,                        -- created | ready | extended | expired
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed', 'opened', 'skipped')),
  dedup_key TEXT NOT NULL UNIQUE,
  attempts INTEGER NOT NULL DEFAULT 0,
  email_id INTEGER,
  error TEXT,                                -- message d'erreur NON sensible
  actor_name TEXT,                           -- WhatsApp assisté : qui a ouvert le message
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_notif_res ON notifications(reservation_id);
CREATE INDEX idx_notif_status ON notifications(status);
