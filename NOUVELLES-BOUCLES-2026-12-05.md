# Nouvelles boucles (photos ivoire) — 5 décembre 2026

Base : dépôt GitHub Magaligator/MAGALA-_NEW- (état du 29/11, commit 1a50e0d). Rien n'est poussé.

- Photos : `public/assets/img/ivoire/<prénom>/` (ensemble, mini, vue-1…) — fond ramené à #EFE2D8 (239,226,216), format 4:5.
- Pièces : Cataleya, Claire (mise en vente : CHF 40), Elisabeth (Précieuses, argent rhodié, prix provisoire CHF 110), Fifi, Hermès, Kimia (inactive : prix 0, matière ivoire à confirmer), Laura, Lucie, Magali (→ Éclatantes), Mété (4 vues dont l'arrière), Ramatou, Yara.
- Non intégré : « spirales-argentees » (dossier sans prénom), « pendantes-noires-pois-blancs » (pas dans la liste fournie).
- Slider d'accueil « Pièces phares » : inchangé (photos BO-001/002/003).
- CSS : règle `img[src*="/ivoire/"]` dans assets/css/ambiance.css. Test listing : 44 → 45 pièces actives.
- Nayla (CHF 90, sans photo) et Elisabeth : prix PROVISOIRES posés le 05/12, mises en vente.
- Lilianne (CHF 75) et Rochelle (CHF 85) ajoutées (Nomades, prix provisoires). Accueil : emblème de chaque collection = photo ivoire (Lucie, Mété, Elisabeth, Laura, Rochelle), CSS .col-carte dans ambiance.css.
- Fonds unifiés + ombres retirées sur tout le site : photos ivoire retraitées (14 modèles), visuels du slider (BO-001..003) retraités en place, CSS : fond #EFE2D8 plat et sans ombre portée derrière toutes les cartes/fiches (photos détourées incluses). Réglages par photo (Elisabeth, Rochelle, Lilianne : blanc/cauri/bois protégés).
- BO-003 (Daniela) = même pièce que le dossier « spirales-argentees » : probablement Daniela, à confirmer.

## Ajout du 7 décembre 2026 (dossier « Magalai plateforme 2026-12-07_12h59 »)

Source : `Photos boucles /studio_magalai_images_ivoire/<prénom - collection>`. Même rendu qu'au 05/12 : fond #EFE2D8 uni, sans ombre, 4:5 (1000 × 1250), miniature 480 × 600. Outil réutilisable : `tools/photos_ivoire.py` (mode d'emploi en tête du fichier).

| Pièce | Vues | Changement |
|---|---|---|
| Kimia | 3 | **Vraies photos** (pendantes noires à pois blancs, perle blanche). Les spirales multicolores attribuées à Kimia par erreur le 05/12 sont retirées. Pièce toujours inactive (prix 0). |
| Mété | 5 | + la photo du dos (dossier Mété) en vue 4. |
| Camila | 4 | Gouttes pavées (remplace l'étoile argentée provisoire). |
| Daniela | 7 | 4 vues finition dorée + 3 vues finition argentée. Le slider « Pièces phares » garde ses photos BO-003. |
| Eva | 6 | Pendantes à miroir et perles (remplace la coque dorée provisoire). |
| Jessica | 2 | Spirales nacrées (remplace le triangle argenté provisoire). |
| Nat | 4 | Dossier « Nathalie » : créoles roses et dorées (remplace la fleur argentée provisoire). |
| Soraia | 2 | Version rouge (remplace la coque dorée provisoire). |
| Lilianne, Rochelle | — | Fichiers identiques à ceux déjà en ligne depuis le 05/12 : rien à changer. |

**Décisions de Magali (07/12 après-midi)** :
- Daniela → **Les Nomades** ; Eva reste dans **Les Audacieuses**.
- Les créoles roses (ex-« Nat », dossier « Nathalie ») deviennent **Seli**, Les Essentiels (MG-047, type corrigé en « créoles », comme l'indiquent ses données). Photos : `ivoire/seli/`.
- **Patricia** devient **Nathalie** (MG-030, Les Précieuses, photos `produits/nathalie/`).
- Les anciennes adresses `/produit/nat` et `/produit/patricia` renvoient vers les nouvelles (301).
- **Camila** : texte réécrit d'après les photos (goutte ajourée, pierres lilas, vert olive et champagne) ; couleurs du filtre : lilas, vert, or.
- Le nom de listing (`nomSource`) reste inchangé, pour que l'import du listing retrouve les pièces. À noter : le listing contient aussi « Solange - Seli » (Solange, pièce inactive), non modifiée.
