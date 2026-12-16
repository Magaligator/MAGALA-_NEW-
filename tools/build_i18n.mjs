// Génère public/assets/data/i18n-en.json et i18n-de.json à partir de data/i18n/dict.json (texte français → [anglais, allemand]) et patterns.json.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const norm = (s) => s.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
const dict = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/dict.json'), 'utf8'));
const patterns = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/patterns.json'), 'utf8'));
const extra = (() => { try { return JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/extra.json'), 'utf8')); } catch { return {}; } })();   // ajouts rapides : { "texte français": ["anglais", "allemand"] }
mkdirSync(path.join(ROOT, 'public/assets/data'), { recursive: true });
let n = 0;
for (const [i, lang] of ['en', 'de'].entries()) {
  const map = {};
  for (const [fr, tr] of Object.entries({ ...dict, ...extra })) { if (tr[i] && norm(tr[i]) !== norm(fr)) map[norm(fr)] = tr[i]; }
  writeFileSync(path.join(ROOT, `public/assets/data/i18n-${lang}.json`), JSON.stringify({ map, rx: patterns[lang] }));
  n = Object.keys(map).length;
}
console.log(`i18n-en.json et i18n-de.json écrits (${n} textes)`);
