// Anglais et allemand : traduction des pages rendues par le serveur (même moteur et mêmes dictionnaires que le navigateur).
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.mjs';
import { makeTranslator, withLang, LANGS } from '../public/assets/js/i18n-core.js';

export { LANGS, withLang };
const cache = new Map();
/** Traducteur d'une langue (français : identité). Le dictionnaire est lu une fois (public/assets/data/i18n-<lang>.json, produit par « npm run build »). */
export function translatorFor(lang) {
  if (!lang || lang === 'fr') return (s) => s;
  if (!cache.has(lang)) {
    const f = path.join(config.publicDir, 'assets', 'data', `i18n-${lang}.json`);
    cache.set(lang, makeTranslator(existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : { map: {}, rx: [] }, lang));
  }
  return cache.get(lang);
}

const decode = (s) => s.replace(/&(amp|lt|gt|quot|#39|#x27|apos|nbsp);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#x27': "'", apos: "'", nbsp: ' ' }[e]));
const encText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const encAttr = (s) => encText(s).replace(/"/g, '&quot;');
const ATTRS = /\b(alt|title|aria-label|placeholder|aria-description|data-label)="([^"]*)"/g;
const META_OK = /\b(?:name="(?:description|twitter:title|twitter:description)"|property="og:(?:title|description|image:alt)")/;

function trTag(tag, tr) {
  let out = tag.replace(ATTRS, (m, name, v) => { const t = tr(decode(v)); return t === decode(v) ? m : `${name}="${encAttr(t)}"`; });
  if (/^<meta\b/i.test(tag) && META_OK.test(tag)) out = out.replace(/\bcontent="([^"]*)"/, (m, v) => { const t = tr(decode(v)); return t === decode(v) ? m : `content="${encAttr(t)}"`; });
  return out;
}
function trChunk(html, tr) {
  return html
    .replace(/<[a-zA-Z][^>]*>/g, (tag) => trTag(tag, tr))
    .replace(/>([^<>]+)</g, (m, txt) => { if (!/[A-Za-zÀ-ÿ]/.test(txt)) return m; const t = tr(decode(txt)); return t === decode(txt) ? m : '>' + encText(t) + '<'; });
}
const PROTEGE = /<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi;

/** Adresse interne → adresse de la langue (« boutique » → « /en/boutique », « / » → « /en ») ; le reste est laissé tel quel */
export function langHref(h, lang) {
  if (!h || /^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(h)) return h;
  if (h.startsWith('/')) return /^\/(?:assets|api|admin|event|favicon|sitemap|robots|llms|site\.webmanifest|en(?:[/?#]|$)|de(?:[/?#]|$))/.test(h) ? h : withLang(h, lang);
  if (/^(?:assets\/|\.\.\/|\?)/.test(h)) return h;
  const rel = h.replace(/^\.\//, '');
  return withLang('/' + (rel === '' || rel.startsWith('?') ? rel : rel), lang);
}

/** Traduit une page HTML complète : textes, attributs utiles (alt, title, aria-label, placeholder, meta) et liens internes. Scripts, styles et commentaires sont intacts. */
export function translateHtml(html, lang) {
  if (lang === 'fr') return html;
  const tr = translatorFor(lang);
  let out = ''; let last = 0;
  for (const m of html.matchAll(PROTEGE)) { out += trChunk(html.slice(last, m.index), tr) + m[0]; last = m.index + m[0].length; }
  out += trChunk(html.slice(last), tr);
  return out.replace(/<a\b[^>]*>/g, (tag) => tag.replace(/\bhref="([^"]*)"/, (m, h) => `href="${langHref(decode(h), lang).replace(/&/g, '&amp;')}"`));
}
