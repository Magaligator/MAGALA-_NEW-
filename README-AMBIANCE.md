# Ambiance « Pièces phares » étendue à tout le site — 28/11/2026

Le langage visuel du slider d'accueil (lumière champagne, arches cerclées d'un filet d'or, anneaux orbitaux, titres italiques bordeaux qui se dévoilent, objets qui lévitent, boutons ronds en verre dépoli) est appliqué à toutes les pages de la boutique par **une seule couche** : `public/assets/css/ambiance.css` + `public/assets/js/ambiance.js` (importé par `layout.js`). Aucun fichier existant n'a été réécrit : retirer la ligne `<link … ambiance.css>` d'une page (ou mettre `<body data-ambiance="off">`) rend la page à son ancien aspect.

| Où | Effet |
|---|---|
| Accueil, boutique, collections, fiches, commande, merci, histoire, occasions, livraison, contact, infos, 404 | fond champagne lumineux, anneaux orbitaux qui suivent le défilement, titres qui se dévoilent, kickers dorés |
| Cartes produit (partout) | arche à filet d'or, lévitation + inclinaison qui suit la souris, pastilles centrées, bouton « Ajouter » en pilule toujours visible |
| Cartes d'occasions (accueil) | même arche à filet d'or |
| Fiche produit | l'objet flotte dans son arche, miniatures rondes, puces dorées ; les photos retouchées remplissent l'arche |
| Accueil | gros chiffres éditoriaux 01–05 en filigrane |
| Carrousels | flèches rondes en verre dépoli |

