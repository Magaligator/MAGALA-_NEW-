// Diagnostic (lecture seule) : chemin de la base, migrations appliquées, colonnes clés, comptes équipe. Usage : node tools/diag-base.mjs
import { openDb, getDb } from '../server/db.mjs';
import { createRequire } from 'node:module';
openDb();
const d = getDb();
console.log('DB_FILE =', process.env.DB_FILE || '(défaut data/magalai.db)');
console.log('migrations :', d.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((r) => r.version).join(','));
const cols = (t) => d.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
const r = cols('reservations');
console.log('reservations a unpack_at :', r.includes('unpack_at'), '| seller_id :', r.includes('seller_id'), '| nb colonnes :', r.length);
console.log('tables :', d.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map((x) => x.name).join(','));
console.log('pièces actives :', d.prepare('SELECT COUNT(*) n FROM produits WHERE actif = 1').get().n);
try { console.log('équipe :', d.prepare('SELECT username, roles, active FROM staff_users ORDER BY id').all().map((u) => `${u.username}[${u.roles}]${u.active ? '' : ' (désactivé)'}`).join(' ; ')); } catch (e) { console.log('équipe : erreur', e.message); }
