# MAGALAÏ — Recette de la répétition générale (jeudi 10 décembre 2026)

À dérouler **sur l'hébergement réel et sur de vrais appareils**, avec une répétition (`/event/admin` → Événement → « Créer une répétition générale » → ouvrir). Le stock réel n'est pas touché.
Cocher chaque ligne, noter l'appareil et le navigateur, et **ne jamais valider un point sans l'avoir vu**. Procédure de la soirée : `docs/runbook-evenement.md`.

**Matériel** : 1 iPhone (Safari), 1 Android (Chrome), 1 téléphone ou tablette pour la caisse, 1 appareil pour la préparation, le téléphone de Magali (Live), **le vrai terminal de paiement**, TWINT, espèces, le Wi-Fi de la salle *et* un partage de connexion mobile, le QR imprimé en épreuve. Comptes : `preparation`, `caisse`, `administration`.

Légende : ✅ déjà vérifié automatiquement (tests ou Chrome 390 px) · 👁 à vérifier à la main, en réel uniquement.

## A. QR et accès
- [ ] 👁 QR imprimé, scanné avec l'appareil photo de l'iPhone → ouvre `…/event/<slug>` en HTTPS, sans avertissement
- [ ] 👁 Idem avec Android (appareil photo ou Google Lens) ; lisible à 30 et 60 cm sous l'éclairage de la salle
- [ ] ✅ `/event/admin` → Outils : l'adresse saisie se termine par `/event/<slug>` (sinon alerte « Ne l'imprimez pas »)
- [ ] ✅ Pages privées : `noindex`, jamais en cache, aucun référent ; `robots.txt` interdit `/event`
- [ ] 👁 Aucun lien vers l'équipe, l'administration ou Live sur le site public ; le bouton « Vente privée » mène à la porte d'entrée

## B. Porte d'entrée (iPhone puis Android)
- [ ] ✅ Sans identification : `/event/boutique` et `/event/selection` renvoient à la porte ; catalogue et disponibilités refusés (401)
- [ ] 👁 « Bienvenue à notre vente privée » : prénom, nom, e-mail obligatoires, notice de confidentialité lisible ; clavier mobile sans zoom involontaire
- [ ] ✅ Champs invalides refusés (e-mail mal formé, champ vide)
- [ ] 👁 Magali voit l'invitée apparaître dans **Live → Invitées** dès « Accéder à la vente privée » (e-mail masqué)
- [ ] 👁 Rescanner le QR avec une session ouverte → arrivée directe sur la boutique ; « Ce n'est pas vous ? » permet de changer d'identité

## C. Boutique et sélection
- [ ] ✅ Recherche par prénom de la création, insensible à la casse et aux accents ; photo, prix CHF, disponibilité
- [ ] ✅ « Ajouter à ma sélection » **ne bloque pas le stock** ; la sélection est visible dans **Live → Paniers**
- [ ] 👁 Recharger la page, fermer puis rouvrir le navigateur : la sélection est toujours là
- [ ] ✅ Deux invitées homonymes : chacune ne voit que **sa** sélection
- [ ] 👁 Photos : seules les pièces confirmées sur la planche affichent leur photo (les autres : « Photo à venir ») — **en mode réel** ; en répétition, toutes s'affichent

## D. Validation et pass
- [ ] ✅ Téléphone obligatoire ; « Ce numéro est aussi mon numéro WhatsApp » ; choix « e-mail » ou « WhatsApp »
- [ ] 👁 Double toucher rapide sur « Valider ma sélection » → **une seule** commande (Live → Commandes)
- [ ] ✅ Pass : numéro R-0xx, QR, « en préparation », **aucune heure limite** avant « prête »
- [ ] 👁 Fermer et rouvrir le pass (lien reçu par e-mail ou historique) : même pass, état à jour
- [ ] 👁 Mettre le téléphone en veille 2 min puis le rouvrir : l'état se met à jour seul

## E. Concurrence et stock
- [ ] ✅ Deux invitées valident **la dernière paire** au même instant → une seule commande ; l'autre voit « La disponibilité de cette création a changé… », sa sélection est conservée
- [ ] ✅ Une commande **en ligne** et une réservation **à la soirée** sur la dernière paire au même instant → un seul gagnant, jamais de stock négatif
- [ ] ✅ Sélection de plusieurs pièces dont une indisponible → **aucune** réservation partielle
- [ ] 👁 Stock lié (événement réel ouvert) : une réservation baisse aussitôt la disponibilité sur la fiche du site ; un paiement à la caisse baisse le stock de `/admin` (ligne « vente privée ») ; une expiration rend la pièce au site
- [ ] ✅ Répétition : le stock réel de la boutique reste identique du début à la fin

## F. Délais (pour aller vite : régler « Délai pour récupérer » à 3 min dans `/event/admin` → Événement — **remettre 30 après**)
- [ ] ✅ Aucune échéance tant que la commande n'est pas prête ; aucune mise en « prête » automatique
- [ ] ✅ Clic réel « Commande prête » → échéance = heure du clic + 30 min, visible sur le pass, à la caisse et dans Live
- [ ] ✅ Prolongation : seulement après « prête », **motif obligatoire**, +15 min, une seule fois ; la deuxième est refusée
- [ ] ✅ Échéance dépassée (même navigateur fermé) : commande expirée, stock libéré une fois, paquet « à déballer / remettre en stock » à la préparation, e-mail « échéance »
- [ ] ✅ Une commande payée n'expire jamais ; un encaissement en cours n'est jamais libéré tout seul

