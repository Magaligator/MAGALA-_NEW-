// Anglais et allemand dans le navigateur : les pages arrivent déjà traduites du serveur ; ce module traduit ce que les scripts construisent ensuite
// (panier, recherche, fiches chargées, messages…). Même moteur et mêmes dictionnaires que le serveur.
import { ROOT, LANG } from './api.js';
import { makeTranslator, splitLang, withLang } from './i18n-core.js';

export { LANG };
export const PAGE_LANG = (l) => withLang(splitLang(location.pathname).path, l) + location.search + location.hash;
const ATTRS = ['alt', 'title', 'aria-label', 'placeholder', 'aria-description'];
let tr = (s) => s;
export const t = (s) => tr(s);

export async function initI18n() {
  if (LANG === 'fr') return;
  try { tr = makeTranslator(await (await fetch(`${ROOT}assets/data/i18n-${LANG}.json`)).json(), LANG); } catch { return; }   // sans dictionnaire : la page reste en français
  const seen = new WeakMap();
  const text = (n) => { const v = n.nodeValue; if (seen.get(n) === v || !/[A-Za-zÀ-ÿ]/.test(v) || n.parentElement?.closest?.('[data-i18n-done]')) return;   // data-i18n-done : déjà traduit par le serveur, ne pas retraduire (ex. « or » anglais lu comme « or » français = l'or)
   const o = tr(v); if (o !== v) n.nodeValue = o; seen.set(n, n.nodeValue); };
  const attrs = (el) => { for (const a of ATTRS) { const v = el.getAttribute?.(a); if (v) { const o = tr(v); if (o !== v) el.setAttribute(a, o); } } };
  const tree = (root) => {
    if (root.nodeType === 3) { if (!/^(SCRIPT|STYLE)$/.test(root.parentElement?.tagName || '')) text(root); return; }
    if (root.nodeType !== 1 || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(root.tagName)) return;
    attrs(root); root.querySelectorAll?.('[alt],[title],[aria-label],[placeholder]').forEach(attrs);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (/^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.parentElement?.tagName || '') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    while (w.nextNode()) text(w.currentNode);
  };
  const obs = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'childList') m.addedNodes.forEach(tree);
      else if (m.type === 'characterData') { if (m.target.parentElement && !/^(SCRIPT|STYLE)$/.test(m.target.parentElement.tagName)) text(m.target); } else attrs(m.target);
    }
    obs.takeRecords();   // nos propres modifications ne relancent rien
  });
  obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  tree(document.documentElement);
}
