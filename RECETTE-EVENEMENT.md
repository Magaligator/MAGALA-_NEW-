# MAGALAÏ — Recette manuelle de la vente privée

À dérouler **sur de vrais appareils** lors de la répétition générale (Événement → « Créer une répétition générale » → ouvrir). Le stock réel n'est pas touché.
Cocher chaque ligne, noter l'appareil / le navigateur, et **ne jamais valider un point sans l'avoir vu**.

Matériel : 1 iPhone (Safari), 1 Android (Chrome), 1 tablette ou 3ᵉ téléphone pour la caisse, **le vrai terminal de paiement** (mode approprié), TWINT, espèces,
une connexion Wi-Fi *et* un partage de connexion mobile, le QR public imprimé en épreuve. Trois comptes : `preparation`, `caisse`, `administration`.

Légende : ✅ automatisé (déjà vérifié par les tests du dépôt) · 👁 à vérifier à la main (réel uniquement).

## A. QR et accès

- [ ] 👁 QR public imprimé : scan par l'appareil photo iPhone → ouvre `/event` (HTTPS, sans avertissement)
- [ ] 👁 QR public imprimé : scan par l'appareil photo Android / Google Lens → ouvre `/event`
- [ ] 👁 QR lisible à 30 cm et à 60 cm, sous l'éclairage de la salle ; marge blanche conservée
- [ ] ✅ `/event`, `/event/pass`, pages équipe : `noindex`, jamais en cache, aucun référent ; `robots.txt` interdit `/event`
- [ ] 👁 La boutique normale (`/`, `/boutique`) fonctionne toujours pendant l'événement ; une pièce allouée n'y est plus vendable (mode réel)

## B. Parcours de l'invitée (iPhone puis Android)

- [ ] 👁 Charte : « Mes coups de cœur », « Ajouter à ma sélection », « Un nouveau coup de cœur dans votre sélection », « Découvrir ma sélection », « Poursuivre ma découverte », « Retirer de ma sélection », « Réserver ma sélection », « Votre sélection », « Confirmer ma réservation », « Votre pass personnel » — aucun mot « panier / commande / produit » visible nulle part (parcourir **tous** les écrans, erreurs et états vides compris)
- [ ] ✅ Recherche par prénom, instantanée, insensible casse/accents (« hermes », « HERMÈS », « cami ») ; 👁 clavier mobile : pas de zoom involontaire, champ lisible
- [ ] ✅ Photo, prix CHF, disponibilité, quantité ; « Dernière paire disponible » **uniquement** si 1 unité réellement disponible ; deux prénoms proches (Camila / Camille) distingués par le SKU
- [ ] ✅ Ajouter à la sélection **ne bloque pas le stock** (vérifier sur le tableau de bord admin : « réservées » inchangé)
- [ ] ✅ Prénom seul exigé (aucun nom, e-mail, téléphone, compte) ; moment (3 options, textes exacts) ; moyen (Carte bancaire / TWINT / Espèces, « Choix modifiable à la caisse »)
- [ ] ✅ Mention avant le bouton + note permanente « Votre sélection n'est pas encore réservée… »
- [ ] 👁 Double toucher rapide sur « Confirmer ma réservation » → **une seule** réservation (admin → Réservations)
- [ ] ✅ Pass : « Merci, [Prénom]. », « Vos coups de cœur sont précieusement réservés. », « réservée jusqu'à HH:mm », « À régler à l'espace Magalaï », compte à rebours, QR, montant, créations, moyen — **jamais appelé reçu**
- [ ] 👁 Fermer l'onglet / le navigateur, rouvrir `/event/pass` : **même pass**, même heure limite (l'heure est celle du serveur : comparer avec l'horloge de l'appareil, en la décalant volontairement de 10 min)
- [ ] 👁 Copier le lien privé → l'ouvrir sur un autre appareil : le pass s'affiche ; « Partager » (feuille de partage) fonctionne
- [ ] 👁 Mettre l'appareil en veille 2 min puis le rouvrir : l'état se rafraîchit seul

## C. Concurrence et stock

