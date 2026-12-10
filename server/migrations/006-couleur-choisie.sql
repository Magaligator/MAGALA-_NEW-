-- 10/12/2026 : couleur choisie pour les pièces en plusieurs couleurs (Anissa bleue / noire…).
-- Une ligne de panier = une création ET une couleur ('' = pièce d'une seule couleur) ; le stock reste commun à la création.
CREATE TABLE event_cart_items_v6 (
  cart_id INTEGER NOT NULL REFERENCES event_carts(id),
  sku TEXT NOT NULL,
  couleur TEXT NOT NULL DEFAULT '',
  qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 10),
  added_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (cart_id, sku, couleur)
);
INSERT INTO event_cart_items_v6 (cart_id, sku, couleur, qty, added_at, updated_at) SELECT cart_id, sku, '', qty, added_at, updated_at FROM event_cart_items;
DROP TABLE event_cart_items;
ALTER TABLE event_cart_items_v6 RENAME TO event_cart_items;
-- commandes de la soirée : la couleur est gardée à part (le nom de la ligne la contient aussi : « Anissa — Bleu »)
ALTER TABLE reservation_items ADD COLUMN couleur TEXT;
