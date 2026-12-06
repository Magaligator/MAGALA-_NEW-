# MAGALAÏ — Plateforme de la vente privée (cahier des charges v1.0 du 06/12/2026)

Vendredi 11 décembre 2026, 20 h · Salle Faguillon, Cologny · fuseau Europe/Zurich · CHF · environ 40 invitées.
**Aucun paiement en ligne pendant la soirée** : tout se règle sur place (carte, TWINT ou espèces) et la caisse confirme à la main. Le site réserve, prépare, encaisse *après confirmation manuelle* et remet : il ne prélève jamais rien.

> **État honnête** (détail §18) : tout ce qui est décrit ici est implémenté et vérifié par **168 tests automatiques** et par des contrôles dans un vrai Chrome au format téléphone (390 px).
> **Rien n'a encore été testé** sur un vrai iPhone ou Android, avec le vrai terminal de paiement, avec la vraie boîte `info@magalai.ch` (SMTP), sur l'hébergement Infomaniak, ni avec 40 invitées en même temps sur le Wi-Fi de la salle. → `RECETTE-EVENEMENT.md` (répétition de jeudi) et `docs/runbook-evenement.md` (la soirée).

---

## 1. Les cinq interfaces

| | Interface | Adresse | Qui | Accès |
|---|---|---|---|---|
| **A** | Boutique | `/`, `/boutique`, `/produit/…`, `/commande`, `/merci` | public | libre ; commande en ligne en **TWINT manuel** (§11bis) |
| **B** | Administration | `/admin` (boutique) · `/event/admin` (vente privée) | Magali | `/admin` : mot de passe de la boutique · `/event/admin` : **compte nominatif**, rôle `administration` |
| **C** | Équipe | `/event/staff` (alias `/staff`), `/event/staff/preparation`, `/event/staff/caisse` | équipe | compte nominatif, rôle `preparation` et/ou `caisse` |
| **D** | Vente privée | `/event/<slug>` (le QR) ou `/event` → porte d'entrée ; `/event/boutique` ; `/event/selection` ; `/event/pass#jeton` | invitées | **identification obligatoire** (prénom, nom, e-mail) avant tout catalogue |
| **E** | MAGALAÏ Live | `/event/live` (alias `/live`) | Magali | rôle `administration` uniquement |

Les liens privés (équipe, administration, Live) n'apparaissent nulle part sur le site public. Le bouton « Vente privée » du site mène à la porte d'entrée, qui exige l'identification.

## 2. Parcours de l'invitée (D)

1. **Porte d'entrée** (`/event/<slug>`) : « Bienvenue à notre vente privée » — prénom, nom, e-mail, avec la notice de confidentialité. Le serveur ouvre une **session** (cookie `mgguest` : HttpOnly, SameSite=Lax, chemin `/event`, `Secure` en production, 18 h ; seul son SHA-256 est en base). Sans session : pages redirigées vers la porte, catalogue / disponibilités / sélection refusés (401). L'identité est **déclarative** (e-mail non vérifié) ; deux invitées homonymes ont deux sessions distinctes.
2. **Boutique** (`/event/boutique`) : recherche par le prénom de la création (insensible à la casse et aux accents), « Ajouter à ma sélection ». La sélection est **tenue par le serveur** (survit au rechargement, visible dans Live) et **ne bloque aucun stock**.
3. **Sélection** (`/event/selection`) : téléphone, case « Ce numéro est aussi mon numéro WhatsApp » (sinon numéro WhatsApp), « Comment souhaitez-vous être prévenue… » (e-mail ou WhatsApp). « Valider ma sélection » = **réservation tout-ou-rien** dans une transaction, idempotente (double toucher = une seule commande). Une pièce manquante → refus complet, sélection conservée, « Ajuster ma sélection ».
4. **Pass** (`/event/pass#jeton`) : numéro `R-012`, QR individuel, état en direct (en préparation → prête + heure limite → payée → remise).

