// 15/12/2026 : accès de secours à la plateforme (mot de passe admin perdu) par ACCES_SECOURS dans le .env du serveur
import test from 'node:test';
import assert from 'node:assert/strict';
const db = await import('../server/db.mjs');
const A = await import('../server/event/auth.mjs');
db.closeDb(); db.openDb(':memory:');   // base en mémoire : jamais la base du projet

test('ACCES_SECOURS : crée le compte avec tous les rôles, connexion possible', () => {
  assert.equal(A.accesSecours('Magali.Admin:Secours-2026'), 'magali.admin');
  const u = A.listStaff().find((x) => x.username === 'magali.admin');
  assert.deepEqual(u.roles.sort(), ['administration', 'caisse', 'preparation', 'vente']); assert.equal(u.active, true);
  assert.ok(A.login('magali.admin', 'Secours-2026').cookie);
});

test('ACCES_SECOURS : compte existant réactivé, mot de passe remplacé ; redémarrage sans effet', () => {
  const id = A.createStaff({ username: 'magali', displayName: 'Magali', roles: ['administration'], password: 'oublie-123' });
  A.updateStaff(id, { active: false }, { id: null });
  A.accesSecours('magali:Nouveau-456');
  assert.ok(A.login('magali', 'Nouveau-456').cookie);
  assert.throws(() => A.login('magali', 'oublie-123'));
  const sess = () => db.getDb().prepare('SELECT COUNT(*) n FROM staff_sessions WHERE user_id = ?').get(id).n;
  const avant = sess(); A.accesSecours('magali:Nouveau-456'); assert.equal(sess(), avant, 'pas de déconnexion au redémarrage');
});

test('ACCES_SECOURS : vide ou mal formé = aucun effet', () => {
  const n = A.listStaff().length;
  assert.equal(A.accesSecours(''), null); assert.equal(A.accesSecours('sans-deux-points'), null);
  assert.equal(A.listStaff().length, n);
});
