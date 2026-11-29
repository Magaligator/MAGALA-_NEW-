// Maquette 4 « Suspendues » — fiche rapide : on voit, on ajoute, on passe à la paire suivante, sans quitter la page.
import * as S from '../store.js';
import { asset } from '../api.js';
import { esc, nom, money, urlProduit } from '../ui.js';
import { pieces, enStock, nomCol, labelOcc, reduit, fine } from './common.js';

export function initQuickView({ root, card, imgEl, mainEl, thumbsEl, infoEl, prevBtn, nextBtn }) {
  let list = []; let idx = -1; let opener = null;
  const FOCUSABLE = 'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])';

  function render(p, anim = true) {
    S.pushSeen(p.slug);
    const photos = p.images || [];
    imgEl.src = asset(photos[0].src); imgEl.alt = `Boucles d’oreilles ${p.nom} — ${photos[0].label || 'vue d’ensemble'}`;
    thumbsEl.innerHTML = photos.length > 1 ? photos.map((im, i) => `<button type="button" class="${i ? '' : 'on'}" data-i="${i}" aria-label="${esc(im.label || 'Vue ' + (i + 1))}"><img src="${asset(im.src)}" alt="" loading="lazy" width="96" height="96"></button>`).join('') : '';
    const occ = (p.occasions || []).map(labelOcc).join(' · ');
    const stock = enStock(p) ? (p.stock <= 3 ? `<span class="bas">● Plus que ${p.stock} en stock</span>` : '<span class="ok">● En stock</span> · Express possible') : `<span class="off">● Épuisée</span> · <a href="${urlProduit(p.slug)}#prevenir">Me prévenir au retour</a>`;
    infoEl.innerHTML = `<p class="sp-qv-col">${esc(nomCol(p.collection))}${p.nouveau ? ' · Nouveau' : ''}</p>
      <h2 id="sp-qv-t">${nom(p, 'clamp(2.6rem,5vw,4.2rem)')}</h2>
      ${p.personnalite ? `<p class="sp-qv-quote">« ${esc(p.personnalite)} »</p>` : ''}
      ${p.description ? `<p class="sp-qv-desc">${esc(p.description)}</p>` : ''}
      <dl class="sp-qv-spec">${p.matiere ? `<div><dt>Matière</dt><dd>${esc(p.matiere)}</dd></div>` : ''}${p.pierre ? `<div><dt>Pierre</dt><dd>${esc(p.pierre)}</dd></div>` : ''}${occ ? `<div><dt>Idéale pour</dt><dd>${esc(occ)}</dd></div>` : ''}</dl>
      <div class="sp-qv-buy"><span class="sp-qv-px">${money(p.prix)}</span>
        ${enStock(p) ? `<button class="sp-btn" type="button" data-add="${p.slug}">Ajouter au panier</button>` : `<a class="sp-btn ghost" href="${urlProduit(p.slug)}#prevenir">Me prévenir</a>`}
        <button class="sp-fav2" type="button" data-fav="${p.slug}" aria-pressed="${S.isFav(p.slug)}" aria-label="Ajouter ${esc(p.nom)} aux favoris"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2Z"/></svg></button></div>
      <p class="sp-qv-stock">${stock}</p>
      <a class="sp-qv-link" href="${urlProduit(p.slug)}">Voir la fiche complète →</a>`;
    const multi = list.length > 1; prevBtn.hidden = nextBtn.hidden = !multi;
    if (anim && !reduit) { infoEl.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'ease-out' }); mainEl.animate([{ opacity: 0.2, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'ease-out' }); }
  }
  function ouvrir(slug, l, from) {
    list = l?.length ? l : pieces(); idx = list.findIndex((p) => p.slug === slug);
    if (idx < 0) { const p = S.bySlug(slug); if (!p) return; list = [p]; idx = 0; }
    opener = from || document.activeElement; root.hidden = false; document.body.classList.add('sp-lock'); render(list[idx], false);
    requestAnimationFrame(() => { root.classList.add('on'); card.querySelector('[data-qv-close]').focus({ preventScroll: true }); });
  }
  function fermer() { if (root.hidden) return; root.classList.remove('on'); document.body.classList.remove('sp-lock'); setTimeout(() => { root.hidden = true; }, reduit ? 0 : 260); if (opener?.isConnected) opener.focus({ preventScroll: true }); }
  const aller = (d) => { if (list.length < 2) return; idx = (idx + d + list.length) % list.length; render(list[idx]); };

  root.addEventListener('click', (e) => { if (e.target === root || e.target.closest('[data-qv-close]')) fermer(); });
  prevBtn.addEventListener('click', () => aller(-1)); nextBtn.addEventListener('click', () => aller(1));
  thumbsEl.addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (!b) return; const im = list[idx].images[Number(b.dataset.i)]; imgEl.src = asset(im.src); thumbsEl.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); });
  document.addEventListener('keydown', (e) => {
    if (root.hidden) return;
    if (e.key === 'Escape') { fermer(); return; }
    if (e.key === 'ArrowRight') aller(1); else if (e.key === 'ArrowLeft') aller(-1);
    if (e.key === 'Tab') { const f = [...card.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null); if (!f.length) return; const a = f[0]; const z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
  });
  // légère inclinaison de la grande photo (souris)
  if (fine && !reduit) {
    mainEl.addEventListener('pointermove', (e) => { const r = mainEl.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - 0.5; const y = (e.clientY - r.top) / r.height - 0.5; imgEl.style.transform = `perspective(900px) rotateY(${(x * 8).toFixed(2)}deg) rotateX(${(-y * 8).toFixed(2)}deg) scale(1.03)`; });
    mainEl.addEventListener('pointerleave', () => { imgEl.style.transform = ''; });
  }
  S.on('favs', () => { const b = infoEl.querySelector('.sp-fav2'); if (b) b.setAttribute('aria-pressed', S.isFav(b.dataset.fav)); });
  return { ouvrir, fermer, ouvert: () => !root.hidden };
}
