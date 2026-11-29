// MAGALAÏ — dessin des prénoms en « Brown Sugar »
// -----------------------------------------------------------------------------
// Brown Sugar est la police du logo (disponible dans Canva, pas téléchargeable).
// On ne publie donc PAS de fichier de police : les contours des lettres récupérées
// dans tes PDF (data/private/brown-sugar-glyphs.json) servent à dessiner chaque
// prénom en SVG (un simple tracé), comme le logo lui-même.
//
// Lettres disponibles aujourd'hui : A B C D E G I L M N O P R S T U É Ï  + chiffres 0-6.
// Pour les autres (F H J K Q V W X Y Z, accents grave/circonflexe…) : exporter
// l'alphabet complet depuis Canva en PDF (voir LISEZMOI.txt) puis relancer
// `node tools/ajouter-lettres.mjs` — ou me le demander.
// -----------------------------------------------------------------------------
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const STORE_FILE = path.join(here, '..', 'data', 'private', 'brown-sugar-glyphs.json');

let STORE = null;
export function loadStore(force = false) {
  if (!STORE || force) STORE = JSON.parse(readFileSync(STORE_FILE, 'utf8'));
  return STORE;
}

const ARITY = { M: 2, L: 2, T: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, Z: 0 };
const TOKEN = /([MLHVCSQTZmlhvcsqtz])|(-?\d*\.?\d+(?:e[-+]?\d+)?)/g;

/** Parse un tracé SVG en commandes absolues ({c, n:[...]}) */
function parsePath(d) {
  const cmds = [];
  let cur = null;
  for (const m of d.matchAll(TOKEN)) {
    if (m[1]) {
      cur = m[1].toUpperCase();
      if (cur === 'Z') cmds.push({ c: 'Z', n: [] });
      else cmds.push({ c: cur, n: [] });
    } else if (cur && cur !== 'Z') {
      const last = cmds[cmds.length - 1];
      if (last.n.length >= ARITY[cur]) cmds.push({ c: cur, n: [] });
      cmds[cmds.length - 1].n.push(parseFloat(m[2]));
    }
  }
  return cmds;
}

const r1 = (v) => Math.round(v * 10) / 10;

/** Applique : x' = x + dx ; y' = dy − y   (la police est « y vers le haut », le SVG « y vers le bas ») */
function transformCmds(cmds, dx, dy) {
  let out = '';
  for (const { c, n } of cmds) {
    if (c === 'Z') { out += 'Z'; continue; }
    if (c === 'H') { out += 'H' + r1(n[0] + dx); continue; }
    if (c === 'V') { out += 'V' + r1(dy - n[0]); continue; }
    const pts = [];
    for (let i = 0; i < n.length; i += 2) pts.push(r1(n[i] + dx), r1(dy - n[i + 1]));
    out += c + pts.join(' ');
  }
  return out;
}

const GLYPH_KEY = (ch) => ch; // clés = caractères majuscules (É, Ï, chiffres…)

/**
 * Dessine un prénom. Renvoie { d, w, h, baseline, missing }.
 *  - d : tracé SVG unique (viewBox "0 0 w h")
 *  - missing : lettres absentes de la police récupérée (le prénom est alors à dessiner autrement)
 */
export function layoutName(text, opts = {}) {
  const st = loadStore();
  const tracking = opts.tracking ?? st.tracking ?? 31;
  const pad = opts.pad ?? 14;
  const t = String(text || '').normalize('NFC').toUpperCase().trim();
  const missing = [];
  const placed = [];
  let pen = 0;
  let prev = null;
  for (const ch of [...t]) {
    if (ch === ' ') { pen += 300; prev = null; continue; }
    const g = st.glyphs[GLYPH_KEY(ch)];
    if (!g) { if (!missing.includes(ch)) missing.push(ch); continue; }
    if (prev) pen += tracking + (st.kerning?.[prev + ch] ?? 0);
    placed.push({ g, x: pen });
    pen += g.adv;
    prev = ch;
  }
  if (!placed.length) return { d: '', w: 0, h: 0, baseline: 0, missing };

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const { g, x } of placed) {
    const [bx0, by0, bx1, by1] = g.b;
    minX = Math.min(minX, x + bx0); maxX = Math.max(maxX, x + bx1);
    minY = Math.min(minY, by0);     maxY = Math.max(maxY, by1);
  }
  // Hauteur fixe commune à tous les prénoms (capitales) pour un alignement régulier,
  // sauf si un accent dépasse.
  const top = Math.max(maxY, 700);
  const bottom = Math.min(minY, 0);
  const dx = pad - minX;
  const dy = top + pad;
  let d = '';
  for (const { g, x } of placed) d += transformCmds(parsePath(g.d), x + dx, dy);
  const w = Math.round(maxX - minX + 2 * pad);
  const h = Math.round(top - bottom + 2 * pad);
  return { d, w, h, baseline: Math.round(top + pad), missing };
}

/** SVG autonome (couleur fixe) — utile pour exporter un fichier ou tester */
export function nameSvg(text, color = '#6E1423', opts = {}) {
  const r = layoutName(text, opts);
  if (!r.d) return '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r.w} ${r.h}" role="img" aria-label="${String(text).replace(/"/g, '&quot;')}"><path fill="${color}" d="${r.d}"/></svg>`;
}

/** Quelles lettres de `text` manquent ? (liste vide = OK) */
export function missingLetters(text) {
  return layoutName(text).missing;
}

export function availableLetters() {
  return Object.keys(loadStore().glyphs).sort();
}
