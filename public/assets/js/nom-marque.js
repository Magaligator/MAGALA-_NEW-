// Le nom MAGALAÏ s'écrit toujours en « Brown Sugar » (la police du logo) dans les textes du site.
// Brown Sugar n'existe qu'en dessin (contours SVG) : le nom est donc affiché par <span class="mg">MAGALAÏ</span>, dont le texte reste dans la page
// (lecteurs d'écran, copier-coller, Google) mais est remplacé à l'écran par le logo (masque CSS : .mg dans base.css).
// Jamais touchés : adresses e-mail et sites (info@magalai.ch, magalai.ch, @magalai_…), balises <title>/<meta>, scripts, champs de saisie, attributs.
export const NOM_RX = /(?<![\w@./_-])MAGALA[ÏI](?![\w@_-]|\.\w)/gi;
const NOM_TEST = new RegExp(NOM_RX.source, 'i');   // sans « g » : .test() ne garde pas de position
export const NOM_HTML = (m) => `<span class="mg">${m}</span>`;
/** Texte déjà échappé (HTML) → même texte avec le nom habillé. */
export const habillerTexte = (s) => s.replace(NOM_RX, NOM_HTML);

const IGNORE = 'script,style,title,textarea,option,select,svg,noscript,.mg,[data-no-brand],input,code,pre';
/** Habille le nom dans un morceau du document (navigateur). Idempotent. */
export function habillerDom(root = document.body) {
  if (!root) return;
  const base = root.nodeType === 3 ? root.parentNode : root; if (!base || base.nodeType !== 1) return;   // texte déjà retiré de la page (page redessinée) : rien à faire
  const w = document.createTreeWalker(base, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (NOM_TEST.test(n.nodeValue) && !n.parentElement?.closest(IGNORE) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
  const noeuds = []; while (w.nextNode()) noeuds.push(w.currentNode);
  for (const n of noeuds) {
    const frag = document.createDocumentFragment(); let dernier = 0; const t = n.nodeValue;
    for (const m of t.matchAll(NOM_RX)) {
      if (m.index > dernier) frag.append(t.slice(dernier, m.index));
      const s = document.createElement('span'); s.className = 'mg'; s.textContent = m[0]; frag.append(s); dernier = m.index + m[0].length;
    }
    if (dernier < t.length) frag.append(t.slice(dernier));
    n.replaceWith(frag);
  }
}
/** À appeler une fois par page : habille l'existant, puis tout ce que les scripts ajoutent ensuite. */
export function initNomMarque() {
  habillerDom(document.body);
  let en = 0;
  new MutationObserver((muts) => {
    if (en) return; en = 1;
    for (const m of muts) for (const n of m.addedNodes) { if (n.nodeType === 1 && n.closest(IGNORE)) continue; if (n.nodeType === 3 || n.nodeType === 1) habillerDom(n); }
    en = 0;
  }).observe(document.body, { childList: true, subtree: true });
}
