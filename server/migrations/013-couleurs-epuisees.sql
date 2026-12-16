-- Migration 013 — couleurs épuisées (16/12/2026) : une pièce en plusieurs couleurs peut avoir une couleur qui n'existe plus (ex. Anissa blanche).
-- Liste JSON des clés de couleur (« blanc »…). Cette couleur disparaît de la boutique (pastilles, photos, filtres), du panier, de la vente privée et des commandes ;
-- elle reste connue pour l'historique (« Vendues par couleur », anciennes commandes). Réversible dans l'espace admin (fiche de la pièce).
ALTER TABLE produits ADD COLUMN couleurs_epuisees TEXT;
UPDATE produits SET couleurs_epuisees = '["blanc"]' WHERE slug = 'anissa' AND couleurs_epuisees IS NULL;
