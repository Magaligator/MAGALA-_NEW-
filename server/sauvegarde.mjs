// Sauvegardes de la base SQLite (commandes, stock, comptes, vente privée…).
// Une copie cohérente (VACUUM INTO) est rangée dans data/sauvegardes/ : au démarrage puis toutes les 6 h.
// Conservation : toutes les copies des 3 derniers jours, puis la dernière de chaque jour pendant 60 jours.
// Les copies « avant-purge » et « manuelle » ne sont jamais effacées automatiquement.
import { mkdirSync, readdirSync, unlinkSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.mjs';

const PREFIXE = 'magalai-';
const horodatage = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').replace('T', '-');   // 20261219-101530Z

/** Copie la base ouverte dans `dir`. Retourne le chemin du fichier créé. */
export function sauvegarderBase(db, { dir = config.backupDir, etiquette = '' } = {}) {
  if (config.dbFile === ':memory:') return null;
  mkdirSync(dir, { recursive: true });
  const nom = `${PREFIXE}${horodatage()}${etiquette ? '-' + etiquette.replace(/[^a-z0-9]+/gi, '-') : ''}.db`;
  const fichier = path.join(dir, nom);
  if (existsSync(fichier)) return fichier;
  db.exec(`VACUUM INTO '${fichier.replace(/'/g, "''")}'`);
  return fichier;
}

/** Supprime les copies devenues inutiles (voir règle en tête de fichier). Retourne le nombre supprimé. */
export function ranger({ dir = config.backupDir, maintenant = Date.now() } = {}) {
  if (!existsSync(dir)) return 0;
  // seules les copies automatiques sont rangées ; celles « avant-purge » ou « manuelle » restent
  const fichiers = readdirSync(dir).filter((f) => /^magalai-\d{8}-\d{6}Z\.db$/.test(f)).map((f) => ({ f, t: statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
  const jours = new Set();
  let supprimes = 0;
  for (const { f, t } of fichiers) {
    const age = maintenant - t;
    let garder = age < 3 * 86400_000;
    if (!garder && age < 60 * 86400_000) { const jour = new Date(t).toISOString().slice(0, 10); if (!jours.has(jour)) { jours.add(jour); garder = true; } }
    if (!garder) { try { unlinkSync(path.join(dir, f)); supprimes++; } catch { /* */ } }
  }
  return supprimes;
}

/** Lance la sauvegarde automatique ; retourne le minuteur (à arrêter à la fermeture du serveur). */
export function demarrerSauvegardeAuto(db, { toutesLesMs = 6 * 3600_000, journal = console } = {}) {
  const faire = () => { try { const f = sauvegarderBase(db); if (f) ranger(); } catch (e) { journal.error('[sauvegarde] impossible :', e.message); } };
  faire();
  const t = setInterval(faire, toutesLesMs); t.unref();
  return t;
}
