// Recherche en langage naturel : « zircon vert », « boucles d'oreilles soirée », « créoles dorées moins de 60 », un prénom…
import { produits } from './store.js';

export const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[’']/g, ' ').replace(/[^a-z0-9<>=]+/g, ' ').replace(/\s+/g, ' ').trim();

// [facette, valeur, libellé, [expressions]]
const RULES = [
  ['matiere', 'or rose', 'Or rose', ['plaque or rose', 'or rose', 'rose gold']],
  ['matiere', 'argent 925', 'Argent 925', ['argent 925', '925', 'sterling', 'argent massif']],
  ['matiere', 'plaque or', 'Plaqué or 14 k', ['plaque or', 'plaquee or', 'plaque', 'plaquee', 'plaquees', '14k', '14 k', '14 carats', 'or 14']],
  ['matiere', 'acier', 'Acier inoxydable', ['acier', 'inox', 'inoxydable']],
  ['matiere', 'laiton', 'Laiton', ['laiton']],
  ['pierre', 'zircon', 'Zircon', ['zircon', 'zircons', 'strass', 'brillant', 'brillants', 'scintillant', 'scintillante', 'scintillantes']],
  ['pierre', 'perle', 'Perle', ['perle', 'perles', 'nacre', 'nacree', 'nacrees']],
  ['pierre', 'cristal', 'Cristal', ['cristal', 'cristaux']],
  ['couleur', 'vert', 'Vert', ['vert', 'verte', 'verts', 'vertes', 'emeraude', 'green', 'olive']],
  ['couleur', 'bleu', 'Bleu', ['bleu', 'bleue', 'bleus', 'bleues', 'topaze', 'saphir', 'blue', 'turquoise', 'indigo']],
  ['couleur', 'rose', 'Rose', ['rose', 'roses', 'pink']],
  ['couleur', 'rouge', 'Rouge', ['rouge', 'rouges', 'rubis', 'red']],
  ['couleur', 'blanc', 'Blanc / transparent', ['blanc', 'blanche', 'blancs', 'transparent', 'transparente', 'incolore', 'diamant', 'white']],
  ['couleur', 'jaune', 'Jaune', ['jaune', 'jaunes', 'citrine']],
  ['couleur', 'lilas', 'Lilas', ['lilas', 'violet', 'violette', 'mauve', 'amethyste', 'parme']],
  ['couleur', 'multicolore', 'Multicolore', ['multicolore', 'multicolores', 'arc en ciel', 'colore', 'coloree', 'colorees', 'colores']],
  ['couleur', 'or', 'Or', ['or', 'dore', 'doree', 'dores', 'dorees', 'gold']],
  ['couleur', 'argent', 'Argent', ['argent', 'argente', 'argentee', 'argentes', 'silver']],
  ['couleur', 'cuivre', 'Cuivre', ['cuivre', 'cuivree', 'cuivrees', 'bronze']],
  ['couleur', 'noir', 'Noir', ['noir', 'noire', 'noirs', 'noires', 'black']],
  ['couleur', 'orange', 'Orange', ['orange', 'oranges']],
  ['couleur', 'brun', 'Brun', ['brun', 'brune', 'bruns', 'marron', 'chocolat']],
  ['couleur', 'beige', 'Beige', ['beige', 'beiges', 'creme']],
  ['couleur', 'gris', 'Gris', ['gris', 'grise', 'grises']],
  ['type', 'creoles', 'Créoles & huggies', ['creole', 'creoles', 'huggie', 'huggies', 'anneau', 'anneaux', 'hoop', 'hoops', 'cercle', 'cercles', 'cerceau']],
  ['type', 'puces', 'Puces', ['puce', 'puces', 'stud', 'studs', 'clou', 'clous']],
  ['type', 'pendantes', 'Pendantes', ['pendante', 'pendantes', 'pendant', 'pendants', 'goutte', 'gouttes', 'drop', 'drops', 'longue', 'longues', 'chandelier']],
  ['type', 'grimpantes', 'Grimpantes', ['grimpante', 'grimpantes', 'climber', 'climbers', 'contour', 'remontante', 'remontantes']],
  ['type', 'statement', 'Statement', ['statement', 'xl', 'grande', 'grandes', 'imposante', 'imposantes', 'sculpturale', 'sculpturales', 'oversize', 'spectaculaire', 'spectaculaires', 'audacieuse', 'audacieuses', 'volume']],
  ['occasion', 'soiree', 'Soirée', ['soiree', 'soirees', 'sortie', 'sorties', 'fete', 'fetes', 'nuit', 'cocktail', 'diner', 'dinner', 'night', 'party', 'club']],
  ['occasion', 'evenement', 'Événement', ['evenement', 'evenements', 'mariage', 'mariages', 'ceremonie', 'temoin', 'bapteme', 'gala', 'reception', 'event']],
  ['occasion', 'cadeau', 'Cadeau', ['cadeau', 'cadeaux', 'offrir', 'noel', 'saint valentin', 'valentin', 'fete des meres', 'anniversaire', 'surprise', 'gift']],
  ['occasion', 'quotidien', 'Au quotidien', ['quotidien', 'tous les jours', 'basique', 'basiques', 'daily', 'everyday', 'casual']],
  ['occasion', 'bureau', 'Au bureau', ['bureau', 'travail', 'professionnel', 'professionnelle', 'discret', 'discrete', 'sobre', 'office']],
  ['collection', 'essentielles', 'Les Essentielles', ['essentielle', 'essentielles', 'essentiel', 'essentiels']],
  ['collection', 'eclatantes', 'Les Éclatantes', ['eclatante', 'eclatantes', 'eclat']],
  ['collection', 'precieuses', 'Les Précieuses', ['precieuse', 'precieuses', 'precieux']],
  ['collection', 'audacieuses', 'Les Audacieuses', ['audacieuse', 'audacieuses', 'audacieux', 'audace', 'oser', 'osee', 'osees']],
  ['collection', 'nomades', 'Les Nomades', ['nomade', 'nomades', 'africaine', 'africaines', 'africain', 'afrique', 'ethnique', 'ethno', 'boheme', 'tribal', 'artisanal']],
];
const STOP = new Set(['boucle', 'boucles', 'oreille', 'oreilles', 'd', 'de', 'des', 'du', 'la', 'le', 'les', 'l', 'un', 'une', 'pour', 'en', 'a', 'au', 'aux', 'et', 'avec', 'sur', 'mes', 'mon', 'ma', 'je', 'cherche', 'veux', 'bijou', 'bijoux', 'elle', 'ou', 'qui', 'chf', 'francs', 'fr', 'moins', 'plus', 'entre']);
const PHRASES = RULES.flatMap(([f, v, l, ph]) => ph.map((p) => ({ f, v, l, p }))).sort((a, b) => b.p.length - a.p.length);

export const EXEMPLES = ['zircon vert', 'boucles d’oreilles soirée', 'créoles dorées', 'perles', 'argent 925', 'cadeau moins de 60', 'audacieuses', 'grimpantes'];

function lev1(a, b) { // distance de Levenshtein ≤ 1 ?
  if (a === b) return true; const la = a.length, lb = b.length; if (Math.abs(la - lb) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < la && j < lb) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (la > lb) i++; else if (lb > la) j++; else { i++; j++; } }
  return d + (la - i) + (lb - j) <= 1;
}

