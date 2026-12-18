-- Migration 015 — Le Journal MAGALAÏ (18/12/2026) : Magali demande la publication des 15 articles du cahier des charges.
-- Les articles déjà importés en brouillon et jamais retouchés passent en « publié » (même date, ils se classent par ordre).
-- Un brouillon que Magali a modifié (modifie_le renseigné) reste brouillon. Sur une base neuve, l'import les publie directement (server/journal.mjs).
UPDATE journal_articles SET statut = 'publie', publie_le = '2026-12-18T12:00:00.000Z' WHERE statut = 'brouillon' AND modifie_le IS NULL;
