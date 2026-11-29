# MAGALAÏ — les quatre maquettes (28 novembre 2026)

Deux façons de raconter la même boutique, **sur le même serveur, avec le même stock** :

| | Adresse | Esprit |
|---|---|---|
| **Maquette 1 « La Maison »** | `/` | Claire, chic, rassurante : accueil de présentation, histoire de la marque, sliders, boutique complète |
| **Maquette 2 « Les Alcôves »** | `/atelier` | Immersive, 3D, dynamique : hall à cinq arches, cinq mondes, galerie des vraies pièces, coffret cadeau |
| **Maquette 3 « Les Histoires »** | `/histoires` | Le registre clair de « La Maison » (maquette préférée), raconté comme les sites Glowbar et Murith : récit en chapitres, aide « Comment pouvons-nous vous aider ? » |
| **Maquette 4 « Suspendues »** | `/suspendues` | Conçue librement (aucun emprunt aux sites clients) : boucles suspendues qui se balancent, filtres en direct, mur de prénoms, fiche rapide |
| Comparer + stock en direct | `/maquettes` | Page interne (non indexée) : captures, accès à la vente privée, tableau du stock lié |
| Visite 3D de la boutique | `/visite` | L'ancienne page d'accueil 3D (promenade dans une boutique voûtée), conservée |
| Vente privée | `/event` | Interface **séparée**, reliée au stock (voir `README-EVENEMENT.md` §7 et §7bis) |

Lancer : `npm start` (ou double-clic sur `lancer.command`) puis ouvrir <http://localhost:8800/maquettes>.
`/atelier` et `/maquettes` sont `noindex` et ne figurent pas dans le plan du site (`/maquettes` n'existe qu'en développement ou avec `HUB_ENABLED=1`).

## Maquette 1 — « La Maison »

- **Accueil** : diaporama d'ouverture (3 diapositives + une 4e « Vente privée » qui n'apparaît que si l'événement existe), histoire de la marque, collections, nouveautés, occasions, « pour vous », compte à rebours de la vente privée (11 décembre 2026, dès 20 h).
- **Sliders** (`public/assets/js/slider.js`, sans dépendance) : diaporama avec pause, pastilles, flèches clavier, glisser au doigt ; carrousels à défilement accroché, flèches, barre de progression. Rien ne bouge seul si le système demande de réduire les animations.
- **Inspirations traduites** : arrivée soignée (Swarovski), découverte et suggestions (Zalando), pièces isolées sur fond uni avec zoom (Gucci), grandes photos et cadeaux (Louboutin) ; Express mis en avant partout.
- **Pages communes** aux deux maquettes : boutique, fiche pièce, panier (tiroir), commande, confirmation, livraison, occasions, histoire, contact.

## Maquette 2 — « Les Alcôves »

