// Charte éditoriale MAGALAÏ — vente privée.
// TOUS les libellés visibles par la cliente sont centralisés ici (vouvoiement, chaleureux, raffiné, concis, sans pression commerciale).
// Les écrans du personnel (préparation, caisse, administration) gardent leur vocabulaire opérationnel et n'utilisent pas ce fichier.
export const T = {
  marque: 'MAGALAÏ',
  slogan: 'Every earring tells her story',
  evenement: 'Vente privée',

  // navigation
  selection: 'Mes coups de cœur',
  voirSelection: 'Découvrir ma sélection',
  poursuivre: 'Poursuivre ma découverte',
  finaliser: 'Finaliser mon achat',
  monPass: 'Mon pass',
  retourVente: 'Retour à la vente privée',
  siteAccueil: 'Retour à l’accueil du site MAGALAÏ',
  siteAccueilCourt: 'Accueil du site',
  logoAria: 'MAGALAÏ — aller à l’accueil du site',

  // recherche et catalogue
  rechercheLabel: 'Retrouvez une création par son prénom',
  recherchePlaceholder: 'Par exemple : Camila',
  toutes: 'Toutes les créations',
  creations: (n) => `${n} ${n > 1 ? 'créations' : 'création'}`,
  aucunResultat: 'Aucune création ne porte ce prénom. Essayez une autre orthographe.',
  vouliezVous: 'Vouliez-vous dire',
  ajouter: 'Ajouter à ma sélection',
  retirer: 'Retirer de ma sélection',
  ajoutee: 'Un nouveau coup de cœur dans votre sélection',
  dansSelection: (n) => `${n} dans votre sélection`,
  disponible: 'Disponible',
  disponibles: (n) => `${n} disponibles`,
  derniere: 'Dernière paire disponible',
  indisponible: 'Cette création n’est plus disponible',
  toutesDansSelection: 'Toutes les paires disponibles sont dans votre sélection.',
  photoAVenir: 'Photo à venir',
  quantite: 'Quantité',
  moins: 'Retirer une paire',
  plus: 'Ajouter une paire',

  // sélection
  selectionTitre: 'Votre sélection',
  selectionVide: 'Vos prochains coups de cœur vous attendent.',
  decouvrirCreations: 'Découvrir les créations',
  total: 'Total',
  notePermanente: 'Rien n’est réservé tant que vous n’avez pas validé votre sélection. Les créations sont disponibles en quantités limitées.',
  reserver: 'Réserver ma sélection',
  dispoChange: 'La disponibilité de cette création a changé. Veuillez ajuster votre sélection.',
  ajusterSelection: 'Ajuster ma sélection',
  ajusteeInfo: 'Votre sélection a été ajustée. Vérifiez-la, puis confirmez de nouveau votre réservation.',
  retourSelection: 'Modifier ma sélection',

  // porte d'entrée (identification obligatoire avant le catalogue)
  bienvenue: 'Bienvenue à notre vente privée',
  porteTexte: 'Pour découvrir les créations de la soirée, présentez-vous en quelques mots.',
  acceder: 'Accéder à la vente privée',
  accesEnCours: 'Un instant…',
  porteConfidentialiteTitre: 'Vos informations et votre confidentialité',
  porteConfidentialite: 'Votre prénom, votre nom, votre adresse e-mail et vos sélections servent uniquement à organiser et à accompagner votre soirée : préparer votre commande, vous prévenir lorsqu’elle est prête et vous accueillir à notre espace caisse. Notre équipe voit votre sélection pour vous accompagner ; rien n’est réservé tant que vous ne l’avez pas validée. Vos informations ne sont ni vendues ni utilisées pour de la publicité, et aucun compte n’est créé.',
  porteDroits: 'Responsable : La Maison de MAGALAÏ, info@magalai.ch. Vous pouvez à tout moment demander l’accès à vos informations, leur correction ou leur suppression en écrivant à cette adresse.',
  porteFermee: 'La vente privée est terminée. Merci de votre présence.',
  porteIntrouvable: 'Ce lien ne correspond à aucune vente privée en cours.',
  pasVous: 'Ce n’est pas vous ?',
  bonjour: (p) => `Bonjour ${p}`,
  // finalisation
  titreCheckout: 'Vos coordonnées',
  prenom: 'Votre prénom',
  prenomAide: '',
  nom: 'Votre nom', nomRequis: 'Merci d’indiquer votre nom.',
  email: 'Votre e-mail', emailRequis: 'Merci d’indiquer une adresse e-mail valide.',
  telephone: 'Votre téléphone', telephoneRequis: 'Merci d’indiquer votre numéro de téléphone.',
  identiteRappel: (prenom, nom, email) => `${prenom} ${nom} · ${email}`,
  corrigerIdentite: 'Corriger mes informations',
  memeNumero: 'Ce numéro est aussi mon numéro WhatsApp',
  whatsapp: 'Votre numéro WhatsApp', whatsappRequis: 'Merci d’indiquer votre numéro WhatsApp.',
  prevenirTitre: 'Comment souhaitez-vous être prévenue lorsque votre commande est prête ?',
  prevenir: { whatsapp: { titre: 'Par WhatsApp', texte: 'Notre équipe vous écrit dès que votre commande est prête. Vous recevez aussi un e-mail.' }, email: { titre: 'Par e-mail', texte: 'Vous recevez un e-mail dès que votre commande est prête.' } },
  contactAide: 'Votre numéro nous permet de vous prévenir pendant la soirée. Votre suivi reste aussi visible ici, en direct.',
  reglesTitre: 'Comment ça se passe',
  regles: (prep = 10, retrait = 30) => [
    'Choisir une pièce ne la réserve pas : seule la validation de votre sélection réserve vos créations.',
    `Dès la validation, vos créations vous sont réservées et notre équipe prépare votre commande (environ ${prep} minutes).`,
    `Lorsqu’elle est prête, nous vous prévenons : vos pièces vous sont alors réservées pendant ${retrait} minutes pour venir les régler et les récupérer.`,
    'Passé ce délai, nous vous prévenons encore une fois : il vous reste 10 minutes avant que vos articles soient remis en vente.',
  ],
  prenomRequis: 'Merci d’indiquer votre prénom.',
  moments: (m = 45) => ({
    now: { titre: 'Je souhaite régler maintenant', texte: 'Notre équipe prépare votre sélection. Retrouvez-nous à l’espace Magalaï pour finaliser votre achat.' },
    later: { titre: 'Je souhaite profiter encore de la soirée', texte: `Nous vous réservons précieusement votre sélection pendant ${m} minutes. Profitez de votre soirée, puis retrouvez notre équipe à l’espace Magalaï pour finaliser votre achat.` },
    help: { titre: 'J’ai besoin d’un accompagnement', texte: 'Notre équipe vous accueille à l’espace Magalaï pour vous accompagner.' },
  }),
  moyenTitre: 'Votre moyen de paiement',
  moyens: { card: 'Carte bancaire', twint: 'TWINT', cash: 'Espèces' },
  moyenNote: 'Choix modifiable à la caisse.',
  mentionAvantBouton: (retrait = 30) => `Vos créations vous seront réservées dès la validation. Une fois votre commande prête, vous disposerez de ${retrait} minutes pour la récupérer. Le règlement s’effectue à notre espace caisse : aucun paiement n’est demandé en ligne.`,
  confirmer: 'Valider ma sélection',
  selectionChangee: 'Votre sélection vient de changer (sur un autre onglet ou un autre appareil). Vérifiez-la, puis confirmez de nouveau.',
  confirmationEnCours: 'Confirmation en cours…',

  choisirMoment: 'Merci de choisir comment vous souhaitez finaliser votre achat.',
  choisirMoyen: 'Merci de choisir votre moyen de paiement.',
  retourSelectionLien: 'Modifier ma sélection',

  // accueil
  introTitre: 'Every earring <em>tells her story</em>',
  introTexte: 'Tapez le prénom de la boucle d’oreilles qui vous plaît, ajoutez-la à vos coups de cœur, continuez votre découverte ou réservez votre sélection — puis retrouvez notre équipe à l’espace Magalaï.',

  // erreurs
  erreurReseau: 'Nous ne pouvons pas confirmer votre réservation pour le moment. Veuillez réessayer.',
  horsLigne: 'Connexion interrompue. Vos coups de cœur sont conservés ; la réservation reprendra dès le retour du réseau.',
  horsLignePass: 'Connexion interrompue. L’état affiché peut ne plus être à jour.',
  pasCommence: (quand) => `La vente privée débute ${quand}. Vous pouvez dès à présent découvrir les créations.`,
  terminee: 'La vente privée est terminée. Merci de votre présence.',
  pasOuverte: 'La vente privée n’est pas encore ouverte.',
  trop: 'Beaucoup de demandes en même temps. Veuillez réessayer dans un instant.',

  // pass
  passTitre: 'Votre pass personnel',
  merci: (p) => `Merci, ${p}.`,
  precieusementReservees: 'Vos coups de cœur sont précieusement réservés.',
  commandeNo: (ref) => `Commande ${ref}`,
  merciSelection: (ref) => `Merci pour votre sélection ! Votre commande ${ref} est en cours de préparation. Nous vous informerons dès qu’elle sera prête à être récupérée.`,
  reserveeJusqua: (h) => `Vos pièces vous sont réservées jusqu’à ${h}.`,
  enPreparation: (m) => `Notre équipe prépare votre commande (environ ${m} minutes). Vos créations vous sont réservées : aucune échéance ne court tant qu’elle n’est pas prête.`,
  attendEncore: 'Votre sélection MAGALAÏ vous attend encore ! Il vous reste 10 minutes pour venir régler et récupérer votre commande avant que vos articles soient remis en vente. Si vous êtes dans la file d’attente, merci de vous adresser à un membre de notre équipe.',
  attendEncoreFin: 'Merci de vous adresser sans tarder à un membre de notre équipe.',
  pretReste: (m) => `Bonne nouvelle : votre commande est prête ! Il vous reste ${m} minute${m > 1 ? 's' : ''} pour venir la récupérer et la régler à notre espace caisse.`,
  prevenueWhatsapp: 'Nous vous prévenons par WhatsApp et par e-mail dès qu’elle est prête.',
  prevenueEmail: 'Nous vous prévenons par e-mail dès qu’elle est prête.',
  presenter: 'Présentez simplement ce pass à notre équipe lorsque vous souhaitez régler vos achats.',
  aRegler: 'À régler à l’espace Magalaï',
  limite: (h) => `Heure limite : ${h}`,
  tempsRestant: 'Temps restant',
  pasUnRecu: 'Ce pass atteste d’une réservation ; ce n’est pas un reçu de paiement.',
  preparation: 'Notre équipe prépare vos créations.',
  prete: 'Votre sélection vous attend à l’espace Magalaï.',
  enCours: 'Votre règlement est en cours de finalisation à l’espace Magalaï.',
  rappel: 'Vos coups de cœur vous attendent à l’espace Magalaï. Notre équipe sera ravie de vous retrouver pour finaliser votre sélection.',
  expiree: 'Votre réservation est arrivée à échéance : les pièces ont été remises à disposition. Si vous souhaitez toujours ces créations, vérifiez leur disponibilité ou adressez-vous à notre équipe.',
  verifier: 'Vérifier leur disponibilité',
  annulee: 'Cette réservation a été annulée.',
  rembourse: 'Cet achat a fait l’objet d’un remboursement.',
  apresPaiement: 'Merci pour votre achat et bienvenue dans l’univers Magalaï.',
  achatConfirme: 'Votre achat est confirmé',
  montantRegle: 'Montant réglé',
  remise: { pending: 'Remise : à venir', handed_over: 'Remise effectuée' },
  etats: { reservee: 'Réservée', preparation: 'En préparation', prete: 'Prête', attend: 'À régler maintenant', payee: 'Payée', remise: 'Remise', expiree: 'Expirée', annulee: 'Annulée', enCours: 'Règlement en cours', remboursee: 'Remboursée' },
  detailCreations: 'Vos créations',
  conserverTitre: 'Conserver mon pass',
  copierLien: 'Copier mon lien privé',
  lienCopie: 'Lien copié',
  partager: 'Partager',
  conserverAide: 'Vous pouvez aussi faire une capture d’écran. L’état de votre sélection, lui, est toujours actualisé ici, en direct. Ce lien est personnel : ne le partagez pas.',
  annulerReservation: 'Libérer ma sélection',
  conserverPass: 'Conserver mon pass',
  annulerConfirm: 'Souhaitez-vous libérer votre sélection ? Les créations redeviendront disponibles pour les autres invitées.',
  passIntrouvable: 'Nous ne retrouvons pas ce pass. Reprenez votre sélection pour en créer un nouveau.',
  aucunPass: 'Vous n’avez pas encore de pass. Découvrez les créations et réservez votre sélection.',
  repriseIdentification: 'Pour vérifier la disponibilité, présentez-vous d’abord à l’entrée de la vente privée.',
  repriseAjustee: 'Certaines créations ne sont plus disponibles en quantité suffisante : votre sélection a été ajustée.',
  autresPass: 'Vos autres pass',
};

/** Heure « HH:mm » à Genève, quelle que soit la région de l'appareil */
const fmtH = new Intl.DateTimeFormat('fr-CH', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Zurich' });
export const heure = (ms) => fmtH.format(new Date(ms));
const fmtQuand = new Intl.DateTimeFormat('fr-CH', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Zurich' });
export const quand = (ms) => fmtQuand.format(new Date(ms)).replace(':00', ' h').replace(':', ' h ');
const fmtJour = new Intl.DateTimeFormat('fr-CH', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Zurich' });
export const jour = (ms) => fmtJour.format(new Date(ms));
const fmtChf = new Intl.NumberFormat('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Montant en centimes → « CHF 98.00 » */
export const chf = (cents) => `CHF ${fmtChf.format(Number(cents) / 100)}`;
