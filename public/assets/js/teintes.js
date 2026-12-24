// Couleurs d'une pièce (10/12/2026) — module SANS dépendance, partagé par le site (pastilles) et le serveur (validation de la couleur
//  choisie dans les paniers et les commandes). Les couleurs sont déduites des libellés des photos (« Blanc », « Portée — noire »…).
const TEINTES = [
  ['or-rose', 'Or rose', '#E2AD96', /or rose/],
  ['argent', 'Argent', '#C9CCD3', /argent/],
  ['or', 'Doré', '#D2AE4F', /\bdor[ée]|^or\b/],
  ['blanc', 'Blanc', '#F7F3EA', /\bblanc|\bblanche/],
  ['noir', 'Noir', '#1E1B1B', /\bnoire?\b/],
  ['bleu', 'Bleu', '#3E6DB5', /\bbleue?\b/],
  ['rouge', 'Rouge', '#A3202E', /\brouge/],
  ['vert', 'Vert', '#2E6A4F', /\bverte?\b/],
  ['multi', 'Multicolore', 'conic-gradient(#d9534f, #f0ad4e, #5cb85c, #5bc0de, #7a5cc0, #d9534f)', /multicolore/],
];
/** Ordre voulu des couleurs d'une pièce (24/12/2026, demande de Magali) : la première est celle qu'on voit en premier dans la galerie et sur la carte,
 *  même si elle est épuisée (la fiche la marque « Épuisée » et les autres couleurs restent à un clic). Anissa : blanc, noir, bleu, puis les colorés. */
export const ORDRE_COULEURS = { anissa: ['blanc', 'noir', 'bleu', 'multi'] };
const cleImage = (im) => TEINTES.find((x) => x[3].test(String(im?.label || '').toLowerCase()))?.[0] ?? null;
/** Photos rangées selon ORDRE_COULEURS (vues d'abord, photos portées ensuite) ; sans ordre défini pour la pièce : inchangées */
export function imagesOrdonnees(p, images) {
  const o = ORDRE_COULEURS[p?.slug]; const L = images || []; if (!o) return L;
  const rang = (im) => { const r = o.indexOf(cleImage(im)); return r < 0 ? o.length : r; }; const porte = (im) => (/^porte/.test(im.id || '') ? 1 : 0);
  return L.map((im, i) => [im, i]).sort((a, b) => porte(a[0]) - porte(b[0]) || rang(a[0]) - rang(b[0]) || a[1] - b[1]).map((x) => x[0]);
}
/** Clés des couleurs épuisées d'une pièce (« blanc »…) : champ couleursEpuisees (liste ou JSON), géré dans l'espace admin */
export function cleEpuisees(p) {
  let l = p?.couleursEpuisees ?? p?.couleurs_epuisees; if (typeof l === 'string') { try { l = JSON.parse(l || '[]'); } catch { l = []; } }
  return Array.isArray(l) ? l.map((x) => String(x).toLowerCase()) : [];
}
export function teintes(p) {
  const images = typeof p.images === 'string' ? JSON.parse(p.images || '[]') : p.images;
  const groupes = new Map();
  (images || []).forEach((im) => {
    const l = String(im.label || '').toLowerCase(); const t = TEINTES.find((x) => x[3].test(l)); if (!t) return;
    let g = groupes.get(t[0]); if (!g) { g = { cle: t[0], nom: t[1], fond: t[2], vues: [], porte: null }; groupes.set(t[0], g); }
    if (/^porte/.test(im.id || '')) g.porte ||= im; else g.vues.push(im);
  });
  const L = [...groupes.values()].filter((g) => g.vues.length || g.porte);
  const ep = cleEpuisees(p); L.forEach((g) => { g.epuisee = ep.includes(g.cle); });
  return L.length > 1 ? L : [];
}
/** Photos d'une pièce sans celles d'une couleur épuisée (boutique, cartes, vente privée) */
export function imagesVisibles(p) {
  const images = typeof p.images === 'string' ? JSON.parse(p.images || '[]') : (p.images || []); const ep = cleEpuisees(p); if (!ep.length) return images;
  const voir = images.filter((im) => { const t = TEINTES.find((x) => x[3].test(String(im.label || '').toLowerCase())); return !(t && ep.includes(t[0])); });
  return voir.length ? voir : images;   // jamais une fiche sans photo
}
/** Couleurs encore proposées à la vente (les épuisées restent connues pour l'historique des commandes, mais ne se choisissent plus) */
export function teintesDispo(p) { const L = teintes(p).filter((t) => !t.epuisee); return L.length > 1 ? L : []; }
/** La couleur « nom » de cette pièce est-elle épuisée ? */
export function couleurEpuisee(p, nom) { const n = String(nom || '').trim().toLowerCase(); return !!n && teintes(p).some((t) => t.epuisee && (t.nom.toLowerCase() === n || t.cle === n)); }
/** Couleur choisie, telle qu'elle figure sur les commandes (« Bleu ») — '' si la pièce n'a qu'une couleur ou si le nom est inconnu */
export function couleurDe(p, nom) {
  const n = String(nom || '').trim().toLowerCase(); if (!n) return '';
  return teintes(p).find((t) => t.nom.toLowerCase() === n || t.cle === n)?.nom || '';
}
