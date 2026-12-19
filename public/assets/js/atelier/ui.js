// Interface DOM de la maquette « Les Alcôves » : fiche pièce, panier, recherche (geste caché : taper au clavier), curseur, boutons magnétiques, bandeau défilant, pied de page.
import * as S from '../store.js';
import { search, EXEMPLES } from '../search.js';
import { esc, $, $$, money, moneyExact, nom, colNom, urlPage, urlProduit, toast } from '../ui.js';
import { asset } from '../api.js';
import { LOGO } from '../brand.js';

const reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

export function createUI({ audio, lenis = () => null, onSpotOpen = () => {}, onSpotClose = () => {}, onLayer = () => {} } = {}) {
  let lastFocus = null; let layer = null;               // 'spot' | 'cart' | 'search' | null
  const g = () => window.gsap;

  // ---------- couches (fiche, panier, recherche) : une seule à la fois, focus piégé, Échap pour fermer
  const els = { spot: $('#spot'), cart: $('#tiroir'), search: $('#rech'), veil: $('#at-voile') };
  function setLayer(name) {
    layer = name; document.body.classList.toggle('couche', !!name); onLayer(name);
    const l = lenis(); if (l) (name ? l.stop() : l.start());
  }
  function openLayer(name, focusSel) {
    if (layer && layer !== name) closeLayer(true);
    lastFocus = document.activeElement; const el = els[name]; el.hidden = false; setLayer(name);
    if (name === 'cart') { els.veil.hidden = false; requestAnimationFrame(() => el.classList.add('on')); }
    else if (g()) g().fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.35, ease: 'power2.out' });
    setTimeout(() => $(focusSel, el)?.focus({ preventScroll: true }), 60);
  }
  function closeLayer(silent = false) {
    if (!layer) return; const name = layer; const el = els[name];
    const done = () => { el.hidden = true; el.classList.remove('on'); els.veil.hidden = true; if (!silent && lastFocus?.focus) { try { lastFocus.focus({ preventScroll: true }); } catch { /* */ } } if (name === 'spot') onSpotClose(); };
    if (name === 'cart') { el.classList.remove('on'); els.veil.hidden = true; setTimeout(done, 450); } else if (g() && !silent) g().to(el, { opacity: 0, duration: 0.25, onComplete: done }); else done();
    setLayer(null);
  }
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && layer) { closeLayer(); e.stopPropagation(); return; }
    if (e.key === 'Tab' && layer) {                                                    // piège à focus
      const el = els[layer]; const f = $$('button:not([disabled]), a[href], input, [tabindex]:not([tabindex="-1"])', el).filter((x) => x.offsetParent !== null);
      if (!f.length) return; const a = f[0]; const z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { z.focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === z) { a.focus(); e.preventDefault(); }
    }
  }, true);
  els.veil.addEventListener('click', () => closeLayer());

  // ---------- badges
  function refreshBadges() { const n = S.cartCount(); const b = $('#n-panier'); if (b) { b.hidden = n === 0; b.textContent = n; } }

  // ---------- fiche pièce
  let spotP = null; let spotQty = 1; let spotView = 0;
  const stockLabel = (p) => (p.stock === 0 ? 'Épuisée pour le moment' : p.stock <= 3 ? `Plus que ${p.stock} en stock` : 'En stock — expédiée sous 24 h');
  function renderSpot() {
    const p = spotP; const col = S.collection(p.collection); const dispo = S.resteDispo(p.slug); const imgs = p.images || [];
    $('#spot-img').src = S.img(p, spotView); $('#spot-img').alt = `Boucles d’oreilles ${p.nom}${imgs[spotView]?.label ? ' — ' + imgs[spotView].label.toLowerCase() : ''}`;
    $('#spot-vues').innerHTML = imgs.map((im, i) => `<button type="button" aria-pressed="${i === spotView}" data-view="${i}" aria-label="${esc(im.label)}"><img src="${asset(im.src)}" alt="" loading="lazy"></button>`).join('');
    const raw = [p.matiere && String(p.matiere).split(',')[0].trim(), p.pierre && p.pierre[0].toUpperCase() + p.pierre.slice(1), p.type && ({ creoles: 'Créoles', puces: 'Puces', pendantes: 'Pendantes', grimpantes: 'Grimpantes', statement: 'Statement' }[p.type] || p.type)].filter(Boolean);
    const chips = raw.filter((c, i) => raw.findIndex((d) => d.toLowerCase() === c.toLowerCase()) === i);
    $('#spot-txt').innerHTML = `<p class="sp-col lbl">${esc(col?.nom || '')}</p>
      <h2 class="sp-nom" id="sp-titre">${nom(p, 'clamp(3.6rem, 8vw, 7.4rem)')}</h2>
      <p class="sp-px">${money(p.prix)}</p>
      ${p.personnalite ? `<p class="sp-perso">${esc(p.personnalite)}</p>` : ''}
      <p class="sp-desc">${esc(p.description || '')}</p>
      <div class="sp-chips">${chips.map((c) => `<span>${esc(c)}</span>`).join('')}</div>
      <p class="sp-etat">${esc(stockLabel(p))}</p>
      ${p.stock > 0 ? `<div class="sp-act"><div class="sp-qte"><button type="button" data-q="-1" aria-label="Moins">−</button><span aria-live="polite">${Math.min(spotQty, Math.max(1, dispo))}</span><button type="button" data-q="1" aria-label="Plus">+</button></div><button type="button" class="btn-at plein" id="sp-add" ${dispo === 0 ? 'disabled' : ''}>${dispo === 0 ? 'Déjà tout dans le panier' : 'Ajouter au panier'} <i></i></button></div>`
        : `<a class="btn-at" href="${urlProduit(p.slug)}#prevenir">Me prévenir du retour <i></i></a>`}
      <div class="sp-liens"><a class="lien-at" href="${urlProduit(p.slug)}">Fiche complète</a><button type="button" class="lien-at" id="sp-fav" aria-pressed="${S.isFav(p.slug)}">${S.isFav(p.slug) ? '♥ Dans mes favoris' : '♡ Ajouter aux favoris'}</button></div>`;
    $('#spot').setAttribute('aria-labelledby', 'sp-titre');
  }
  function openSpot(p) {
    spotP = p; spotQty = 1; spotView = 0; S.pushSeen(p.slug); renderSpot(); openLayer('spot', '#spot-x'); onSpotOpen(p); audio?.swish();
  }
  $('#spot-x').addEventListener('click', () => closeLayer());
  $('#spot').addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.view != null) { spotView = +t.dataset.view; renderSpot(); return; }
    if (t.dataset.q) { const dispo = Math.max(1, S.resteDispo(spotP.slug)); spotQty = Math.max(1, Math.min(dispo, spotQty + +t.dataset.q)); renderSpot(); $('[data-q="1"]', $('#spot-txt'))?.focus(); return; }
    if (t.id === 'sp-add') { const r = S.addToCart(spotP.slug, spotQty); if (r.ok) { audio?.add(); toast(`<b>${esc(spotP.nom)}</b> a rejoint votre panier`); refreshBadges(); renderSpot(); } return; }
    if (t.id === 'sp-fav') { S.toggleFav(spotP.slug); renderSpot(); }
  });
  const scene = $('#spot-scene');                                                // inclinaison 3D de la photo selon le curseur
  scene.addEventListener('pointermove', (e) => { if (reduit) return; const r = scene.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - 0.5; const y = (e.clientY - r.top) / r.height - 0.5; scene.style.setProperty('--ry', `${x * 26}deg`); scene.style.setProperty('--rx', `${-y * 18}deg`); });
  scene.addEventListener('pointerleave', () => { scene.style.setProperty('--ry', '0deg'); scene.style.setProperty('--rx', '0deg'); });

  // ---------- panier
  function renderCart() {
    const lines = S.cartLines(); const corps = $('#tiroir-corps'); const pied = $('#tiroir-pied');
    if (!lines.length) { corps.innerHTML = `<div class="at-vide"><em>Votre panier est vide</em><p>Chaque boucle d’oreilles a son histoire : entrez dans une alcôve.</p></div>`; pied.innerHTML = ''; pied.hidden = true; return; }
    pied.hidden = false;
    corps.innerHTML = lines.map(({ p, qty }) => `<div class="at-ligne" data-slug="${p.slug}"><a class="vig" href="${urlProduit(p.slug)}"><img src="${S.img(p, 0, 'mini')}" alt="${esc(p.nom)}"></a>
      <div>${nom(p, '1.6rem')}<small>${esc(S.collection(p.collection)?.nom || '')}</small><div class="at-qte"><button type="button" data-qty="-1" aria-label="Moins">−</button><span aria-live="polite">${qty}</span><button type="button" data-qty="1" aria-label="Plus" ${qty >= p.stock ? 'disabled' : ''}>+</button></div> <button type="button" class="lien-at lien-mini" data-remove>Retirer</button></div>
      <div class="at-prix">${money(p.prix * qty)}</div></div>`).join('');
    const sub = S.cartSubtotal(); const seuil = S.seuilGratuit(); const reste = seuil != null ? Math.max(0, seuil - sub) : 0;
    pied.innerHTML = `${seuil != null ? `<p class="at-liv">${reste > 0 ? `Plus que <b>${moneyExact(reste)}</b> pour la livraison Standard offerte` : '<b>Livraison Standard offerte</b> ✓'}</p>` : ''}
      <div class="at-total"><span class="lbl">Sous-total</span><b>${moneyExact(sub)}</b></div>
      <p class="at-liv">Express à Genève le jour même, Rapide 1–2 jours ou Standard 3–5 jours : à choisir à l’étape suivante.</p>
      <a class="btn-at plein gros" href="${urlPage('commande')}" id="at-commander">Commander <i></i></a>`;
  }
  function openCart() { renderCart(); openLayer('cart', '#tiroir-x'); audio?.swish(); }
  $('#tiroir-x').addEventListener('click', () => closeLayer());
  $('#tiroir').addEventListener('click', (e) => {
    const row = e.target.closest('.at-ligne'); const t = e.target.closest('button'); if (!t || !row) return; const slug = row.dataset.slug; const l = S.state.cart.find((x) => x.slug === slug);
    if (t.dataset.qty) S.setQty(slug, (l?.qty || 0) + +t.dataset.qty); else if (t.hasAttribute('data-remove')) S.removeFromCart(slug);
    renderCart(); refreshBadges();
  });
  S.on('cart', () => { refreshBadges(); if (layer === 'cart') renderCart(); });

  // ---------- recherche
  const input = $('#rech-q'); const res = $('#rech-res'); const info = $('#rech-info');
  function runSearch() {
    const q = input.value.trim();
    if (!q) { info.textContent = 'Retrouvez une création par son prénom — ou décrivez-la : « zircon vert », « soirée », « créoles dorées »'; res.innerHTML = EXEMPLES.map((x) => `<button type="button" class="rech-carte" data-q="${esc(x)}"><span class="nom-repli" style="font-size:1.6rem;text-transform:none">${esc(x)}</span><small>Essayer</small></button>`).join(''); return; }
    const r = search(q); const items = r.items.slice(0, 24);
    info.textContent = items.length ? `${r.items.length} création${r.items.length > 1 ? 's' : ''}${r.relaxe ? ' — résultats approchants' : ''}` : 'Aucun résultat — essayez un prénom ou une couleur';
    res.innerHTML = items.map((p) => `<button type="button" class="rech-carte" data-slug="${p.slug}"><img src="${S.img(p, 0, 'mini')}" alt="" loading="lazy">${nom(p, '1.8rem')}<small>${esc(S.collection(p.collection)?.nom || '')} · ${money(p.prix)}</small></button>`).join('');
  }
  function openSearch(prefill = '') { input.value = prefill; runSearch(); openLayer('search', '#rech-q'); audio?.swish(); input.setSelectionRange(input.value.length, input.value.length); }
  input.addEventListener('input', runSearch); $('#rech-form').addEventListener('submit', (e) => { e.preventDefault(); res.querySelector('[data-slug]')?.click(); });
  $('#rech-x').addEventListener('click', () => closeLayer());
  res.addEventListener('click', (e) => { const b = e.target.closest('.rech-carte'); if (!b) return; if (b.dataset.q) { input.value = b.dataset.q; runSearch(); input.focus(); return; } const p = S.bySlug(b.dataset.slug); if (p) { closeLayer(true); setTimeout(() => openSpot(p), 30); } });
  addEventListener('keydown', (e) => {                                        // geste caché : taper n'importe quelle lettre ouvre la recherche
    if (layer || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || /[\s]/.test(e.key) || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (!$('#loader')?.classList.contains('fini') && !document.documentElement.classList.contains('pret')) return;
    e.preventDefault(); openSearch(e.key);
  });

  // ---------- curseur
  const cur = $('#curseur'); const curTxt = $('#curseur-txt'); let curOn = fine && !reduit; let cx = innerWidth / 2; let cy = innerHeight / 2; let tx = cx; let ty = cy; let forced = null;
  function cursor(text) { forced = text || null; if (!cur) return; cur.classList.toggle('sur', !!forced); curTxt.textContent = forced || ''; }
  if (cur && curOn) {
    addEventListener('pointermove', (e) => { tx = e.clientX; ty = e.clientY; cur.classList.remove('cache'); if (!forced) { const t = e.target.closest?.('a, button, input, [data-cur], [role="tab"]'); cur.classList.toggle('sur', !!t); curTxt.textContent = t?.dataset?.cur || ''; } }, { passive: true });
    document.addEventListener('mouseleave', () => cur.classList.add('cache'));
    (function loop() { cx += (tx - cx) * 0.22; cy += (ty - cy) * 0.22; cur.style.transform = `translate3d(${cx}px, ${cy}px, 0)`; requestAnimationFrame(loop); })();
  }

  // ---------- boutons magnétiques
  function magnet(root = document) {
    if (!fine || reduit || !g()) return;
    $$('[data-magnet]', root).forEach((b) => {
      if (b.__mag) return; b.__mag = true; const qx = g().quickTo(b, 'x', { duration: 0.5, ease: 'power3' }); const qy = g().quickTo(b, 'y', { duration: 0.5, ease: 'power3' });
      b.addEventListener('pointermove', (e) => { const r = b.getBoundingClientRect(); qx((e.clientX - (r.left + r.width / 2)) * 0.28); qy((e.clientY - (r.top + r.height / 2)) * 0.4); });
      b.addEventListener('pointerleave', () => { qx(0); qy(0); });
    });
  }

  // ---------- bandeau défilant (les promesses, en boucle)
  function fillMarquee() {
    const cat = S.state.cat; const retours = cat?.retours?.jours || 14; const seuil = S.seuilGratuit();
    const mots = ['Every earring tells her story', 'Livraison Express à Genève le jour même', 'Un prénom pour chaque paire', 'Écrin signature offert', `Retours sous ${retours} jours`, 'Argent 925 &amp; plaqué or 14 k', seuil != null ? `Livraison offerte dès CHF ${seuil}` : 'Livraison suivie', 'Créée à Genève'];
    const seq = mots.map((m) => `<span>${m}<b>✦</b></span>`).join('');
    $('#marquee').innerHTML = seq + seq;
  }
  function fillFooter() {
    $('#ft-col').innerHTML = S.collections().map((c) => `<li><a href="${urlPage('boutique')}/${c.id}">${esc(c.nom)}</a></li>`).join('') + `<li><a href="${urlPage('boutique')}">Toute la boutique</a></li>`;
    $('#ft-an').textContent = new Date().getFullYear();
    const logo = `<path d="${LOGO.d}"/>`; $('#ft-logo').setAttribute('viewBox', `0 0 ${LOGO.w} ${LOGO.h}`); $('#ft-logo').innerHTML = logo;
    $('#hd-logo').setAttribute('viewBox', `0 0 ${LOGO.w} ${LOGO.h}`); $('#hd-logo').innerHTML = logo;
    $('#ld-logo').setAttribute('viewBox', `0 0 ${LOGO.w} ${LOGO.h}`); $('#ld-logo').innerHTML = `<path d="${LOGO.d}" pathLength="1"/>`;
  }

  return {
    openSpot, closeSpot: () => closeLayer(), openCart, closeCart: () => closeLayer(), openSearch, closeLayer, cursor, magnet, fillMarquee, fillFooter, refreshBadges, toast,
    get layer() { return layer; }, nom, colNom, esc, money,
  };
}
