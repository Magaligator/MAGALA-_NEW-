// Accès aux données : serveur (/api) en priorité, sinon catalogue statique (aperçu sans serveur)
export const ROOT = new URL('../../', import.meta.url).href;          // racine du site, quel que soit le dossier d'hébergement
/** Langue de la page (« fr » par défaut ; « en » ou « de » sous /en et /de) — lue dans <html lang> posé par le serveur */
export const LANG = (() => { const l = ((typeof document !== 'undefined' && document.documentElement.lang) || 'fr').slice(0, 2).toLowerCase(); return l === 'en' || l === 'de' ? l : 'fr'; })();
export const asset = (p) => (/^(https?:|data:|blob:|\/)/.test(p) ? p : ROOT + p);

const FALLBACK_EXTRA = {
  livraison: [
    { id: 'standard', nom: 'Standard', delai: '3 à 5 jours ouvrés', prix: 3.9, gratuitDes: 49.9, note: 'En Suisse : offerte dès CHF 49.90' },
    { id: 'rapide', nom: 'Rapide', delai: '1 à 2 jours ouvrés', prix: 4.9, gratuitDes: null, note: 'Colis suivi' },
    { id: 'express', nom: 'Express', delai: 'Le jour même', prix: 15, gratuitDes: null, note: 'Coursier à la maison, au bureau ou au restaurant — vous choisissez · commande passée avant midi', vedette: true },
  ],
  occasions: [
    { id: 'cadeau', nom: 'Cadeaux', accroche: 'Pour lui dire qu’elle compte' },
    { id: 'soiree', nom: 'Soirées', accroche: 'Quand la nuit commence tard' },
    { id: 'evenement', nom: 'Événements', accroche: 'Mariages, cocktails, grandes dates' },
    { id: 'quotidien', nom: 'Au quotidien', accroche: 'Du matin au soir' },
    { id: 'bureau', nom: 'Au bureau', accroche: 'Élégance discrète' },
  ],
  contact: { email: 'info@magalai.ch', tel: '+41 79 851 00 79', instagram: 'magalal_bouclesdoreilles', site: 'www.magalai.ch' },
  ecrinCadeau: { prix: 2.9 },
  retours: { jours: 3 },
  ecrinCadeau: { prix: 2.9 },
  retours: { jours: 3 },
  paiement: 'demo',
};

let CAT = null;
/** Stock et prix du site de Genève (même stock physique). Si la lecture échoue, on garde la dernière copie. */
async function stockEnDirect(cat) {
  try {
    const r = await fetch(new URL('/api/catalogue', ROOT), { cache: 'no-store', signal: AbortSignal.timeout(4000) });
    if (!r.ok) return;
    const live = new Map((await r.json()).produits.map((p) => [p.slug, p]));
    if (!live.size) return;
    cat.produits = cat.produits.filter((p) => live.has(p.slug) && live.get(p.slug).actif !== false);
    for (const p of cat.produits) { const l = live.get(p.slug); p.stock = l.stock; p.couleursEpuisees = l.couleursEpuisees || []; p.prix = Math.round(l.prix * 710 / 100) * 100; }
  } catch { /* site de Genève injoignable */ }
}
export async function loadCatalogue() {
  if (CAT) return CAT;
  try {
    const r = await fetch(ROOT + 'api/catalogue', { cache: 'no-store' });
    if (r.ok && /json/.test(r.headers.get('content-type') || '')) { CAT = await r.json(); CAT.mode = 'serveur'; return CAT; }
  } catch { /* pas de serveur */ }
  const r = await fetch(ROOT + 'assets/data/catalogue.json');
  CAT = { ...FALLBACK_EXTRA, ...(await r.json()), mode: 'statique' };
  await stockEnDirect(CAT);
  try { localStorage.removeItem('mg.stockLocal'); } catch { /* */ }   // anciennes « commandes de démo » : on affiche le vrai stock du catalogue
  return CAT;
}
export const mode = () => CAT?.mode || 'statique';

async function post(path, body) {
  const r = await fetch(ROOT + 'api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.erreur || 'Erreur'), { status: r.status, data });
  return data;
}

export async function envoyerCommande(payload) {
  if (mode() === 'serveur') return post('commandes', payload);
  // Version sans serveur (aperçu statique) : AUCUNE commande simulée — une cliente ne doit jamais croire avoir commandé
  throw Object.assign(new Error('La commande en ligne n’est pas disponible sur cette version du site. Écrivez-nous à info@magalai.ch : nous vous réservons la pièce.'), { status: 503, data: { code: 'hors_ligne' } });
}
/** Code promo : aperçu de la remise pour ce panier (le serveur recalcule tout à la commande) */
export async function verifierCodePromo(code, lignes, email = '') {
  if (mode() !== 'serveur') throw new Error('Les codes promo ne sont pas disponibles sur cette version du site.');
  return post('code-promo', { code, lignes, email });
}
export async function lireCommande(n, t) {
  if (mode() === 'serveur' && t !== 'demo') { const r = await fetch(`${ROOT}api/commandes?n=${encodeURIComponent(n)}&t=${encodeURIComponent(t)}`); if (!r.ok) throw new Error('Commande introuvable'); return r.json(); }
  const c = JSON.parse(localStorage.getItem('mg.lastOrder') || 'null'); if (!c || c.numero !== n) throw new Error('Commande introuvable'); return { commande: c, paiement: { mode: 'demo' } };
}
export async function demanderRetour(slug, email) {
  if (mode() === 'serveur') return post('alerte-stock', { slug, email });
  const l = JSON.parse(localStorage.getItem('mg.alertes') || '[]'); l.push({ slug, email }); localStorage.setItem('mg.alertes', JSON.stringify(l)); return { ok: true, simule: true };
}
export async function envoyerContact(data) {
  if (mode() === 'serveur') return post('contact', data);
  
  // site sans serveur : rien ne peut être enregistré, on ouvre la messagerie avec le message déjà écrit (09/12/2026)
  const corps = `${data.message || ''}\n\n${data.nom || ''}${data.email ? ` · ${data.email}` : ''}`;
  location.href = `mailto:info@magalai.ch?subject=${encodeURIComponent(data.sujet || 'Message depuis magalai.ch')}&body=${encodeURIComponent(corps)}`;
  return { ok: true, mailto: true };
}