export function parse(q) {
  let s = ' ' + norm(q) + ' ';
  const filtres = []; const prix = {};
  let m;
  if ((m = /\bentre (\d{2,4}) et (\d{2,4})\b/.exec(s))) { prix.min = +m[1]; prix.max = +m[2]; s = s.replace(m[0], ' '); }
  if ((m = /(?:\bmoins de|\bsous|\bjusqu a|\bmax|<=?)\s*(\d{2,4})\b/.exec(s))) { prix.max = +m[1]; s = s.replace(m[0], ' '); }
  if ((m = /(?:\bplus de|\bau dessus de|>=?)\s*(\d{2,4})\b/.exec(s))) { prix.min = +m[1]; s = s.replace(m[0], ' '); }
  for (const r of PHRASES) {
    const re = new RegExp(`(?<=\\s)${r.p.replace(/ /g, '\\s+')}(?=\\s)`);
    if (re.test(s)) { s = s.replace(re, ' '); if (!filtres.some((x) => x.f === r.f && x.v === r.v)) filtres.push({ f: r.f, v: r.v, l: r.l }); }
  }
  const libres = s.split(' ').filter((t) => t && !STOP.has(t) && !/^\d+$/.test(t));
  return { filtres, libres, prix: (prix.min != null || prix.max != null) ? prix : null };
}

const matchFacet = (p, f, v) => {
  const mat = norm(p.matiere);
  switch (f) {
    case 'collection': return p.collection === v;
    case 'type': return p.type === v;
    case 'couleur': return (p.couleurs || []).includes(v);
    case 'pierre': return p.pierre === v || (v === 'perle' && (p.couleurs || []).includes('perle')) || mat.includes(v);
    case 'occasion': return (p.occasions || []).includes(v);
    case 'matiere': return v === 'or rose' ? /or rose/.test(mat) : v === 'plaque or' ? /plaque or(?! rose)/.test(mat) : mat.includes(v.split(' ')[0]);
    default: return true;
  }
};
const texte = (p) => norm([p.nom, p.description, p.personnalite, p.matiere, p.pierre].join(' '));
function freeScore(p, t) {
  const n = norm(p.nom);
  if (n === t) return 100; if (n.startsWith(t)) return 70; if (t.length >= 4 && lev1(n, t)) return 45;
  if (t.length >= 3 && texte(p).split(' ').some((w) => w.startsWith(t))) return 15;
  return 0;
}