## G. Préparation (appareil dédié)
- [ ] 👁 « Activer le son » touché une fois ; une nouvelle commande fait un bip (iPhone : mode silencieux désactivé) ; badge « nouvelles »
- [ ] ✅ « Prendre en charge » par une personne → l'autre reçoit « Déjà prise en charge par… » ; « Rendre la commande » la remet dans la file (journalisé)
- [ ] ✅ Temps écoulé affiché ; alerte à 10 min puis à 20 min
- [ ] ✅ Zone de retrait obligatoire → « Commande prête » ; la note de l'équipe (écrite dans Live) est affichée sur la carte
- [ ] ✅ **Aucun e-mail ni téléphone** visible au rôle préparation ; pas d'accès à la caisse, à l'administration ni à Live (403)
- [ ] 👁 Couper le Wi-Fi de l'appareil : bandeau rouge ; au retour, la file se met à jour seule

## H. Caisse (téléphone ou tablette)
- [ ] 👁 « Scanner un pass » : permission caméra demandée (HTTPS) ; scan d'un pass affiché sur un autre écran, sur iPhone **et** Android
- [ ] 👁 Caméra refusée : message clair + recherche de secours (prénom, nom, référence)
- [ ] ✅ Scan valide / invalide / expiré / déjà payé / déjà remis ; homonymes distingués
- [ ] 👁 Encaissement **carte** sur le vrai terminal : montant exact ; « Confirmer le paiement » seulement après acceptation ; idem **TWINT** (réception vue) et **espèces** — le moyen n'est jamais présélectionné
- [ ] 👁 Double toucher sur « Confirmer le paiement », puis couper le réseau : au retour, **un seul** paiement
- [ ] ✅ « Confirmer la remise » seulement si payée **et** prête ; le pass passe à « Payée » puis « Remise »
- [ ] 👁 Facture envoyée : reçue par l'invitée ; confirmation reçue sur les adresses internes

## I. Messages
- [ ] 👁 **E-mail réel** (SMTP `info@magalai.ch` configuré) : « en préparation » à la validation, « prête » au clic, « prolongée », « échéance » — reçus sur iPhone et Android, **pas dans les indésirables**, liens qui ouvrent le bon pass (adresse définitive, pas `localhost`)
- [ ] ✅ Sans SMTP : écrans « E-mail simulé (non reçu) » — **à ne jamais voir le soir de l'événement**
- [ ] 👁 **WhatsApp assisté** : invitée ayant choisi WhatsApp → « Prévenir sur WhatsApp » → « Ouvrir WhatsApp — message prêt » ouvre WhatsApp sur le téléphone de l'équipe avec le bon numéro et le bon texte ; envoyer ; « Message envoyé »
- [ ] ✅ « Renvoyer le dernier e-mail » à la caisse et dans Live ; un message n'est jamais envoyé deux fois par erreur

## J. MAGALAÏ Live (téléphone de Magali)
- [ ] 👁 Ajouter Live à l'écran d'accueil de l'iPhone ; ouverture directe sur `/event/live` après connexion
- [ ] ✅ Refusé aux rôles préparation et caisse
- [ ] 👁 Pendant toute la répétition : invitées, paniers, commandes et alertes suivent ce qui se passe sur les autres appareils, sans recharger
- [ ] 👁 **CA encaissé** = total du terminal + TWINT + tiroir-caisse ; la valeur des paniers ouverts n'y est pas ajoutée
- [ ] ✅ Note pour l'équipe, prolongation avec motif, renvoi d'e-mail ; export CSV des invitées

## K. Administration
- [ ] ✅ Annulation (motif obligatoire), remboursement (sans remise en stock automatique), « Remettre en stock » / « Écart constaté »
- [ ] ✅ Exports CSV (réservations, paiements, stock, journal, invitées) : accents corrects, aucune formule exécutée
- [ ] ✅ Comptes : création, rôles, désactivation immédiate ; journal d'audit avec l'opérateur de chaque action
- [ ] 👁 « Effacer la répétition » à la fin : plus aucune invitée, commande ni message de test (Live à zéro)

## L. Boutique en ligne (TWINT manuel)
- [ ] ✅ Seul TWINT est proposé ; aucune mention « démonstration » ni « Paiement sécurisé »
- [ ] 👁 Commande réelle de test sur le site en ligne → page de remerciement avec le numéro TWINT et le numéro de commande ; e-mail reçu
- [ ] ✅ `/admin` → Commandes → « Paiements TWINT à valider » → « Paiement reçu » (ou « Annuler (remet en stock) »)

## M. Sécurité et vie privée
- [ ] ✅ Sans session : 401 ; mauvais rôle : 403 ; écriture sans l'en-tête interne : 403
- [ ] 👁 Modifier le jeton dans l'adresse d'un pass → « Nous ne retrouvons pas ce pass »
- [ ] 👁 Aucun nom, e-mail ni jeton dans les journaux du serveur après la répétition
- [ ] ✅ 3 appareils de l'équipe connectés : les changements apparaissent partout en moins de 5 s

## N. Hors ligne et secours
- [ ] 👁 Couper la connexion de l'invitée pendant la validation : « Nous ne pouvons pas confirmer votre réservation pour le moment… » — **jamais** de succès affiché ; sélection conservée
- [ ] 👁 Basculer sur le partage de connexion mobile : tout reprend
- [ ] 👁 Dérouler la procédure papier (README §15) puis la saisie de secours

## O. Clôture
- [ ] ✅ Clôture refusée tant qu'un encaissement est en cours ; « forcer » annule les commandes actives ; plus aucune entrée après clôture
- [ ] ✅ Purge des jetons : pass illisibles ; anonymisation : toutes les coordonnées effacées
- [ ] 👁 Sauvegarde finale de la base conservée hors du serveur

**Validation de la répétition** : date ______ · appareils ______________________ · terminal ______________ · points en échec ______________________ · décision : ☐ prêt ☐ à corriger
