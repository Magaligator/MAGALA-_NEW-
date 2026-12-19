import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readdirSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sauvegarderBase, ranger } from '../server/sauvegarde.mjs';
import { config } from '../server/config.mjs';

test('la sauvegarde est une copie lisible de la base, commandes comprises', () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'magalai-sauv-'));
  const src = path.join(tmp, 'src.db');
  const d = new DatabaseSync(src);
  d.exec("PRAGMA journal_mode = WAL; CREATE TABLE commandes (numero TEXT, total REAL); INSERT INTO commandes VALUES ('MG-2026-0001', 102)");
  const f = sauvegarderBase(d, { dir: path.join(tmp, 'sauv') });
  assert.ok(f && existsSync(f));
  const copie = new DatabaseSync(f);
  assert.deepEqual(copie.prepare('SELECT numero, total FROM commandes').all().map((r) => ({ ...r })), [{ numero: 'MG-2026-0001', total: 102 }]);
  // une étiquette donne un autre nom (copie « avant purge »)
  assert.match(sauvegarderBase(d, { dir: path.join(tmp, 'sauv'), etiquette: 'avant-purge-commandes' }), /avant-purge-commandes\.db$/);
});

test('le rangement garde 3 jours complets puis une copie par jour, et ne touche pas aux copies étiquetées', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'magalai-rang-'));
  const maintenant = Date.UTC(2026, 11, 19, 12, 0, 0);
  const cree = (nom, ageH) => { const p = path.join(dir, nom); writeFileSync(p, 'x'); const t = (maintenant - ageH * 3600_000) / 1000; utimesSync(p, t, t); };
  cree('magalai-20261219-060000Z.db', 6);
  cree('magalai-20261218-060000Z.db', 30);
  cree('magalai-20261215-180000Z.db', 90);    // plus de 3 jours : la plus récente du 15
  cree('magalai-20261215-060000Z.db', 102);   // même jour : supprimée
  cree('magalai-20261001-060000Z.db', 24 * 79);   // plus de 60 jours : supprimée
  cree('magalai-20261215-060000Z-avant-purge-commandes.db', 102);   // étiquetée : intacte
  assert.equal(ranger({ dir, maintenant }), 2);
  assert.deepEqual(readdirSync(dir).sort(), ['magalai-20261215-060000Z-avant-purge-commandes.db', 'magalai-20261215-180000Z.db', 'magalai-20261218-060000Z.db', 'magalai-20261219-060000Z.db']);
});

test('le dossier des sauvegardes est dans data/ par défaut', () => {
  assert.match(config.backupDir.replace(/\\/g, '/'), /data\/sauvegardes$/);
});
