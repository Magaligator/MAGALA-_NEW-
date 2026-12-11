-- Migration 009 — téléphone demandé dès la porte d'entrée de la vente privée (11/12/2026), repris à la validation de la commande.
ALTER TABLE event_sessions ADD COLUMN phone TEXT;
