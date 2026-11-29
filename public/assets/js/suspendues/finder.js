// Maquette 4 « Suspendues » — « Trouvez votre paire » : des filtres qui répondent en direct.
// Chaque puce affiche le nombre de paires qu'elle donnerait (jamais d'impasse), la grille se réarrange en glissant (FLIP),
// les cartes s'inclinent très légèrement sous le pointeur, et le résumé reste collé en haut pendant le défilement.
import * as S from '../store.js';
import { esc, nom, money, urlProduit } from '../ui.js';
import { icon } from '../icons.js';
import { OCC, TYPES, COULS, BUDGETS, couleurOk, pieces, enStock, nomCol, reduit, fine } from './common.js';

const GROUPES = [
  { g: 'fam', q: 'Quelle famille ?', opts: () => S.collections().filter((c) => S.parCollection(c.id).length).map((c) => [c.id, c.nom.replace(/^Les /, '')]) },
  { g: 'occ', q: 'Pour quelle occasion ?', opts: () => OCC },
  { g: 'type', q: 'Quelle forme ?', opts: () => TYPES },
  { g: 'coul', q: 'Quel éclat ?', opts: () => COULS.map((c) => [c[0], c[1]]) },
  { g: 'bud', q: 'Votre budget, en CHF', opts: () => BUDGETS },
];
const TRIS = [['pertinence', 'Notre sélection'], ['nouveautes', 'Nouveautés'], ['prix-asc', 'Prix croissant'], ['prix-desc', 'Prix décroissant']];

