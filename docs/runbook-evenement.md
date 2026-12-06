# Vente privée MAGALAÏ — déroulé de la soirée

Vendredi 11 décembre 2026 · ouverture 20 h · Salle Faguillon, Cologny.
Ce document dit **qui fait quoi** et **quoi faire si**. Le détail technique est dans `README-EVENEMENT.md`, la répétition dans `RECETTE-EVENEMENT.md`.

## 1. Les rôles

| Personne | Écran | Mission |
|---|---|---|
| Magali | **MAGALAÏ Live** (`/event/live`, sur l'écran d'accueil de son iPhone) | suivre la soirée, réagir aux alertes, écrire une note à l'équipe, prolonger une commande avec motif |
| Préparation (1 ou 2 personnes) | `/event/staff/preparation` (appareil posé, **son activé**) | prendre une commande, préparer le paquet, choisir la zone, « Commande prête », prévenir sur WhatsApp |
| Caisse (1 personne) | `/event/staff/caisse` (téléphone ou tablette, caméra) | scanner le pass, encaisser (terminal, TWINT, espèces), confirmer, remettre le paquet |
| Accueil | le QR imprimé | inviter chaque personne à scanner le QR et à se présenter (prénom, nom, e-mail) |

Chacun se connecte avec **son propre compte** : le journal garde qui a fait quoi.

## 2. Les jours d'avant

| Quand | Quoi | Qui |
|---|---|---|
| Mardi 8 | Hébergement Infomaniak vérifié et installé ; boîte `info@magalai.ch` branchée (SMTP) ; adresse définitive choisie | Magali + Claude |
| Mercredi 9 soir | Planche des photos cochée et renvoyée ; stock **compté** et corrigé dans `/admin` ; prix manquants fixés | Magali |
| Jeudi 10 après-midi | **Répétition générale** sur les vrais appareils et le vrai terminal (`RECETTE-EVENEMENT.md`), puis « Effacer la répétition » ; comptes de l'équipe créés ; QR imprimé **après** avoir été scanné avec un iPhone et un Android | toute l'équipe |
| Vendredi 11 | **Aucun changement de code.** Test rapide le matin et à 18 h | Claude + Magali |

## 3. Avant l'ouverture (18 h – 19 h 45)

- [ ] Sauvegarde de la base (voir §6) ; sauvegarde automatique toutes les 30 min activée.
- [ ] Tous les appareils chargés, batteries externes prêtes ; luminosité au maximum pour la caisse.
- [ ] Chaque membre de l'équipe connecté sur son écran ; à la préparation, « Activer le son » touché une fois (iPhone : mode silencieux désactivé).
- [ ] Live ouvert sur le téléphone de Magali.
- [ ] Partage de connexion mobile prêt ; feuilles papier numérotées et un stylo à la caisse.
- [ ] `/event/admin` → Événement : l'événement réel est ouvert, l'heure de début est correcte, les délais sont **30 min** (retrait), **10 / 20 min** (alertes), **15 min** (prolongation, une fois).
- [ ] Un dernier scan du QR imprimé avec un téléphone de l'équipe : la porte d'entrée s'ouvre.

## 4. Pendant la soirée

