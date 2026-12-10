# Notifications de la vente privée MAGALAÏ

La démo Render lance une base fictive temporaire et conserve le mode outbox et le WhatsApp assisté. La vente réelle utilise le serveur Node avec une base SQLite persistante. Vercel peut héberger la vitrine ou servir de relais, avec les interfaces de vente et le webhook directement sur le serveur Node.

## Sauvegarder avant la bascule

Créer une sauvegarde SQLite cohérente avec la commande `.backup` de SQLite ou l’API `backup` de `node:sqlite`. Vérifier la copie avec `PRAGMA integrity_check` et conserver le fichier hors du serveur, sous accès privé. Garder le même `SESSION_SECRET` pour que les pass et les liens de factures existants restent valides. Renseigner `EVENT_PUBLIC_URL` avec l’adresse HTTPS de la vente réelle, puis lancer la version sur une copie de la base avant de redémarrer le service réel.

## Resend

Dans Resend, sélectionner le domaine `magalai.ch` et vérifier sa région et son statut. Si nécessaire, recopier les enregistrements DKIM et les enregistrements d’envoi indiqués par Resend dans la zone DNS Infomaniak. Garder les MX de réception existants de `magalai.ch`. Après le statut **Verified**, enregistrer une clé d’envoi limitée au domaine dans `RESEND_API_KEY` sur le serveur Node, puis régler `MAIL_MODE=resend` et vérifier `MAIL_FROM`. Utiliser la file dans **Administration → Messages & e-mails** et l’activité Resend pour suivre les envois. Consulter le statut dans cette file après le paiement. Le message affiché immédiatement par la caisse correspond à la mise en file. Le statut « envoyé » dans l’administration indique une acceptation par le fournisseur. Vérifier la boîte destinataire et ouvrir la pièce jointe PDF lors de la répétition.

## WhatsApp Business Cloud API

Confirmer le numéro expéditeur dans WhatsApp Business. Utiliser uniquement le parcours Meta de Coexistence v4 s’il est proposé pour ce numéro et ce portefeuille. Demander la validation de Magali si Meta propose une migration ou une conversion du compte. Le numéro de test fourni par Meta permet une répétition distincte avec les destinataires de test autorisés. Garder le mode manuel pendant la validation.

Dans WhatsApp Manager, soumettre les six modèles ci-dessous en français (`fr`), catégorie **Utility**, avec des exemples fictifs. Les valeurs entre doubles accolades sont les paramètres de corps, dans l’ordre indiqué. Les URL d’exemple doivent être fictives et utiliser le domaine de vente ou de test.

| Nom dans Meta | Corps et ordre des paramètres |
| --- | --- |
| `magalai_reservation` | MAGALAÏ a reçu votre réservation {{1}}. Votre sélection est en préparation. Consultez le suivi sur {{2}} pour voir son état. |
| `magalai_commande_prete` | Votre commande MAGALAÏ {{1}} est prête. Vous pouvez la régler et la retirer jusqu’à {{2}}. Consultez {{3}} pour le suivi de votre commande. |
| `magalai_rappel_retrait` | Votre commande MAGALAÏ {{1}} vous attend encore. Venez la régler et la retirer avant {{2}}. Si vous êtes dans la file, adressez-vous à notre équipe. Consultez {{3}} pour le suivi. |
| `magalai_prolongation` | Votre réservation MAGALAÏ {{1}} a été prolongée jusqu’à {{2}}. Consultez {{3}} pour le suivi de votre commande. |
| `magalai_reservation_expiree` | Votre réservation MAGALAÏ {{1}} est arrivée à échéance. Consultez {{2}} pour voir son état ou retrouver votre sélection. |
| `magalai_facture` | Merci pour votre paiement MAGALAÏ pour la commande {{1}}. Votre facture {{2}} est disponible sur {{3}} au format PDF. |

Configurer les variables suivantes dans les réglages privés du serveur.

| Variable | Configuration |
| --- | --- |
| `WHATSAPP_MODE` | `manual` pendant la configuration, `cloud` pour activer les envois. |
| `WHATSAPP_GRAPH_VERSION` | Version Graph indiquée dans Meta Developers, au format `vNN.0`. |
| `WHATSAPP_PHONE_NUMBER_ID` | Identifiant Meta du numéro expéditeur. |
| `WHATSAPP_ACCESS_TOKEN` | Jeton avec accès à l’envoi pour ce numéro. |
| `WHATSAPP_APP_SECRET` | Secret de l’application Meta pour vérifier les signatures. |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | Jeton de vérification choisi pour le webhook. |

Pour vérifier puis recevoir les statuts Meta, utiliser l’URL HTTPS `/event/api/webhooks/whatsapp` du serveur de la vente et s’abonner au champ **messages** du compte WhatsApp. Le jeton de vérification choisi par l’équipe doit correspondre à `WHATSAPP_WEBHOOK_VERIFY_TOKEN`. Le secret Meta `WHATSAPP_APP_SECRET` sert à vérifier la signature du corps brut.

La sélection de WhatsApp au moment de la réservation déclenche les modèles de suivi. En cas d’échec ou de résultat incertain, vérifier la conversation avant de renvoyer manuellement. Le statut « accepté par WhatsApp » précède le statut « livré » reçu par webhook. Pour couper les appels Meta, remettre `WHATSAPP_MODE=manual` puis redémarrer le serveur. La démonstration Render ignore le mode Cloud.

## Répétition et secours du 11 décembre

- Essayer deux commandes sur une base isolée. Pour la première, confirmer qu’elle est prête, vérifier le rappel à 30 minutes puis le pass expiré après 10 minutes avec `EVENT_AUTO_EXPIRE_PICKUP=1`. Tant que l’équipe n’a pas confirmé le déballage physique, la pièce reste indisponible. Pour la deuxième, enregistrer un paiement de test et vérifier le PDF envoyé par e-mail et son lien sécurisé. Faire ce contrôle sur un destinataire WhatsApp et une adresse e-mail expressément autorisés.
- Après redémarrage, contrôler les deux réservations, le stock et le PDF. N’imprimer le QR réel qu’après vérification du serveur qui héberge la base persistante.
- En mode manuel, depuis **Préparation**, ouvrir **Prévenir sur WhatsApp** pour la commande prête, envoyer le texte préparé dans WhatsApp Business puis confirmer l’envoi dans l’interface. Refaire le geste pour **Vous attend encore**. À la caisse, le bouton WhatsApp du reçu prépare le lien vers la facture PDF. Le pass client reste utilisable même si l’envoi échoue. Dans le mode outbox, les e-mails restent consultables en `.eml` dans le dossier serveur et ne sont pas livrés.
