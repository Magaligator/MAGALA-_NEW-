# Le Journal MAGALAÏ (magazine) — 18/12/2026

**Où ?** `/journal` (page magazine) et `/journal/{slug}` (articles). Français seulement (pas de /en ni /de). Gestion : `/admin` → onglet **Journal**.

## Mise à jour 18/12/2026
Magali a demandé la publication des 15 articles : ils sont **publiés** (date commune 18/12/2026, classés par ordre ; migration 015 pour les brouillons déjà importés et non retouchés). Pour en retirer un : /admin → Journal → « Dépublier ». /journal reprend le style de l'accueil (bandeau bordeaux avec l'article à la une, cartes en arche).

## Principe
- Les 15 articles du cahier des charges (`data/journal/articles.json`, fabriqué par `node tools/journal-import.mjs <fichier.md>`) sont importés au démarrage du serveur (table `journal_articles`, migration 014). L'import est idempotent par slug : un article déjà présent n'est jamais écrasé.
- **Rien n'est public tant que Magali ne publie pas** (bouton « Publier » ou date programmée). Un brouillon répond 404 au public ; l'administration connectée le voit en « Aperçu » (noindex).
- Un article programmé apparaît tout seul à l'heure choisie (calculé à chaque lecture, aucune tâche planifiée).
- Tant qu'aucun article n'est publié : /journal annonce « les premiers articles arrivent bientôt » ; la section de l'accueil, le plan du site et llms.txt n'affichent rien.

## Parcours client (léger)
Un seul lien « Journal » (menu + pied de page), un bandeau de 3 cartes en bas de l'accueil (seulement avec des articles publiés), un lien « Découvrir la boutique » en tête de page et d'article, un bouton vers la boutique en fin d'article (pleine largeur sur mobile), un bloc « La sélection MAGALAÏ » (≤ 3 pièces en stock) au milieu de l'article. Aucun pop-up.

## Bouton de fin d'article
Libellé et destination éditables dans l'admin. Destination = chemin interne du site (`/boutique/eclatantes`, `/boutique?type=creoles`…), jamais un site externe ni un autre article. Mesure : événement `journal_cta_click` seulement si `window.gtag` existe déjà (rien d'ajouté aujourd'hui : le site n'a pas de GA4).

## SEO
Title/description par article, canonical absolue, Open Graph, JSON-LD `BlogPosting` + `BreadcrumbList` (`Blog` sur /journal), contenu dans le HTML rendu, H1 unique, plan du site = articles publiés seulement. `/journal?categorie=…` est noindex (canonical /journal). Les catégories sans article publié n'apparaissent nulle part.
