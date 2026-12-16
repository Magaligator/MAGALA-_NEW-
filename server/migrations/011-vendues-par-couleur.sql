-- Migration 011 — onglet Stock (16/12/2026) : « Vendues » détaillées par couleur pour les pièces proposées en plusieurs couleurs.
-- qty = correction manuelle (peut être négative) ajoutée aux ventes payées de cette couleur ; le total « Vendues » de la pièce reste la somme.
CREATE TABLE IF NOT EXISTS event_sold_couleur (
  event_id INTEGER NOT NULL,
  sku TEXT NOT NULL,
  couleur TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (event_id, sku, couleur)
);
