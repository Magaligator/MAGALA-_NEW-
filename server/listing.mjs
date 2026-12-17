// Import du listing fourni (Magalai_module_complet.zip → data/private/listing-2026-11-28/catalogue.json)
// Règles : on ne devine rien. Une caractéristique n'est renseignée que si le listing la nomme ; sinon elle reste « à valider ».
// Aucune dépendance, aucun accès base ici (testable seul) : l'écriture en base est dans tools/import-listing.mjs.
import { slugify } from './catalogue.mjs';

export const COLLECTION_IDS = {
  'Les Essentiels': 'essentielles', 'Les Essentielles': 'essentielles', 'Les Éclatantes': 'eclatantes', 'Les Précieuses': 'precieuses',
  'Les Audacieuses': 'audacieuses', 'Les Nomades': 'nomades',
};

/** Rapprochements nom du listing → prénom existant, quand les deux écritures diffèrent (à confirmer par Magali). */
export const ALIAS_PROBABLES = { 'Agnie (Tantine)': 'Tantine Agnie', 'Nat W- Nathalie': 'Nat W' };

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// vocabulaire de couleurs du site (voir public/assets/js/search.js) ; mot du listing → identifiant
const COULEURS = [
  [/\bblanc(?:he|s|hes)?\b/, 'blanc'], [/\brose(?:s)?\b/, 'rose'], [/\bbleu(?:e|s|es)?\b/, 'bleu'], [/\bturquoise\b/, 'bleu'],
  [/\bvert(?:e|s|es)?\b/, 'vert'], [/\brouge(?:s)?\b/, 'rouge'], [/\bviolet(?:te|s|tes)?\b/, 'lilas'], [/\bnoir(?:e|s|es)?\b/, 'noir'],
  [/\borange(?:s)?\b/, 'orange'], [/\bbrun(?:e|s|es)?\b/, 'brun'], [/\bbeige(?:s)?\b/, 'beige'], [/\bmulticolore(?:s)?\b/, 'multicolore'],
  [/\bgris(?:e|es)?\b/, 'gris'], [/\bjaune(?:s)?\b/, 'jaune'],
];

/**
 * Découpe la ligne « détails » du listing en champs. Tout ce qui n'est pas reconnu reste dans `details` (texte d'origine).
 * @returns {{matiere:string|null, finition:string|null, pierre:string|null, couleurs:string[], dimensions:string|null, poids:string|null, details:string|null}}
 */
export function parseDetails(raw) {
  const out = { matiere: null, finition: null, pierre: null, couleurs: [], dimensions: null, poids: null, details: null };
  if (!raw || !String(raw).trim()) return out;
  const text = String(raw).trim();
  out.details = text;
  const t = norm(text).replace(/\(orthographe source[^)]*\)/g, '');
  const mat = [];
  const add = (label) => { if (!mat.includes(label)) mat.push(label); };
  if (/acier inoxydable/.test(t)) add('Acier inoxydable');
  if (/rhodium/.test(t)) add('Rhodium');
  if (/ivoire/.test(t)) add('Ivoire (nature à confirmer)');
  if (/\bargent plaque or 14k ou or rose 14k\b/.test(t)) add('Argent plaqué or 14 k ou or rose 14 k');
  else if (/\bargent plaque or 14k ou argent\b/.test(t)) add('Argent plaqué or 14 k ou argent');
  else if (/\bargent plaque or\b/.test(t)) add('Argent plaqué or');
  else if (/(^|[;,]\s*)argent(\s*[;,]|$)/.test(t)) add('Argent');
  if (/(^|[;,]\s*)plaque or\b/.test(t) && !mat.some((m) => /plaqué/.test(m))) add('Plaqué or');
  if (/\bmetal dore\b/.test(t)) add('Métal');
  if (/pierre synthetique/.test(t)) add('Pierre synthétique');
  if (/\bperles?\b/.test(t)) add(/\bperles\b/.test(t) ? 'Perles' : 'Perle');
  if (/\bcauris?\b/.test(t)) add('Cauris');
  if (/zircon/.test(t)) add('Zircon');
  out.matiere = mat.length ? mat.join(', ') : null;
  if (/zircon/.test(t)) out.pierre = 'zircon'; else if (/\bperles?\b/.test(t)) out.pierre = 'perle';

  const fin = [];
  if (/\bdor[ée]e?s?\b/.test(t) || /\bdore(e|s|es)?\b/.test(t)) fin.push('Doré');
  if (/\bargent[ée]e?s?\b/.test(t) || /\bargente(e|s|es)?\b/.test(t)) fin.push('Argenté');
  out.finition = fin.length ? fin.join(' et ').replace('Doré et Argenté', 'Doré et argenté') : null;

  // couleurs de pierres / de motifs ; « or rose 14 k » est un métal, pas une couleur de pierre
  const tc = t.replace(/\bor rose 14k\b/g, ' ');
  const col = [];
  for (const [re, id] of COULEURS) if (re.test(tc) && !col.includes(id)) col.push(id);
  if (/\bdore|plaque or|\bor\b/.test(tc) && !col.includes('or')) col.unshift('or');
  if (/\bargent/.test(tc) && !col.includes('argent')) col.push('argent');
  out.couleurs = col;

  const dim = /diametre\s+(\d+(?:[.,]\d+)?)\s*mm/.exec(t);
  if (dim) out.dimensions = `Diamètre ${dim[1].replace('.', ',')} mm`;
  const g = /(?:^|[\s,;])(\d+(?:[.,]\d+)?)\s*g\b/.exec(t);
  if (g) out.poids = `${g[1].replace('.', ',')} g`;
  return out;
}

