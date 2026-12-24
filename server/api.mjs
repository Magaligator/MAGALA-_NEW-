// API JSON : catalogue, commandes, alertes de stock, contact, administration
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import { writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { config, SHOP, clientIp } from './config.mjs';
import * as db from './db.mjs';
import { publicProduct, nomSvg, slugify, OCCASIONS } from './catalogue.mjs';
import * as mail from './mail.mjs';
import * as sms from './sms.mjs';
import * as stripe from './stripe.mjs';
import * as ED from './event/domain.mjs';
import * as RT from './retours.mjs';
import { parcoursVente } from './event/live.mjs';
import * as EA from './event/auth.mjs';
import * as JR from './journal.mjs';

// ------------------------------------------------------------------ utilitaires
export const json = (res, status, body, headers = {}) => {
  const s = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(s), ...headers });
  res.end(s);
};
export async function readBody(req, limit = 1_000_000) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > limit) throw Object.assign(new Error('Requête trop volumineuse'), { status: 413 }); chunks.push(c); }
  const raw = Buffer.concat(chunks);
  return raw;
}
async function readJson(req, limit) {
  const raw = await readBody(req, limit);
  if (!raw.length) return {};
  try { return JSON.parse(raw.toString('utf8')); } catch { throw Object.assign(new Error('JSON invalide'), { status: 400 }); }
}

// limiteur très simple (par IP et par route) pour les formulaires publics
const hits = new Map();
function limited(req, key, max, windowMs) {
  const ip = clientIp(req);
  const k = `${key}:${ip}`; const t = Date.now();
  const arr = (hits.get(k) || []).filter((x) => t - x < windowMs);
  arr.push(t); hits.set(k, arr);
  return arr.length > max;
}

