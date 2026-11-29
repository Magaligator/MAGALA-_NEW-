-- Migration 001 — module « vente privée » (événement).
-- Tables isolées de la boutique : le stock de la boutique n'est modifié que par l'allocation (ouverture) et le retour (clôture).
-- Montants en centimes entiers · horodatages = millisecondes epoch (horloge du serveur) · états séparés (réservation / préparation / paiement / remise).

CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  venue TEXT,
  timezone TEXT NOT NULL DEFAULT 'Europe/Zurich',
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  mode TEXT NOT NULL DEFAULT 'live' CHECK (mode IN ('live', 'rehearsal')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed')),
  hold_minutes INTEGER NOT NULL DEFAULT 45 CHECK (hold_minutes > 0),
  reminder_minutes INTEGER NOT NULL DEFAULT 35 CHECK (reminder_minutes > 0),
  extension_minutes INTEGER NOT NULL DEFAULT 15 CHECK (extension_minutes >= 0),
  max_extensions INTEGER NOT NULL DEFAULT 1 CHECK (max_extensions >= 0),
  help_option INTEGER NOT NULL DEFAULT 1,
  cashin_alert_minutes INTEGER NOT NULL DEFAULT 10,
  pickup_zones TEXT NOT NULL DEFAULT '["Zone A","Zone B","Zone C","Zone D"]',
  created_at INTEGER NOT NULL,
  opened_at INTEGER,
  closed_at INTEGER
);
-- un seul événement ouvert à la fois
CREATE UNIQUE INDEX one_open_event ON events(status) WHERE status = 'open';

-- Allocation événementielle : unités physiques mises à disposition de l'événement (retirées du stock de la boutique à l'ouverture).
-- physique = allocated - sold ; réservé = somme des réservations actives ; disponible = physique - réservé.
CREATE TABLE event_inventory (
  event_id INTEGER NOT NULL REFERENCES events(id),
  sku TEXT NOT NULL,
  allocated INTEGER NOT NULL DEFAULT 0 CHECK (allocated >= 0),
  sold INTEGER NOT NULL DEFAULT 0 CHECK (sold >= 0),
  returned_to_web INTEGER NOT NULL DEFAULT 0 CHECK (returned_to_web >= 0),
  PRIMARY KEY (event_id, sku),
  CHECK (sold <= allocated)
);

CREATE TABLE reservations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id),
  seq INTEGER NOT NULL,
  ref TEXT NOT NULL,                       -- référence interne (étiquette du paquet), jamais annoncée à la cliente
  first_name TEXT NOT NULL,
  first_name_norm TEXT NOT NULL,           -- minuscules sans accents (recherche de secours)
  timing TEXT NOT NULL CHECK (timing IN ('now', 'later', 'help')),
  payment_method_planned TEXT NOT NULL CHECK (payment_method_planned IN ('card', 'twint', 'cash')),
  help_requested INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'expired', 'cancelled', 'consumed')),
  prep_state TEXT NOT NULL DEFAULT 'pending' CHECK (prep_state IN ('pending', 'preparing', 'ready', 'return_required', 'returned')),
  pay_state TEXT NOT NULL DEFAULT 'unpaid' CHECK (pay_state IN ('unpaid', 'in_progress', 'paid', 'failed', 'refunded')),
  handover_state TEXT NOT NULL DEFAULT 'pending' CHECK (handover_state IN ('pending', 'handed_over')),
  source TEXT NOT NULL DEFAULT 'customer' CHECK (source IN ('customer', 'manual_backup')),
  pickup_location TEXT,
  claimed_by INTEGER,
  claimed_by_name TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  extended_count INTEGER NOT NULL DEFAULT 0,
  lock_until INTEGER,                      -- verrou de consultation (scan par le personnel) : empêche l'expiration en cours de manipulation
  cashin_started_at INTEGER,
  paid_at INTEGER,
  handed_over_at INTEGER,
  ended_at INTEGER,
  restock_pending INTEGER NOT NULL DEFAULT 0, -- remboursement : remise en stock seulement après contrôle physique
  token_hash TEXT UNIQUE,                  -- sha256 du jeton de consultation/QR (le jeton n'est jamais stocké en clair)
  token_salt TEXT,
  idem_key TEXT UNIQUE,                    -- clé d'idempotence de la confirmation
  idem_fingerprint TEXT,
  version INTEGER NOT NULL DEFAULT 0,
  UNIQUE (event_id, seq),
  CHECK (pay_state <> 'paid' OR state = 'consumed'),                         -- payée ⇒ réservation consommée
  CHECK (handover_state = 'pending' OR pay_state IN ('paid', 'refunded'))   -- remise ⇒ paiement confirmé
);
CREATE INDEX idx_res_event_state ON reservations(event_id, state);
CREATE INDEX idx_res_name ON reservations(event_id, first_name_norm);

CREATE TABLE reservation_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reservation_id INTEGER NOT NULL REFERENCES reservations(id),
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  collection TEXT,
  unit_cents INTEGER NOT NULL CHECK (unit_cents >= 0),  -- prix figé au moment de la réservation
  qty INTEGER NOT NULL CHECK (qty > 0),
  image TEXT
);
CREATE INDEX idx_items_res ON reservation_items(reservation_id);
CREATE INDEX idx_items_sku ON reservation_items(sku);

CREATE TABLE payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reservation_id INTEGER NOT NULL REFERENCES reservations(id),
  method TEXT NOT NULL CHECK (method IN ('card', 'twint', 'cash')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'paid', 'failed', 'refunded')),
  operator_id INTEGER,
  operator_name TEXT,
  reference TEXT,                          -- référence de transaction facultative (jamais de données de carte)
  idem_key TEXT UNIQUE,
  source TEXT NOT NULL DEFAULT 'cashier' CHECK (source IN ('cashier', 'manual_backup')),
  note TEXT,
  started_at INTEGER NOT NULL,
  confirmed_at INTEGER,
  refunded_at INTEGER
);
CREATE UNIQUE INDEX one_paid_payment ON payments(reservation_id) WHERE status = 'paid';
CREATE UNIQUE INDEX one_inprogress_payment ON payments(reservation_id) WHERE status = 'in_progress';

CREATE TABLE staff_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  roles TEXT NOT NULL,                     -- liste séparée par des virgules : preparation, caisse, administration
  password_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  created_at INTEGER NOT NULL,
  last_login_at INTEGER
);
CREATE TABLE staff_sessions (
  id_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES staff_users(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  event_id INTEGER,
  actor_type TEXT NOT NULL,                -- customer | staff | system
  actor_id INTEGER,
  actor_name TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id INTEGER,
  details TEXT
);
CREATE INDEX idx_audit_event ON audit_log(event_id, at);

-- SKU stable : la référence de chaque pièce ne peut pas être dupliquée
CREATE UNIQUE INDEX IF NOT EXISTS idx_produits_ref ON produits(ref);
