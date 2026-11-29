# MAGALAÏ — Vente privée du vendredi 11 décembre 2026 (module `/event`)

Salle Faguillon, Cologny · fuseau Europe/Zurich · CHF · ~40 invitées · **aucun paiement en ligne : tout se règle physiquement à l'espace Magalaï**
(carte, TWINT ou espèces). Le site réserve, prépare, encaisse *manuellement confirmé* et remet — il ne prélève jamais rien.

> **État honnête du projet** (détail §14) : tout ce qui est décrit ici est implémenté et testé automatiquement, y compris dans un vrai Chrome
> (format téléphone, caméra factice). **Rien n'a été testé** sur un vrai iPhone / Android, avec un vrai terminal de paiement, un vrai SMTP,
> ni sur l'hébergement de production (qui n'est pas encore choisi). Voir la checklist `RECETTE-EVENEMENT.md`.

---

## 1. Parcours en bref

| Qui | Où | Ce qu'elle / il fait |
|---|---|---|
| Invitée | `/event` (QR public imprimé) | Retrouve une création **par son prénom** (insensible casse/accents), l'ajoute à sa sélection (rien n'est bloqué), puis `/event/selection` : prénom seul, moment (régler maintenant / profiter de la soirée / accompagnement), moyen de paiement prévu → **réservation atomique de 45 min** → `/event/pass` (pass nominatif, QR individuel, état en direct) |
| Préparation | `/event/staff/preparation` | File en temps réel (son activable, badge « nouvelles »), « Prendre en charge » → zone de retrait → « Paquet prêt » ; « Remettre en stock » si le paquet prêt expire |
| Caisse | `/event/staff/caisse` | « Scanner un pass » (caméra HTTPS) ou recherche de secours → « Commencer l'encaissement » → vérification réelle (terminal / TWINT / espèces) → « Confirmer le paiement » → « Confirmer la remise » |
| Administration | `/event/admin` | Événement, allocation du stock, réservations, annulations, prolongations, remboursements, CA par moyen, exports CSV, journal d'audit, comptes, QR public, vente de secours |
| Équipe | `/event/staff` | Connexion unique, puis accès aux écrans selon le rôle |

États **séparés** (jamais confondus) : réservation `active / expired / cancelled / consumed` · préparation `pending / preparing / ready / return_required / returned` ·
paiement `unpaid / in_progress / paid / failed / refunded` · remise `pending / handed_over`.

## 2. Audit du dépôt et plan d'intégration (succinct)

- **Existant réutilisé** : serveur Node sans dépendance (`node:http`, `node:sqlite`), catalogue + collections + prénoms Brown Sugar (SVG), jetons de design, polices, e-mail « plus en stock », tests `node:test`.
  Le site a déjà un **backend transactionnel** (SQLite, `BEGIN IMMEDIATE`) : aucune migration vers Supabase/PostgreSQL n'est nécessaire.
  *(GitHub Pages / hébergement statique seul ne conviennent pas : pas de stock partagé sécurisé.)*
- **Stock : LIÉ à la boutique (par défaut pour un événement réel).** Une seule source de vérité : `produits.stock`. Les réservations de la soirée (45 min) *retiennent* des unités des deux côtés,
  un paiement enregistré à la caisse *baisse* le stock de la boutique (journalisé dans `mouvements_stock`), et une commande en ligne réduit aussitôt ce que la soirée peut proposer (§7bis).
  L'ancienne méthode, l'**allocation explicite** (les unités allouées quittent la boutique et vivent dans `event_inventory`), reste disponible en option pour un événement réel (brouillon uniquement).
  En **répétition**, l'allocation est une copie : **le stock réel n'est jamais touché**, quel que soit le réglage.
- **Nouveau** : migrations versionnées (`server/migrations/001-evenement.sql`, table `schema_migrations`), `server/event/{domain,auth,api,qr}.mjs`, 7 pages privées `public/event/…`,
  modules `public/assets/js/event/…`, feuilles `event.css` / `event-staff.css`, outils `tools/…`, 3 fichiers de tests.