// session admin : cookie signé (HMAC)
const sign = (v) => createHmac('sha256', config.sessionSecret).update(v).digest('hex');
function makeSession() { const exp = Date.now() + 12 * 3600 * 1000; const v = `adm.${exp}`; return `${v}.${sign(v)}`; }
// espace administrateur UNIQUE boutique + soirée (10/12/2026) : une seule connexion ouvre les deux
export const adminCookie = () => `mgadm=${makeSession()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`;
export const adminCookieClear = 'mgadm=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0';
export function isAdmin(req) { return checkSession(req); }   // Journal : aperçu des brouillons réservé à l'administration
function checkSession(req) {
  const m = /(?:^|;\s*)mgadm=([^;]+)/.exec(req.headers.cookie || '');
  if (!m) return false;
  const [a, exp, sig] = m[1].split('.');
  if (a !== 'adm' || !sig) return false;
  const good = sign(`${a}.${exp}`);
  try { if (!timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return false; } catch { return false; }
  return Number(exp) > Date.now();
}

// ------------------------------------------------------------------ catalogue public
export function catalogueResponse() {
  return {
    devise: SHOP.devise,
    collections: db.getCollections().map((c) => ({ ...c, nomSvg: nomSvg(c.nom) })),
    produits: db.listProductsPublic().map(publicProduct),
    occasions: OCCASIONS,
    livraison: SHOP.livraison,
    retours: SHOP.retours,
    ecrinCadeau: SHOP.ecrinCadeau,
    contact: SHOP.contact,
    paiement: config.paymentMode,
    serveur: true,
  };
}

/** Reçu au choix de la cliente : SMS ou e-mail. Si le SMS part en erreur (numéro refusé, Twilio indisponible…), elle reçoit quand même son reçu par e-mail.
 *  Tant que les SMS ne sont pas réellement envoyés (mode simulation), l'e-mail part aussi. */
export function envoyerRecu(commande) {
  const num = commande.client.canalRecu === 'sms' ? sms.normalizePhone(commande.client.tel) : '';
  if (num) {
    sms.send({ to: num, text: sms.texteRecuCommande(commande), type: 'commande-recu', ref: commande.numero, onEchec: () => mail.send(mail.templates.commandeCliente(commande)) });
    if (config.sms.mode !== 'twilio') mail.send(mail.templates.commandeCliente(commande));
  } else mail.send(mail.templates.commandeCliente(commande));
}

/** Traite une commande : écrit en base, envoie les e-mails (cliente, boutique, ruptures) */
export function processOrder(input) {
  const { commande, epuises, bas } = db.createOrder(input);
  ED.bus.emit('change', { kind: 'stock', id: null, at: Date.now() });   // les écrans de la vente privée voient aussitôt le stock mis à jour par cette commande
  // Paiement en ligne (Stripe) : ni l'e-mail « Nouvelle commande » (propriétaire) ni le reçu (cliente) ne partent avant que la commande soit réellement payée (webhook) — voir handleStripeEvent().
  const attendPaiementEnLigne = commande.paiement === 'stripe' && commande.statut === 'en_attente_paiement';
  if (!attendPaiementEnLigne) mail.send(mail.templates.commandeProprietaire(commande));
  const num = commande.client.canalRecu === 'sms' ? sms.normalizePhone(commande.client.tel) : '';
  if (!attendPaiementEnLigne) envoyerRecu(commande);
  if (commande.client.promo) {   // consentement donné au panier, sur le canal du reçu
    try { db.addAbonne({ canal: num ? 'sms' : 'email', adresse: num || commande.client.email, prenom: commande.client.prenom, source: 'commande', ref: commande.numero }); } catch (e) { console.error('[abonnes]', e.message); }
  }
  alertesStock({ epuises, bas });   // paiement en ligne : epuises/bas sont vides ici, les alertes partent au paiement confirmé (handleStripeEvent)
  return { commande, epuises, bas };
}

/** E-mails « Plus en stock » / « Stock bas » à la boutique. Appelé quand la pièce quitte réellement le stock (commande validée hors Stripe, ou paiement Stripe confirmé). */
function alertesStock({ epuises = [], bas = [], manque = [], commande = null } = {}) {
  for (const p of epuises) mail.send(mail.templates.stockEpuise(p, { enAttente: db.pendingAlerts(p.slug).length }));
  for (const p of bas) mail.send(mail.templates.stockBas(p));
  if (manque.length && commande) mail.send(mail.templates.paiementSansStock(commande, manque));
}

/** Réapprovisionnement : passe le stock de 0 à n>0 → prévient les clientes en attente */
export function afterStockChange(slug, avant, apres) {
  if (avant === 0 && apres > 0) {
    const p = db.getProduct(slug);
    for (const a of db.pendingAlerts(slug)) { mail.send(mail.templates.retourEnStock(p, a.email)); db.markAlertNotified(a.id); }
  }
  if (avant > 0 && apres === 0) {
    const p = db.getProduct(slug);
    mail.send(mail.templates.stockEpuise(p, { enAttente: db.pendingAlerts(slug).length }));
  }
}

/** Événement Stripe vérifié → commande payée. Montant et devise contrôlés ; idempotent (un rejeu ne change rien). */
export async function handleStripeEvent(ev) {
  const type = ev?.type; const s = ev?.data?.object;
  if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(type) || !s) return { ignore: true };
  const o = db.getOrderByNumero(String(s.client_reference_id || s.metadata?.numero || ''));
  if (!o) return { ignore: 'commande inconnue' };
  if (s.payment_status !== 'paid') return { attente: true };   // paiement asynchrone pas encore confirmé
  if (s.currency !== 'chf' || s.amount_total !== Math.round(o.total * 100)) { console.error('[stripe] montant inattendu', o.numero, s.amount_total, s.currency); return { refuse: 'montant' }; }
  let r;
  if (o.statut === 'en_attente_paiement') r = db.setOrderStatus(o.id, 'payee');   // 21/12/2026 : c'est ICI que la pièce quitte le stock (le premier qui paie l'a)
  else if (o.statut === 'annulee' && o.abandonnee) r = db.reprendreAbandonnee(o.id);   // payée après l'annulation automatique : on la rétablit
  else return { deja: o.statut };
  const { commande } = r;
  alertesStock({ epuises: r.epuises, bas: r.bas, manque: r.manque, commande });   // « Plus en stock » : seulement maintenant que le paiement est confirmé
  mail.send(mail.templates.commandeProprietaire(commande));   // « Nouvelle commande » : seulement maintenant que le paiement est confirmé
  if (r.manque.length) return { payee: commande.numero, manque: r.manque };   // une autre cliente a payé la dernière pièce avant : pas de reçu tant que la boutique n'a pas tranché (remboursement ou réassort)
  envoyerRecu(commande);   // la cliente reçoit son reçu (SMS ou e-mail) maintenant que le paiement est confirmé
  return { payee: commande.numero };
}

