// État de la boutique : catalogue, panier, favoris, pièces vues, préférences (tout en localStorage)
import { loadCatalogue, asset } from './api.js';
import { teintes, couleurDe } from './teintes.js';

const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } },
};
export const state = { cat: null, cart: [], favs: [], seen: [], prefs: { collections: [], couleurs: [], occasions: [] }, cadeau: { actif: false, message: '', de: '' }, ecrins: 0 };
const bus = new EventTarget();
export const on = (evt, fn) => bus.addEventListener(evt, fn);
const emit = (evt, detail) => bus.dispatchEvent(new CustomEvent(evt, { detail }));

export async function init() {
  state.cat = await loadCatalogue();
  state.cart = LS.get('mg.cart', []).filter((l) => bySlug(l.slug));
  state.favs = LS.get('mg.favs', []).filter((s) => bySlug(s));
  state.seen = LS.get('mg.seen', []).filter((s) => bySlug(s));
  state.prefs = { ...state.prefs, ...LS.get('mg.prefs', {}) };
  state.cadeau = { ...state.cadeau, ...LS.get('mg.cadeau', {}) };
  state.ecrins = Math.max(0, Math.floor(Number(LS.get('mg.ecrins', 0))) || 0);
  state.ecrins = Math.max(0, Math.floor(Number(LS.get('mg.ecrins', 0))) || 0);
  // reprise du stock côté panier : on rabote les quantités au stock réel
  const vus = new Map(); for (const l of state.cart) { const p = bySlug(l.slug); const deja = vus.get(l.slug) || 0; l.qty = Math.max(0, Math.min(l.qty, p.stock - deja)); vus.set(l.slug, deja + l.qty); }
  state.cart = state.cart.filter((l) => l.qty > 0);
  // couleur épuisée depuis le dernier passage (ex. Anissa blanche) : la ligne quitte le panier
  state.cart = state.cart.filter((l) => { if (!l.couleur) return true; const T = teintes(bySlug(l.slug) || {}); return T.length < 2 || T.some((t) => t.nom === l.couleur); });
  return state;
}

export const produits = () => state.cat?.produits || [];
export const collections = () => state.cat?.collections || [];
export const bySlug = (s) => produits().find((p) => p.slug === s);
export const collection = (id) => collections().find((c) => c.id === id);
export const parCollection = (id) => produits().filter((p) => p.collection === id);
export const livraisons = () => state.cat?.livraison || [];
export const img = (p, i = 0, kind) => {
  const im = (p.images || [])[i] || (p.images || [])[0];
  if (!im) return '';
  return asset(kind === 'mini' && im.id === 'ensemble' ? im.src.replace('ensemble.webp', 'mini.webp') : im.src);
};

/** Photo d'une ligne du panier : celle de la couleur choisie (version 480 px), sinon la vignette habituelle */
export function imgLigne(l) {
  const t = l.couleur && teintes(l.p).find((x) => x.nom === l.couleur); const im = t && (t.vues[0] || t.porte);
  return im ? asset(im.src).replace(/(\/img\/ivoire\/.+)\.webp$/, '$1-480.webp') : img(l.p, 0, 'mini');
}
export { couleurDe }; export const teintesDe = (p) => teintes(p);