/** Recherche. Retourne { items, filtres, libres, prix, relaxe } */
export function search(q, base = produits()) {
  const { filtres, libres, prix } = parse(q);
  const groups = {}; for (const f of filtres) (groups[f.f] ||= []).push(f.v);
  const run = (gs, lib, px) => base.map((p) => {
    for (const [f, vals] of Object.entries(gs)) if (!vals.some((v) => matchFacet(p, f, v))) return null;
    if (px && ((px.min != null && p.prix < px.min) || (px.max != null && p.prix > px.max))) return null;
    let score = Object.keys(gs).length * 10;
    for (const t of lib) { const s = freeScore(p, t); if (!s) return null; score += s; }
    return { p, score };
  }).filter(Boolean);
  let out = run(groups, libres, prix), relaxe = false;
  if (!out.length && (filtres.length || libres.length || prix)) {
    relaxe = true;
    out = run(groups, [], prix);                                                   // sans les mots libres
    const keys = Object.keys(groups);
    for (let i = keys.length - 1; !out.length && i >= 0; i--) { const g = { ...groups }; delete g[keys[i]]; out = run(g, [], prix); } // puis en retirant des critères
    if (!out.length && prix) out = run({}, [], null);
    if (!out.length && libres.length) out = base.map((p) => ({ p, score: Math.max(...libres.map((t) => freeScore(p, t)), 0) })).filter((x) => x.score > 0);
  }
  out.sort((a, b) => b.score - a.score || (b.p.stock > 0) - (a.p.stock > 0) || (b.p.nouveau - a.p.nouveau));
  return { items: out.map((x) => x.p), filtres, libres, prix, relaxe };
}

/** Prénoms qui commencent par / ressemblent à la saisie (autocomplétion) */
export function suggestNoms(q, n = 5) {
  const t = norm(q); if (t.length < 1) return [];
  return produits().map((p) => ({ p, n: norm(p.nom) })).filter((x) => x.n.startsWith(t) || (t.length >= 4 && lev1(x.n, t))).slice(0, n).map((x) => x.p);
}

/** Facettes de la page boutique : valeurs présentes dans le catalogue, avec compteurs */
export function facettes(list = produits()) {
  const count = (fn) => { const m = new Map(); for (const p of list) for (const v of fn(p)) m.set(v, (m.get(v) || 0) + 1); return m; };
  return {
    type: count((p) => [p.type]), couleur: count((p) => p.couleurs || []), occasion: count((p) => p.occasions || []),
    matiere: count((p) => { const m = norm(p.matiere); const r = []; if (/argent 925|argent/.test(m) && !/plaque/.test(m)) r.push('argent 925'); if (/plaque or(?! rose)/.test(m)) r.push('plaque or'); if (/or rose/.test(m)) r.push('or rose'); if (/acier/.test(m)) r.push('acier'); if (/laiton/.test(m)) r.push('laiton'); return r; }),
  };
}
export const LABELS = {
  type: { creoles: 'Créoles & huggies', puces: 'Puces', pendantes: 'Pendantes', grimpantes: 'Grimpantes', statement: 'Statement' },
  matiere: { 'argent 925': 'Argent 925', 'plaque or': 'Argent plaqué or 14 k', 'or rose': 'Argent plaqué or rose 14 k', acier: 'Acier inoxydable', laiton: 'Laiton doré' },
  occasion: { cadeau: 'Cadeau', soiree: 'Soirée', evenement: 'Événement', quotidien: 'Au quotidien', bureau: 'Au bureau' },
  couleur: { or: 'Or', argent: 'Argent', blanc: 'Blanc / transparent', vert: 'Vert', bleu: 'Bleu', rose: 'Rose', rouge: 'Rouge', jaune: 'Jaune', lilas: 'Lilas', multicolore: 'Multicolore', perle: 'Perle', cuivre: 'Cuivre', noir: 'Noir', orange: 'Orange', brun: 'Brun', beige: 'Beige', gris: 'Gris' },
};
export const COULEURS_HEX = { or: '#E4C25E', argent: '#C9CED3', blanc: '#FFFFFF', vert: '#3f8f5b', bleu: '#5a8fcb', rose: '#e9a0b4', rouge: '#b3202f', jaune: '#f1d65a', lilas: '#b79ad6', multicolore: 'conic-gradient(#e9a0b4, #f1d65a, #3f8f5b, #5a8fcb, #b79ad6, #e9a0b4)', perle: '#f3ece0', cuivre: '#b87333', noir: '#1c1a1a', orange: '#e8892f', brun: '#7a4a2b', beige: '#e6d5b8', gris: '#9a9a9a' };
export function matchesMatiere(p, v) { return matchFacet(p, 'matiere', v); }
