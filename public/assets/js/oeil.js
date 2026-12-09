// Bouton « œil » sur chaque champ mot de passe (09/12/2026) : on peut afficher ce qu'on a tapé, puis le masquer de nouveau.
// Module autonome : il suffit de l'importer ; les champs ajoutés plus tard (formulaires redessinés) sont équipés automatiquement.
const OEIL = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const BARRE = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';

function style() {
  if (document.getElementById('mg-oeil-css')) return;
  const s = document.createElement('style'); s.id = 'mg-oeil-css';
  s.textContent = `.mg-oeil-zone{position:relative;display:block}
.mg-oeil-zone>input{width:100%;padding-right:3rem!important;box-sizing:border-box}
.mg-oeil{position:absolute;right:.25rem;top:50%;translate:0 -50%;width:2.5rem;height:2.5rem;display:grid;place-items:center;border:0;background:none;color:inherit;opacity:.65;cursor:pointer;padding:0;border-radius:6px}
.mg-oeil:hover,.mg-oeil:focus-visible{opacity:1}.mg-oeil:focus-visible{outline:2px solid currentColor;outline-offset:1px}`;
  document.head.append(s);
}
export function equiper(input) {
  if (!input || input.dataset.oeil) return; input.dataset.oeil = '1'; style();
  const zone = document.createElement('span'); zone.className = 'mg-oeil-zone';
  input.replaceWith(zone); zone.append(input);
  const b = document.createElement('button'); b.type = 'button'; b.className = 'mg-oeil';
  const maj = () => { const vu = input.type === 'text'; b.innerHTML = vu ? BARRE : OEIL; b.setAttribute('aria-label', vu ? 'Masquer le mot de passe' : 'Afficher le mot de passe'); b.setAttribute('aria-pressed', String(vu)); b.title = b.getAttribute('aria-label'); };
  b.addEventListener('click', () => { const pos = input.selectionStart; input.type = input.type === 'password' ? 'text' : 'password'; maj(); input.focus(); try { input.setSelectionRange(pos, pos); } catch { /* */ } });
  // à l'envoi du formulaire, le champ redevient masqué (le navigateur ne retient pas le mot de passe en clair)
  input.form?.addEventListener('submit', () => { input.type = 'password'; maj(); }, { capture: true });
  maj(); zone.append(b);
}
export function equiperTout(root = document) { for (const i of root.querySelectorAll('input[type="password"]:not([data-oeil])')) equiper(i); }

if (typeof document !== 'undefined') {
  const go = () => { equiperTout(); new MutationObserver(() => equiperTout()).observe(document.body, { childList: true, subtree: true }); };
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
}