## 3. Règles de délai (§5 du cahier) — réglables dans `/event/admin` → Événement

| Étape | Règle | Réglage (défaut) |
|---|---|---|
| Validation | commande « en préparation », visible tout de suite par l'équipe ; **aucune échéance** tant qu'elle n'est pas prête | — |
| Préparation longue | alerte « attention », puis « intervention » | `prep_alert_minutes` (10), `prep_max_minutes` (20) |
| **Clic réel « Commande prête »** (zone de retrait obligatoire) | échéance = heure du clic + délai de retrait ; e-mail automatique « prête » ; bouton WhatsApp pour l'équipe | `pickup_minutes` (**30**) |
| Prolongation | **une fois**, seulement après « prête », **motif obligatoire**, journalisée, e-mail « prolongée » | `extension_minutes` (15), `max_extensions` (1) |
| Paiement | une commande payée **n'expire jamais** ; un encaissement en cours n'est **jamais** libéré automatiquement | alerte d'encaissement long (10) |
| Échéance dépassée | réservation expirée, stock libéré **une seule fois**, e-mail « échéance », paquet « à déballer / remettre en stock » ; l'invitée peut refaire une sélection (rien n'est recréé sans elle) | — |
| Panier sans activité | « inactif » dans Live (jamais « abandonné », jamais de relance) | `cart_inactive_minutes` (15) |
| Échéance proche | alerte dans Live | `expiry_warn_minutes` (5) |

Le temps restant affiché est informatif : l'échéance est celle du serveur, contrôlée toutes les 15 s et à chaque action, même navigateur fermé.

## 4. Équipe (C)

- **Préparation** : file en temps réel (son activable, badge « nouvelles ») ; « Prendre en charge » atomique (une seule personne) ; temps écoulé avec alertes à 10 et 20 min ; « Rendre la commande » (la personne qui l'a prise, ou l'administration — journalisé) ; zone de retrait → « Commande prête » ; « Prévenir sur WhatsApp » ; note de l'équipe affichée. **Ne voit ni e-mail ni téléphone** (masqués par le serveur, pas seulement à l'écran).
- **Caisse** : « Scanner un pass » (caméra, HTTPS) ou recherche de secours (prénom, nom, référence, homonymes distingués) ; moyen de paiement **jamais présélectionné** ; « Confirmer le paiement » après vérification réelle ; facture ; « Confirmer la remise » seulement si payée **et** prête ; compte à rebours ; prolongation avec motif ; « Renvoyer le dernier e-mail » ; WhatsApp ; note.

## 5. MAGALAÏ Live (E)

Cockpit mobile de la fondatrice, utilisable d'une main, installable sur l'écran d'accueil de l'iPhone. Onglets **Ma soirée · Invitées · Paniers · Commandes · Alertes · Stats**, un seul instantané calculé par le serveur (`server/event/live.mjs`), rafraîchi en direct.

- **CA encaissé** = paiements confirmés uniquement (remboursements déduits et affichés à part) ; la valeur des paniers ouverts est affichée **séparément** et n'est jamais comptée dans le CA.
- **Conversion** = invitées ayant payé ÷ invitées identifiées, dénominateur écrit en clair. **Panier moyen** = CA ÷ commandes payées.
- Invitées nominatives (e-mails masqués, `p••••@example.com`), statut déduit ; paniers ouverts avec disponibilités ; commandes avec échéance, messages, note.
- Alertes : préparation > 10 / 20 min, échéance < 5 min, WhatsApp « prête » pas encore envoyé, échec d'envoi, encaissement long, paquet à déballer, pièce épuisée encore dans des paniers, file longue.
- Stats : CA par collection, modèles sélectionnés / réservés / vendus, délais moyens, moyens de paiement ; export CSV des invitées (e-mail complet).
- Actions (journalisées) : prolonger (motif), note pour l'équipe, renvoyer l'e-mail. **Aucune** modification de panier, **aucune** relance automatique.

## 6. Messages aux invitées

