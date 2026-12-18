-- Migration 016 — Le Journal (18/12/2026) : l'article « nettoyer et entretenir » reçoit une photo de la soirée de lancement (écrin MAGALAÏ) ;
-- deux boutons de fin d'article perdent le nom MAGALAÏ de leur libellé. Seuls les articles jamais retouchés dans l'administration sont modifiés.
UPDATE journal_articles SET cover_src = 'assets/img/soiree-lancement/soiree-lancement-magalai-11-decembre-2026-04-ecrin-rouge-800.webp',
  cover_alt = 'Écrin rouge MAGALAÏ ouvert sur une paire de boucles d’oreilles vertes en forme de soleil, photographié lors de la soirée de lancement'
  WHERE slug = 'nettoyer-entretenir-boucles-oreilles' AND modifie_le IS NULL;
UPDATE journal_articles SET cta_label = 'Retrouvez les boucles' WHERE slug = 'nettoyer-entretenir-boucles-oreilles' AND modifie_le IS NULL AND cta_label = 'Retrouvez les boucles MAGALAÏ';
UPDATE journal_articles SET cta_label = 'Explorez les inspirations' WHERE slug = 'tendances-boucles-oreilles-2027' AND modifie_le IS NULL AND cta_label = 'Explorez les inspirations MAGALAÏ';