**Le circuit d'une commande** : l'invitée valide sa sélection → la préparation la prend → zone + « Commande prête » (l'invitée reçoit l'e-mail ; si elle a choisi WhatsApp, l'équipe touche « Prévenir sur WhatsApp ») → **30 minutes** pour passer à la caisse → paiement confirmé → paquet remis.

**Que faire quand Live affiche…**

| Alerte | Ce que ça veut dire | Quoi faire |
|---|---|---|
| Préparation > 10 min | une commande attend ou traîne | regarder la file ; renfort si besoin |
| Préparation > 20 min (rouge) | commande bloquée | aller voir ; la personne qui l'a prise peut « Rendre la commande » pour qu'une autre la reprenne |
| WhatsApp « prête » pas encore envoyé | l'invitée a choisi WhatsApp et n'a pas été prévenue | préparation ou caisse : « Prévenir sur WhatsApp » puis « Message envoyé » |
| Échec d'envoi | l'e-mail n'est pas parti | « Renvoyer le dernier e-mail » ; sinon WhatsApp ou annonce à voix haute |
| Échéance < 5 min | l'invitée n'est pas encore passée à la caisse | si elle est là : la chercher ; si elle a besoin de temps : **prolonger** (+15 min, une fois, avec un motif) |
| Paquet à déballer | l'échéance est passée, la commande est annulée | la préparation défait le paquet et touche « Remettre en stock » ; l'invitée peut refaire une sélection |
| Encaissement long | un paiement est commencé mais pas confirmé | la caisse termine (« Confirmer le paiement ») ou annule l'encaissement — **jamais** libéré tout seul |
| Pièce épuisée encore dans des paniers | des invitées ont en sélection une pièce qui n'existe plus | rien à faire : elles verront « disponibilité changée » en validant |
| File longue | beaucoup de commandes en attente | renfort à la préparation |

**Règles à ne jamais oublier**
- On ne confirme un paiement **qu'après** l'avoir vu accepté (terminal, TWINT reçu, espèces comptées). Le moyen n'est jamais présélectionné.
- On ne remet un paquet que si la commande est **payée et prête**.
- Une commande payée n'expire jamais.
- Note pour l'équipe : factuelle et courte (« offrir un écrin », « revient à 21 h ») ; jamais vue par l'invitée.

## 5. Si quelque chose ne va pas

| Problème | Réponse |
|---|---|
| Wi-Fi coupé | les écrans affichent un bandeau ; rien n'est perdu. Basculer sur le partage de connexion mobile. Aucune réservation ni aucun paiement n'est confirmé sans réponse du serveur. |
| Coupure longue | **mode papier** : feuille numérotée par vente (prénom, pièces, montant, moyen, heure, initiales) ; **une seule personne** tient le stock. Au retour : `/event/admin` → Outils → « Vente de secours (papier) », avec le n° de feuille. |
| Caméra refusée ou en panne | caisse : recherche par prénom, nom ou référence R-0xx. |
| Terminal de carte en panne | TWINT ou espèces ; sinon garder la commande et revenir plus tard (prolonger si besoin). |
| L'invitée n'a pas reçu l'e-mail | son pass est à jour en direct ; « Renvoyer le dernier e-mail » ; WhatsApp. |
| Doute sur un paiement (réseau coupé au moment de confirmer) | rouvrir la commande à la caisse : l'état est à jour ; un nouvel essai ne peut **pas** créer un second paiement. |
| Deux invitées portent le même nom | la caisse affiche les deux avec leurs pièces et leur numéro : vérifier avant d'encaisser. |
| Le serveur redémarre | les sessions restent ; les écrans se reconnectent seuls. |

## 6. Sauvegardes

Toutes les 30 minutes pendant la soirée, et une copie finale hors du serveur :
`sqlite3 data/magalai.db ".backup 'sauvegarde-HHMM.db'"`

## 7. Fin de soirée

1. Traiter les commandes encore ouvertes (encaisser, remettre, ou annuler avec motif).
2. `/event/admin` → Événement → « Clôturer » (refusé s'il reste un encaissement en cours).
3. Exporter les CSV : réservations, paiements, stock, journal, invitées. Les ranger en lieu sûr.
4. Comparer le **CA encaissé** de Live avec le terminal, TWINT et la caisse.
5. Sauvegarde finale de la base, copiée hors du serveur.

## 8. Le lendemain

- `/admin` → Commandes → « Paiements TWINT à valider » : traiter les commandes du site en attente (les pièces restent retenues tant qu'elles ne sont ni validées ni annulées).
- Remboursements éventuels : procédure distincte dans `/event/admin` ; contrôle physique de la pièce avant « Remettre en stock ».
- Données des invitées : décider la durée de conservation, puis purger les jetons et anonymiser (`README-EVENEMENT.md` §16).
