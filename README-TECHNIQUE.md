# MAGALAÏ — boutique en ligne : notes techniques

Node ≥ 22.13 (SQLite intégré `node:sqlite`) — **aucune dépendance npm**. Front : HTML/CSS/JS natifs (modules ES) + Three.js (copié dans `public/assets/vendor`).

```
npm start            # http://localhost:8800  (ou double-clic sur lancer.command)
npm test             # 104 tests (node:test) : stock, commandes, e-mails/SMTP, recherche, SEO, serveur HTTP + vente privée (règles, HTTP, QR, stock lié) + routes des maquettes
npm run build        # tools/build_public.mjs + build_seo.mjs : catalogue public statique, logos, sitemap/robots/llms/manifest
npm run seo          # audit SEO du site en marche (titres, H1, canonical, JSON-LD, sitemap, redirections, 404…)
```

## Architecture
| Dossier | Rôle |
|---|---|
| `server/server.mjs` | HTTP : routes propres, rendu serveur des pages (balises SEO + contenu clé), fichiers statiques, redirections 301, 404 |
| `server/api.mjs` | API JSON : `/api/catalogue`, `/api/commandes`, `/api/alerte-stock`, `/api/contact`, `/api/admin/*` (cookie signé) |
| `server/db.mjs` | SQLite : pièces, commandes (transaction `BEGIN IMMEDIATE` → stock décrémenté atomiquement), alertes, e-mails, mouvements de stock |
| `server/mail.mjs` | Modèles d’e-mails ; file d’attente en base ; envoi **SMTP** (client intégré) ou rangement en `.eml` dans `outbox/` tant que `MAIL_MODE=outbox` |
| `server/seo.mjs` | `<head>` par page, JSON-LD (OnlineStore, WebSite, Product, BreadcrumbList, CollectionPage, FAQPage…), rendu serveur, sitemap, robots, llms.txt |
| `server/event/*`, `server/migrations*` | **Vente privée** (`/event`) : règles métier (`domain.mjs`), sessions et sélections des invitées (`guest.mjs`), comptes/rôles (`auth.mjs`), API + temps réel SSE (`api.mjs`), messages e-mail / WhatsApp assisté (`notify.mjs`), MAGALAÏ Live (`live.mjs`), QR (`qr.mjs`) ; migrations SQL versionnées (001–004). Voir `README-EVENEMENT.md` |
| `server/brown-sugar.mjs` | Dessin des prénoms en SVG à partir des contours de la police (`data/private/brown-sugar-glyphs.json`, jamais servi) |
| `public/assets/js/scene/boutique3d.js` | La boutique 3D, servie sur `/visite` (rendu à la demande : aucun `requestAnimationFrame` permanent) |
| `public/assets/js/atelier/*`, `public/atelier/index.html` | **Maquette 2 « Les Alcôves »** : `main.js` (chef d'orchestre), `world.js` (rendu, lueur, caméra, qualité adaptative), `hall.js`, `alcove.js`, `gift.js`, `jewels.js`, `logo3d.js`, `dust.js`, `fx.js`, `audio.js`, `ui.js`. Voir `README-MAQUETTES.md` |
| `public/assets/js/slider.js`, `pages/home.js`, `css/maison.css` | **Maquette 1 « La Maison »** : diaporama + carrousels sans dépendance, accueil de présentation |
| `public/maquettes/index.html`, `assets/js/maquettes.js` | Page de comparaison + suivi du stock en direct (`GET /api/stock-live`, chiffres seulement) ; dev ou `HUB_ENABLED=1` |
| `public/assets/js/pages/*.js` | Une page = un module ; `layout.js` = en-tête, panier, recherche, pied de page ; `search.js` = recherche en langage naturel |
| `data/catalogue.json` | Source des pièces au premier démarrage (puis la base SQLite fait foi, éditée via `/admin`) |
| `tools/` | Fabrication : `apply_real_names.py` (liste Excel → catalogue), `build_og.mjs` (images de partage), `cutout.swift` (détourage macOS), `ajouter_lettres.py` (alphabet Brown Sugar), `audit_seo.mjs` |

## Choix notables
- **Stock** : décrémenté à la création de la commande (réservation) ; annulation = remise en stock (une seule fois). À 0 → e-mail `info@magalai.ch`. Réassort de 0 à n → e-mail aux clientes en attente.
- **Brown Sugar** : police Canva non téléchargeable → aucun fichier de police n’est publié ; chaque prénom est un tracé SVG, avec texte masqué (`sr-only`) pour l’accessibilité et l’indexation. Lettre manquante → repli typographique (Italiana) signalé dans l’admin.
- **3D** : sol/murs/voûte procéduraux, photos détourées sur plans dans des niches en arche ; la caméra suit le défilement natif de la page (pas de détournement de scroll), « aimantée » à chaque pièce ; `prefers-reduced-motion` respecté ; repli sans WebGL.
- **SEO** : voir LISEZMOI.txt §7. `PUBLIC_URL` pilote canonical, Open Graph, sitemap et données structurées (défaut `https://www.magalai.ch`).
- **Sécurité** : cookie admin signé HMAC (HttpOnly, SameSite=Strict), limiteur sur les formulaires, entrées assainies, aucune clé en clair (tout via `.env`).

- **Vente privée** : stock **lié** à la boutique par défaut (une seule ligne `produits.stock`, retenues + ventes mises à jour des deux côtés ; `events.stock_mode`, migration 002) ; allocation explicite en option ; copie isolée en répétition, réservations de 45 min expirées côté serveur, états réservation/préparation/paiement/remise séparés, paiements confirmés à la main, montants en centimes, idempotence, jetons hachés, rôles contrôlés côté serveur.

## Non testé en conditions réelles
Envoi SMTP vers un vrai serveur, paiement TWINT/carte, hébergement de production, rendu sur GPU réel et fluidité de la maquette 2 sur vrais appareils (tests faits sous Chrome headless/SwiftShader, donc lents par nature). Vente privée : iPhone/Android réels, terminal de paiement réel, charge réelle (voir `RECETTE-EVENEMENT.md`).