export function initFinder({ filtersEl, sumEl, gridEl, videEl, onOpen }) {
  const st = { fam: '', occ: '', type: '', coul: '', bud: 0, tri: 'pertinence' };
  const tous = pieces();
  const ok = (p, f) => (!f.fam || p.collection === f.fam) && (!f.occ || (p.occasions || []).includes(f.occ)) && (!f.type || p.type === f.type) && (!f.coul || couleurOk(p, f.coul)) && (!f.bud || p.prix <= f.bud);
  const liste = (f = st) => tous.filter((p) => ok(p, f));
  const compte = (g, v) => liste({ ...st, [g]: v }).length;
  const score = (p) => (enStock(p) ? 0 : 1000) + (p.vedette ? -2 : 0) + (p.nouveau ? -1 : 0);
  const trier = (l) => {
    const a = [...l];
    if (st.tri === 'prix-asc') return a.sort((x, y) => x.prix - y.prix);
    if (st.tri === 'prix-desc') return a.sort((x, y) => y.prix - x.prix);
    if (st.tri === 'nouveautes') return a.sort((x, y) => Number(!!y.nouveau) - Number(!!x.nouveau) || Number(enStock(y)) - Number(enStock(x)));
    return a.sort((x, y) => score(x) - score(y));
  };

  // ------------------------------------------------------------ filtres
  function rendreFiltres() {
    const a = document.activeElement; const focus = a?.classList?.contains('sp-chip') ? { g: a.dataset.g, v: a.dataset.v } : null;
    filtersEl.innerHTML = GROUPES.map(({ g, q, opts }) => {
      const tout = g === 'bud' ? 'Sans limite' : 'Toutes';
      const chips = opts().map(([v, l]) => {
        const n = compte(g, v); const on = String(st[g]) === String(v);
        return `<button class="sp-chip${on ? ' on' : ''}" type="button" data-g="${g}" data-v="${v}" aria-pressed="${on}"${n === 0 && !on ? ' disabled' : ''}>${esc(l)}<sup>${n}</sup></button>`;
      }).join('');
      return `<div class="sp-row" role="group" aria-label="${esc(q)}"><span class="sp-q">${esc(q)}</span><div class="sp-chips"><button class="sp-chip${!st[g] ? ' on' : ''}" type="button" data-g="${g}" data-v="" aria-pressed="${!st[g]}">${tout}</button>${chips}</div></div>`;
    }).join('');
    if (focus) filtersEl.querySelector(`.sp-chip[data-g="${focus.g}"][data-v="${focus.v}"]`)?.focus({ preventScroll: true });
  }
  function rendreSomme(n) {
    const pills = GROUPES.filter(({ g }) => st[g]).map(({ g, opts }) => {
      const l = g === 'bud' ? `jusqu’à CHF ${st.bud}` : opts().find((o) => String(o[0]) === String(st[g]))?.[1];
      return `<button class="sp-pill" type="button" data-clear="${g}">${esc(l || '')}<span aria-hidden="true"> ✕</span><span class="sr-only"> retirer ce critère</span></button>`;
    }).join('');
    sumEl.innerHTML = `<div class="sp-sum-in"><p class="sp-count"><b>${n}</b> paire${n > 1 ? 's' : ''} pour vous</p>
      <div class="sp-pills">${pills}${pills ? '<button class="sp-reset" type="button" data-reset>Tout effacer</button>' : ''}</div>
      <div class="sp-sum-r"><label class="sr-only" for="sp-tri">Trier les paires</label><select id="sp-tri">${TRIS.map(([v, l]) => `<option value="${v}"${st.tri === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <button class="sp-btn small" type="button" data-surprise>${icon('sparkle')}<span>Surprends-moi</span></button></div></div>`;
  }

  // ------------------------------------------------------------ cartes
  const cartes = new Map();
  function carte(p) {
    let el = cartes.get(p.slug); if (el) return el;
    el = document.createElement('article'); el.className = 'sp-card'; el.dataset.slug = p.slug;
    const b = p.images[1]; const bas = enStock(p) && p.stock <= 3;
    el.innerHTML = `<div class="sp-card-in">
      <div class="sp-card-stage"><img class="a${b ? ' avec-b' : ''}" src="${S.img(p, 0, 'mini')}" alt="Boucles d’oreilles ${esc(p.nom)}" loading="lazy" decoding="async" width="520" height="520">${b ? `<img class="b" src="${S.img({ images: [b] }, 0)}" alt="" aria-hidden="true" loading="lazy" decoding="async">` : ''}<i class="sp-gl" aria-hidden="true"></i></div>
      <span class="sp-badges">${!enStock(p) ? '<i class="off">Épuisée</i>' : ''}${p.nouveau && enStock(p) ? '<i>Nouveau</i>' : ''}${bas ? `<i class="bas">Plus que ${p.stock}</i>` : ''}</span>
      <div class="sp-card-info"><h3>${nom(p, 'clamp(1.5rem,1.9vw,1.85rem)')}</h3><span class="sp-px">${money(p.prix)}</span></div>
      <p class="sp-card-meta">${esc(nomCol(p.collection))}${p.pierre ? ' · ' + esc(p.pierre) : ''}</p></div>
      <button class="sp-card-hit" type="button" data-qv="${p.slug}" aria-label="Voir ${esc(p.nom)}, ${money(p.prix)}"></button>
      <button class="sp-fav" type="button" data-fav="${p.slug}" aria-pressed="${S.isFav(p.slug)}" aria-label="Ajouter ${esc(p.nom)} aux favoris">${icon('heart')}</button>
      ${enStock(p) ? `<button class="sp-add" type="button" data-add="${p.slug}" aria-label="Ajouter ${esc(p.nom)} au panier">${icon('plus')}</button>` : `<a class="sp-add me" href="${urlProduit(p.slug)}#prevenir" aria-label="Me prévenir quand ${esc(p.nom)} revient">M’avertir</a>`}`;
    cartes.set(p.slug, el); return el;
  }

  function rendreGrille(anim = true) {
    const l = trier(liste());
    rendreFiltres(); rendreSomme(l.length);
    videEl.hidden = l.length > 0; gridEl.hidden = l.length === 0;
    const premiers = new Map(); for (const [s, el] of cartes) if (el.parentNode === gridEl) premiers.set(s, el.getBoundingClientRect());
    const garder = new Set(l.map((p) => p.slug));
    for (const [s, el] of cartes) if (!garder.has(s) && el.parentNode) el.remove();
    const frag = document.createDocumentFragment(); l.forEach((p) => frag.append(carte(p))); gridEl.append(frag);
    if (!anim || reduit) return;
    let k = 0;
    l.forEach((p) => {
      const el = cartes.get(p.slug); const f = premiers.get(p.slug);
      if (f) { const r = el.getBoundingClientRect(); const dx = f.left - r.left; const dy = f.top - r.top; if (Math.abs(dx) + Math.abs(dy) > 1) el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 560, easing: 'cubic-bezier(.22,.61,.36,1)' }); }
      else el.animate([{ opacity: 0, transform: 'translateY(18px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: Math.min(k++ * 22, 320), easing: 'cubic-bezier(.22,.61,.36,1)', fill: 'backwards' });
    });
  }

  // ------------------------------------------------------------ gestes
  filtersEl.addEventListener('click', (e) => {
    const c = e.target.closest('.sp-chip'); if (!c || c.disabled) return;
    const g = c.dataset.g; const v = g === 'bud' ? Number(c.dataset.v) || 0 : c.dataset.v;
    st[g] = String(st[g]) === String(v) ? (g === 'bud' ? 0 : '') : v; rendreGrille();
  });
  sumEl.addEventListener('click', (e) => {
    const x = e.target.closest('[data-clear]'); if (x) { st[x.dataset.clear] = x.dataset.clear === 'bud' ? 0 : ''; rendreGrille(); return; }
    if (e.target.closest('[data-reset]')) reset();
  });
  sumEl.addEventListener('change', (e) => { if (e.target.id === 'sp-tri') { st.tri = e.target.value; rendreGrille(); } });
  videEl.addEventListener('click', (e) => { if (e.target.closest('[data-reset]')) reset(); });
  gridEl.addEventListener('click', (e) => { const b = e.target.closest('[data-qv]'); if (b) onOpen(b.dataset.qv, trier(liste()), b); });
  function reset() { Object.assign(st, { fam: '', occ: '', type: '', coul: '', bud: 0 }); rendreGrille(); }

  // inclinaison 3D très légère + reflet qui suit le pointeur (souris seulement)
  if (fine && !reduit) {
    gridEl.addEventListener('pointermove', (e) => {
      const c = e.target.closest('.sp-card'); if (!c) return; const r = c.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
      c.style.setProperty('--rx', `${((0.5 - y) * 7).toFixed(2)}deg`); c.style.setProperty('--ry', `${((x - 0.5) * 9).toFixed(2)}deg`); c.style.setProperty('--gx', `${(x * 100).toFixed(0)}%`); c.style.setProperty('--gy', `${(y * 100).toFixed(0)}%`);
    });
    gridEl.addEventListener('pointerout', (e) => { const c = e.target.closest('.sp-card'); if (c && !c.contains(e.relatedTarget)) { c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg'); } });
  }
  S.on('favs', () => { for (const [s, el] of cartes) el.querySelector('.sp-fav')?.setAttribute('aria-pressed', S.isFav(s)); });
  S.on('stock', () => rendreGrille(false));

  rendreGrille(false);
  return {
    liste: () => trier(liste()),
    setFamille(id) { st.fam = id; rendreGrille(); },
    reset,
  };
}
