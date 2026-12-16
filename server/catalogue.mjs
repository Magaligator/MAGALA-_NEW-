// Catalogue : mise en forme publique, recherche de base, utilitaires partagés
import { layoutName } from './brown-sugar.mjs';
import { cleEpuisees, imagesVisibles } from '../public/assets/js/teintes.js';

export const slugify = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const nameCache = new Map();
/** Prénom dessiné en Brown Sugar ({d,w,h,baseline,missing}) — mis en cache */
export function nomSvg(nom) {
  if (!nameCache.has(nom)) {
    const r = layoutName(nom);
    nameCache.set(nom, { d: r.d, w: r.w, h: r.h, baseline: r.baseline, missing: r.missing });
  }
  return nameCache.get(nom);
}

/** Ajoute le dessin du prénom ; retire tout champ interne éventuel (prix d'achat…) */
/** Matière affichable : la note interne « Ivoire (nature à confirmer) » ne sort jamais en public (la nature de la pierre n'est pas affirmée). */
export function matierePublique(m) {
  return String(m || '').split(',').map((x) => x.trim()).filter((x) => x && !/nature à confirmer/i.test(x)).join(', ');
}
export function publicProduct(p) {
  const { cout, notes_internes, nomSource, provisoire, aValider, refListing, prixModifieLe, couleursEpuisees, ...rest } = p;   // prixModifieLe, couleursEpuisees : admin seulement
  const out = { ...rest, nomSvg: nomSvg(p.nom) };
  // couleur épuisée (16/12/2026) : ses photos, sa pastille et son filtre disparaissent partout dans la boutique
  const ep = cleEpuisees(p); if (ep.length) { out.images = imagesVisibles(p); if (Array.isArray(out.couleurs)) out.couleurs = out.couleurs.filter((c) => !ep.includes(String(c).toLowerCase())); }
  if (out.matiere != null) out.matiere = matierePublique(out.matiere);
  if (out.details != null) out.details = String(out.details).replace(/\s*\((?:nature à confirmer)\)/gi, '').replace(/^pierre en ivoire,?\s*/i, '').trim();
  return out;
}

export function publicCatalogue(cat, extra = {}) {
  return {
    devise: cat.devise || 'CHF',
    collections: (cat.collections || []).map((c) => ({ ...c, nomSvg: nomSvg(c.nom.replace(/^Les /i, 'Les ')) })),
    produits: (cat.produits || []).filter((p) => p.actif !== false).map(publicProduct),
    ...extra,
  };
}

export function brandData() {
  const pick = (r) => ({ d: r.d, w: r.w, h: r.h, baseline: r.baseline });
  return { logo: pick(layoutName('MAGALAÏ')), ecrin: pick(layoutName('ÉCRIN')) };
}

/** Catégories d'occasions affichées sur le site */
export const OCCASIONS = [
  { id: 'cadeau', nom: 'Cadeaux', accroche: 'Pour lui dire qu’elle compte' },
  { id: 'soiree', nom: 'Soirées', accroche: 'Quand la nuit commence tard' },
  { id: 'evenement', nom: 'Événements', accroche: 'Mariages, cocktails, grandes dates' },
  { id: 'quotidien', nom: 'Au quotidien', accroche: 'Du matin au soir' },
  { id: 'bureau', nom: 'Au bureau', accroche: 'Élégance discrète' },
];
