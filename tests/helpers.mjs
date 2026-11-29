// Outils communs aux tests : base SQLite en mémoire + pièces de test
import * as db from '../server/db.mjs';

export function freshDb() {
  db.closeDb(); db.openDb(':memory:');
  db.upsertProduct({ slug: 'nala', nom: 'Nala', collection: 'nomades', type: 'statement', prix: 98, stock: 5, description: 'Deux éventails plissés.', personnalite: 'Nala assume.', images: [{ id: 'ensemble', label: 'Vue d’ensemble', src: 'assets/img/produits/nala/ensemble.webp' }] });
  db.upsertProduct({ slug: 'lucie', nom: 'Lucie', collection: 'essentielles', type: 'puces', prix: 39, stock: 1, description: 'Puces perle.', personnalite: 'Lucie, la douceur.', images: [] });
  db.upsertProduct({ slug: 'alma', nom: 'Alma', collection: 'essentielles', type: 'grimpantes', prix: 32, stock: 0, description: 'Grimpantes.', personnalite: 'Alma.', images: [] });
  return db;
}
export const client = { prenom: 'Camille', nom: 'Dupont', email: 'camille@example.com', tel: '079 123 45 67' };
export const adresse = { rue: 'Rue du Rhône 12', npa: '1204', ville: 'Genève' };
export const commande = (lignes, extra = {}) => ({ client, adresse, livraison: 'standard', paiement: 'demo', lignes, ...extra });
