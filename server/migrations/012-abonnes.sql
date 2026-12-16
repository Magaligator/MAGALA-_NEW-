-- Migration 012 — abonnées aux nouveautés, promotions et newsletter (16/12/2026).
-- Alimentée par le panier (case cochée par la cliente, canal = celui de son reçu : e-mail ou SMS) et par le formulaire du pied de page.
CREATE TABLE IF NOT EXISTS abonnes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  canal TEXT NOT NULL,
  adresse TEXT NOT NULL,
  prenom TEXT,
  source TEXT,
  ref TEXT,
  created_at INTEGER NOT NULL,
  desinscrit_at INTEGER,
  UNIQUE (canal, adresse)
);
