// Guide « Quelle paire pour quelle envie ? » : une seule source pour la page Boutique et la section IV de la page Histoire
// (rendu serveur pour Google ; le navigateur le reconstruit seulement en aperçu statique, sans serveur).
// Chaque modèle cité est cliquable, avec sa petite photo. Les modèles sont des pièces du catalogue (prénom, type : voir data/catalogue.json).
export const GUIDE_PAIRE = [
  { titre: 'Créoles', texte: 'Elles encadrent le visage et se portent du matin au soir : le geste libre et facile.', modeles: ['yara'] },
  { titre: 'Puces', texte: 'Légères et discrètes, elles suivent toutes les tenues et s’associent à d’autres bijoux.', modeles: ['christel'] },
  { titre: 'Pendantes', texte: 'Elles bougent avec vous, allongent le cou et donnent du mouvement à la silhouette.', modeles: ['natalia'] },
  { titre: 'Statement', texte: 'La pièce qui s’impose : une seule suffit à faire la tenue.', modeles: ['cleopatre', 'soraia'] },
];
export const GUIDE_PAIRE_FIN = 'Chaque univers a sa matière : les Éclatantes jouent avec le zircon, les Précieuses avec l’argent et le plaqué or 14 k, les Audacieuses et les Nomades avec des pièces africaines, et les Essentielles avec l’élégance du quotidien.';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const petite = (src) => String(src || '').replace(/ensemble\.webp$/, 'mini.webp');   // vignette légère (12 Ko, affichée à 72 px)

/**
 * @param {Array} produits  pièces du catalogue public (slug, nom, images)
 * @param {{url:(slug:string)=>string, img:(src:string)=>string}} f  adresse d'une fiche et d'une photo (serveur : « /produit/x », « /assets/… »)
 * @returns {string} le contenu du guide : une entrée par type de boucle, puis la phrase sur les matières
 */
export function guidePaireCorps(produits, f) {
  const par = new Map(produits.map((p) => [p.slug, p]));
  const lien = (p) => `<a class="ut-mod" href="${esc(f.url(p.slug))}"><span class="ut-mod-img">${p.images?.[0]?.src ? `<img src="${esc(f.img(petite(p.images[0].src)))}" alt="Boucles d’oreilles ${esc(p.nom)}" width="72" height="90" loading="lazy" decoding="async">` : ''}</span><b>${esc(p.nom)}</b></a>`;
  const items = GUIDE_PAIRE.map((g) => {
    const m = g.modeles.map((s) => par.get(s)).filter((p) => p && p.actif !== false);
    return `<div class="ut-item"><h3>${esc(g.titre)}</h3><p>${esc(g.texte)}</p>${m.length ? `<p class="ut-modele"><i>${m.length > 1 ? 'Nos modèles :' : 'Notre modèle :'}</i>${m.map(lien).join('<span class="ut-ou" data-i18n-done>ou</span>')}</p>` : ''}</div>`;
  }).join('');
  return `${items}<p class="ut-fin">${esc(GUIDE_PAIRE_FIN)}</p>`;
}
/** Page Boutique : bloc deux colonnes (titre à gauche, guide à droite), comme le texte d'un univers. */
export const guidePaireBoutique = (produits, f) => `<div class="univers-texte seo-texte guide-paire"><div class="ut-tete"><span class="kicker">Choisir sa paire</span><h2>Quelle paire pour <em>quelle envie ?</em></h2></div><div class="ut-corps">${guidePaireCorps(produits, f)}</div></div>`;
/** Page Histoire, section IV : même contenu, dans la colonne de droite. */
export const guidePaireHistoire = (produits, f) => `<span class="kicker">Choisir sa paire</span><h2 style="margin:1rem 0 1.2rem">Quelle paire pour <em>quelle envie ?</em></h2><div class="guide-paire guide-histoire">${guidePaireCorps(produits, f)}</div>`;
