# Module « Pièces phares » + listing (57 références) — 28/11/2026

Installé dans **La Maison de MAGALAÏ** à partir de `Magalai_module_complet.zip`. Sauvegarde complète avant modification : dossier `Magalai La Maison SAUVEGARDE avant module 2026-11-28_17h17`.

## Ce qui a été ajouté
| Élément | Où |
|---|---|
| Slider « Pièces phares » (accueil, tout en haut) | `public/index.html` (section `#phares`), `public/assets/css/phares.css`, `public/assets/js/phares.js` |
| 9 photos WebP retouchées + données du slider | `public/magalai-bijoux/images/`, `public/magalai-bijoux/featured.json` |
| Listing privé (jamais servi) | `data/private/listing-2026-11-28/` (catalogue.json, stock.csv, collections.json, INTEGRATION_MAGALAI.md) |
| Outil d'import (simulation / base / graine) | `tools/import-listing.mjs`, `server/listing.mjs` |
| Nouveaux champs produit (finition, détails, réf. listing, « à valider ») | `server/db.mjs` (colonnes ajoutées sans toucher aux données existantes) |
| Tests | `tests/listing.test.mjs` (9) — `npm test` = 115 |

Le slider et le CSS/JS d'origine du module (`slider.js`, `slider.css`, `homepage-fragment.html`) n'ont **pas** été repris : trop sommaires ; le slider est refait dans l'identité de la maison.

## Importer le listing dans la vraie base (stock lié conservé)
```
node tools/import-listing.mjs                       # SIMULATION : n'écrit rien, affiche le rapprochement ligne par ligne
node tools/import-listing.mjs --apply               # applique en une transaction ; sauvegarde la base avant (data/magalai.db.avant-import-…)
node tools/import-listing.mjs --db autre.db         # autre base
node tools/import-listing.mjs --seed                # réécrit data/catalogue.json (graine d'une base neuve) — déjà fait ; puis node tools/build_public.mjs
```
Règles : un seul stock (table `produits`, la même que le site, la vente privée et les commandes) ; rapprochement par nom (2 alias probables signalés) ; identifiants `MG-xxx`, slugs, prix, photos, occasions, types, état actif inchangés ; **le stock d'un produit n'est remplacé que s'il n'a jamais bougé** (aucune commande, vente privée, correction admin) — sinon il est conservé et signalé « à rapprocher » ; quantité absente du listing ≠ zéro (marquée « stock à valider », produit inactif) ; refus si une vente privée est ouverte (`--force` pour passer outre) ; relançable sans effet de bord.

## Contrôles du listing (tous au vert)
57 références · 54 quantités renseignées · **194 unités** · ligne 16 absente · 5 collections · 4 références non classées (Nadine Mundeba, Solange - Seli, Tecla, Rose).

## À valider par Magali (rien n'a été inventé)
- **Prix** : le listing n'en contient aucun. Les 44 pièces déjà en vente gardent leurs prix provisoires ; les 9 nouvelles références (Mystère, Cléopatre et Nefertiti, Elisabeth, Kimia, Lilianne, Nayla, Malaïka, Rochelle, Rose) sont **inactives, prix 0** tant que vous n'en saisissez pas un dans l'admin.
- **Photos** : Hermès, Daniela/Camila et **Magali** (le modèle multicolore, confirmé par Magali le 28/11 : ce sont ses boucles d'oreilles) ont leurs vraies photos ; les 9 nouvelles références n'ont pas de photo.
- **Correspondances à confirmer** : Hermès = BO-L025 / MG-021 ; Daniela/Camila = BO-L018 / MG-015 (le listing parle de deux finitions, la photo ne montre que l'argenté) ; « Agnie (Tantine) » = MG-043 et « Nat W- Nathalie » = MG-047.
- **Collections modifiées par le listing** : Angie, Fabiola, Agnie, Vale passent à Les Nomades (elles étaient aux Audacieuses/Essentielles).
- **Matières « ivoire »** (Kimia, Lilianne, Rochelle) : nature à confirmer avant toute vente. « Rodhum » corrigé en Rhodium (Elisabeth) à vérifier.
- **Claire** est classée « Les Essentiels » dans le listing (stock 2) mais reste masquée : à activer quand vous le souhaitez.
- Crazy Mande et Kathy : listing sans détails (ni description pour Mande) : textes provisoires conservés.