Non touchés : la visite 3D (`/visite`), les maquettes (`/atelier`, `/histoires`, `/suspendues`), la vente privée (`/event`), l'admin, le slider « Pièces phares » lui-même.
Réduction des animations respectée (aucun mouvement, titres visibles d'emblée). Tests : `tests/ambiance.test.mjs` (118 au total).

## Mise à jour du 28/11 (suite des retours)
- **Accueil plus court** (≈ 11 200 px → ≈ 5 800 px) : slider « Pièces phares » → réassurance → collections (une rangée de 5 arches) → photo d'origine du packaging en pleine largeur → nouveautés → histoire (un seul bloc) → occasions → vente privée (si l'événement existe). Retirés de l'accueil : le second diaporama « À la une » (doublon du slider), la visite 3D, « Pour vous », le bloc Express, l'écrin détouré et Instagram. Ces contenus restent accessibles par leurs pages (livraison, visite…).
- **Écritures plus fines** : échelle réduite (titres ≈ 1,7–2,4 rem au lieu de 2,2–4,2 rem), corps 1 rem, graisse légère, petites capitales plus espacées, boutons et navigation plus petits ; slider affiné ; gros chiffres retirés.
- **Packaging** : toutes les découpes retouchées (`ecrin.webp`, `groupe.webp`, `pochette-velours.webp`, `sac-cadeau.webp`) sont retirées de La Maison (accueil, fiche produit « Son écrin », merci, contact, occasions, histoire). Elles restent sur disque pour la visite 3D (maquette), non modifiée. À la place : **la photo d'origine** (`~/Downloads/6380dd55….jpg`, orientation corrigée) en `public/assets/img/packaging/ecrin-photo-originale.jpg` (pleine largeur, 1950 px) et `-s.jpg` (pages d'info).
- **En-tête** : transparent en haut de page (il flotte sur le slider, texte et logo bordeaux) → blanc dépoli avec filet d'or dès qu'on défile → **bordeaux plein, texte et logo blancs** quand il passe au-dessus d'une section sombre (photo de l'écrin, vente privée, pied de page). Transition de 0,5 s. Fichiers : `ambiance.css` (section « EN-TÊTE »), `ambiance.js` (détection de la section sous l'en-tête).

## Vente privée : retour au site principal (28/11)
Sur les écrans de la cliente (`/event`, `/event/selection`, `/event/pass`) : **le logo mène à l'accueil du site** (`/`), un **lien écrit** « ← Retour à l'accueil du site MAGALAÏ » est sous l'en-tête (toujours visible, texte de 0,95 rem, zone cliquable de 44 px) et un **bouton** du même texte est en bas de page (54 px, texte de 1,05 rem). Sur la sélection et le pass, un lien « Vente privée » dans l'en-tête ramène à la boutique de l'événement (le logo ne le fait plus). Les écrans du personnel (caisse, préparation, admin) ne sont pas modifiés. Libellés dans `assets/js/event/textes.js`. Test : `tests/event-retour-site.test.mjs`.

## Retouches du soir (28/11)
- **Photo de l'écrin** : le texte est maintenant sur une **carte ivoire** (titre et « raconter » en bordeaux sur blanc), lisible malgré le fond rouge de la photo ; la photo est **remontée** (`object-position: 50% 90%`) pour montrer la pochette bordeaux du bas et la boîte à droite. Sur téléphone : photo entière en haut, texte dessous sur fond ivoire.
- **Cœur « j'aime »** des cartes produit : il était posé sur le bouton « Ajouter au panier » ; il est maintenant dans l'arche, en haut à droite, à côté des pastilles.

- **Vente privée sur l'accueil** : le compte à rebours est retiré (soirée privée). Le bloc garde la date, le lieu et le bouton d'accès.

- **Soirée privée, rien de public** : plus de bloc « Vente privée » sur l'accueil, plus de message daté dans la barre du haut, plus de date dans le menu mobile. Reste le bouton « Vente privée » (en-tête et menu mobile) vers `/event`, où la date et le lieu sont affichés pour les invitées.
- **Photo de l'écrin** : texte à nouveau posé directement sur la photo (blanc, « raconter » en or) sur la table noire à gauche ; sur téléphone, photo en haut et texte dessous sur fond noir.

## Menu Boutique (28/11, 18h)
Un seul menu « Boutique » (lien + flèche) : panneau pleine largeur sous l'en-tête avec les 5 collections, « Par occasion », « Par forme », « À découvrir » et « Voir toute la boutique ». Survol avec délai de grâce, clavier (flèche bas, Échap), tactile (la flèche ouvre, le mot mène à la boutique), clic à côté pour fermer. Les liens vers « Pour vous » et « Visite 3D » sont retirés. Menu mobile : collections en sous-liste. Fichiers : `layout.js`, `base.css`, `ambiance.css`. Test : `tests/menu-boutique.test.mjs`.

## Retours du 28/11 (soir) — dossier 18h20
- **Mobile** : deux cartes produit côte à côte (boutique, collections, favoris), cartes compactes (`shop.css`, `ambiance.css`).
- **Livraison Standard offerte dès CHF 49.90** (au lieu de 120) : `server/config.mjs` (`gratuitDes: 49.9`), aperçu statique `api.js`, textes (annonce, accueil, fiche produit, livraison, informations légales, assistance). Express et Rapide restent payants. L'écrin cadeau ne compte pas dans le seuil.
- **Écrin cadeau CHF 2.90** (option, un par paire au maximum) : `SHOP.ecrinCadeau`, colonnes `ecrins` / `ecrin_prix` sur les commandes (ajoutées sans toucher aux commandes existantes), ligne dans le panier (− / +), étape « Un cadeau ? » de la commande, total, e-mails et page de remerciement. Les mentions « écrin offert » sont remplacées partout.
- **Échanges acceptés sous 3 jours** (au lieu de 14) : accueil, barre du haut, pied de page, livraison, informations légales, fiche produit, SEO (`merchantReturnDays`).
- **« Occasions spéciales »** à la place d'« Occasions » : menu, menu mobile, pied de page, fil d'Ariane.
- **Contact** : e-mail `info@magalai.ch`, téléphone `+41 79 879 00 79` et Instagram avec leurs icônes (pied de page et page Contact).
- **Pied de page** : « Fait par Websituation · websituation.ch » (lien vers https://websituation.ch).
- **Assistance MAGALAÏ** : bulle de discussion + bouton **Appeler +41 79 879 00 79** sur toutes les pages boutique (`assistant.js`, `assistant.css`). Réponses prêtes (livraison, offerte dès 49.90, écrin cadeau, échanges, paiement, suivi, stock, entretien, collections, vente privée, contact) et recherche de pièces avec le même moteur que la loupe ; plein écran sur téléphone. **Ce n'est pas une IA connectée** : aucune donnée ne part vers un service externe ; en cas de doute elle propose d'appeler ou d'écrire.
- **Express « à la maison ou au bureau »** : carte « Pressée ? Livrée aujourd'hui » dans la section « Pour chaque occasion » de l'accueil, texte sur la page Livraison (`#express`), la fiche produit, la commande (« Société, étage, code d'accès »), la barre du haut et l'assistance.
- **Magali** : les boucles multicolores du slider s'appellent **Magali** (fiche `/produit/magali`, vraies photos).

## Slider (28/11, 18h34)
- La 3e pièce phare s'appelle **Daniela** (et plus « Daniela/Camila ») : titre, repère, bouton.
- Les **prénoms servent de repères** sous le slider : « 01 Magali · 02 Hermès · 03 Daniela », la pièce affichée est en bordeaux gras avec sa barre de progression plus épaisse, les autres en gris clair ; visibles aussi sur téléphone (sur leur propre ligne).

## Galerie des occasions (28/11, 18h40)
Deux photos de femmes blanches intercalées une fois sur deux : « Au bureau » (2e) et « Une touche discrète » (4e, lien vers les puces). Ordre : Pour offrir · Au bureau · Pour vos soirées · Une touche discrète · Pour vos événements · Express (carte) · Pour chaque jour. **Photos provisoires** tirées du dossier « publier 250108 » (visuels de marques tierces) : à remplacer par vos propres photos avant toute mise en ligne (voir `assets/img/photos/SOURCES.txt`).

## Galerie du bas + page « Occasions spéciales » (28/11, 18h43)
- **Accueil, « Pour chaque occasion »** : 4 photos (soirées, bureau, événements, touche discrète) et la carte **« Pour offrir » en rouge au milieu** (écrin cadeau CHF 2.90, message personnel, livraison le jour même à la maison ou au bureau). Les 5 cartes tiennent côte à côte sur grand écran ; la carte « Livraison Express » est fusionnée dans « Pour offrir ».
- **Page « Occasions spéciales »** (`/occasions`) = **galerie de la marque** : les boucles d'oreilles portées lors d'événements ou en d'autres occasions, photos choisies par Magali. Filtres par occasion (créés à partir de vos propres intitulés), agrandissement avec légende et lien « Découvrir » vers la boucle portée, badge « En direct », invitation à envoyer sa photo. L'ancienne page d'idées (cadeaux par budget, scénarios) a été remplacée ; elle reste dans les dossiers `…_18h40` et antérieurs.
- **En temps réel** : la page compare l'empreinte de la galerie toutes les 20 secondes (et dès qu'on revient sur l'onglet) ; une photo ajoutée, masquée, déplacée ou supprimée dans l'admin apparaît toute seule, avec une petite annonce. Testé : photo ajoutée par l'API admin → visible sur la page ouverte sans rechargement.
- **Administration** (`/admin` → onglet **Galerie**) : « Ajouter des photos » (plusieurs à la fois, redimensionnées en WebP dans le navigateur), titre, occasion/événement, date, boucle d'oreille portée, légende ; visible/masquée, ↑ ↓ pour l'ordre, modifier, supprimer. Fichiers : `server/db.mjs` (table `galerie`), `server/api.mjs` (`/api/galerie`, `/api/admin/galerie-*`), `public/assets/js/admin.js`, `pages/galerie.js`, `css/galerie.css`.
- **Photos de départ (provisoires)** : 7 images déjà présentes dans le site (visuels de marques tierces, dossier « publier 250108 ») pour que la page ne soit pas vide — marquées « provisoire » dans l'admin ; à remplacer par vos propres photos, avec l'accord des personnes photographiées, avant toute mise en ligne. Données de départ : `data/galerie-seed.json` (semées une seule fois).

## Tarifs de livraison (28/11, 19h37)
**Standard CHF 3.90** (offerte dès CHF 49.90) · **Rapide CHF 4.90** · **Express CHF 15.00** (à la maison ou au bureau). Réglés à un seul endroit pour le serveur : `server/config.mjs` (`SHOP.livraison`) ; repli du navigateur `public/assets/js/api.js` et de la fiche produit ; aperçu statique `public/assets/data/catalogue.json` (régénéré par `node tools/build_public.mjs`). Panier, commande, fiche produit, page Livraison, assistance, e-mails et factures lisent ces valeurs. Test : `tests/boutique-service.test.mjs` (mêmes tarifs partout).

## Express : commande avant midi (28/11, 19h39)
L'heure limite de la livraison Express passe de 14 h à **midi** (jours ouvrés) : `server/config.mjs` et `api.js` (note de l'Express, « commande passée avant midi »), fiche produit (compte à rebours jusqu'à midi, `CUTOFF = 12`), page Livraison (carte, étapes, FAQ), barre du haut, accueil, assistance (nouvelle réponse « Express »). Test : `tests/boutique-service.test.mjs`.

## Vraies photos de Mété et Yara (01/12, 18h03)
Nouvelles photos du fichier « Liste et nom » : **Mété** (fleurs, zircon blanc/turquoise/rose/vert, 35 mm) = vue de face détourée + sur présentoir + dos ; **Yara** (serpent, modèle 1 multicolore + modèle 2 pierres blanches) = 5 vues d'ambiance.
Toutes en WebP (qualité 80-86 ; 960 px de large pour les vues, 1100 px pour le détourage de Mété, miniatures de 520 px ; 20 à 80 Ko chacune, 166 Ko pour le détourage de Mété), noms de fichiers descriptifs (`yara-boucles-oreilles-serpent-zircon-…webp`), libellés repris comme texte alternatif, plan du site des images régénéré (`node tools/build_seo.mjs`).
Les photos sur fond ivoire sont rangées dans des dossiers `/vues/` : `ambiance.css` les affiche en pleine arche (comme les photos du slider). Les anciennes photos provisoires de ces deux pièces sont supprimées.

## Descriptions produits harmonisées (01/12, 19h20)
Les 57 descriptions de `data/catalogue.json` sont réécrites selon la charte `docs/CHARTE-DESCRIPTIONS.md` (**référence permanente pour tout futur modèle**) : 2 à 4 phrases, 35 à 70 mots, design et allure avant la composition, matériaux uniquement tels que confirmés par les données (aucun « rhodium », « 925 », « naturel » déduit).
Seul le champ `description` change : prix, stocks, identifiants, noms, collections, images, caractéristiques et « petite phrase » restent identiques. Textes d'origine conservés dans `data/descriptions-avant-charte-2026-12-01.json` (retour en arrière possible). `tests/descriptions-charte.test.mjs` vérifie automatiquement la charte, y compris pour les futures fiches.
Le contenu d'une base déjà créée n'est pas modifié : au démarrage sur base neuve, le catalogue est rechargé ; sinon corriger via l'admin ou repartir d'une base neuve.

## Magali → Les Éclatantes + textes des collections (01/12, 20h36)
Magali passe de Précieuses à Éclatantes (validé par Magali). Les textes de Essentiels, Éclatantes, Précieuses et Nomades reprennent les « univers » fournis (carte de collection, page collection, SEO, assistant). Précieuses : argent, plaqué or 14 k, plaqué or rose 14 k, rhodié (plus de mention « 925 », non confirmée). Audacieuses : texte inchangé (non fourni).

## Menu Boutique : « Nos collections » cliquable (01/12, 20h59)
Dans le menu Boutique, le titre « Nos collections » est un lien vers la rangée des collections de l'accueil (`/#collections`) ; les cinq cartes de collection du menu étaient déjà des liens vers leur page. Style : `a.mega-t` dans `base.css`.

## Accueil : description de chaque collection visible (01/12, 21h03)
Sous le nom et l'accroche de chaque carte de la rangée « Nos collections », le texte « ce qu'on y trouve » (champ `texte` de la collection dans `data/catalogue.json`) est maintenant affiché, sur ordinateur comme sur mobile. Il était masqué par `ambiance.css` (règles `display:none`) ; la nouvelle règle est en fin de fichier.
