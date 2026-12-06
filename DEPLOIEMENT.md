# MAGALAÏ — mise en ligne (Infomaniak + Vercel)

## Ce qu'il faut savoir avant de commencer

Le site, la vente privée, la caisse et l'administration sont **un seul programme Node** avec sa base **SQLite** (`data/magalai.db`).
Il doit tourner **sur un serveur qui garde ses fichiers** et qui reste allumé (le temps réel et l'expiration des réservations sont en mémoire).

| Hébergeur | Peut faire tourner MAGALAÏ ? | Pourquoi |
|---|---|---|
| **Infomaniak — « Hébergement Node.js »** (offre distincte de l'hébergement web mutualisé), ou **Serveur Cloud / Jelastic**, ou VPS | **Oui** | Node, fichiers persistants, e-mail info@magalai.ch au même endroit |
| **Vercel seul** | **Non** | Vercel n'a pas de disque persistant : une base SQLite y serait effacée ou dupliquée à chaque instance (documentation Vercel : « SQLite is not supported »). Les commandes et le stock disparaîtraient. |
| **Vercel en relais devant Infomaniak** | Oui, **facultatif** | Vercel ne fait que transmettre les requêtes à Infomaniak (`deploiement/vercel/vercel.json`) |

**Recommandation** : Infomaniak héberge tout, et le nom de domaine `magalai.ch` pointe directement dessus. N'ajouter Vercel en relais que si vous y tenez : c'est un détour de plus un soir de vente.
Le temps réel de la caisse retombe de toute façon sur l'interrogation toutes les 4 s si le relais coupe le flux (testé).

## Étapes — Infomaniak

1. **Commander l'hébergement Node.js** (Infomaniak → Hébergement Web → Node.js). Choisir **Node 22.13 ou plus récent** (obligatoire : SQLite intégré à Node). Vérifier la version dans les paramètres du site.
2. **Envoyer le dossier du site** (tout, SAUF `data/*.db*`, `outbox/`, `.env`, `node_modules`). Les fichiers `data/*.json` (catalogue de départ) restent nécessaires.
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
9. **E-mails** : `MAIL_MODE=smtp` + `SMTP_*` (boîte info@magalai.ch). Envoyer un test depuis `/admin` → « Alertes & e-mails ».
10. **Sauvegarde** : copier chaque soir `data/magalai.db` (et `data/magalai.db-wal` s'il existe) hors du serveur. Avant le 11 décembre : une sauvegarde le matin, une juste avant l'ouverture.

## Étapes — Vercel (seulement si relais)

1. Nouveau projet Vercel avec **uniquement** le dossier `deploiement/vercel/` (le fichier `vercel.json`).
2. Remplacer `REMPLACER-PAR-L-ADRESSE-INFOMANIAK` par l'adresse HTTPS du site Infomaniak.
3. Dans Infomaniak, ajouter `TRUST_PROXY=1` (déjà dans l'exemple) : sinon toutes les visiteuses ont la même adresse et les limites anti-abus bloquent tout le monde ensemble.
4. Le domaine `magalai.ch` pointe alors sur Vercel, qui relaie.

## Les 4 interfaces

| Interface | Adresse | Qui |
|---|---|---|
| Site principal | `/` | Tout le monde. Le bouton **Vente privée** est toujours visible → `/event` |
| Vente privée (invitées) | `/event` (QR imprimé) | Invitées : choisissent leurs pièces par prénom, obtiennent un pass |
| Personnel (commandes) | `/event/staff` → `/event/staff/preparation` et `/event/staff/caisse` | Préparation et caisse (un compte par personne) |
| Vue d'ensemble | `/event/admin` → onglet **Vue d'ensemble** | Vous : commandes de la vente privée + **commandes du site** + stock, alertes, CA. Corrections de stock et statuts des commandes du site : `/admin` |

## Avant le 11 décembre (à faire par vous — je ne peux pas l'inventer)

- [ ] **Stock, prix et photos définitifs** : dans le catalogue de départ, 55 pièces sur 57 sont encore marquées « provisoire », 9 n'ont pas de prix et 13 sont inactives. Les corriger dans `/admin` (onglet Pièces). Tant qu'une pièce est provisoire, sa photo est masquée en mode réel (« Photo à venir »).
- [ ] **Adresse, n° IDE et TVA** de la facture (`INVOICE_*` dans `.env`).
- [ ] **Adresse HTTPS définitive du QR** (`EVENT_PUBLIC_URL`, puis imprimer le QR depuis `/event/admin`).
- [ ] **Répétition générale sur le vrai serveur** avec 2 téléphones + la caisse (checklist `RECETTE-EVENEMENT.md`) : jamais testé sur de vrais iPhone / Android ni avec un vrai terminal de paiement.
- [ ] Ouvrir l'événement réel **après** la répétition : `/event/admin` → Événement.
