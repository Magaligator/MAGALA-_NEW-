// Comptes du personnel (préparation, caisse, administration) : mots de passe scrypt, sessions révocables, verrouillage anti force brute.
// Les contrôles de rôle sont faits ICI, côté serveur, à chaque appel d'API (masquer un bouton ne suffit pas).
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { getDb } from '../db.mjs';
import { config } from '../config.mjs';
import { EventError, ROLES, nowMs, audit } from './domain.mjs';

export const COOKIE = 'mgstaff';
const SESSION_MS = 12 * 3600 * 1000;
const sha = (s) => createHash('sha256').update(String(s)).digest('hex');
const sign = (v) => createHmac('sha256', config.sessionSecret).update(`staff|${v}`).digest('base64url');

export function hashPassword(pw) {
  const salt = randomBytes(16);
  const h = scryptSync(String(pw), salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$${salt.toString('base64')}$${h.toString('base64')}`;
}
export function verifyPassword(pw, stored) {
  const [alg, n, salt, hash] = String(stored || '').split('$');
  if (alg !== 'scrypt') return false;
  const h = scryptSync(String(pw), Buffer.from(salt, 'base64'), 64, { N: Number(n), r: 8, p: 1 });
  const want = Buffer.from(hash, 'base64');
  return h.length === want.length && timingSafeEqual(h, want);
}
const parseRoles = (s) => String(s || '').split(',').map((x) => x.trim()).filter((x) => ROLES.includes(x));
/** Refuse explicitement un rôle inconnu (plutôt que de l'ignorer en silence) */
function checkRoles(input) {
  const list = (Array.isArray(input) ? input : String(input || '').split(',')).map((x) => String(x).trim()).filter(Boolean);
  const bad = list.filter((x) => !ROLES.includes(x));
  if (bad.length) throw new EventError('invalid_roles', `Rôle inconnu : ${bad.join(', ')} (rôles valides : ${ROLES.join(', ')})`, { status: 422 });
  return list;
}
export const publicUser = (u) => ({ id: u.id, username: u.username, displayName: u.display_name, roles: parseRoles(u.roles), active: !!u.active, lastLoginAt: u.last_login_at });

export function createStaff({ username, displayName, roles, password }, actor = null) {
  const un = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(un)) throw new EventError('invalid_username', 'Identifiant : 3 à 30 caractères (lettres, chiffres, . _ -)', { status: 422 });
  const rl = checkRoles(roles);
  if (!rl.length) throw new EventError('invalid_roles', 'Choisissez au moins un rôle', { status: 422 });
  if (String(password || '').length < 6 || String(password).toLowerCase() === un) throw new EventError('weak_password', 'Mot de passe : 6 caractères minimum', { status: 422 });
  const d = getDb();
  if (d.prepare('SELECT 1 FROM staff_users WHERE username = ?').get(un)) throw new EventError('exists', 'Cet identifiant existe déjà');
  const r = d.prepare('INSERT INTO staff_users (username, display_name, roles, password_hash, created_at) VALUES (?,?,?,?,?)').run(un, String(displayName || un).trim().slice(0, 40), rl.join(','), hashPassword(password), nowMs());
  audit(d, actor ? { type: 'staff', id: actor.id, name: actor.display_name } : { type: 'system', name: 'système' }, 'staff.create', 'staff', Number(r.lastInsertRowid), { username: un, roles: rl });
  return Number(r.lastInsertRowid);
}
export function updateStaff(id, { displayName, roles, active, password }, actor) {
  const d = getDb(); const u = d.prepare('SELECT * FROM staff_users WHERE id = ?').get(id); if (!u) throw new EventError('not_found', 'Compte introuvable', { status: 404 });
  const rl = roles == null ? parseRoles(u.roles) : checkRoles(roles);
  if (!rl.length) throw new EventError('invalid_roles', 'Choisissez au moins un rôle', { status: 422 });
  if (password != null && password !== '' && String(password).length < 6) throw new EventError('weak_password', 'Mot de passe : 6 caractères minimum', { status: 422 });
  const nextActive = active == null ? u.active : (active ? 1 : 0);
  if (u.id === actor?.id && !nextActive) throw new EventError('self_disable', 'Vous ne pouvez pas désactiver votre propre compte');
  d.prepare('UPDATE staff_users SET display_name = ?, roles = ?, active = ?, password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?')
    .run(String(displayName ?? u.display_name).slice(0, 40), rl.join(','), nextActive, password ? hashPassword(password) : u.password_hash, id);
  if (!nextActive || password) d.prepare('DELETE FROM staff_sessions WHERE user_id = ?').run(id);   // révoque les sessions
  audit(d, { type: 'staff', id: actor?.id, name: actor?.display_name }, 'staff.update', 'staff', id, { roles: rl, active: !!nextActive, passwordChanged: !!password });
  return true;
}
/** Accès de secours (15/12/2026) : ACCES_SECOURS=identifiant:motdepasse dans le .env du serveur.
 *  Au démarrage, ce compte est créé avec tous les rôles, ou bien réactivé, débloqué et son mot de passe remplacé.
 *  Sans effet si le mot de passe est déjà le bon (un redémarrage ne déconnecte personne). À retirer du .env une fois connectée. */
export function accesSecours(val = process.env.ACCES_SECOURS) {
  const m = /^\s*([A-Za-z0-9._-]{3,30})\s*:\s*(\S.*?)\s*$/.exec(String(val || '').replace(/^["']|["']$/g, ''));
  if (!m) { if (val) console.error('[accès de secours] format attendu : ACCES_SECOURS=identifiant:motdepasse'); return null; }
  const username = m[1].toLowerCase(), password = m[2], actor = { id: null, display_name: 'accès de secours (.env)' };
  const u = getDb().prepare('SELECT * FROM staff_users WHERE username = ?').get(username);
  if (u && u.active && verifyPassword(password, u.password_hash) && ROLES.every((r) => parseRoles(u.roles).includes(r))) return username;
  if (u) updateStaff(u.id, { roles: ROLES, active: true, password }, actor);
  else createStaff({ username, displayName: username, roles: ROLES, password }, actor);
  console.log(`[accès de secours] compte « ${username} » prêt (tous les rôles). Retirez ACCES_SECOURS du .env une fois connectée.`);
  return username;
}
export const listStaff = () => getDb().prepare('SELECT * FROM staff_users ORDER BY id').all().map(publicUser);

/** Connexion : retourne { cookie, user } ou lève une erreur générique (pas d'indice sur l'existence du compte) */
export function login(username, password) {
  const d = getDb(); const t = nowMs(); const un = String(username || '').trim().toLowerCase();
  const u = d.prepare('SELECT * FROM staff_users WHERE username = ?').get(un);
  const fail = () => { throw new EventError('bad_credentials', 'Identifiant ou mot de passe incorrect', { status: 401 }); };
  if (!u || !u.active) { scryptSync('x', 'y', 64, { N: 16384, r: 8, p: 1 }); return fail(); }   // temps constant approximatif
  if (u.locked_until && u.locked_until > t) throw new EventError('locked', 'Compte momentanément verrouillé : réessayez dans quelques minutes', { status: 429 });
  if (!verifyPassword(password, u.password_hash)) {
    const n = u.failed_logins + 1;
    d.prepare('UPDATE staff_users SET failed_logins = ?, locked_until = ? WHERE id = ?').run(n >= 5 ? 0 : n, n >= 5 ? t + 5 * 60000 : null, u.id);
    audit(d, { type: 'staff', id: u.id, name: u.display_name }, 'staff.login_failed', 'staff', u.id, { attempts: n });
    return fail();
  }
  const sid = randomBytes(32).toString('base64url');
  d.prepare('INSERT INTO staff_sessions (id_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)').run(sha(sid), u.id, t, t + SESSION_MS);
  d.prepare('UPDATE staff_users SET failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?').run(t, u.id);
  audit(d, { type: 'staff', id: u.id, name: u.display_name }, 'staff.login', 'staff', u.id);
  return { cookie: `${sid}.${sign(sid)}`, user: u, maxAge: SESSION_MS / 1000 };
}
export function logout(cookieValue) {
  const sid = String(cookieValue || '').split('.')[0]; if (sid) getDb().prepare('DELETE FROM staff_sessions WHERE id_hash = ?').run(sha(sid));
}
/** Utilisateur de la session (ou null) */
export function sessionUser(cookieValue) {
  const [sid, sig] = String(cookieValue || '').split('.'); if (!sid || !sig) return null;
  const good = sign(sid); try { if (!timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null; } catch { return null; }
  const d = getDb(); const t = nowMs();
  const s = d.prepare('SELECT * FROM staff_sessions WHERE id_hash = ?').get(sha(sid));
  if (!s || s.expires_at <= t) { if (s) d.prepare('DELETE FROM staff_sessions WHERE id_hash = ?').run(s.id_hash); return null; }
  const u = d.prepare('SELECT * FROM staff_users WHERE id = ? AND active = 1').get(s.user_id);
  return u || null;
}
/** L'administration a tous les droits ; les autres rôles sont indépendants (un compte peut cumuler plusieurs rôles) */
export function hasRole(user, ...needed) {
  const r = parseRoles(user?.roles); if (r.includes('administration')) return true;
  return needed.some((n) => r.includes(n));
}
export function requireRole(user, ...needed) {
  if (!user) throw new EventError('unauthenticated', 'Connexion requise', { status: 401 });
  if (!hasRole(user, ...needed)) throw new EventError('forbidden', 'Accès non autorisé pour ce compte', { status: 403 });
  return user;
}
export function purgeExpiredSessions() { getDb().prepare('DELETE FROM staff_sessions WHERE expires_at <= ?').run(nowMs()); }
