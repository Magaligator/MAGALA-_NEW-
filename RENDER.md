# Démonstration en ligne sur Render — mode d'emploi (07/12/2026)

**À quoi ça sert** : tester les 5 interfaces (boutique, administration, équipe, vente privée, MAGALAÏ Live) avec un lien fixe, même quand le Mac est éteint. Render lit le code sur GitHub (branche `plateforme-vente-privee`) et se met à jour tout seul à chaque envoi.

**Ce n'est pas la vraie soirée** : tout est fictif (soirée « lancement-2026 », invitées de test, aucun paiement, aucun e-mail envoyé). Le site ne sera jamais dans Google (« noindex » sur chaque page) et un bandeau « Site de démonstration » s'affiche en bas à gauche. La vraie soirée tournera sur Infomaniak (voir DEPLOIEMENT.md).

## Mise en place (une seule fois, ~10 minutes)

1. Ouvrir https://dashboard.render.com/register et choisir **GitHub** : on se connecte avec son compte GitHub, sans nouveau mot de passe.
2. Dans Render : **New** → **Blueprint**.
3. Render demande l'accès à GitHub : choisir **Only select repositories** → `MAGALA-_NEW-`, puis valider.
4. Choisir le dépôt `MAGALA-_NEW-` et la branche **`plateforme-vente-privee`** (le fichier `render.yaml` n'existe que dans cette branche).
5. Render lit `render.yaml` et affiche le service **magalai-demo**. Il demande **DEMO_PASSWORD** : taper un mot de passe d'au moins 10 caractères. C'est le mot de passe de tous les comptes de la démo.
6. Valider (**Deploy Blueprint** / **Apply**). La première mise en ligne prend environ 2 à 5 minutes.
7. Le lien apparaît en haut de la page du service, en principe `https://magalai-demo.onrender.com` (Render ajoute un suffixe si ce nom est déjà pris). La page des liens est **`/demo`**.

> Si Render demande une carte bancaire, s'arrêter et en parler d'abord : l'offre prévue est gratuite.

## Les comptes (un seul mot de passe : DEMO_PASSWORD)

| Interface | Adresse | Identifiant |
|---|---|---|
| Boutique en ligne | `/` | — |
| Administration de la boutique | `/admin` | (mot de passe seul) |
| Vente privée (écran des invitées, ce qu'ouvre le QR) | `/event/lancement-2026` | — |
| Équipe — préparation | `/event/staff/preparation` | `jean` |
| Équipe — caisse | `/event/staff/caisse` | `ines` |
| Administration de la soirée | `/event/admin` | `magali` |
| MAGALAÏ Live | `/event/live` | `magali` |

## Bon à savoir (offre gratuite)

- Après **15 minutes sans visite**, le site se met en veille : la première ouverture prend alors environ une minute.
- À chaque réveil ou nouvel envoi sur GitHub, la soirée fictive **repart de zéro** (les tests faits avant disparaissent).
- Changer le mot de passe : Render → service magalai-demo → **Environment** → DEMO_PASSWORD → enregistrer (le site redémarre).

## Technique

- `render.yaml` (Blueprint) → `npm run render` → `tools/render-demo.mjs` : réglages de production (TWINT manuel, cookies sécurisés, `TRUST_PROXY=1`), base et e-mails dans un dossier temporaire, jeu d'essai commun avec la démo du Mac (`tools/demo-jeu.mjs`).
- `SITE_DEMO=1` (posé par le script) : en-tête `X-Robots-Tag: noindex, nofollow` partout, bandeau, page `/demo` (sans aucun mot de passe).
- Tests : `tests/render-demo.test.mjs`.
