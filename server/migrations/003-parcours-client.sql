-- Migration 003 — parcours client simplifié (nom, prénom, e-mail, téléphone), messages automatiques, facture envoyée par la caisse.
ALTER TABLE reservations ADD COLUMN last_name TEXT;
ALTER TABLE reservations ADD COLUMN last_name_norm TEXT;
ALTER TABLE reservations ADD COLUMN email TEXT;
ALTER TABLE reservations ADD COLUMN phone TEXT;
ALTER TABLE reservations ADD COLUMN created_notified_at INTEGER;   -- e-mail « votre sélection est réservée »
ALTER TABLE reservations ADD COLUMN ready_notified_at INTEGER;     -- e-mail « votre paquet est prêt » (10 min après la validation)
ALTER TABLE reservations ADD COLUMN invoice_no TEXT;
ALTER TABLE reservations ADD COLUMN invoice_sent_at INTEGER;
ALTER TABLE reservations ADD COLUMN scanned_at INTEGER;
ALTER TABLE events ADD COLUMN ready_minutes INTEGER NOT NULL DEFAULT 10;   -- délai avant le message « paquet prêt »
