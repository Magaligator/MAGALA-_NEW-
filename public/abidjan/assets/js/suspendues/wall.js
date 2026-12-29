// Maquette 4 « Suspendues » — le mur des prénoms : tous les prénoms de la boutique, dessinés en Brown Sugar.
// On tape un prénom : les autres s'éteignent, celui-ci s'allume. Au survol, un aperçu flotte près du pointeur ; au toucher, la fiche s'ouvre.
import * as S from '../store.js';
import { esc, nom, money } from '../ui.js';
import { norm, clamp, enStock, nomCol, reduit, fine } from './common.js';

export function initWall({ namesEl, inputEl, msgEl, peek, onOpen }) {
  const tous = S.produits().filter((p) => p.images?.length).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  namesEl.innerHTML = tous.map((p) => `<button class="sp-nom${enStock(p) ? '' : ' off'}" type="button" data-slug="${p.slug}" data-n="${esc(norm(p.nom))}" aria-label="${esc(p.nom)}, ${esc(nomCol(p.collection))}, ${money(p.prix)}">${nom(p, 'clamp(1.9rem,3.5vw,3.1rem)')}</button>`).join('');
  const boutons = [...namesEl.querySelectorAll('.sp-nom')];
  const img = peek.querySelector('#sp-peek-img'); const nomEl = peek.querySelector('#sp-peek-nom'); const colEl = peek.querySelector('#sp-peek-col'); const pxEl = peek.querySelector('#sp-peek-px');

  // ---------------- aperçu qui suit le pointeur (inertie + légère inclinaison selon la vitesse)
  let tx = 0; let ty = 0; let x = 0; let y = 0; let visible = false; let raf = 0; let premier = true;
  const loop = () => {
    raf = 0; x += (tx - x) * 0.2; y += (ty - y) * 0.2;
    peek.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${clamp((tx - x) * 0.1, -12, 12).toFixed(2)}deg)`;
    if (visible || Math.abs(tx - x) + Math.abs(ty - y) > 0.5) raf = requestAnimationFrame(loop);
  };
  const place = (cx, cy) => { tx = clamp(cx + 30, 12, innerWidth - 292); ty = clamp(cy - 150, 84, innerHeight - 220); if (premier) { x = tx; y = ty; premier = false; } if (!raf) raf = requestAnimationFrame(loop); };
  function montre(b, cx, cy) {
    const p = S.bySlug(b.dataset.slug); if (!p) return;
    img.src = S.img(p, 0, 'mini'); nomEl.textContent = p.nom; colEl.textContent = nomCol(p.collection) + (enStock(p) ? '' : ' · épuisée'); pxEl.textContent = money(p.prix);
    boutons.forEach((n) => n.classList.toggle('hot', n === b)); namesEl.classList.add('focus'); visible = true; peek.classList.add('on'); place(cx, cy);
  }
  function cache() { visible = false; peek.classList.remove('on'); namesEl.classList.remove('focus'); boutons.forEach((n) => n.classList.remove('hot')); premier = true; }
  if (fine && !reduit) {
    namesEl.addEventListener('pointermove', (e) => { const b = e.target.closest('.sp-nom'); if (!b) { cache(); return; } if (!b.classList.contains('hot')) montre(b, e.clientX, e.clientY); else place(e.clientX, e.clientY); });
    namesEl.addEventListener('pointerleave', cache);
  }
  namesEl.addEventListener('focusin', (e) => { const b = e.target.closest('.sp-nom'); if (!b || e.target.matches(':hover')) return; const r = b.getBoundingClientRect(); montre(b, r.right, r.top); });
  namesEl.addEventListener('focusout', cache);
  namesEl.addEventListener('click', (e) => { const b = e.target.closest('.sp-nom'); if (!b) return; cache(); onOpen(b.dataset.slug, tous, b); });

  // ---------------- saisie : les prénoms s'allument
  let exact = null;
  const filtre = () => {
    const q = norm(inputEl.value); exact = null;
    if (!q) { boutons.forEach((b) => b.classList.remove('hit', 'dim')); msgEl.textContent = ''; return; }
    let n = 0;
    boutons.forEach((b) => { const v = b.dataset.n; const hit = v.startsWith(q) || (q.length > 2 && v.includes(q)); b.classList.toggle('hit', hit); b.classList.toggle('dim', !hit); if (hit) { n++; if (v === q && !exact) exact = b; } });
    const brut = esc(inputEl.value.trim());
    if (!n) msgEl.innerHTML = `Pas encore de « ${brut} »… peut-être la prochaine. <a href="/contact/abidjan">Dites-le-nous</a>.`;
    else if (exact) msgEl.innerHTML = `<b>${esc(S.bySlug(exact.dataset.slug).nom)}</b> existe. <button type="button" class="sp-link" data-voir>Voir la paire</button>`;
    else msgEl.textContent = `${n} prénom${n > 1 ? 's' : ''} commence${n > 1 ? 'nt' : ''} ainsi.`;
  };
  inputEl.addEventListener('input', filtre);
  inputEl.addEventListener('keydown', (e) => { if (e.key === 'Escape' && inputEl.value) { inputEl.value = ''; filtre(); } });
  inputEl.addEventListener('keydown', (e) => { if (e.key !== 'Enter') return; e.preventDefault(); const hits = boutons.filter((b) => b.classList.contains('hit')); const cible = exact || (hits.length === 1 ? hits[0] : null); if (cible) onOpen(cible.dataset.slug, tous, cible); });
  msgEl.addEventListener('click', (e) => { if (e.target.closest('[data-voir]') && exact) onOpen(exact.dataset.slug, tous, exact); });
}