/** Champs d'un produit déduits d'une ligne du listing. `existant` = produit déjà au catalogue (ou null). */
export function fromListing(entry, existant = null) {
  const det = parseDetails(entry.details);
  const aValider = [];
  aValider.push('prix');                                                  // aucun prix n'est dans le listing
  const sansDetails = !det.details;
  if (sansDetails) aValider.push('caractéristiques');
  if (!entry.description) aValider.push('description');
  if (entry.stock == null) aValider.push('stock');
  if (!entry.collection) aValider.push('collection');
  if (entry.review_required) aValider.push('relecture');
  if (/ivoire/i.test(entry.details || '')) aValider.push('matière (ivoire)');
  return {
    refListing: entry.sku,
    collection: COLLECTION_IDS[entry.collection] || null,
    stockListing: entry.stock,                       // null = quantité inconnue (≠ 0)
    description: entry.description || null,
    ...det,
    sansDetails,
    aValider,
  };
}

/** Plan de rapprochement : pour chaque ligne du listing, le produit existant (par nom exact, puis alias probables). */
export function rapprocher(listing, produits) {
  const parNom = new Map(produits.map((p) => [norm(p.nomSource || p.nom), p]));
  const plan = []; const utilises = new Set();
  for (const e of listing) {
    let p = parNom.get(norm(e.name)), via = 'nom exact';
    if (!p && ALIAS_PROBABLES[e.name]) { p = parNom.get(norm(ALIAS_PROBABLES[e.name])); via = 'alias probable (à confirmer)'; }
    if (p && utilises.has(p.slug)) { p = null; }
    if (p) utilises.add(p.slug);
    plan.push({ entry: e, produit: p || null, via: p ? via : 'nouveau' });
  }
  return plan;
}

/** Produit à créer pour une ligne sans correspondance : INACTIF tant que le prix n'est pas validé, stock = quantité du listing. */
export function nouveauProduit(entry, ref, ordre) {
  const f = fromListing(entry, null);
  const nom = entry.name;
  return {
    ref, slug: slugify(nom), nom, nomSource: entry.name, collection: f.collection || 'essentielles',
    type: null, prix: 0, stock: f.stockListing ?? 0, nouveau: false, vedette: false, actif: false, ordre, provisoire: true,
    matiere: f.matiere, pierre: f.pierre, finition: f.finition, couleurs: f.couleurs, occasions: [],
    description: f.description || '', personnalite: '', dimensions: f.dimensions, poids: f.poids, fermoir: null,
    details: f.details, refListing: f.refListing, aValider: [...new Set([...f.aValider, 'prix', 'photos', 'type', 'occasions'])], images: [],
  };
}
