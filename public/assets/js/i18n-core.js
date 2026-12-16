// Moteur de traduction (anglais, allemand) : le même fichier sert le serveur (pages rendues) et le navigateur (textes construits par les scripts).
// Principe : le français reste la langue source ; un dictionnaire { texte français → traduction } + quelques motifs (nombres, noms de pièces, dates).
// Ce qui n'est pas dans le dictionnaire reste en français (jamais de texte inventé).

export const LANGS = ['fr', 'en', 'de'];
const MOIS = { en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], de: ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'] };
const JOURS = { en: { lun: 'Mon', mar: 'Tue', mer: 'Wed', jeu: 'Thu', ven: 'Fri', sam: 'Sat', dim: 'Sun' }, de: { lun: 'Mo.', mar: 'Di.', mer: 'Mi.', jeu: 'Do.', ven: 'Fr.', sam: 'Sa.', dim: 'So.' } };
const MOIS_FR = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'];
const norm = (s) => s.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
const SEP = /(, | – | — | · | ; |; | : |: )/;

export function makeTranslator(dict, lang) {
  const map = new Map(Object.entries(dict.map || {}));
  const rx = (dict.rx || []).map(([p, r]) => [new RegExp(p, 'u'), r]);

  function date(core) {
    const m = /^(lun|mar|mer|jeu|ven|sam|dim)\.? (\d{1,2}) (janv|févr|mars|avr|mai|juin|juil|août|sept|oct|nov|déc)\.?$/i.exec(core);
    if (!m) return null;
    const mo = MOIS[lang][MOIS_FR.indexOf(m[3].toLowerCase())]; m[1] = m[1].toLowerCase();
    return lang === 'de' ? `${JOURS.de[m[1]]}, ${m[2]}. ${mo}` : `${JOURS.en[m[1]]} ${m[2]} ${mo}`;
  }
  /** correspondance exacte (avec ou sans majuscule initiale) */
  function exact(s) {
    const k = norm(s); if (map.has(k)) return map.get(k);
    const c = s[0];
    if (c && c !== c.toUpperCase()) { const up = map.get(norm(c.toUpperCase() + s.slice(1))); if (up != null) return lang === 'en' ? up[0].toLowerCase() + up.slice(1) : up; }
    return null;
  }
  function lookup(core, depth) {
    const k = norm(core);
    if (map.has(k)) return map.get(k);
    const d = date(core); if (d) return d;
    for (const [re, rep] of rx) {
      const mm = re.exec(core);
      if (mm) return rep.replace(/\{(\d)\}/g, (_, i) => tr(mm[i] || '', depth + 1)).replace(/\$(\d)/g, (_, i) => mm[i] || '');
    }
    // « blanc » → « Blanc » → « White » → « white » (anglais seulement : en allemand les noms gardent leur majuscule) — correspondance exacte seulement
    const c0 = core[0];
    if (c0 && c0 !== c0.toUpperCase()) {
      const up = map.get(norm(c0.toUpperCase() + core.slice(1)));
      if (up != null) return lang === 'en' ? up[0].toLowerCase() + up.slice(1) : up;
    }
    // « Description. Phrase finale. » : texte produit suivi de sa phrase de personnalité
    for (const m of core.matchAll(/[.!?…»”] +(?=[A-ZÉÀ«“])/g)) {
      const cut = m.index + 1; const l = map.get(norm(core.slice(0, cut))); const r = map.get(norm(core.slice(cut)));
      if (l != null && r != null) return l + ' ' + r;
    }
    if (depth < 3) {   // textes composés (« Géométrique; blanc, bleu ») : on cherche les plus longs morceaux connus, puis chaque mot reconnu
      const parts = core.split(SEP);
      if (parts.length > 1) {
        let any = false; let out = ''; let i = 0;
        while (i < parts.length) {
          if (i % 2) { out += parts[i]; i++; continue; }
          let hit = null; let end = i;
          for (let j = parts.length - 1; j >= i; j -= 2) { const cand = parts.slice(i, j + 1).join('').trim(); const t = cand ? exact(cand) : null; if (t != null) { hit = t; end = j; break; } }
          if (hit != null) { any = true; out += hit; i = end + 1; continue; }
          const p = parts[i]; const t = p.trim() ? lookup(p.trim(), depth + 1) : null;
          if (t != null) { any = true; out += t; } else out += p;
          i++;
        }
        if (any) return out;
      }
    }
    return null;
  }
  function tr(str, depth = 0) {
    if (!str || lang === 'fr') return str;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(str);
    if (!m[2]) return str;
    const out = lookup(m[2], depth);
    return out == null ? str : m[1] + out + m[3];
  }
  return tr;
}

/** Langue d'une adresse : « /en/boutique » → { lang: 'en', path: '/boutique' } */
export function splitLang(pathname) {
  const m = /^\/(en|de)(\/.*)?$/.exec(pathname);
  return m ? { lang: m[1], path: m[2] || '/' } : { lang: 'fr', path: pathname };
}
export const withLang = (path, lang) => (lang === 'fr' ? path : `/${lang}${path === '/' ? '' : path}`);