- **E-mails automatiques** depuis `info@magalai.ch` : `created` (« en préparation »), `ready` (« prête », heure limite), `extended`, `expired`. Une file `notifications` (dédupliquée, tentatives limitées) les transmet à la file d'envoi `emails`. Facture à la caisse ; confirmation de commande aux adresses de `EVENT_NOTIFY_EMAILS`.
- **Sans SMTP** (`MAIL_MODE=outbox`) : les e-mails sont rangés dans `outbox/` et les écrans affichent « E-mail simulé (non reçu) ». **Rien n'est envoyé** tant que la boîte n'est pas configurée.
- **WhatsApp assisté** (si l'invitée l'a choisi) : « Prévenir sur WhatsApp » génère, **au moment du clic**, un lien `wa.me` avec le message prêt, qui s'ouvre sur le téléphone de l'équipe ; l'équipe marque « Message envoyé » ou « Envoi impossible ». Journalisé **sans** le numéro. Pas d'API WhatsApp officielle (phase 2, validation Meta).
- **Liens des e-mails** : `EVENT_PUBLIC_URL` ou `PUBLIC_URL` — **à définir en production**, sinon les liens pointent vers `localhost`.

## 7. Architecture

- **Un seul processus Node** (≥ 22.13, aucune dépendance npm : `node:http`, `node:sqlite`) et **une seule base SQLite** (WAL, transactions `BEGIN IMMEDIATE`) pour les cinq interfaces. **Une seule implémentation des règles** : `server/event/domain.mjs`.
- Fichiers : `server/event/{domain,guest,api,auth,notify,live,qr}.mjs` · migrations `server/migrations/001…004` (additives, appliquées au démarrage) · pages `public/event/*.html`, `public/event/staff/*.html` · scripts `public/assets/js/event/*.js` · styles `event.css`, `event-staff.css`, `event-live.css`.
- **Temps réel** : flux SSE `/event/api/staff/stream` (type + identifiant, **jamais de donnée personnelle**) → chaque écran recharge son instantané, filtré selon le rôle ; repli automatique par interrogation (4 s). Invitées : disponibilités toutes les 15 s, pass toutes les 5 s.
- **Droits, contrôlés côté serveur à chaque appel** :

| | Invitée (session) | Préparation | Caisse | Administration |
|---|---|---|---|---|
| Catalogue, sa sélection, son pass | ✔ (les siens seulement) | — | — | — |
| File, prise en charge, « prête », rendre | — | ✔ (sans e-mail ni téléphone) | voir la file | ✔ |
| Encaisser, remettre, prolonger, renvoyer, note | — | — | ✔ | ✔ |
| WhatsApp assisté | — | ✔ | ✔ | ✔ |
| `/event/admin`, Live, exports, comptes | — | 403 | 403 | ✔ |

- **API** (préfixe `/event/api/`) : `guest/*`, `catalogue`, `availability`, `reservations`, `pass` (invitée) · `staff/*` (équipe, selon le rôle) · `admin/*` et `live/*` (administration). Toute écriture exige l'en-tête interne `X-MG-Guest: 1` ou `X-MG-Staff: 1` (anti-CSRF). Limites de débit adaptées à une connexion partagée.

## 8. Installation et lancement (poste de développement)

```bash
node --version            # ≥ 22.13
cp .env.example .env      # puis éditer (§9)
npm start                 # http://localhost:8800
npm run event:demo        # répétition locale : 3 comptes de test (mots de passe affichés une fois) + événement de répétition ouvert
```

La caméra n'est autorisée qu'en **HTTPS** (ou `localhost`) : pour scanner depuis un téléphone, il faut le vrai déploiement ou un tunnel HTTPS. Sans HTTPS, la caisse le dit clairement et la recherche de secours reste disponible.

## 9. Variables d'environnement (`.env` du serveur — jamais dans Git)