**Parcours** : chargement narratif (trois phrases qui s'écrivent pendant le vrai chargement) → prologue (logo MAGALAÏ en or massif devant la première arche) → **I. Le hall** : on tourne autour d'une rotonde en défilant, chaque arche est un monde → clic sur une arche : **alcôve** (iris, bijou emblème en 3D, poème, puis galerie des vraies pièces en niches) → **II. Histoire** (la rotonde vue du ciel, texte qui s'allume ligne par ligne) → **III. L'écrin** (le coffret s'ouvre au défilement) → **IV. Vente privée** (seulement si l'événement existe) → pied de page.

**Gestes** : défiler (hall, histoire, écrin) · cliquer une arche ou « Entrer dans l'alcôve » · dans l'alcôve : glisser / molette / ← → pour changer de pièce, clic sur la pièce centrale pour sa fiche · `Échap` : retour au hall, ou fermer la fiche / le panier / la recherche · **gestes cachés** : taper une lettre n'importe où ouvre la recherche, cliquer sur le bijou emblème fait jaillir des étincelles · bouton **Son** (coupé par défaut, entièrement synthétisé : aucun fichier audio).

**Les cinq poèmes** (`styles` dans `public/assets/js/atelier/hall.js`) et les textes de l'histoire (`public/atelier/index.html`) sont des propositions à relire.

### Paramètres d'adresse (utiles pour tester et partager)
| Paramètre | Effet |
|---|---|
| `?alcove=eclatantes` (ou `essentielles`, `precieuses`, `audacieuses`, `nomades`) | entre directement dans l'alcôve ; ajouter `&phase=gallery` pour ouvrir la galerie |
| `?fx=low` / `mid` / `high` | force le niveau de qualité (par défaut : `high` sur ordinateur, `mid` sur téléphone ; il baisse tout seul si la machine peine) |
| `?mouvement=reduit` | simule « réduire les animations » (le système le demande déjà automatiquement) |
| `?3d=0` | n'utilise pas la 3D : tout le contenu reste accessible (liste des collections vers la boutique) |
| `?vite` | chargement narratif raccourci (pour les tests) |

### Qualité, performance, accessibilité
- **Niveaux** : `high` = anti-crénelage 4×, lueur, cristal à réfraction/dispersion ; `mid` = 2×, lueur, cristal simplifié ; `low` = sans lueur, résolution réduite. La machine est mesurée pendant les premières secondes ; si le rendu est lent, le niveau baisse sans jamais figer l'expérience. L'onglet masqué met le rendu en pause.
- **Mobile** : défilement natif (pas de lissage), champ de vision élargi en portrait, interface compactée ; qualité `mid`.
- **Accessibilité** : tout le contenu est du vrai HTML (la 3D est décorative) ; focus clavier visible, fenêtres modales avec focus piégé et retour du focus, `Échap`, `prefers-reduced-motion` respecté (pas de lissage, pas de défilement automatique, pas d'intro), lecteurs d'écran : noms, prix, états de stock annoncés. Sans WebGL : bandeau, histoire, écrin, liste des collections et panier fonctionnent.
- **Poids** (mesuré) : Three.js 2,1 Mo brut, ≈ 0,36 Mo tel que le serveur fourni le sert en Brotli ; GSAP + ScrollTrigger + SplitText + Lenis 0,14 Mo brut, ≈ 0,05 Mo compressés ; code de la maquette 0,17 Mo brut ; les photos des pièces ne se chargent qu'à l'entrée de l'alcôve. Le serveur fourni compresse déjà (Brotli/gzip) : sur un hébergement externe, activer la compression.
- **Bibliothèques** (copiées en local, aucune requête externe) : Three.js (MIT), GSAP + ScrollTrigger + SplitText (licence GSAP « sans frais »), Lenis (MIT) — voir `public/assets/vendor/NOTICE.txt`.

### Le stock, côté maquette 2
La galerie lit le même catalogue que le reste du site (`/api/catalogue`) : une pièce retenue par la vente privée n'est plus proposée, une pièce épuisée est signalée (« Me prévenir »), les chiffres « Plus que 2 en stock » sont ceux de la base.

## Maquette 3 — « Les Histoires » (28 novembre 2026)

Demande : « je préfère La Maison » + « propose-moi quelque chose dans la même idée que les sites faits pour un client » (Glowbar 1-perle et 4-blanc, Murith Panorama). Ce qui a été repris, et d'où :

| Idée | Vient de | Dans la maquette 3 |
|---|---|---|
| Récit en chapitres numérotés, grand chiffre romain en filet, un mot en italique de la couleur de la marque | Glowbar | cinq chapitres = cinq collections (01/05…), titre en Brown Sugar, accroche en italique bordeaux |
| Photos en arche, perles qui flottent et voyagent, barre de progression | Glowbar | arches dorées, perles en parallaxe, **perle guide** qui passe d'une arche à l'autre, barre en haut, rail des chapitres à droite |
| « Comment pouvons-nous vous aider ? » dès l'arrivée | Murith | quatre portes : la recevoir aujourd'hui (Express), un cadeau, une paire pour ce soir, mon prénom (ouvre la recherche) ; une 5ᵉ « vente privée » si l'événement existe |
| Piliers rassurants avec médaillons, chiffres | Murith | « Des détails qui comptent » : Express, écrin, retours, un prénom ; chiffres animés (nombre de prénoms, collections, 1 jour) |
| Texte qui s'allume en défilant | Glowbar | « Le point de départ » |

Parcours : arrivée (titre qui se lève, arche, citation) → **aide** → point de départ → **trois gestes** (un surnom, un prénom, un écrin) → **cinq chapitres** (pièce emblème + trois pièces avec leur phrase « personnalité », ajout au panier) → détails + chiffres → **les prénoms** (carrousel filtrable par collection) → vente privée (compte à rebours, si l'événement existe) → pied de page.
Même stock, même panier, mêmes pages boutique/fiche/commande que la maquette 1. `/histoires` est `noindex` et absente du plan du site.
Fichiers : `public/histoires/index.html`, `public/assets/css/histoires.css`, `public/assets/js/pages/histoires.js`. Les textes du « point de départ » et des « trois gestes » sont des propositions à relire (les phrases de marque viennent de la maquette 1). Vérifié : Chrome bureau et téléphone (390 px, pas de débordement), aucune erreur console, 105 tests. Non vérifié : Safari/Firefox, vrais téléphones.

## Maquette 4 — « Suspendues » (28 novembre 2026)

Demande : « totalement pensée par toi, un côté 3D subtil, dynamique et user friendly, que les gens soient impressionnés par la beauté et la facilité d'utilisation ». Identité propre (pas celle des autres sites) : blanc de galerie, encre, un bordeaux d'accent, filets d'or ; **une seule police** (Josefin Sans, fine et géométrique, cousine du dessin du logo) et les prénoms en Brown Sugar.

**Idée centrale : des boucles d'oreilles qui bougent comme de vraies boucles.** Cinq paires (une par famille) sont suspendues à un fil d'or ; chacune est un pendule (gravité, frottement, brise, torsion). Le pointeur les effleure, le défilement les secoue, le survol les réveille ; elles tombent du haut à l'arrivée. L'effet 3D reste discret (pivot, légère rotation sur elles-mêmes, ombre sur le mur, halo doré qui suit le pointeur).

| Pour que ce soit facile | Comment |
|---|---|
| Savoir par où commencer | « Laquelle vous ressemble ? » : toucher une paire ouvre sa famille dans « Trouvez votre paire » |
| Ne jamais tomber sur « aucun résultat » | chaque puce de filtre affiche le nombre de paires qu'elle donne ; les puces à zéro sont grisées ; le résumé collé en haut rappelle les critères (retirables d'un clic) |
| Comprendre ce qui change | la grille se réarrange en glissant (FLIP) ; les cartes s'inclinent très légèrement sous la souris |
| Retrouver son prénom | « mur des prénoms » : on tape, les prénoms s'allument ; aperçu flottant au survol ; Entrée ouvre la fiche |
| Décider vite | fiche rapide (photos, phrase, matière, stock, ajout, favori, « paire suivante », flèches du clavier) ; l'objet vole jusqu'au panier ; « Surprends-moi » tire une paire en stock dans vos critères |
| Rassurer | bandeau Express **en direct** (« commandez dans 5 h 24 : livrée aujourd'hui », heure limite lue dans la boutique) ; livraison offerte dès CHF 49.90 ; vente privée et compte à rebours |
| Téléphone | barre du bas (Accueil, Ma paire, Prénoms, Favoris, Panier), filtres en rangées qui défilent, rangée de paires à faire glisser |
| Clavier | `/` ou Ctrl/Cmd+K ouvre la recherche, Échap ferme, focus visible partout |

Même stock, même panier, mêmes pages produit/commande que les autres maquettes ; le panier, la recherche et le pied de page viennent de la boutique. `/suspendues` est `noindex`. Réglages : `prefers-reduced-motion` (pas de chute, pas de balancement, pas de lumière).
Fichiers : `public/suspendues/index.html`, `public/assets/css/suspendues.css`, `public/assets/js/suspendues/` (`main`, `pendulum`, `finder`, `wall`, `quickview`, `roulette`, `common`).
À savoir : l'heure limite Express (14 h) et le seuil de livraison offerte sont les valeurs d'exemple de la boutique. Les paires suspendues utilisent la vue « une boucle » (`vue-1`) des pièces emblèmes ; sans cette vue, la photo d'ensemble est suspendue d'un seul fil. Vérifié : Chrome bureau et téléphone (390 px, pas de débordement), aucune erreur console, 106 tests. Non vérifié : Safari/Firefox, vrais téléphones (le balancement tactile en particulier), lecteur d'écran.

## Ce qui a été vérifié
- `npm test` : **106 tests réussis** (dont 10 sur le stock lié — jusqu'à 300 opérations mélangées site/soirée sans jamais passer sous zéro — et 3 sur les routes des maquettes : le graphe complet des modules 3D est téléchargé et vérifié).
- Chrome sans interface (rendu logiciel SwiftShader), bureau 1440×900 et mobile 390×844 : pages `/`, `/boutique`, collections, fiche, occasions, livraison, histoire, contact, infos, commande, visite, vente privée, maquettes → **aucune erreur console, aucune requête en échec, aucun débordement horizontal** ; diaporama, carrousels, compte à rebours et section vente privée vérifiés au clic et au clavier ; maquette 2 : chargement, prologue, hall (5 arches), entrée par clic, galerie, fiche pièce, ajout au panier, panier, recherche par frappe, retour au hall par `Échap`, son, repli sans WebGL, mouvement réduit, trois niveaux de qualité.

## Ce qui n'a PAS été vérifié (à faire avant de s'engager)
- **Fluidité sur de vrais appareils** : mes essais tournent sur un rendu logiciel, donc lent ; la maquette 2 est calibrée pour un GPU d'ordinateur récent et un téléphone milieu de gamme, mais cela reste à constater (ordinateurs portables d'entrée de gamme, vieux iPhone).
- **Navigateurs** : Chrome seulement. Safari et Firefox à essayer (le code utilise des standards : WebGL2, modules ES, import maps).
- **Son** : jamais écouté par une personne ; à valider à l'oreille.
- **Habillage nuit** des pages communes (boutique, commande) : aujourd'hui claires dans les deux maquettes.
- Tout ce qui concerne la vente privée sur le terrain : voir `RECETTE-EVENEMENT.md`.

## Décisions possibles
1. Garder les deux ou en choisir une (ou : accueil de la maquette 1 + « Entrer dans les Alcôves » comme expérience à part).
2. Habillage nuit des pages boutique/commande pour prolonger la maquette 2.
3. Garder ou retirer le son.
4. Relire les poèmes d'alcôve et les textes de l'histoire.