const orderPublic = (o) => ({ numero: o.numero, statut: o.statut, livraison: o.livraison, sousTotal: o.sousTotal, frais: o.frais, codePromo: o.codePromo || '', remise: o.remise || 0, total: o.total, lignes: o.lignes, ecrins: o.ecrins, ecrinPrix: o.ecrinPrix, cadeau: o.cadeau, createdAt: o.createdAt, client: { prenom: o.client.prenom, canalRecu: o.client.canalRecu === 'sms' ? 'sms' : 'email' }, paiement: o.paiement });

// ------------------------------------------------------------------ routeur
export async function handleApi(req, res, url) {
  const route = `${req.method} ${url.pathname}`;
  try {
    // --- public
    if (route === 'GET /api/catalogue') return json(res, 200, catalogueResponse());
    if (route === 'GET /api/stock-live' && (config.dev || process.env.HUB_ENABLED === '1')) return json(res, 200, ED.stockLive());   // page « maquettes » : stock partagé site ↔ vente privée, en direct (chiffres seulement)
    if (route === 'GET /api/galerie') {                 // page « Occasions spéciales » : photos portées, mise à jour en direct (la page compare la version toutes les 20 s)
      const version = db.galerieVersion();
      if (url.searchParams.get('v') === version) return json(res, 200, { version, inchange: true });
      const items = db.listGalerie().map((p) => { const b = p.slug ? db.getProduct(p.slug) : null; return { id: p.id, src: p.src, titre: p.titre, legende: p.legende, evenement: p.evenement, date: p.date, w: p.w, h: p.h, boucle: b && b.actif ? { slug: b.slug, nom: b.nom } : null }; });
      return json(res, 200, { version, items });
    }
    if (route === 'GET /api/sante') return json(res, 200, { ok: true, produits: db.listProducts().length, mail: config.mailMode });

    if (route === 'POST /api/code-promo') {   // aperçu d'un code dans la page de paiement (rien n'est enregistré ; la remise est recalculée à la commande)
      if (limited(req, 'promo', 30, 60_000)) return json(res, 429, { erreur: 'Trop de tentatives, réessayez dans une minute.' });
      const b = await readJson(req);
      try { const r = db.previewPromo(b.code, b.lignes, String(b.email || '').trim().toLowerCase()); return json(res, 200, { code: r.code, libelle: r.libelle, remise: r.remise }); }
      catch (e) { if (e instanceof db.OrderError) return json(res, 422, { erreur: e.message }); throw e; }
    }
    if (route === 'POST /api/commandes') {
      if (limited(req, 'order', 20, 60_000)) return json(res, 429, { erreur: 'Trop de tentatives, réessayez dans une minute.' });
      const input = await readJson(req);
      const { commande, epuises } = processOrder(input);
      const pay = { mode: config.paymentMode, twint: config.twintNumber };
      if (stripe.enabled() && commande.paiement === 'stripe') {
        try { pay.url = (await stripe.createCheckout(commande, { lang: input.lang })).url; } catch (e) { console.error('[stripe]', e.message); pay.erreur = true; }   // la commande existe : la cliente peut réessayer depuis la page de confirmation
      }
      return json(res, 201, { commande: orderPublic(commande), token: commande.token, epuises: epuises.map((p) => p.slug), paiement: pay });
    }
    if (route === 'POST /api/commandes/payer') {   // nouvelle page de paiement pour une commande encore impayée (retour arrière, session expirée)
      if (limited(req, 'payer', 10, 60_000)) return json(res, 429, { erreur: 'Trop de tentatives, réessayez dans une minute.' });
      const b = await readJson(req);
      const o = db.getOrderByNumero(String(b.n || ''));
      if (!o || o.token !== String(b.t || '')) return json(res, 404, { erreur: 'Commande introuvable' });
      if (!stripe.enabled() || o.paiement !== 'stripe' || o.statut !== 'en_attente_paiement') return json(res, 409, { erreur: 'Cette commande n’est pas à payer en ligne.' });
      const indispo = db.piecesIndisponibles(o);   // pièce payée entre-temps par quelqu'un d'autre : on n'ouvre pas la page de paiement
      if (indispo.length) return json(res, 409, { erreur: `${indispo.map((x) => x.nom).join(', ')} : cette pièce vient d’être achetée par une autre cliente et n’est plus disponible.`, code: 'stock', manque: indispo });
      try { return json(res, 200, { url: (await stripe.createCheckout(o, { lang: b.lang })).url }); } catch (e) { console.error('[stripe]', e.message); return json(res, 502, { erreur: 'Le paiement en ligne est momentanément indisponible. Écrivez-nous à info@magalai.ch.' }); }
    }
    if (route === 'POST /api/stripe/webhook') {   // appelé par Stripe : corps brut + signature ; aucune session, aucune donnée de la cliente
      const raw = await readBody(req, 200_000);
      if (!stripe.verifySignature(raw, req.headers['stripe-signature'])) return json(res, 400, { erreur: 'Signature invalide' });
      let ev; try { ev = JSON.parse(raw.toString('utf8')); } catch { return json(res, 400, { erreur: 'JSON invalide' }); }
      const r = await handleStripeEvent(ev);
      return json(res, 200, { recu: true, ...r });
    }
    if (route === 'GET /api/commandes') {
      const o = db.getOrderByNumero(url.searchParams.get('n') || '');
      if (!o || o.token !== url.searchParams.get('t')) return json(res, 404, { erreur: 'Commande introuvable' });
      return json(res, 200, { commande: orderPublic(o), paiement: { mode: config.paymentMode, twint: config.twintNumber } });
    }
    if (route === 'POST /api/alerte-stock') {
      if (limited(req, 'alert', 10, 60_000)) return json(res, 429, { erreur: 'Trop de demandes.' });
      const b = await readJson(req);
      const r = db.addStockAlert(String(b.slug || ''), b.email);
      if (r.nouveau) mail.send(mail.templates.demandeRetour(r.produit, r.email));
      return json(res, 201, { ok: true });
    }
    if (route === 'POST /api/contact') {
      if (limited(req, 'contact', 5, 60_000)) return json(res, 429, { erreur: 'Trop de messages.' });
      const b = await readJson(req);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(b.email || '')) || !String(b.message || '').trim()) return json(res, 422, { erreur: 'E-mail et message requis.' });
      if (/^Inscription newsletter/i.test(String(b.sujet || ''))) { try { db.addAbonne({ canal: 'email', adresse: String(b.email), source: 'newsletter' }); } catch { /* */ } }
      db.addMessage(b); mail.send(mail.templates.contact({ nom: String(b.nom || '').slice(0, 80), email: String(b.email).slice(0, 120), sujet: String(b.sujet || '').slice(0, 120), message: String(b.message).slice(0, 3000) }));
      return json(res, 201, { ok: true });
    }

    // --- admin
    // demandes de retour (3 jours après réception) : e-mail jamais dans l'URL, limite anti-abus
    if (route === 'POST /api/retours/commande') {
      if (limited(req, 'retour-cmd', 20, 600_000)) return json(res, 429, { erreur: 'Trop de tentatives. Réessayez dans quelques minutes.' });
      const b = await readJson(req, 4_000); const c = RT.trouverCommande(b);
      return json(res, 200, { commande: { source: c.source, ref: c.ref, firstName: c.firstName, items: c.items, limite: c.limite, demandeOuverte: c.demandeOuverte } });
    }
    if (route === 'POST /api/retours') {
      if (limited(req, 'retour', 6, 600_000)) return json(res, 429, { erreur: 'Trop de demandes. Réessayez plus tard ou écrivez à info@magalai.ch.' });
      const b = await readJson(req, 30_000_000); return json(res, 201, RT.creerDemande(b));
    }
    if (url.pathname.startsWith('/api/admin/')) return await handleAdmin(req, res, url, route);
    return json(res, 404, { erreur: 'Route inconnue' });
  } catch (e) {
    if (e instanceof db.OrderError) return json(res, e.status, { erreur: e.message, code: e.code, champs: e.fields });
    if (e instanceof RT.RetourError) return json(res, e.status, { erreur: e.message, code: e.code });
    const status = e.status || 500;
    if (status >= 500) console.error('[api]', route, e);
    return json(res, status, { erreur: status >= 500 ? 'Erreur interne' : e.message });
  }
}

