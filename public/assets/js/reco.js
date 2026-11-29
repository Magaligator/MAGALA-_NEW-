// Recommandations « Pour vous » (façon Zalando) : on apprend de ce que la visiteuse regarde, aime et met au panier
import { state, produits, bySlug, hasProfile } from './store.js';

const attrs = (p) => [`c:${p.collection}`, `t:${p.type}`, ...(p.pierre ? [`p:${p.pierre}`] : []), ...(p.couleurs || []).map((c) => `k:${c}`), ...(p.occasions || []).map((o) => `o:${o}`)];

function profile() {
  const w = new Map();
  const add = (slug, k) => { const p = bySlug(slug); if (p) for (const a of attrs(p)) w.set(a, (w.get(a) || 0) + k); };
  state.seen.forEach((s, i) => add(s, Math.max(.6, 2 - i * .12)));
  state.favs.forEach((s) => add(s, 4));
  state.cart.forEach((l) => add(l.slug, 5));
  for (const c of state.prefs.collections) w.set(`c:${c}`, (w.get(`c:${c}`) || 0) + 6);
  for (const c of state.prefs.couleurs) w.set(`k:${c}`, (w.get(`k:${c}`) || 0) + 5);
  for (const o of state.prefs.occasions) w.set(`o:${o}`, (w.get(`o:${o}`) || 0) + 5);
  return w;
}

/** Pièces proches de `base` (même collection / pierre / occasions…) */
export function similaires(base, n = 6) {
  const a0 = new Set(attrs(base));
  return produits().filter((p) => p.slug !== base.slug).map((p) => ({ p, s: attrs(p).reduce((s, a) => s + (a0.has(a) ? (a.startsWith('c:') ? 3 : a.startsWith('o:') ? 1.5 : 1) : 0), 0) + (p.stock > 0 ? 1 : -3) }))
    .sort((x, y) => y.s - x.s).slice(0, n).map((x) => x.p);
}

/** Sélection personnalisée ; sans profil : nouveautés + pièces vedettes */
export function pourVous(n = 8, exclure = []) {
  const ex = new Set([...exclure, ...state.cart.map((l) => l.slug)]);
  const list = produits().filter((p) => !ex.has(p.slug) && p.stock > 0);
  if (!hasProfile()) return list.sort((a, b) => (b.nouveau - a.nouveau) || (b.vedette - a.vedette)).slice(0, n);
  const w = profile();
  const seen = new Set(state.seen.slice(0, 4));
  return list.map((p) => ({ p, s: attrs(p).reduce((s, a) => s + (w.get(a) || 0), 0) / Math.sqrt(attrs(p).length) + (p.nouveau ? .8 : 0) - (seen.has(p.slug) ? 3 : 0) }))
    .sort((a, b) => b.s - a.s).slice(0, n).map((x) => x.p);
}
export const recemmentVues = (n = 8, sauf = null) => state.seen.filter((s) => s !== sauf).map(bySlug).filter(Boolean).slice(0, n);
