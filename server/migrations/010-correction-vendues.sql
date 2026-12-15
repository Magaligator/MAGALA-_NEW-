-- Migration 010 — onglet Stock de l'administration de la vente privée (16/12/2026) : « Vendues » modifiable.
-- Stock lié à la boutique : corrections manuelles du nombre de pièces vendues (sans paiement), ajoutées aux ventes payées.
-- (Lot séparé : la correction modifie directement event_inventory.sold.)
CREATE TABLE IF NOT EXISTS event_sold_adjust (
  event_id INTEGER NOT NULL,
  sku TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (event_id, sku)
);
