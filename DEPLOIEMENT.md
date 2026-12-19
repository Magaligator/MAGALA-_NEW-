# MAGALAÏ — mise en ligne (Infomaniak + Vercel)

## Ce qu'il faut savoir avant de commencer

Le site, la vente privée, la caisse et l'administration sont **un seul programme Node** avec sa base **SQLite** (`data/magalai.db`).
Il doit tourner **sur un serveur qui garde ses fichiers** et qui reste allumé (le temps réel et l'expiration des réservations sont en mémoire).

| Hébergeur | Peut faire tourner MAGALAÏ ? | Pourquoi |
|---|---|---|
| **Infomaniak — « Hébergement Node.js »** (offre distincte de l'hébergement web mutualisé), ou **Serveur Cloud / Jelastic**, ou VPS | **Oui** | Node, fichiers persistants, e-mail info@magalai.ch au même endroit |
| **Vercel seul** | **Non** | Vercel n'a pas de disque persistant : une base SQLite y serait effacée ou dupliquée à chaque instance (documentation Vercel : « SQLite is not supported »). Les commandes et le stock disparaîtraient. |
| **Vercel en relais devant Infomaniak** | Oui, **facultatif** | Vercel ne fait que transmettre les requêtes à Infomaniak (`deploiement/vercel/vercel.json`) |

**Décision du 06/12** : Infomaniak fait tourner l'application ; Vercel peut servir de relais **pour la vitrine seulement**. Les pages de la vente privée (`/event`, équipe, Live) doivent pointer **directement** sur Infomaniak — par exemple un sous-domaine `vente.magalai.ch`, ou `www.magalai.ch` si tout est chez Infomaniak (à choisir au branchement du DNS) — pour éviter les coupures du temps réel, de la caméra et des cookies à travers un relais.
Le temps réel de l'équipe retombe de toute façon sur l'interrogation toutes les 4 s si le flux est coupé (testé).

## Étapes — Infomaniak

1. **Commander l'hébergement Node.js** (Infomaniak → Hébergement Web → Node.js). Choisir **Node 22.13 ou plus récent** (obligatoire : SQLite intégré à Node). Vérifier la version dans les paramètres du site.
2. **Envoyer le dossier du site** (tout, SAUF `data/*.db*`, `data/sauvegardes/`, `outbox/`, `.env`, `node_modules`). Les fichiers `data/*.json` (catalogue de départ) restent nécessaires.
3. **Créer le fichier `.env`** sur le serveur à partir de `.env.production.example`. Obligatoire : `ADMIN_PASSWORD` et `SESSION_SECRET` (le serveur **refuse de démarrer** avec les valeurs de démonstration). Paiement de la boutique en ligne : `PAYMENT_MODE=twint-manuel` (le serveur refuse aussi de démarrer en production avec `PAYMENT_MODE=demo`, qui enregistrerait des commandes « payées » sans paiement). Chaque commande reste « en attente de paiement », pièces retenues, jusqu'à ce que tu la valides dans `/admin` → Commandes → « Paiements TWINT à valider ».
   `SESSION_SECRET` ne doit **plus changer** ensuite (il signe les accès du personnel et les pass des invitées).
4. **Commande de démarrage** : `node server/server.mjs` (ou `npm start`). Le port est celui indiqué par Infomaniak (variable `PORT`).
5. **HTTPS** : activer le certificat (Let's Encrypt, inclus). Il est indispensable : la caméra de la caisse ne fonctionne qu'en HTTPS.
6. **Domaine** : faire pointer `www.magalai.ch` vers le site (DNS Infomaniak).
7. **Vérifier** : `https://www.magalai.ch/healthz` doit répondre `{"ok":true,…}`.
8. **Créer les comptes du personnel** (sur le serveur, dans le dossier du site) :
   ```
   node tools/staff.mjs create magali "Magali" administration
   node tools/staff.mjs create caisse1 "Caisse 1" caisse
   node tools/staff.mjs create prepa1 "Préparation 1" preparation
   ```
   Le mot de passe s'affiche **une seule fois** : le noter. (Aussi possible depuis `/event/admin` → Comptes.)
9. **E-mails** : `MAIL_MODE=smtp` + `SMTP_*` (boîte info@magalai.ch, `mail.infomaniak.com`, port 465, `SMTP_SECURE=true`) et `EVENT_PUBLIC_URL` = adresse HTTPS de la vente privée (sinon les liens des e-mails pointent vers `localhost`). Envoyer un test depuis `/admin` → « Alertes & e-mails ».
   **Flux temps réel** : vérifier que `/event/api/staff/stream` n'est pas mis en tampon par le proxy (les changements doivent apparaître en moins d'une seconde sur un 2ᵉ appareil de l'équipe).
10. **Sauvegarde** : le serveur range tout seul une copie de la base dans `data/sauvegardes/` au démarrage puis toutes les 6 h (3 jours complets, puis une par jour pendant 60 jours ; `BACKUP_AUTO=0` pour couper, `BACKUP_DIR` pour changer de dossier). Copie immédiate : `node tools/sauvegarde.mjs`. Ces copies sont sur le même serveur : télécharger de temps en temps le dossier `data/sauvegardes/` ailleurs (ordinateur, Drive). Une copie `…-avant-purge-commandes` est faite avant tout nettoyage des commandes de test, et l'outil refuse d'effacer s'il existe des commandes payées. Ancienne méthode, toujours valable : copier `data/magalai.db` (et `data/magalai.db-wal` s'il existe) hors du serveur. Avant le 11 décembre : une sauvegarde le matin, une juste avant l'ouverture.

## Étapes — Vercel (seulement si relais)

1. Nouveau projet Vercel avec **uniquement** le dossier `deploiement/vercel/` (le fichier `vercel.json`).
2. Remplacer `REMPLACER-PAR-L-ADRESSE-INFOMANIAK` par l'adresse HTTPS du site Infomaniak.
3. Dans Infomaniak, ajouter `TRUST_PROXY=1` (déjà dans l'exemple) : sinon toutes les visiteuses ont la même adresse et les limites anti-abus bloquent tout le monde ensemble.
4. Le domaine `magalai.ch` pointe alors sur Vercel, qui relaie.

## Les 5 interfaces (cahier des charges v1.0 — détail dans `README-EVENEMENT.md`)

| Interface | Adresse | Qui |
|---|---|---|
| A. Boutique | `/` | Tout le monde ; commande en ligne en TWINT manuel. Le bouton **Vente privée** mène à la porte d'entrée |
| B. Administration | `/admin` (boutique) · `/event/admin` (vente privée, QR, comptes, exports) | Vous |
| C. Équipe | `/event/staff` → préparation et caisse | Un compte par personne |
| D. Vente privée | `/event/<slug>` (QR imprimé) → porte d'entrée : prénom, nom, e-mail **obligatoires** | Invitées |
| E. MAGALAÏ Live | `/event/live` | Vous (rôle administration) |

## Avant le 11 décembre (à faire par vous — je ne peux pas l'inventer)

- [ ] **Photos** : les 57 pièces du catalogue de départ (49 en vente) sont marquées « provisoire » → photo masquée en mode réel (« Photo à venir »). Cocher la planche `docs/verification-photos.html` ; le marqueur sera retiré sur les pièces confirmées. Nayla n'a aucune photo.
- [ ] **Stock compté** (49 pièces en vente, 187 unités au catalogue de départ) et prix des 5 pièces masquées si elles doivent être vendues (Iyao, anciennement Mystère, Cléopatre et Nefertiti, Kimia, Malaïka, Rose) — dans `/admin` → Pièces.
- [ ] **Adresse, n° IDE et TVA** de la facture (`INVOICE_*` dans `.env`).
- [ ] **Adresse HTTPS définitive du QR** (`EVENT_PUBLIC_URL`, puis imprimer le QR depuis `/event/admin`).
- [ ] **Répétition générale sur le vrai serveur** jeudi 10 avec 2 téléphones, la caisse, Live et le vrai terminal (checklist `RECETTE-EVENEMENT.md`) : jamais testé sur de vrais iPhone / Android ni avec un vrai terminal de paiement. Déroulé de la soirée : `docs/runbook-evenement.md`.
- [ ] Ouvrir l'événement réel **après** la répétition : `/event/admin` → Événement.