| Variable | Rôle |
|---|---|
| `NODE_ENV=production` | cookies `Secure`, HSTS ; le serveur **refuse de démarrer** avec `ADMIN_PASSWORD` ou `SESSION_SECRET` de démonstration, ou avec `PAYMENT_MODE=demo` |
| `SESSION_SECRET` | phrase longue et secrète : signe les sessions et dérive les jetons des pass. **Ne pas la changer pendant la soirée** |
| `ADMIN_PASSWORD` | mot de passe de `/admin` (boutique) |
| `PUBLIC_URL`, `EVENT_PUBLIC_URL` | adresse du site ; liens des e-mails de la soirée |
| `DB_FILE` | base SQLite — **à sauvegarder** (§14) |
| `PAYMENT_MODE=twint-manuel`, `TWINT_NUMBER` | boutique en ligne (§11bis) |
| `MAIL_MODE`, `MAIL_FROM`, `SMTP_HOST/PORT/SECURE/USER/PASS`, `OWNER_EMAIL` | e-mails (SMTP Infomaniak, port 465 SSL) |
| `EVENT_NOTIFY_EMAILS`, `INVOICE_NAME/ADDRESS/IDE/TVA` | confirmation interne et en-tête de facture (adresse, IDE, TVA **à compléter**, jamais inventés) |
| `EVENT_ENABLED` (1), `EVENT_PROVISIONAL_IMAGES` (auto), `EVENT_EXPIRY_INTERVAL_SECONDS` (15) | module, photos provisoires (§13), tâche d'expiration |
| `TRUST_PROXY=1` | seulement si un relais (Vercel) est devant la vitrine |
| `HUB_ENABLED` | page `/maquettes` (suivi du stock) : laisser fermée en production |

## 10. Déploiement

Voir **`DEPLOIEMENT.md`** (Infomaniak). Exigences : un seul processus Node en service continu, disque persistant pour `data/`, HTTPS, **flux SSE non mis en tampon** (nginx : `proxy_buffering off; proxy_read_timeout 1h;` sur `/event/api/staff/stream` ; sinon repli à 4 s). Les pages `/event` doivent pointer **directement** sur le serveur Infomaniak (pas à travers Vercel). Vérifier ensuite : `/healthz` → 200 ; `curl -I https://…/event` → `X-Robots-Tag: noindex`, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`. **Aucune mise en ligne sans l'accord de Magali.**

## 11. Comptes du personnel

Rôles `preparation`, `caisse`, `administration` (tous les droits ; cumul possible). Un compte **par personne** : le journal d'audit enregistre qui fait quoi.

```bash
npm run staff -- create magali "Magali" administration     # mot de passe aléatoire affiché une seule fois
npm run staff -- create ines "Inès" caisse
npm run staff -- create jean "Jean" preparation
npm run staff -- list · password <nom> · disable <nom> · enable <nom>
```

Mots de passe hachés (scrypt), sessions de 12 h révocables, verrou de 5 min après 5 échecs. Les comptes se gèrent aussi dans `/event/admin` → Comptes.

## 11bis. Boutique en ligne : TWINT manuel

Hors mode démonstration, le serveur n'accepte que **TWINT** (« démo », carte simulée et facture → refus 422, stock intact). La commande reste **« en attente de paiement »**, pièces retenues, jusqu'à validation dans `/admin` → Commandes → **« Paiements TWINT à valider »** (« Paiement reçu » ou « Annuler (remet en stock) »). La page de remerciement affiche le numéro TWINT et le numéro de commande à indiquer. La version sans serveur (GitHub Pages) n'enregistre **aucune** commande : elle renvoie vers info@magalai.ch.

## 12. Stock : une seule vérité

- **Stock lié** (par défaut pour un événement réel) : `produits.stock` est le stock physique, partagé par la boutique et la soirée. Disponible = stock − pièces retenues par les réservations actives de la soirée. Une commande en ligne baisse le stock dès sa création, même en attente de paiement TWINT ; l'annuler le rend.
- Un panier ne réserve rien ; **la validation réserve** ; **le paiement consomme** (le stock baisse une seule fois, trace « vente privée ») ; expiration ou annulation **libère** (tâche « remettre en stock » si le paquet était prêt).
- Une commande en ligne et une réservation de la soirée **ne peuvent pas** prendre la même dernière paire : même transaction, un seul gagnant (testé avec des requêtes simultanées).
- **Répétition** : travaille sur une copie ; le stock réel n'est jamais touché. « Effacer la répétition » supprime réservations, paiements, sessions, paniers et messages de test.
- **Allocation explicite** (option, brouillon d'un événement réel) : les unités allouées quittent la boutique et le non-vendu revient à la clôture.
- Correction de stock pendant la soirée : dans `/admin` de la boutique (valable aussitôt pour la soirée).

## 13. Photos « provisoires »

Toutes les pièces sont aujourd'hui marquées `provisoire` : en mode réel, leur photo est **masquée** (« Photo à venir ») pour ne jamais montrer une image qui ne correspond pas à la pièce. Planche à cocher : `docs/verification-photos.html` (régénérée par `npm run photos:planche`). Le marqueur n'est retiré que sur les pièces confirmées par Magali.

## 14. QR code public

Le QR mène à la porte d'entrée de l'événement : **`https://<adresse définitive>/event/<slug>`**. L'adresse définitive n'est pas encore connue : **rien n'est inventé**. `/event/admin` → Outils affiche l'adresse attendue, avertit si l'adresse saisie ne mène pas à la porte d'entrée, et produit l'aperçu, le SVG et le PNG (≥ 2400 px, correction Q, décodés par un lecteur indépendant). Ou : `npm run event:qr -- https://…/event/<slug> ./qr`.
**Avant impression** : scanner l'épreuve avec un iPhone et un Android ; noir sur blanc, ≥ 3 cm, marge blanche conservée.
Le QR **individuel** du pass encode `https://…/event/pass#<jeton>` (256 bits, dans le fragment : jamais envoyé au serveur par une simple navigation ; aucune donnée personnelle dans le QR).

