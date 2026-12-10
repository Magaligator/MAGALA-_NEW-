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
export function teintes(p) {
  const images = typeof p.images === 'string' ? JSON.parse(p.images || '[]') : p.images;
  const groupes = new Map();
  (images || []).forEach((im) => {
    const l = String(im.label || '').toLowerCase(); const t = TEINTES.find((x) => x[3].test(l)); if (!t) return;
    let g = groupes.get(t[0]); if (!g) { g = { cle: t[0], nom: t[1], fond: t[2], vues: [], porte: null }; groupes.set(t[0], g); }
    if (/^porte/.test(im.id || '')) g.porte ||= im; else g.vues.push(im);
  });
  const L = [...groupes.values()].filter((g) => g.vues.length || g.porte);
  return L.length > 1 ? L : [];
}
/** Couleur choisie, telle qu'elle figure sur les commandes (« Bleu ») — '' si la pièce n'a qu'une couleur ou si le nom est inconnu */
export function couleurDe(p, nom) {
  const n = String(nom || '').trim().toLowerCase(); if (!n) return '';
  return teintes(p).find((t) => t.nom.toLowerCase() === n || t.cle === n)?.nom || '';
}