- [ ] ✅/👁 Deux appareils réservent **la dernière paire** au même instant → un seul pass ; l'autre voit « La disponibilité de cette création a changé. Veuillez ajuster votre sélection. », sa sélection est conservée, « Ajuster ma sélection » puis nouvelle confirmation demandée
- [ ] ✅ Réservation de plusieurs articles dont un indisponible → **aucune** réservation partielle
- [ ] 👁 Pendant ce temps, l'admin voit physique / réservé / disponible cohérents après chaque action

### C bis. Stock LIÉ à la boutique (événement réel ouvert en mode « lié »)
- [ ] 👁 Choisir une pièce avec **2 unités**. Une invitée la réserve (1) → sur la **fiche de la pièce du site**, la boutique propose encore 1 unité ; sur `/maquettes`, « Retenu » = 1
- [ ] 👁 Une cliente du site met cette dernière unité au panier et commande **pendant** la réservation → la commande est **refusée** (« plus disponible ») ; la réservation de l'invitée reste valable
- [ ] 👁 Paiement confirmé à la caisse → le stock affiché sur le **site** baisse de 1 ; `/admin` → journal de stock : ligne « vente privée »
- [ ] 👁 Laisser expirer une réservation (durée de test) → l'unité redevient disponible **sur le site** et à la soirée
- [ ] 👁 Remboursement contrôlé + « remettre en stock » → +1 sur le site (ligne « retour vente privée (contrôlé) »)
- [ ] 👁 Corriger un stock dans `/admin` pendant l'événement → la soirée voit le nouveau chiffre sans rien faire (et la modification d'allocation est refusée dans `/event/admin`)
- [ ] 👁 Clôture : aucune pièce « à rendre » ; le stock du site est exactement le stock de départ moins les ventes (en ligne + soirée)

## D. Délais (utiliser une réservation de test ; pour aller vite, l'admin peut régler la durée à 3 min et le rappel à 2 min — **remettre 45 / 35 après**)