## 15. Procédure de secours

- **Sauvegarde** : `sqlite3 data/magalai.db ".backup 'sauvegarde-$(date +%H%M).db'"` toutes les 30 min pendant la soirée, plus une copie hors du serveur en fin de soirée.
- **Connexion coupée** : bandeau explicite ; **aucune réservation ni aucun paiement n'est confirmé sans réponse du serveur** ; la caisse n'enregistre rien hors ligne. Basculer sur le partage de connexion mobile ; si la coupure dure : papier.
- **Mode papier** : feuilles numérotées (prénom, créations, montant, moyen, heure, initiales) ; **une seule personne** tient le stock ; au retour du numérique, `/event/admin` → Outils → « Vente de secours (papier) », avec le n° de feuille.
- **Encaissement incertain** : rouvrir la commande à la caisse ; un nouvel essai réutilise la même clé d'idempotence et **ne peut pas** créer un second paiement.
- **Serveur redémarré** : sessions de l'équipe et des invitées conservées (en base) ; les écrans se reconnectent seuls.

## 16. Clôture et données personnelles

1. Traiter les commandes actives (ou « forcer » : elles sont annulées). La clôture est **refusée** s'il reste un encaissement en cours ou un remboursement non contrôlé.
2. `/event/admin` → Événement → « Clôturer ». Exporter les CSV utiles (réservations, paiements, stock, journal, invitées) en lieu sûr.
3. **Données collectées** : prénom, nom, e-mail déclaré, téléphone (et WhatsApp si différent), sélections, commandes. Elles servent uniquement à la soirée (notice affichée à la porte d'entrée).
4. **Après la soirée** : `npm run event:purge -- --tokens` (les pass deviennent illisibles), puis, selon la durée de conservation décidée, `npm run event:purge -- --anonymize <jours>` : prénom → « Anonyme » ; nom, e-mail, téléphone, WhatsApp, notes, sessions et e-mails de la soirée **effacés** ; montants et pièces conservés. Les e-mails rangés dans `outbox/` (mode sans SMTP uniquement) sont à supprimer à la main.
5. **Remboursement** : procédure distincte ; le stock n'est **pas** remis automatiquement (contrôle physique, puis « Remettre en stock » ou « Écart constaté »).

## 17. Sécurité

Pages privées : `noindex`, `no-store`, `Referrer-Policy: no-referrer`, CSP `script-src 'self'` (aucun script externe, aucun suivi), caméra autorisée uniquement sur l'écran caisse. Jetons de pass : 256 bits, seul leur SHA-256 est stocké. Aucune donnée de carte n'est jamais saisie. Exports CSV : formules neutralisées. Aucun secret dans Git, le HTML, le JS ou les journaux.

## 18. Tests réellement exécutés

```bash
npm test     # 168 tests, tous réussis (6/12/2026)
```

- **Vente privée** : `event.test.mjs` (32, règles métier), `event-http.test.mjs` (21, vrai serveur : accès, rôles, concurrence, idempotence, temps réel sans donnée personnelle, parcours complet, prête → 30 min, Live, dernière paire site ↔ soirée simultanée, effacement d'une répétition), `event-parcours.test.mjs` (10, chronologie des messages, WhatsApp), `event-stock-lie.test.mjs` (10, invariant de stock sur 300 opérations), `event-retour-site.test.mjs` (3), `qr.test.mjs` (3).
- **Boutique et mise en ligne** : `deploiement.test.mjs` (6, dont TWINT manuel et refus de démarrer en production avec `PAYMENT_MODE=demo`), `server.test.mjs`, `db.test.mjs`, etc.
- **Navigateur réel** (Chrome sans fenêtre piloté par le protocole DevTools, 390 × 844, 6/12/2026) : **62 vérifications, toutes réussies**, sur 7 scénarios — invitée (porte d'entrée, sélection serveur, pass sans échéance), équipe (préparation sans coordonnées, rendre, prête, WhatsApp assisté ; caisse, prolongation avec motif, renvoi), Live (chiffres = serveur, e-mails masqués, statuts, note transmise à la préparation), administration (QR par événement, export), TWINT en ligne + `/admin`, version sans serveur, planche photos. Relancer : `npm run test:navigateur` (`tests/navigateur/`, aucune dépendance : Chrome du poste, base et captures dans un dossier temporaire). Les anciens scripts `tests/e2e/` (puppeteer) suivent l’ancien parcours.
- **Non testé** : iPhone / Android réels, terminal réel, SMTP réel, Infomaniak, charge réelle (40 invitées), réseau de la salle.

## 19. Limites et décisions à confirmer

- **À fournir / décider** : adresse définitive (domaine ou sous-domaine) et DNS · boîte `info@magalai.ch` en SMTP · photos confirmées (planche) · stock compté et prix manquants · comptes de l'équipe · durée de conservation des données · en-tête de facture (adresse, IDE, TVA).
- **Écart de charte** : le cahier cite `#5A0B16` / `#F5EFE6` / `#DBC172` ; le site utilise `#6E1423` / `#F1D682`. Le site existant est conservé (changement possible dans `public/assets/css/base.css`).
- **Limites connues** : un seul processus (pas de grappe) ; e-mail déclaratif (non vérifié) ; pas de plafond par appareil (connexion partagée) ; étiquette du paquet écrite à la main (prénom et référence affichés en grand) ; `/admin` de la boutique garde un mot de passe partagé (administration nominative unifiée : phase 2).
- **Phase 2** : vrai paiement en ligne (Payrexx ou Stripe avec TWINT, webhook signé), administration unifiée + double authentification, variantes, emplacements de stock, WhatsApp officiel, plusieurs événements simultanés, statistiques avancées.

> Historique : le parcours du 28/11 (prénom seul, réservation de 45 min, « prête » automatique à 10 min, sélection dans le navigateur) est **remplacé** par le cahier v1.0 décrit ici.