- **Modifié** (existant) : `server/server.mjs` (routes `/event`, en-têtes de sécurité, tâche d'expiration), `server/db.mjs` (migrations, délai d'attente SQLite), `server/seo.mjs` (`Disallow: /event`), `package.json`, `.env.example`.

## 3. Installation et lancement

```bash
node --version            # ≥ 22.13 requis (SQLite intégré) — aucune dépendance npm
cp .env.example .env      # puis éditer (voir §4)
npm start                 # http://localhost:8800   (ou double-clic sur lancer.command)
```

**Répétition générale en local** (jamais en production) :

```bash
npm run event:demo        # crée 3 comptes de test (mots de passe aléatoires affichés une fois) + une répétition ouverte
# puis ouvrir http://localhost:8800/event  (téléphone sur le même Wi-Fi : HOST=0.0.0.0 npm start)
```

La caméra du navigateur n'est autorisée qu'en **HTTPS** (ou `localhost`). Pour tester le scan depuis un téléphone sur le réseau local, il faut donc HTTPS
(tunnel type `cloudflared`/`ngrok`, ou le déploiement réel) ; sans HTTPS, la caisse affiche un message clair et la recherche de secours reste disponible.

## 4. Variables d'environnement (`.env`)

| Variable | Défaut | Rôle |
|---|---|---|
| `NODE_ENV` | `development` | `production` en ligne : cookies `Secure`, HSTS, refus de démarrer avec un secret par défaut |
| `SESSION_SECRET` | *(dév. seulement)* | **Obligatoire en production** (phrase longue et secrète). Signe les sessions du personnel et dérive les jetons des pass. **Ne pas le changer pendant l'événement** (déconnecte l'équipe et casse la relecture d'une réservation rejouée) |
| `PUBLIC_URL` | `https://www.magalai.ch` | Adresse du site (liens, SEO) |
| `DB_FILE` | `data/magalai.db` | Base SQLite — **à sauvegarder** (§10) |
| `EVENT_ENABLED` | `1` | `0` : toutes les routes `/event` répondent 404 |
| `EVENT_PUBLIC_URL` | *(vide)* | Adresse HTTPS **définitive** du QR public. Volontairement vide : elle n'est pas connue et n'est pas inventée |
| `EVENT_PROVISIONAL_IMAGES` | `auto` | `auto` : photos provisoires **masquées** en mode réel (« Photo à venir »), visibles en répétition · `show` · `hide`. Garantit « pas d'images fictives pour les produits réels » |
| `EVENT_EXPIRY_INTERVAL_SECONDS` | `15` | Fréquence de la tâche d'expiration côté serveur (min. 5). Chaque réservation / encaissement / lecture de pass recontrôle aussi les échéances |
| `OWNER_EMAIL`, `MAIL_MODE`, `SMTP_*` | voir `.env.example` | E-mail « plus en stock » (la boîte `info@magalai.ch` n'est pas encore active → mode `outbox`) |

Réglages **de l'événement** (dans `/event/admin` → Événement, pas dans `.env`) : durée de réservation (45 min, validée), rappel (35 min), prolongation (15 min, 1 fois), alerte d'encaissement long (10 min),
zones de retrait, option « accompagnement ». Les 45 min sont une décision validée ; le reste est une proposition modifiable.

## 5. Déploiement

Exigences : **un seul processus Node** (le temps réel SSE et la tâche d'expiration sont en mémoire), **disque persistant** pour `data/`, **HTTPS** (caméra, cookies `Secure`).

1. Hébergement adapté : un VPS ou un hébergement Node avec volume persistant (p. ex. serveur Infomaniak/Hetzner, Fly.io ou Render avec disque). **Non adapté** : GitHub Pages, fonctions serverless sans disque persistant (Vercel seul), hébergement mutualisé sans Node ≥ 22.13.
2. Copier le dossier, `cp .env.example .env`, renseigner `NODE_ENV=production`, `SESSION_SECRET`, `PUBLIC_URL`, (SMTP si la boîte existe).
3. Lancer en service : `systemd` (`ExecStart=/usr/bin/node server/server.mjs`, `Restart=always`) ou `pm2 start server/server.mjs`.
4. Reverse proxy HTTPS (Caddy ou nginx). **Désactiver la mise en tampon pour le flux temps réel** : nginx `location /event/api/staff/stream { proxy_buffering off; proxy_read_timeout 1h; }` (Caddy : `flush_interval -1`). Sans cela, les écrans retombent automatiquement sur l'interrogation toutes les 4 s (fonctionne, moins réactif).
5. Vérifier : `curl -I https://…/event` → `X-Robots-Tag: noindex`, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`.
6. Les migrations s'appliquent seules au démarrage (`schema_migrations`). Mise à jour : sauvegarder la base, remplacer les fichiers, redémarrer.

## 6. Comptes du personnel

Rôles : `preparation`, `caisse`, `administration` (l'administration a tous les droits ; un compte peut cumuler des rôles). **Les contrôles sont faits côté serveur** à chaque appel d'API.

```bash
npm run staff -- create magali "Magali" administration          # mot de passe aléatoire affiché une seule fois
npm run staff -- create ines "Inès" caisse "mot-de-passe-long"
npm run staff -- create jean "Jean" preparation
npm run staff -- list
npm run staff -- password ines            # nouveau mot de passe (ferme les sessions ouvertes, lève un verrou)
npm run staff -- disable ines             # ou : enable ines
```

Un compte par personne (le journal d'audit enregistre l'opérateur de chaque action). Mots de passe hachés (scrypt), sessions de 12 h révocables, verrou de 5 min après 5 échecs, en-tête anti-CSRF sur toute écriture.
Les comptes se gèrent aussi dans `/event/admin` → Comptes.

## 7. Stock : import et synchronisation

- **Source de vérité de la boutique** : `/admin` (existant) — fixer les stocks réels **avant l'ouverture**. Les `SKU` sont les références stables `MG-001…` (index unique).
- **Choix du mode** (`/event/admin` → Événement → « Stock de l'événement », *brouillon d'un événement réel* seulement) : **lié** (recommandé, par défaut) ou **allocation explicite**.
- **Stock lié — ouverture** : rien à allouer ; « Ouvrir l'événement » suffit. Le tableau « Stock » de l'administration montre, par création : stock de la boutique, retenu (réservations), vendu en soirée, disponible.
- **Stock lié — pendant** : pour corriger un stock, on passe par `/admin` de la boutique (la correction vaut aussitôt pour la soirée). La modification d'allocation est refusée (`shared_stock`) : elle n'a pas de sens.
- **Stock lié — clôture** : rien à rendre (le stock n'a jamais quitté la boutique) ; les réservations encore actives doivent être résolues, ou la clôture « forcée » les annule. Si une pièce tombe à zéro, l'e-mail « plus en stock » part vers `info@magalai.ch` (mode réel).
- **Allocation explicite (option)** : saisir l'allocation par création à l'ouverture ; ces unités quittent le stock de la boutique, se corrigent pendant l'événement (jamais sous « vendues + réservées »), et le non-vendu retourne au stock à la clôture (`returned_to_web`, journalisé).
- Aucune synchronisation avec un système externe n'existe : la boutique et la soirée sont **le même programme et la même base**.

## 7bis. Stock lié : les règles exactes

| Action | Effet sur `produits.stock` | Ce que voit la boutique | Ce que voit la soirée |
|---|---|---|---|
| Invitée réserve (45 min) | inchangé | disponible = stock − retenu | disponible = stock − retenu |
| Réservation expire / annulée | inchangé | l'unité redevient vendable | idem |
| Paiement confirmé à la caisse | −1 par pièce, trace « vente privée » | stock réel en moins | « vendu » +1, retenu −1 |
| Remboursement contrôlé et pièce remise en stock | +1, trace « retour vente privée (contrôlé) » | stock en plus | « vendu » −1 |
| Vente de secours saisie par l'admin | −1, trace « vente privée (saisie de secours) » | stock réel en moins | « vendu » +1 |
| Commande en ligne | −qté (comme d'habitude) | — | disponible recalculé aussitôt |
| Commande en ligne alors que la dernière unité est retenue | **refusée** (409 « plus disponible ») | message habituel de rupture | la réservation reste valable |

- **Invariant testé** : `stock de départ − ventes en ligne − ventes en soirée = stock courant`, sur 300 opérations mélangées, sans jamais passer sous zéro (`tests/event-stock-lie.test.mjs`).
- **Répétition** : travaille sur une copie du stock (mode isolé) ; elle n'écrit jamais dans `produits.stock`.
- **Suivre en direct** : la page `/maquettes` affiche, par pièce, stock / retenu / vendu / disponible côté site et côté soirée (rafraîchi toutes les 4 s ; chiffres seulement, aucune donnée de personne). Elle n'existe qu'en développement ou avec `HUB_ENABLED=1`.
- **Démonstration en local** : `npm start` · créer un compte admin (`npm run staff -- create …`) · `/event/admin` → « Ouvrir l'événement » (mode réel, stock lié) · réserver une pièce depuis `/event` · observer `/maquettes` et la fiche de la pièce sur `/produit/…`. Pour un essai sans toucher au stock : `npm run event:demo` (répétition, isolée).

## 8. QR code public

Le QR public ouvre `/event` (URL stable). **L'adresse définitive n'est pas connue : rien n'est inventé.** Une fois le domaine choisi :

```bash
npm run event:qr -- https://adresse-définitive/event ./qr    # SVG + PNG (≥ 2400 px, marge silencieuse de 4 modules)
```

ou `/event/admin` → Outils (aperçu + téléchargements). Contrôle automatique effectué : le PNG et le SVG sont décodés par un lecteur indépendant (jsQR) et résistent à la dégradation de 4 modules (niveau de correction Q).
**À faire avant impression** : scanner l'épreuve avec un iPhone (appareil photo) et un Android (appareil photo / Google Lens) ; noir sur blanc, ≥ 3 cm, marge blanche conservée.
Le QR **individuel** du pass est différent : il encode `https://…/event/pass#<jeton>` (jeton aléatoire de 256 bits dans le fragment : jamais envoyé au serveur par une simple navigation, jamais dans un référent, aucune donnée personnelle dans le QR).

## 9. Déroulé de la soirée

**Avant (J-7 à J-1)** : stocks réels corrigés ; photos et prix définitifs (`provisoire` retiré) ; comptes créés ; **répétition générale** (Événement → « Créer une répétition générale », ouvrir, jouer le parcours avec 3 appareils et le vrai terminal, « Effacer les données de la répétition ») ; QR imprimé et testé ; connexion de secours (partage de connexion mobile) prête.
**Ouverture** : `/event/admin` → « Ouvrir l'événement » (stock lié : rien à allouer ; allocation explicite : saisir l'allocation d'abord). Avant l'heure de début, les invitées voient les créations mais ne peuvent pas réserver (message daté).
**Pendant** : caisse = 1 téléphone/tablette (Scanner un pass), préparation = 1 appareil en arrière-plan (son activé : toucher le bouton une fois), admin = tableau de bord (alertes : encaissement long, « à déballer », remboursement à contrôler).
**Règles métier clés** : le temps restant affiché est *informatif* — l'échéance est celle du serveur ; un encaissement en cours n'est **jamais** libéré automatiquement ; un scan verrouille la réservation 2 min ; la prolongation (une seule, 15 min) est manuelle et journalisée ; un paquet prêt dont la réservation expire passe en « À déballer / remettre en stock » et ne peut pas être remis sans nouvelle réservation valide.
**Clôture** : §11.

## 10. Procédure de secours

- **Sauvegarde** : `sqlite3 data/magalai.db ".backup 'sauvegarde-$(date +%H%M).db'"` (ou copie de `data/magalai.db*` serveur arrêté) — toutes les 30 min pendant la soirée (cron) + une copie en fin d'événement.
- **Connexion coupée** : les pages affichent un bandeau explicite ; **aucune réservation ni aucun paiement n'est confirmé sans réponse du serveur** (jamais de succès fictif). La caisse n'enregistre aucun paiement hors ligne.
  Basculer sur le partage de connexion mobile ; si la coupure dure : papier.
- **Mode papier** : feuilles de secours numérotées (prénom, créations, montant, moyen, heure, initiales). **Une seule personne** tient le stock central. Au retour du numérique : `/event/admin` → Outils → « Vente de secours (papier) » — saisie par cette personne, avec le n° de feuille en note, avant de rouvrir les réservations numériques (réconciliation : le stock affiché doit égaler le stock physique compté).
- **Encaissement incertain** (réseau coupé juste après le paiement) : rouvrir la réservation à la caisse — l'écran est actualisé ; un nouvel essai réutilise la même clé d'idempotence, il **ne peut pas** créer un second paiement.
- **Serveur redémarré** : les sessions de l'équipe sont conservées (en base) ; les écrans se reconnectent seuls.

## 11. Clôture et conservation des données

1. Traiter les réservations actives (ou « forcer » : elles sont annulées) ; la clôture est **refusée** s'il reste un encaissement en cours ou un remboursement non contrôlé.
2. `/event/admin` → Événement → « Clôturer ». Exporter les CSV (réservations, paiements, stock, journal) en lieu sûr.
3. **Minimisation** : prénom seulement (aucun nom, e-mail, téléphone). Après l'événement : `npm run event:purge -- --tokens` (les pass deviennent illisibles) puis, selon la durée de conservation décidée,
   `npm run event:purge -- --anonymize <jours>` (prénoms remplacés par « Anonyme », y compris dans le journal d'audit). Aucune liste de clientes n'est exposée publiquement.
4. **Remboursement** : procédure distincte (admin) ; le stock n'est **pas** remis automatiquement — contrôle physique, puis « Remettre en stock » ou « Écart constaté ». Le système ne rembourse rien lui-même.

## 12. Sécurité et vie privée

Pages privées : `noindex`, `no-store`, `Referrer-Policy: no-referrer`, CSP `script-src 'self'` (aucun script externe, aucun service tiers, aucun suivi), caméra autorisée **uniquement** sur l'écran caisse.
Jetons de pass : 256 bits (HMAC + sel aléatoire), seul leur SHA-256 est stocké ; un jeton ne donne accès qu'à *son* pass ; la résolution côté équipe exige une session authentifiée et le bon rôle.
Aucune donnée de carte n'est jamais saisie ni stockée (la référence de transaction est facultative). Export CSV : formules Excel neutralisées. Le flux temps réel ne transporte **aucune donnée personnelle** (type d'événement + identifiant).
Limites de débit adaptées à une connexion partagée (toutes les invitées peuvent avoir la même IP).

## 13. Textes (charte éditoriale)

Tous les libellés visibles par les invitées sont dans **un seul fichier** : `public/assets/js/event/textes.js` (vouvoiement, mots de la charte : « Mes coups de cœur », « Ajouter à ma sélection », « Réserver ma sélection », « Votre pass personnel »…).
Les écrans du personnel gardent leur vocabulaire opérationnel. Les durées (45 min) viennent des réglages de l'événement.

## 14. Tests réellement exécutés

```bash
npm test      # 104 tests, tous réussis : boutique existante + règles métier + HTTP de bout en bout + QR + stock lié (10) + maquettes (3)
npm run test:e2e   # navigateur réel (nécessite puppeteer-core, voir tests/e2e/LISEZMOI.txt) : 59 vérifications
```

- **Règles** : dernière paire (concurrence), double clic / idempotence, atomicité multi-articles, prix figés en centimes, pass rechargé, expiration 45 / rappel 35 / prolongation unique / libération / signal « à déballer », verrou de scan, encaissement (succès, échec, double clic, expiration pendant l'encaissement), préparation↔paiement dans les deux ordres, remise conditionnée, remboursement sans remise en stock automatique, clôture, rôles, verrouillage de compte, audit, CSV, anonymisation.
- **HTTP** (vrai serveur, vrai SQLite) : en-têtes privés, 401/403/CSRF, répétition sans toucher au stock réel, requêtes parallèles, **3 clients temps réel simultanés**, fuites de données, QR public réservé à l'admin, clôture et purge.
- **Navigateur réel** (Chrome, 390×844, `tests/e2e/`, hors `npm test`) : **59 vérifications** — parcours complet cliente ↔ préparation ↔ caisse ↔ admin, QR du pass décodé, **scan caméra avec une caméra factice filmant le QR** (y compris sans `BarcodeDetector`, comme sur iPhone, et avec un `BarcodeDetector` défaillant, comme sur certains Android), caméra refusée, disponibilité mise à jour en direct sans recharger (interrogation légère), conflit sur la dernière paire (sélection conservée, nouvelle confirmation), rappel à 35 min, expiration + « Vérifier mes coups de cœur », hors ligne, flux temps réel coupé (repli par interrogation), actions d'administration.
- **Non testé** : iPhone/Android réels, terminal de paiement réel, charge réelle (40 invitées simultanées), SMTP réel, hébergement de production.

## 15. Limites, décisions à confirmer, étapes avant la mise en production

**Décisions à confirmer** : URL finale du QR public · hébergement (aujourd'hui : Node + SQLite, déjà en place) · méthode de synchronisation du stock (retenue : **stock lié**, selon votre demande ; l'allocation explicite reste possible) · comptes du personnel (qui, quels rôles) · durée de conservation des prénoms · configuration fiscale (le site **n'ajoute aucune TVA**) · terminal de paiement (confirmation **manuelle** ; aucune intégration bancaire) · rappel 35 min, prolongation 15 min et option « accompagnement » (propositions, modifiables).
**Écart de charte à trancher** : le cahier cite `#5A0B16` / `#DBC172` ; le site existant (donné dans votre brief) utilise `#6E1423` / `#F1D682`. Le site existant a été respecté — un changement se fait dans `public/assets/css/base.css` (`--bordeaux`, `--or`).
**Limites connues** : un seul processus (pas de grappe) ; réservations abusives par une personne ayant le QR : l'équipe peut annuler (durée 45 min) — pas de plafond par appareil (connexion partagée) ; le rappel à 35 min n'apparaît que dans la page ouverte (aucune notification hors navigateur, comme demandé) ; les photos des pièces marquées `provisoire` sont masquées en mode réel ; étiquette du paquet à écrire à la main (prénom + référence affichés en grand sur l'écran de préparation).
**Étapes exactes avant production** : (1) choisir l'hébergement + HTTPS, déployer §5 · (2) définir `SESSION_SECRET`, `NODE_ENV=production` · (3) corriger stocks, photos, prix, retirer `provisoire` · (4) créer les comptes §6 · (5) **répétition générale sur vrais appareils + vrai terminal** (`RECETTE-EVENEMENT.md`) · (6) générer, imprimer et tester le QR public §8 · (7) planifier la sauvegarde §10 · (8) préparer les feuilles de secours · (9) décider la conservation §11.

## 16. Fichiers

**Créés** — `server/migrations.mjs`, `server/migrations/001-evenement.sql`, `server/event/domain.mjs` (règles métier), `server/event/auth.mjs` (comptes, sessions, rôles), `server/event/api.mjs` (API + temps réel), `server/event/qr.mjs` (QR SVG/PNG) ·
`public/event/{index,selection,pass,admin}.html`, `public/event/staff/{index,preparation,caisse}.html` · `public/assets/js/event/{textes,common,shop,selection,pass,staff-common,staff-login,preparation,caisse,admin}.js` · `public/assets/css/{event,event-staff}.css` ·
`public/assets/vendor/qrcode/` (qrcode-generator, MIT), `public/assets/vendor/jsqr/` (jsQR, Apache-2.0) · `tools/{staff,qr-public,event-purge,event-demo}.mjs` · `tests/{event,event-http,qr}.test.mjs` · `README-EVENEMENT.md`, `RECETTE-EVENEMENT.md`.
**Modifiés** — `server/server.mjs`, `server/db.mjs`, `server/seo.mjs`, `package.json`, `.env.example`, `LISEZMOI.txt`, `README-TECHNIQUE.md`.
**Stock lié (ajouts)** — `server/migrations/002-stock-lie.sql` (colonne `events.stock_mode`), `server/event/domain.mjs` (`sharedAvailability`, `stockLive`, branches `shared` à l'ouverture, au paiement, au remboursement, à la vente de secours), `server/db.mjs` (`heldMap`, `withHolds`, garde de `createOrder`), `server/api.mjs` (`/api/stock-live`), `public/assets/js/event/admin.js` (tableau « lié », choix du mode), `tests/event-stock-lie.test.mjs`, `public/maquettes/` (suivi en direct).

## 16. Parcours du 28/11 (version 19h23) — cahier de la soirée
**Cliente (téléphone, `/event`)** : elle tape le prénom d'une boucle d'oreilles, l'ajoute à sa sélection, continue ses achats ou **valide son panier**. À la validation, **quatre informations seulement** : prénom, nom, e-mail, téléphone (pas de compte ; ces informations serviront à retrouver ses achats quand elle ouvrira un compte sur le site officiel). Plus de choix « maintenant / plus tard / aide » ni de moyen de paiement côté cliente.
**Règles affichées (accueil, validation, pass, e-mails)** : rien n'est réservé sans la validation finale du panier ; une fois validé, les pièces sont **réservées 45 minutes** ; **~10 minutes après**, message « votre paquet est prêt » ; il reste **35 minutes** pour le retirer et le régler ; passé 45 minutes, les pièces peuvent être remises en vente et achetées par quelqu'un d'autre, **le panier reste affiché** (bouton « Reprendre mon panier » sur le pass). Délais réglables par événement : `hold_minutes` (45) et `ready_minutes` (10, nouveau, migration 003).
**E-mails** (`server/event/notify.mjs`) : à la validation (règles + lien du pass), à 10 minutes (« paquet prêt », une seule fois, tick toutes les 15 s), à la facture. Circuit identique à la boutique : SMTP si configuré, sinon rangés dans `outbox/` et l'admin.
**Personnel** : la commande porte le **nom complet**, un **numéro de commande (R-012) avec son QR** (étiquette du paquet, aussi à la préparation), toutes les coordonnées et le détail, un **aperçu de facture** avec l'en-tête MAGALAÏ. **Scanner le QR d'une commande** (téléphone du personnel connecté) l'ouvre et la **pousse en direct** sur les écrans de caisse (SSE, sans donnée personnelle dans le signal) ; le lien `…/event/staff/caisse?o=R-012` survit à la connexion. **La caissière ne peut pas passer à autre chose** tant que : (1) le moyen de paiement — espèces, TWINT ou carte, **jamais présélectionné** — n'est pas choisi, (2) le paiement n'est pas **approuvé**, (3) la **facture n'est pas envoyée** (ou l'encaissement annulé). « Envoyer la facture » : facture au client + **confirmation de commande à info@magalai.ch et magalimurithk@gmail.com** (`EVENT_NOTIFY_EMAILS`). En-tête de facture : `INVOICE_NAME`, `INVOICE_ADDRESS`, `INVOICE_IDE`, `INVOICE_TVA` (adresse précise, n° IDE et TVA **à compléter** : non inventés).
**Limites** : l'envoi réel des e-mails exige la boîte `info@magalai.ch` (SMTP) ; le « push » vers le personnel est temps réel dans l'application (pas de notification système/SMS) ; message « prêt » = automatique à l'échéance de 10 min, même si la préparation n'a pas encore marqué le paquet.
Tests : `tests/event-parcours.test.mjs` ; vérifié à la main dans Chrome (réservation → pass → scan → paiement TWINT → facture → 3 e-mails).
