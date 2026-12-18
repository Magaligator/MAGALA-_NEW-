// Le nom MAGALAÏ en « Brown Sugar » dans les pages rendues par le serveur (même règle que public/assets/js/nom-marque.js, pour que le logo
// apparaisse dès le premier affichage, sans clignotement). On ne touche ni au <head>, ni aux scripts, ni aux attributs, ni aux champs de saisie.
import { habillerTexte } from '../public/assets/js/nom-marque.js';

const PROTEGE = /<head\b[\s\S]*?<\/head>|<(script|style|svg|textarea|select|noscript|title)\b[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<span class="mg">[\s\S]*?<\/span>/gi;
const texte = (chunk) => chunk.replace(/>([^<>]+)</g, (m, t) => (/MAGALA/i.test(t) ? '>' + habillerTexte(t) + '<' : m));

export function habillerNom(html) {
  let out = ''; let last = 0;
  for (const m of html.matchAll(PROTEGE)) { out += texte(html.slice(last, m.index)) + m[0]; last = m.index + m[0].length; }
  return out + texte(html.slice(last));
}