async function handleAdmin(req, res, url, route) {
  if (route === 'POST /api/admin/connexion') {
    if (limited(req, 'login', 8, 60_000)) return json(res, 429, { erreur: 'Trop de tentatives.' });
    const b = await readJson(req);
    if (String(b.identifiant || '').trim()) {              // compte nominatif avec le rôle Administration : ouvre aussi l'administration de la soirée
      let r; try { r = EA.login(b.identifiant, b.motDePasse); } catch (e) { return json(res, e.status === 429 ? 429 : 401, { erreur: e.message }); }
      if (!EA.publicUser(r.user).roles.includes('administration')) { EA.logout(r.cookie); return json(res, 403, { erreur: 'Ce compte n’a pas accès à l’administration.' }); }
      return json(res, 200, { ok: true }, { 'Set-Cookie': [adminCookie(), `${EA.COOKIE}=${r.cookie}; HttpOnly; SameSite=Strict; Path=/event; Max-Age=${r.maxAge}${!config.dev && config.siteUrl.startsWith('https://') ? '; Secure' : ''}`] });
    }
    const a = Buffer.from(String(b.motDePasse || '')), z = Buffer.from(config.adminPassword);
    const ok = a.length === z.length && timingSafeEqual(a, z);
    if (!ok) return json(res, 401, { erreur: 'Mot de passe incorrect' });
    return json(res, 200, { ok: true }, { 'Set-Cookie': `mgadm=${makeSession()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200` });
  }
  if (route === 'POST /api/admin/deconnexion') {          // ferme aussi la session de la soirée
    EA.logout(new RegExp(`(?:^|;\\s*)${EA.COOKIE}=([^;]+)`).exec(req.headers.cookie || '')?.[1]);
    return json(res, 200, { ok: true }, { 'Set-Cookie': [adminCookieClear, `${EA.COOKIE}=; HttpOnly; SameSite=Strict; Path=/event; Max-Age=0`] });
  }
  if (!checkSession(req)) return json(res, 401, { erreur: 'Connexion requise' });

  if (route === 'GET /api/admin/abonnes.csv') {   // export des abonnées (promos, newsletter) : une ligne par canal
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lignes = db.listAbonnes().map((a) => [a.canal, a.adresse, a.prenom, a.source, a.ref, new Date(a.created_at).toISOString(), a.desinscrit_at ? 'desinscrit' : 'actif'].map(q).join(','));
    const csv = '\ufeff' + ['canal,adresse,prenom,source,commande,date,statut', ...lignes].join('\r\n');
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="abonnes-magalai.csv"', 'Cache-Control': 'no-store' });
    return res.end(csv);
  }

  if (route === 'GET /api/admin/tableau') {
    const produits = db.listProducts({ all: true });
    const toutes = db.listOrders(300);
    const impayee = (o) => !o.abandonnee && o.paiement === 'stripe' && o.statut === 'en_attente_paiement';   // paiement en ligne pas (encore) confirmé : pas une commande
    const commandes = toutes.filter((o) => !o.abandonnee && !impayee(o));
    return json(res, 200, {
      impayeesStripe: toutes.filter(impayee).length,
      produits: produits.map((p) => ({ ...p, nomSvg: nomSvg(p.nom) })), collections: db.getCollections(), commandes, galerie: db.listGalerie({ all: true }),
      alertes: db.listAlerts(), messages: db.listMessages(200), emails: db.listEmails(200), mouvements: db.listMovements(100), ventePrivee: (() => { try { return parcoursVente(); } catch { return null; } })(),
      config: { ownerEmail: config.ownerEmail, mailMode: config.mailMode, smtp: !!config.smtp.host, paiement: config.paymentMode, livraison: SHOP.livraison },
    });
  }
  if (route === 'POST /api/admin/produit') {
    const b = await readJson(req, 2_000_000);
    const prev = b.slug ? db.getProduct(b.slug) : null;
    const slug = prev ? prev.slug : (b.slug || slugify(b.nom));
    if (!prev && db.getProduct(slug)) return json(res, 409, { erreur: 'Un produit porte déjà ce prénom.' });
    const saved = db.upsertProduct({ ...b, slug }, { keepStock: false });
    if (prev && prev.stock !== saved.stock) afterStockChange(slug, prev.stock, saved.stock);
    if (prev && Number(prev.prix) !== Number(saved.prix)) db.marquerPrixModifie(slug);
    return json(res, 200, { produit: { ...db.getProduct(slug), nomSvg: nomSvg(saved.nom) } });
  }
  if (route === 'POST /api/admin/prix') {   // 16/12/2026 : prix modifiable dans la liste (même prix pour la vente privée)
    const b = await readJson(req);
    const prev = db.getProduct(String(b.slug));
    if (!prev) return json(res, 404, { erreur: 'Produit introuvable' });
    const v = Math.round(Number(String(b.prix).replace(',', '.')) * 100) / 100;
    if (!(v > 0 && v <= 100000)) return json(res, 422, { erreur: 'Prix invalide' });
    if (Number(prev.prix) !== v) { db.getDb().prepare('UPDATE produits SET prix = ?, updated_at = ? WHERE slug = ?').run(v, new Date().toISOString(), prev.slug); db.marquerPrixModifie(prev.slug); }
    return json(res, 200, { produit: db.getProduct(prev.slug) });
  }
  if (route === 'POST /api/admin/stock') {
    const b = await readJson(req);
    const prev = db.getProduct(String(b.slug));
    if (!prev) return json(res, 404, { erreur: 'Produit introuvable' });
    const cible = b.stock != null ? Math.max(0, Math.floor(Number(b.stock))) : Math.max(0, prev.stock + Math.floor(Number(b.delta || 0)));
    const { avant, apres } = db.adjustStock(prev.slug, cible - prev.stock, 'admin');
    afterStockChange(prev.slug, avant, apres);
    return json(res, 200, { produit: db.getProduct(prev.slug) });
  }
  // --- galerie « Occasions spéciales » (photos de la marque portées par des clientes ou lors d'événements)
  if (route === 'POST /api/admin/galerie-ajouter') {
    const b = await readJson(req, 9_000_000);
    const raw = Buffer.from(String(b.data || ''), 'base64');
    const ext = raw.subarray(0, 4).toString('latin1') === 'RIFF' && raw.subarray(8, 12).toString('latin1') === 'WEBP' ? 'webp' : (raw[0] === 0xff && raw[1] === 0xd8 ? 'jpg' : (raw.subarray(1, 4).toString('latin1') === 'PNG' ? 'png' : null));
    if (!ext || raw.length < 200 || raw.length > 6_500_000) return json(res, 422, { erreur: 'Image non acceptée (WebP, JPEG ou PNG, 6 Mo maximum).' });
    mkdirSync(config.galerieDir, { recursive: true });
    const file = `${Date.now().toString(36)}-${randomBytes(3).toString('hex')}.${ext}`;
    writeFileSync(path.join(config.galerieDir, file), raw);
    const photo = db.addPhoto({ src: `assets/img/galerie/${file}`, titre: b.titre, legende: b.legende, evenement: b.evenement, date: b.date, slug: b.slug, w: b.w, h: b.h });
    return json(res, 200, { photo });
  }
  if (route === 'POST /api/admin/galerie-modifier') {
    const b = await readJson(req); const photo = db.updatePhoto(Number(b.id), { titre: b.titre, legende: b.legende, evenement: b.evenement, date: b.date, slug: b.slug, actif: b.actif, provisoire: false });
    return photo ? json(res, 200, { photo }) : json(res, 404, { erreur: 'Photo introuvable' });
  }
  if (route === 'POST /api/admin/galerie-supprimer') {
    const b = await readJson(req); const p = db.deletePhoto(Number(b.id)); if (!p) return json(res, 404, { erreur: 'Photo introuvable' });
    if (p.src.startsWith('assets/img/galerie/')) { try { unlinkSync(path.join(config.galerieDir, path.basename(p.src))); } catch { /* fichier déjà absent */ } }
    return json(res, 200, { ok: true });
  }
  if (route === 'POST /api/admin/galerie-ordre') { const b = await readJson(req); return json(res, 200, { ok: db.movePhoto(Number(b.id), Number(b.delta) < 0 ? -1 : 1) }); }
  if (route === 'POST /api/admin/supprimer') { const b = await readJson(req); db.deleteProduct(String(b.slug)); return json(res, 200, { ok: true }); }
  if (route === 'POST /api/admin/commande-statut') {
    const b = await readJson(req);
    const r = db.setOrderStatus(Number(b.id), String(b.statut));
    alertesStock({ epuises: r.epuises, bas: r.bas, manque: r.manque, commande: r.commande });   // statut changé à la main vers « payée » sur une commande Stripe : la pièce quitte le stock maintenant
    for (const slug of new Set(r.restock)) { const p = db.getProduct(slug); const q = r.commande.lignes.filter((l) => l.slug === slug).reduce((n, l) => n + l.qty, 0); afterStockChange(slug, p.stock - q, p.stock); }   // une création peut avoir plusieurs lignes (couleurs)
    return json(res, 200, { commande: r.commande });
  }
  if (route === 'POST /api/admin/commande-ligne') {   // 15/12/2026 : remplacer une pièce dans une commande (stock, sous-total et total suivent)
    const b = await readJson(req);
    const r = db.replaceOrderLine(Number(b.id), { ligneId: b.ligneId, slug: String(b.slug || ''), prix: b.prix, qty: b.qty });
    for (const s of r.stocks) afterStockChange(s.slug, s.avant, s.apres);
    return json(res, 200, { commande: r.commande, totalFrom: r.totalFrom, totalTo: r.totalTo });
  }
  if (route === 'POST /api/admin/image') {
    // corps : { slug, nom: 'ensemble.webp', data: base64 } — l'admin redimensionne l'image avant l'envoi
    const b = await readJson(req, 8_000_000);
    const p = db.getProduct(String(b.slug));
    if (!p) return json(res, 404, { erreur: 'Produit introuvable' });
    const file = String(b.nom || '').toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (!/\.(webp|png|jpe?g)$/.test(file)) return json(res, 422, { erreur: 'Format d’image non accepté' });
    const dir = path.join(config.uploadDir, p.slug);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, file), Buffer.from(String(b.data || ''), 'base64'));
    const rel = `assets/img/produits/${p.slug}/${file}`;
    const images = [...p.images.filter((i) => i.src !== rel), ...(b.id ? [{ id: String(b.id), label: String(b.label || b.id), src: rel }] : [])];
    const order = ['ensemble', ...images.map((i) => i.id).filter((x) => x !== 'ensemble')];
    images.sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id));
    db.upsertProduct({ ...p, images }, { keepStock: true });
    return json(res, 200, { produit: db.getProduct(p.slug) });
  }
  // ---- Le Journal (magazine) : articles, brouillons, publication immédiate ou programmée
  if (route === 'GET /api/admin/journal') {
    return json(res, 200, { articles: JR.listeAdmin().map((a) => ({ ...a, public: JR.estPublic(a), minutes: JR.tempsLecture(a) })), categories: JR.CATEGORIES,
      collections: db.getCollections().map((c) => ({ id: c.id, nom: c.nom })), produits: db.listProducts({ all: true }).map((p) => ({ slug: p.slug, nom: p.nom, collection: p.collection, stock: p.stock, actif: !!p.actif })) });
  }
  if (route === 'POST /api/admin/journal-enregistrer') { const b = await readJson(req, 200_000); return json(res, 200, { article: JR.enregistrer(b) }); }
  if (route === 'POST /api/admin/journal-supprimer') { const b = await readJson(req); return json(res, 200, { ok: JR.supprimer(String(b.slug)) }); }
  if (route === 'POST /api/admin/journal-image') {   // corps : { slug, data: base64 WebP } — l'admin redimensionne la photo avant l'envoi
    const b = await readJson(req, 8_000_000); const slug = String(b.slug || '');
    if (!JR.SLUG_RE.test(slug)) return json(res, 422, { erreur: 'Adresse d’article invalide' });
    const buf = Buffer.from(String(b.data || ''), 'base64'); if (buf.length < 100 || buf.subarray(8, 12).toString('latin1') !== 'WEBP') return json(res, 422, { erreur: 'Photo non acceptée (WebP attendu)' });
    const nom = `couverture-${Date.now()}.webp`; const dir = path.join(config.uploadDir, '..', 'journal', slug);
    mkdirSync(dir, { recursive: true }); writeFileSync(path.join(dir, nom), buf);
    return json(res, 200, { src: `assets/img/journal/${slug}/${nom}` });
  }
  if (route === 'GET /api/admin/retours') return json(res, 200, { retours: RT.liste(), statuts: RT.STATUTS, motifs: RT.MOTIFS });
  if (route === 'POST /api/admin/retour') { const b = await readJson(req); return json(res, 200, { retour: RT.majDemande(b) }); }
  if (route === 'GET /api/admin/retour-photo') {
    const ph = RT.photo(url.searchParams.get('id')); if (!ph) return json(res, 404, { erreur: 'Photo introuvable' });
    res.writeHead(200, { 'Content-Type': ph.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Length': ph.data.length }); return res.end(Buffer.from(ph.data));
  }
  if (route === 'POST /api/admin/email-renvoyer') { const b = await readJson(req); const r = await mail.resend(Number(b.id)); return json(res, 200, r); }
  if (route === 'POST /api/admin/emails-envoyer') return json(res, 200, await mail.flush());
  return json(res, 404, { erreur: 'Route inconnue' });
}
