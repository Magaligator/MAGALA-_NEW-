// Codes promo (24/12/2026) : la cliente saisit un code dans la page de paiement ; la remise s'applique aux PIÈCES (pas à la livraison ni à l'écrin).
// Les codes valides sont listés dans data/codes-promo.json (vide tant que Magali n'en a pas donné). Tout est recalculé par le serveur : le navigateur ne décide jamais du montant.
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.mjs';

const FICHIER = path.join(ROOT, 'data/codes-promo.json');
export const normaliser = (s) => String(s ?? '').normalize('NFKC').replace(/\s+/g, '').toUpperCase().slice(0, 40);
const arrondi = (n) => Math.round(n * 100) / 100;
const chf = (n) => `CHF ${arrondi(n).toFixed(2).replace(/\.00$/, '')}`;

/** Liste des codes (relue à chaque appel : une modification du fichier est prise en compte au prochain démarrage du site, jamais d'erreur bloquante). */
export function codes(fichier = process.env.CODES_PROMO_FICHIER || FICHIER) {
  try { if (!existsSync(fichier)) return []; const j = JSON.parse(readFileSync(fichier, 'utf8')); return (Array.isArray(j) ? j : j.codes || []).filter((c) => c && c.code && c.actif !== false); }
  catch (e) { console.error('[promo] fichier illisible :', e.message); return []; }
}

export class PromoError extends Error { constructor(message) { super(message); this.code = 'promo'; } }

/**
 * Vérifie un code pour un sous-total de pièces (CHF). Retourne { code, libelle, remise } ou lève PromoError (message affichable à la cliente).
 * usages(code, email) : nombre de commandes déjà passées avec ce code ; dejaClient(email) : commandes déjà passées par cette adresse (pour « premiereCommande »). Injectés par la base.
 */
export function appliquer(saisi, sousTotal, { email = '', usages = () => 0, dejaClient = () => 0, maintenant = new Date(), liste = codes() } = {}) {
  const k = normaliser(saisi);
  if (!k) throw new PromoError('Saisissez un code promo.');
  const c = liste.find((x) => normaliser(x.code) === k);
  if (!c) throw new PromoError('Ce code promo n’est pas valide.');
  const jour = maintenant.toISOString().slice(0, 10);
  if (c.debut && jour < String(c.debut).slice(0, 10)) throw new PromoError('Ce code promo n’est pas encore valable.');
  if (c.fin && jour > String(c.fin).slice(0, 10)) throw new PromoError('Ce code promo a expiré.');
  if (c.minimum && sousTotal < Number(c.minimum)) throw new PromoError(`Ce code est valable dès ${chf(Number(c.minimum))} d’achats (hors livraison).`);
  if (c.usagesMax && usages(c.code, '') >= Number(c.usagesMax)) throw new PromoError('Ce code promo n’est plus disponible.');
  if (c.unParEmail && email && usages(c.code, email) > 0) throw new PromoError('Ce code promo a déjà été utilisé avec cette adresse e-mail.');
  if (c.premiereCommande && email && dejaClient(email) > 0) throw new PromoError('Ce code est réservé à une première commande.');
  let remise = c.pourcent ? sousTotal * Number(c.pourcent) / 100 : Number(c.montant) || 0;
  remise = Math.min(arrondi(remise), Math.max(0, arrondi(sousTotal - 1)));   // jamais de commande à CHF 0 (Stripe refuse moins de CHF 0.50)
  if (!(remise > 0)) throw new PromoError('Ce code promo ne s’applique pas à votre panier.');
  const libelle = c.libelle || (c.pourcent ? `−${Number(c.pourcent)} %` : `−${chf(Number(c.montant))}`);
  return { code: String(c.code).toUpperCase(), libelle, remise };
}