// ---- panier : une ligne = une création ET une couleur (10/12/2026 : « Anissa — Bleu » et « Anissa — Noir » sont deux lignes ;
//  le stock reste commun à la création, donc inCart(slug) additionne toutes ses couleurs)
const meme = (l, slug, couleur) => l.slug === slug && (l.couleur || '') === (couleur || '');
export const inCart = (slug) => state.cart.filter((l) => l.slug === slug).reduce((n, l) => n + l.qty, 0);
export const qtyLigne = (slug, couleur = '') => state.cart.find((l) => meme(l, slug, couleur))?.qty || 0;
export const resteDispo = (slug) => Math.max(0, (bySlug(slug)?.stock || 0) - inCart(slug));
export function addToCart(slug, qty = 1, couleur = '') {
  const p = bySlug(slug); if (!p) return { ok: false, raison: 'inconnu' };
  const dispo = p.stock - inCart(slug);
  if (dispo <= 0) return { ok: false, raison: p.stock === 0 ? 'epuise' : 'max' };
  const n = Math.min(qty, dispo);
  const l = state.cart.find((x) => meme(x, slug, couleur));
  if (l) l.qty += n; else state.cart.push(couleur ? { slug, couleur, qty: n } : { slug, qty: n });
  persistCart(); emit('cart', { slug, ajout: n });
  return { ok: true, n, limite: n < qty };
}
export function setQty(slug, qty, couleur = '') {
  const p = bySlug(slug); const l = state.cart.find((x) => meme(x, slug, couleur)); if (!l || !p) return;
  l.qty = Math.max(0, Math.min(qty, p.stock - (inCart(slug) - l.qty)));   // les autres couleurs de la même création comptent dans le stock
  if (l.qty === 0) state.cart = state.cart.filter((x) => x !== l);
  persistCart(); emit('cart', { slug });
}
/** Stock réduit (commande refusée) : on rabote les lignes de cette création, toutes couleurs confondues */
export function rabote(slug, dispo) {
  let reste = Math.max(0, dispo); for (const l of state.cart.filter((x) => x.slug === slug)) { l.qty = Math.min(l.qty, reste); reste -= l.qty; }
  state.cart = state.cart.filter((l) => l.qty > 0); persistCart(); emit('cart', { slug });
}
export const removeFromCart = (slug, couleur = '') => setQty(slug, 0, couleur);
export function clearCart() { state.cart = []; state.ecrins = 0; LS.set('mg.ecrins', 0); persistCart(); emit('cart', {}); }
function persistCart() { LS.set('mg.cart', state.cart); }
export const cartLines = () => state.cart.map((l) => ({ ...l, p: bySlug(l.slug) })).filter((l) => l.p);
export const cartCount = () => state.cart.reduce((s, l) => s + l.qty, 0);
export const cartSubtotal = () => cartLines().reduce((s, l) => s + l.p.prix * l.qty, 0);
export function shipping(modeId, sousTotal = cartSubtotal(), pays = 'Suisse') {
  const m = livraisons().find((x) => x.id === modeId); if (!m) return null;
  return { ...m, frais: pays === 'Suisse' && m.gratuitDes != null && sousTotal >= m.gratuitDes ? 0 : m.prix };
}
export const seuilGratuit = () => livraisons().find((x) => x.gratuitDes != null)?.gratuitDes ?? null;
/** Écrin cadeau (option payante, au plus un par paire du panier) */
export const ecrinPrix = () => state.cat?.ecrinCadeau?.prix ?? 2.9;
export const ecrins = () => Math.max(0, Math.min(cartCount(), state.ecrins || 0));
export const ecrinsTotal = () => Math.round(ecrins() * ecrinPrix() * 100) / 100;
export function setEcrins(n) { state.ecrins = Math.max(0, Math.min(cartCount(), Math.floor(Number(n)) || 0)); LS.set('mg.ecrins', state.ecrins); emit('cart', {}); }
export function setCadeau(patch) { state.cadeau = { ...state.cadeau, ...patch }; LS.set('mg.cadeau', state.cadeau); emit('cadeau', {}); }

// ---- favoris / vues / préférences
export const isFav = (s) => state.favs.includes(s);
export function toggleFav(s) { state.favs = isFav(s) ? state.favs.filter((x) => x !== s) : [...state.favs, s]; LS.set('mg.favs', state.favs); emit('favs', { slug: s }); return isFav(s); }
export function pushSeen(s) { state.seen = [s, ...state.seen.filter((x) => x !== s)].slice(0, 16); LS.set('mg.seen', state.seen); }
export function setPrefs(patch) { state.prefs = { ...state.prefs, ...patch }; LS.set('mg.prefs', state.prefs); emit('prefs', {}); }
export const hasProfile = () => state.favs.length + state.seen.length + state.cart.length > 0 || state.prefs.collections.length + state.prefs.couleurs.length + state.prefs.occasions.length > 0;

// ---- mise à jour du stock en direct (après erreur de commande)
export function majStock(slug, stock) { const p = bySlug(slug); if (p) { p.stock = stock; emit('stock', { slug }); } }
