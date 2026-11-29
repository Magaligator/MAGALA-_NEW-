-- Migration 002 — stock LIÉ entre la boutique en ligne et la vente privée.
-- 'shared'   : une seule source de vérité (produits.stock). Une vente à l'événement baisse le stock du site, une commande en ligne baisse celui de l'événement,
--              et les réservations actives (45 min) retiennent les pièces des deux côtés. C'est le mode par défaut d'un événement RÉEL.
-- 'isolated' : lot séparé (allocation : retiré de la boutique à l'ouverture, rendu à la clôture) ; copie sans toucher au stock réel pour une RÉPÉTITION.
ALTER TABLE events ADD COLUMN stock_mode TEXT NOT NULL DEFAULT 'isolated' CHECK (stock_mode IN ('shared', 'isolated'));
UPDATE events SET stock_mode = 'shared' WHERE mode = 'live';
