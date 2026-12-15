// 16/12/2026 : « même épuisées, elles restent affichées comme épuisées » (victimes de leur succès).
// Stock lié : toutes les pièces actives figurent dans le catalogue de la soirée, même à 0 ; lot séparé : seulement les pièces allouées.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './helpers.mjs';
import * as D from '../server/event/domain.mjs';
import * as A from '../server/event/auth.mjs';

const T0 = Date.parse('2026-12-18T20:30:00+01:00'); D.setClock(() => T0);
const db = freshDb();                                    // nala : 5, lucie : 1, alma : 0
const admin = (() => { const id = A.createStaff({ username: 'adm', displayName: 'Magali', roles: ['administration', 'caisse'], password: 'motdepasse-test' }); return db.getDb().prepare('SELECT * FROM staff_users WHERE id = ?').get(id); })();

test('stock lié : une pièce à 0 reste au catalogue de la soirée, marquée épuisée', () => {
  const ev = D.createEvent({ name: 'Soirée', slug: 'epuisees-1612', startsAt: T0, endsAt: T0 + 3 * 3600000, mode: 'live' }, admin); D.openEvent(ev, admin);
  const cat = D.eventCatalogue(true);
  const alma = cat.products.find((p) => p.slug === 'alma');
  assert.ok(alma, 'alma (stock 0) est toujours affichée');
  assert.equal(alma.available, 0);
  assert.equal(D.eventCatalogue(true).products.length, 3);
  assert.equal(Object.keys(D.availability().available).length, 3, 'les disponibilités couvrent aussi les épuisées');
  D.closeEvent(ev, admin, { force: true });
});
