// Maquette 4 « Suspendues » — « Surprends-moi » : le hasard choisit une paire (en stock, dans vos critères), avec un peu de cérémonie.
import * as S from '../store.js';
import { esc, nom, money } from '../ui.js';
import { pieces, enStock, nomCol, reduit } from './common.js';

export function initRoulette({ root, nomEl, resEl, labEl, spkEl, getPool, onOpen }) {
  let timer = 0; let cible = null; let pool = [];
  const tire = (l) => l[Math.floor(Math.random() * l.length)];

  function etincelles() {
    if (reduit) return; spkEl.innerHTML = '';
    for (let i = 0; i < 30; i++) {
      const b = document.createElement('b'); const a = (i / 30) * Math.PI * 2 + Math.random() * 0.4; const d = 120 + Math.random() * 220;
      spkEl.append(b); b.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) scale(0)`, opacity: 0 }], { duration: 900 + Math.random() * 700, easing: 'cubic-bezier(.1,.7,.2,1)', delay: Math.random() * 120 }).finished.then(() => b.remove());
    }
  }
  function fin(p) {
    cible = p; labEl.textContent = 'Elle s’appelle…';
    resEl.innerHTML = `<img src="${S.img(p, 0, 'mini')}" alt="Boucles d’oreilles ${esc(p.nom)}" width="260" height="260"><p>${esc(nomCol(p.collection))} · ${money(p.prix)}</p>${p.personnalite ? `<p class="q">« ${esc(p.personnalite)} »</p>` : ''}
      <div class="a"><button class="sp-btn or" type="button" data-rl-voir>La voir</button><button class="sp-btn ghost clair" type="button" data-rl-autre>Une autre</button></div>`;
    resEl.hidden = false; resEl.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: 'ease-out' });
    etincelles(); resEl.querySelector('[data-rl-voir]').focus({ preventScroll: true });
  }
  function lancer() {
    pool = getPool().filter(enStock); if (!pool.length) pool = pieces().filter(enStock); if (!pool.length) return;
    clearTimeout(timer); root.hidden = false; document.body.classList.add('sp-lock'); resEl.hidden = true; labEl.textContent = 'Une paire pour vous…';
    const p0 = tire(pool); const choix = tire(pieces());
    const suite = []; if (!reduit) for (let i = 0; i < 17; i++) suite.push(tire(pieces())); suite.push(p0);
    let i = 0;
    const next = () => {
      const p = suite[i]; nomEl.innerHTML = `<span>${nom(p, 'clamp(3.6rem,12vw,8.5rem)')}</span>`;
      if (!reduit) nomEl.firstElementChild.animate([{ transform: 'translateY(46%) scale(.96)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 170 + i * 8, easing: 'ease-out' });
      i++; if (i < suite.length) timer = setTimeout(next, 60 + i * i * 1.7); else fin(p);
    };
    void choix; next();
  }
  function fermer() { clearTimeout(timer); if (root.hidden) return; root.hidden = true; document.body.classList.remove('sp-lock'); }
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-rl-close]') || e.target === root) { fermer(); return; }
    if (e.target.closest('[data-rl-autre]')) { lancer(); return; }
    if (e.target.closest('[data-rl-voir]') && cible) { const p = cible; fermer(); onOpen(p.slug, [p, ...pool.filter((x) => x !== p)], null); }
  });
  document.addEventListener('keydown', (e) => { if (!root.hidden && e.key === 'Escape') fermer(); });
  return { lancer, fermer };
}