- [ ] ✅ Rappel discret « Vos coups de cœur vous attendent à l'espace Magalaï… » + heure limite, **dans la page ouverte seulement**
- [ ] ✅ Expiration : texte « Le délai de réservation est arrivé à son terme… », bouton « Vérifier mes coups de cœur » → sélection reconstituée, soumise au stock réel ; stock libéré (admin)
- [ ] ✅ Expiration **navigateur fermé** (fermer le pass, attendre l'échéance, rouvrir) : le serveur a bien libéré
- [ ] ✅ Prolongation : une seule fois, +15 min, journalisée ; une deuxième tentative est refusée ; une simple visite ne prolonge rien
- [ ] ✅ Paquet **prêt** dont la réservation expire → alerte rouge « À déballer / remettre en stock » à la préparation ; impossible à remettre ; « Remettre en stock »

## E. Préparation (appareil dédié)

- [ ] 👁 Son : toucher « Activer le son » ; une nouvelle réservation fait un bip (iPhone : mode silencieux désactivé) ; badge « N nouvelle(s) » et titre de l'onglet
- [ ] ✅ Carte : prénom, **référence** (grande, pour l'étiquette), articles + SKU + quantités + miniatures, heure limite, priorité « Règle maintenant » / « Profite de la soirée », « Demande d'aide »
- [ ] ✅ Tri : priorité + échéance ; « Prendre en charge » par une personne → l'autre reçoit « Déjà prise en charge par… » ; zone de retrait obligatoire ; « Paquet prêt » ; la caisse et l'invitée voient « prête » + emplacement
- [ ] 👁 Couper le Wi-Fi de l'appareil : bandeau rouge ; reconnexion → la file se remet à jour seule
- [ ] ✅ Le rôle `preparation` ne peut **pas** encaisser ni accéder à l'admin (tenter `/event/staff/caisse` et `/event/admin`)

## F. Caisse (téléphone / tablette)

- [ ] 👁 « Scanner un pass » : la permission caméra est demandée (HTTPS) ; scan depuis un **autre écran** (le pass de l'invitée) fonctionne sur iPhone **et** Android
- [ ] 👁 Caméra **refusée** : message clair + recherche de secours ; autorisation rétablie dans les réglages
- [ ] ✅ Scan : valide, invalide (QR du public, QR étranger), expiré (pas d'encaissement), déjà payé (état affiché, pas de 2ᵉ paiement), déjà remis (pas de 2ᵉ remise), scan répété
- [ ] ✅ Homonymes : deux « Inès » → liste avec articles / montant / référence ; contrôle du détail avant d'ouvrir
- [ ] ✅ Non prêt : « En préparation » visible, encaissement possible si valide, **remise impossible**
- [ ] 👁 Encaissement **carte** : montant exact sur le terminal réel ; seulement après acceptation → coche de vérification → « Confirmer le paiement » ; idem **TWINT** (réception vue) et **espèces**
- [ ] ✅ Moyen modifié à la caisse (prévu TWINT, payé en espèces) : enregistré tel quel ; référence de transaction facultative ; **aucune donnée de carte demandée**
- [ ] ✅ Paiement **échoué** : « Paiement échoué / annuler l'encaissement » → retour à « non payée » si encore valide, sinon libérée
- [ ] 👁 Double toucher sur « Confirmer le paiement » ; couper le réseau **juste après** : rouvrir → état actualisé, **un seul** paiement
- [ ] ✅ Encaissement en cours **jamais** libéré tout seul ; alerte admin après 10 min
- [ ] ✅ « Confirmer la remise » uniquement si payé **et** prêt ; étiquette retirée avant remise ; le pass de l'invitée passe à « Payée » puis « Remise », avec « Merci pour votre achat et bienvenue dans l'univers Magalaï. » et le montant réglé

## G. Administration

- [ ] ✅ Tableau de bord : CA encaissé par moyen = somme des paiements confirmés (comparer au terminal, à TWINT et au tiroir-caisse)
- [ ] ✅ Annulation (motif obligatoire), prolongation, remboursement (procédure distincte, **sans remise en stock automatique**), « Remettre en stock » / « Écart constaté »
- [ ] ✅ Exports CSV (réservations, paiements, stock, journal) : ouverture dans Excel/Numbers, accents corrects, pas de formule exécutée
- [ ] ✅ Journal d'audit : chaque action sensible avec opérateur et heure
- [ ] ✅ Comptes : création, rôles, désactivation (session fermée aussitôt), mot de passe < 8 caractères refusé
- [ ] ✅ QR public : aperçu + SVG + PNG (adresse HTTPS saisie à la main)

## H. Sécurité et vie privée

- [ ] ✅ Sans session : toute route équipe répond 401 ; mauvais rôle : 403 ; écriture sans l'en-tête interne : 403
- [ ] 👁 Un jeton de pass ne permet de voir que **son** pass (essayer de modifier le jeton dans l'URL → « Nous ne retrouvons pas ce pass »)
- [ ] 👁 Aucune liste de clientes accessible sans connexion ; aucun prénom ni jeton dans les journaux du serveur / du proxy (`grep` des logs après la répétition)
- [ ] ✅ 3 appareils d'équipe connectés simultanément : les changements apparaissent partout en < 5 s (idéalement instantané)

## I. Hors ligne et secours

- [ ] 👁 Couper la connexion de l'invitée pendant la confirmation : « Nous ne pouvons pas confirmer votre réservation pour le moment. Veuillez réessayer. » — **jamais** de succès affiché ; sélection conservée
- [ ] 👁 Basculer sur le partage de connexion mobile : tout reprend
- [ ] 👁 Dérouler la **procédure papier** (README §10) : saisie de secours puis réconciliation du stock

## J. Clôture

- [ ] ✅ Clôture refusée tant qu'un encaissement est en cours ou qu'un remboursement attend son contrôle ; « forcer » annule les réservations actives
- [ ] ✅ Après clôture : plus de réservation ; stock non vendu rendu à la boutique (**mode réel uniquement** — vérifier sur la répétition que le stock réel est resté identique)
- [ ] ✅ `npm run event:purge -- --tokens` : les pass ne sont plus lisibles ; `--anonymize 0` : prénoms « Anonyme » (y compris dans le journal)
- [ ] 👁 Sauvegarde finale de `data/magalai.db` conservée hors du serveur

**Validation de la répétition** : date ______ · appareils ______________________ · terminal ______________ · points en échec ______________________ · décision : ☐ prêt ☐ à corriger
