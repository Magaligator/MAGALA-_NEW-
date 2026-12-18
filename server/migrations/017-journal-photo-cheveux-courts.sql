-- Migration 017 — Le Journal (18/12/2026) : l'article « cheveux courts » reçoit la photo d'Anaïs (demande de Magali). Seulement s'il n'a jamais été retouché dans l'administration.
UPDATE journal_articles SET cover_src = 'assets/img/ivoire/anais/porte-1.webp', cover_alt = 'Profil d’une femme portant la mini-créole dorée Anaïs, ornée d’une rangée de pierres'
  WHERE slug = 'boucles-oreilles-cheveux-courts' AND modifie_le IS NULL;
-- Même migration : l'article « lunettes » reçoit la photo d'Hinda (demande de Magali).
UPDATE journal_articles SET cover_src = 'assets/img/ivoire/hinda/porte-2.webp', cover_alt = 'Profil d’une femme portant les boucles d’oreilles Hinda, une fleur graphique noire aux pétales en bâtonnets'
  WHERE slug = 'boucles-oreilles-avec-lunettes' AND modifie_le IS NULL;
