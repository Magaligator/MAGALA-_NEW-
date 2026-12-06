// Accès aux données : serveur (/api) en priorité, sinon catalogue statique (aperçu sans serveur)
export const ROOT = new URL('../../', import.meta.url).href;          // racine du site, quel que soit le dossier d'hébergement
export const asset = (p) => (/^(https?:|data:|blob:|\/)/.test(p) ? p : ROOT + p);

const FALLBACK_EXTRA = {
  livraison: [
    { id: 'standard', nom: 'Standard', delai: '3 à 5 jours ouvrés', prix: 3.9, gratuitDes: 49.9, note: 'Offerte dès CHF 49.90' },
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
  contact: { email: 'info@magalai.ch', tel: '+41 79 879 00 79', instagram: 'magalai_bouclesdoreilles', site: 'www.magalai.ch' },
  ecrinCadeau: { prix: 2.9 },
  retours: { jours: 3 },
  ecrinCadeau: { prix: 2.9 },
  retours: { jours: 3 },
  paiement: 'demo',
};

let CAT = null;
export async function loadCatalogue() {
  if (CAT) return CAT;
  try {
    const r = await fetch(ROOT + 'api/catalogue', { cache: 'no-store' });
    if (r.ok && /json/.test(r.headers.get('content-type') || '')) { CAT = await r.json(); CAT.mode = 'serveur'; return CAT; }
  } catch { /* pas de serveur */ }
  const r = await fetch(ROOT + 'assets/data/catalogue.json');
  CAT = { ...FALLBACK_EXTRA, ...(await r.json()), mode: 'statique' };
  // en mode statique, les stocks modifiés localement par les « commandes de démo » sont réappliqués
  try { const o = JSON.parse(localStorage.getItem('mg.stockLocal') || '{}'); for (const p of CAT.produits) if (o[p.slug] != null) p.stock = o[p.slug]; } catch { /* */ }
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
  // Aperçu sans serveur : commande simulée, enregistrée dans le navigateur
  const cat = await loadCatalogue();
  const manque = [];
  for (const l of payload.lignes) { const p = cat.produits.find((x) => x.slug === l.slug); if (!p || p.stock < l.qty) manque.push({ slug: l.slug, nom: p?.nom, disponible: p?.stock ?? 0 }); }
  if (manque.length) throw Object.assign(new Error('Certaines pièces ne sont plus disponibles.'), { status: 409, data: { code: 'stock', champs: { manque } } });
  const lignes = payload.lignes.map((l) => { const p = cat.produits.find((x) => x.slug === l.slug); return { slug: p.slug, nom: p.nom, prix: p.prix, qty: l.qty }; });
  const sousTotal = lignes.reduce((s, l) => s + l.prix * l.qty, 0);
  const mode_ = cat.livraison.find((x) => x.id === payload.livraison);
  const frais = mode_.gratuitDes != null && sousTotal >= mode_.gratuitDes ? 0 : mode_.prix;
  const nbPaires = lignes.reduce((s, l) => s + l.qty, 0);
  const ecrins = Math.max(0, Math.min(nbPaires, Math.floor(Number(payload.ecrins) || 0))); const ecrinPrix = cat.ecrinCadeau?.prix ?? 2.9;
  const numero = 'DEMO-' + String(Date.now()).slice(-6);
  const stock = JSON.parse(localStorage.getItem('mg.stockLocal') || '{}');
  for (const l of lignes) { const p = cat.produits.find((x) => x.slug === l.slug); p.stock -= l.qty; stock[l.slug] = p.stock; }
  localStorage.setItem('mg.stockLocal', JSON.stringify(stock));
  const commande = { numero, statut: 'payee', livraison: payload.livraison, sousTotal, frais, ecrins, ecrinPrix, total: Math.round((sousTotal + frais + ecrins * ecrinPrix) * 100) / 100, lignes, cadeau: payload.cadeau, client: { prenom: payload.client.prenom }, paiement: 'demo' };
  localStorage.setItem('mg.lastOrder', JSON.stringify(commande));
  return { commande, token: 'demo', epuises: [], paiement: { mode: 'demo' }, simule: true };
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
  return { ok: true, simule: true };
}
