-- Migration 014 — Le Journal MAGALAÏ (18/12/2026) : articles du magazine, modifiables et publiables depuis /admin → Journal.
-- statut : « brouillon » (jamais public) · « programme » (publié automatiquement à la date publie_le) · « publie ».
-- Les articles du cahier des charges sont importés EN BROUILLONS au démarrage (server/journal.mjs, par slug : un article modifié n'est jamais écrasé).
CREATE TABLE IF NOT EXISTS journal_articles (
  slug TEXT PRIMARY KEY,
  ordre INTEGER NOT NULL DEFAULT 0,
  categorie TEXT NOT NULL,
  titre TEXT NOT NULL,
  seo_titre TEXT,
  seo_description TEXT,
  mot_cle TEXT,
  chapeau TEXT NOT NULL DEFAULT '',
  corps TEXT NOT NULL DEFAULT '',
  auteur TEXT NOT NULL DEFAULT 'MAGALAÏ',
  cover_src TEXT,
  cover_alt TEXT,
  cta_label TEXT,
  cta_dest TEXT,
  selection TEXT NOT NULL DEFAULT '[]',
  produits TEXT NOT NULL DEFAULT '[]',
  associes TEXT NOT NULL DEFAULT '[]',
  notes TEXT,
  statut TEXT NOT NULL DEFAULT 'brouillon' CHECK (statut IN ('brouillon', 'programme', 'publie')),
  publie_le TEXT,
  modifie_le TEXT,
  cree_le TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_journal_statut ON journal_articles(statut, publie_le);
