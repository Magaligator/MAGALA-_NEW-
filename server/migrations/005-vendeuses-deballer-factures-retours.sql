-- Migration 005 — demandes du 07/12/2026 (soir). Purement ADDITIVE : aucune table supprimée ni réécrite.
--  · « À déballer » : l'échéance de retrait passée, la commande reste RÉSERVÉE (pièces bloquées) jusqu'au déballage réel par la préparation ;
--  · vente assistée : référence individuelle + QR dès l'identification, vendeuse associée à la cliente et à sa commande ;
--  · factures PDF conservées (renvoi sans nouvelle facture) ; demandes de retour avec photos, traitées par l'administration.

ALTER TABLE reservations ADD COLUMN unpack_at INTEGER;          -- passage en « À déballer » (fin du délai de retrait) ; la réservation reste active
ALTER TABLE reservations ADD COLUMN seller_id INTEGER;          -- vendeuse associée (vente assistée)
ALTER TABLE reservations ADD COLUMN seller_name TEXT;

ALTER TABLE event_sessions ADD COLUMN ref TEXT;                 -- référence individuelle de la cliente (C-001…), aussi dans son QR
ALTER TABLE event_sessions ADD COLUMN seller_id INTEGER;        -- vendeuse associée
ALTER TABLE event_sessions ADD COLUMN seller_name TEXT;
ALTER TABLE event_sessions ADD COLUMN created_by TEXT;          -- 'guest' (elle s'identifie) ou 'staff' (saisie par une vendeuse)
CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_ref ON event_sessions(event_id, ref) WHERE ref IS NOT NULL;

-- Factures : une seule par commande payée ; le PDF est conservé tel qu'émis (le renvoi réutilise le même document et le même numéro)
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reservation_id INTEGER NOT NULL UNIQUE REFERENCES reservations(id),
  number TEXT NOT NULL UNIQUE,
  pdf BLOB NOT NULL,
  link_hash TEXT NOT NULL UNIQUE,                               -- condensé du lien sécurisé (le lien lui-même n'est pas stocké)
  created_at INTEGER NOT NULL,
  emailed_at INTEGER,
  whatsapp_at INTEGER,
  sends INTEGER NOT NULL DEFAULT 0
);

-- Pièces jointes des e-mails (facture PDF) : [{ name, mime, b64 }]
ALTER TABLE emails ADD COLUMN pj TEXT;

-- Boutique en ligne : date de réception effective (passage à « livrée »), point de départ du délai de retour
ALTER TABLE commandes ADD COLUMN livree_at TEXT;

-- Demandes de retour (3 jours après réception) : aucune décision, aucun remboursement ni remise en stock automatiques
CREATE TABLE IF NOT EXISTS return_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,                                     -- RT-0001
  source TEXT NOT NULL CHECK (source IN ('online', 'event')),
  order_ref TEXT NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT,
  email TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('insatisfaction', 'defectueux')),
  reason TEXT NOT NULL,
  received_at INTEGER,                                          -- réception effective de la commande
  status TEXT NOT NULL DEFAULT 'nouvelle' CHECK (status IN ('nouvelle', 'en_cours', 'acceptee', 'refusee', 'cloturee')),
  admin_note TEXT,
  created_at INTEGER NOT NULL,
  decided_at INTEGER,
  decided_by TEXT
);
CREATE TABLE IF NOT EXISTS return_items (
  request_id INTEGER NOT NULL REFERENCES return_requests(id),
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 20)
);
CREATE TABLE IF NOT EXISTS return_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES return_requests(id),
  mime TEXT NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  data BLOB NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_return_status ON return_requests(status, created_at);
