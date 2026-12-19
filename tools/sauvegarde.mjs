// Sauvegarde immédiate de la base : node tools/sauvegarde.mjs
// La copie est rangée dans data/sauvegardes/ (nom magalai-AAAAMMJJ-HHMMSSZ.db). Elle s'ouvre comme la base normale.
import { openDb, getDb } from '../server/db.mjs';
import { sauvegarderBase } from '../server/sauvegarde.mjs';
openDb();
console.log('Sauvegarde créée :', sauvegarderBase(getDb(), { etiquette: 'manuelle' }));
