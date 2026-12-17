// « Pièces phares » — slider d'ouverture de La Maison de MAGALAÏ.
// Script autonome (aucune attente du catalogue) : le slider s'anime dès que la page est prête.
// Navigation : flèches, segments nommés, balayage tactile, clavier (← →), pause. Lecture auto : pause au survol / focus / onglet masqué / hors écran.
// Réduction des animations : aucune lecture auto, aucune parallaxe, transitions instantanées (voir phares.css).
import { loadCatalogue } from './api.js';
import { urlProduit, urlBoutique } from './ui.js';

const FLECHE = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const PREC = 'M19.5 12h-15M10.5 6l-6 6 6 6', SUIV = 'M4.5 12h15M13.5 6l6 6-6 6';
const DUREE = 8000;

function init(root) {
  const slides = [...root.querySelectorAll('.ph-slide')];
  if (!slides.length) return;
  const reduit = matchMedia('(prefers-reduced-motion: reduce)');
  const ctrl = root.querySelector('#ph-ctrl');
  let cur = 0, dir = 1, pauseUser = reduit.matches, survol = false, focus = false, visible = true, anim = false;

  // liens : fiche produit uniquement quand la pièce est rattachée à une référence confirmée (data-slug) ; sinon, la boutique
  // (les liens statiques du HTML restent valables en attendant ; on les ajuste dès que le mode serveur/statique est connu, et on vérifie que la fiche existe)
  loadCatalogue().then((cat) => {
    root.querySelectorAll('[data-ph-lien]').forEach((a) => {
      const slug = a.dataset.slug || a.closest('.ph-slide')?.dataset.slug;
      const ok = slug && cat.produits.some((p) => p.slug === slug && p.actif !== false);
      a.href = ok ? urlProduit(slug) : urlBoutique();
    });
  }).catch(() => { /* on garde les liens du HTML */ });

  // « gros plan » : trois boucles à choisir (miniatures), rotation douce tant que personne ne touche.
  // Transition : fondu enchaîné entre deux calques (la nouvelle photo se précise : léger flou + zoom qui se posent), l'étiquette glisse en douceur.
  const gp = root.querySelector('.gp-scene');
  if (gp) {
    const lien = gp.querySelector('.gp-lien'), img1 = gp.querySelector('.gp-img'), label = gp.querySelector('.gp-label');
    const nomEl = label.querySelector('b'), sousEl = label.querySelector('em');
    const img2 = img1.cloneNode(false); img2.removeAttribute('fetchpriority'); img2.alt = ''; img2.setAttribute('aria-hidden', 'true'); img2.style.opacity = '0'; img1.after(img2);
    const couches = [img1, img2], bts = [...gp.querySelectorAll('.gp-sel button')];
    let k = 0, haut = 0, en = [];
    const EASE = 'cubic-bezier(.22, .61, .36, 1)';
    const precharge = () => bts.forEach((b) => { const im = new Image(); im.src = b.dataset.src; });
    const montre = async (i) => {
      if (i === k) return;
      k = i; const b = bts[i];
      bts.forEach((x, j) => { x.classList.toggle('on', j === i); x.setAttribute('aria-current', String(j === i)); });
      en.forEach((a) => { try { a.finish(); } catch { /* déjà terminée */ } }); en = [];
      const cur = couches[haut], nxt = couches[1 - haut], nom = b.querySelector('b').textContent, sous = b.querySelector('em').textContent;
      nxt.src = b.dataset.src; nxt.alt = b.dataset.alt; nxt.removeAttribute('aria-hidden'); cur.alt = ''; cur.setAttribute('aria-hidden', 'true');
      try { await nxt.decode(); } catch { /* on enchaîne quand même */ }
      const d = reduit.matches ? 0 : 1500;
      nxt.style.zIndex = '2'; cur.style.zIndex = '1';
      en.push(nxt.animate([{ opacity: 0, transform: 'scale(1.07)', filter: 'blur(8px)' }, { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' }], { duration: d, easing: EASE, fill: 'forwards' }));
      en.push(cur.animate([{ opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' }, { opacity: 0, transform: 'scale(1.03)', filter: 'blur(3px)' }], { duration: d, easing: EASE, fill: 'forwards' }));
      haut = 1 - haut;
      const sort = label.animate([{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(10px)' }], { duration: d * .3, easing: 'ease-in', fill: 'forwards' });
      en.push(sort);
      sort.finished.then(() => {
        nomEl.textContent = nom; sousEl.textContent = sous;
        lien.dataset.slug = b.dataset.slug; lien.href = urlProduit(b.dataset.slug); lien.setAttribute('aria-label', `${nom} — ${sous}`);
        en.push(label.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: d * .55, delay: d * .12, easing: EASE, fill: 'forwards' }));
      }).catch(() => {});
    };
    bts.forEach((b, i) => { b.addEventListener('click', () => { montre(i); clearInterval(gp._t); }); b.addEventListener('pointerenter', precharge, { once: true }); });
    bts[0].classList.add('on'); bts[0].setAttribute('aria-current', 'true');
    if (!reduit.matches && bts.length > 1) gp._t = setInterval(() => { if (!survol && !focus && visible && !document.hidden) montre((k + 1) % bts.length); }, 6500);
  }

  // commandes
  ctrl.innerHTML = `<div class="ph-fl"><button class="ph-btn ph-prec" type="button" aria-label="Pièce précédente">${FLECHE(PREC)}</button><button class="ph-btn ph-suiv" type="button" aria-label="Pièce suivante">${FLECHE(SUIV)}</button>
    <button class="ph-btn ph-pause" type="button" aria-label="Mettre en pause le défilement automatique"><svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg><svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg></button></div>
    <div class="ph-segs" role="group" aria-label="Choisir une pièce">${slides.map((s, i) => `<button class="ph-seg" type="button" data-i="${i}" aria-label="${s.dataset.nom} (${i + 1} sur ${slides.length})"><b aria-hidden="true"><em>0${i + 1}</em>${s.dataset.nom}</b><span><i></i></span></button>`).join('')}</div>
    <div class="ph-compte" aria-hidden="true"><span class="ph-c">01</span> <small>/ 0${slides.length}</small></div>`;
  const segs = [...ctrl.querySelectorAll('.ph-seg')], cpt = ctrl.querySelector('.ph-c'), stage = root.querySelector('.ph-stage');
  root.style.setProperty('--ph-dur', `${DUREE}ms`); root.style.setProperty('--ph-n', String(slides.length));

  const auto = () => slides.length > 1 && !pauseUser && !reduit.matches;     // un seul slide : pas de lecture automatique, pas de commandes
  function etat() {
    const stop = !auto() || survol || focus || document.hidden || !visible || anim;
    root.classList.toggle('is-paused', stop);
    root.classList.toggle('is-static', reduit.matches);
    root.classList.toggle('is-user-paused', pauseUser);
    stage.setAttribute('aria-live', auto() ? 'off' : 'polite');      // en lecture auto on ne lit pas chaque changement ; en manuel, oui
    const b = ctrl.querySelector('.ph-pause'); b.setAttribute('aria-label', pauseUser ? 'Reprendre le défilement automatique' : 'Mettre en pause le défilement automatique'); b.setAttribute('aria-pressed', String(pauseUser));
  }

  function aller(n, d) {
    n = (n + slides.length) % slides.length;
    if (n === cur) return;
    dir = d ?? (n > cur ? 1 : -1);
    root.dataset.dir = String(dir); root.style.setProperty('--dir', String(dir));
    void root.offsetWidth;                                   // fige l'état de départ (direction) avant de lancer la transition
    const sortante = slides[cur], entrante = slides[n];
    slides.forEach((s) => { if (s !== sortante && s !== entrante) { s.classList.remove('is-active', 'is-leaving'); s.inert = true; } });
    sortante.classList.remove('is-active'); sortante.classList.add('is-leaving'); sortante.inert = true;
    entrante.classList.remove('is-leaving'); entrante.classList.add('is-active'); entrante.inert = false;
    clearTimeout(aller.t); anim = true; etat();
    aller.t = setTimeout(() => { sortante.classList.remove('is-leaving'); anim = false; etat(); }, reduit.matches ? 0 : 1000);
    cur = n;
    root.style.setProperty('--ph-bg', entrante.dataset.bg || '');
    cpt.textContent = String(n + 1).padStart(2, '0');
    segs.forEach((b, i) => { b.setAttribute('aria-current', String(i === n)); });
    // relance la barre de progression de la pièce active
    const i = segs[n].querySelector('i'); i.style.animation = 'none'; void i.offsetWidth; i.style.animation = '';
  }
  const suiv = () => aller(cur + 1, 1), prec = () => aller(cur - 1, -1);

  ctrl.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('ph-prec')) prec(); else if (b.classList.contains('ph-suiv')) suiv();
    else if (b.classList.contains('ph-pause')) { pauseUser = !pauseUser; etat(); }
    else if (b.dataset.i != null) { const n = Number(b.dataset.i); aller(n, n > cur ? 1 : -1); }
  });
  // fin de la barre = pièce suivante (la barre se met en pause avec le survol, le focus, etc.)
  ctrl.addEventListener('animationend', (e) => { if (e.animationName === 'phProg' && auto()) suiv(); });
  root.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') { prec(); e.preventDefault(); } else if (e.key === 'ArrowRight') { suiv(); e.preventDefault(); } });

  // pauses automatiques
  root.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { survol = true; etat(); } });
  root.addEventListener('pointerleave', () => { survol = false; etat(); });
  root.addEventListener('focusin', () => { focus = true; etat(); });
  root.addEventListener('focusout', () => { setTimeout(() => { focus = root.contains(document.activeElement); etat(); }, 0); });
  document.addEventListener('visibilitychange', etat);
  if ('IntersectionObserver' in window) new IntersectionObserver(([en]) => { visible = en.isIntersecting; etat(); }, { threshold: 0.35 }).observe(root);
  reduit.addEventListener?.('change', () => { pauseUser = reduit.matches; etat(); });

  // balayage tactile / glisser (le défilement vertical de la page reste libre : touch-action: pan-y)
  let x0 = null, y0 = null, bouge = false;
  stage.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; x0 = e.clientX; y0 = e.clientY; bouge = false; });
  stage.addEventListener('pointermove', (e) => { if (x0 != null && Math.abs(e.clientX - x0) > 10) bouge = true; });
  stage.addEventListener('pointerup', (e) => {
    if (x0 == null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) { dx < 0 ? suiv() : prec(); }
  });
  stage.addEventListener('pointercancel', () => { x0 = null; });
  stage.addEventListener('click', (e) => { if (bouge && e.target.closest('a')) { e.preventDefault(); bouge = false; } }, true);   // un balayage qui finit sur un lien ne l'ouvre pas

  // parallaxe au pointeur (souris uniquement, pas en réduction des animations) : un seul rAF, qui s'arrête quand tout est au repos
  if (matchMedia('(pointer: fine)').matches) {
    let tx = 0, ty = 0, x = 0, y = 0, raf = 0;
    const boucle = () => {
      x += (tx - x) * 0.07; y += (ty - y) * 0.07;
      root.style.setProperty('--px', x.toFixed(4)); root.style.setProperty('--py', y.toFixed(4));
      raf = (Math.abs(tx - x) > 0.002 || Math.abs(ty - y) > 0.002) ? requestAnimationFrame(boucle) : 0;
    };
    const vise = (a, b) => { if (reduit.matches) return; tx = a; ty = b; if (!raf) raf = requestAnimationFrame(boucle); };
    root.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return; const r = root.getBoundingClientRect();
      vise(Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2)), Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2)));
    });
    root.addEventListener('pointerleave', () => vise(0, 0));
  }

  // démarrage : la première pièce entre en scène
  slides.forEach((s) => { s.inert = true; });
  root.dataset.dir = '1';
  slides[0].classList.add('is-active'); slides[0].inert = false;
  root.style.setProperty('--ph-bg', slides[0].dataset.bg || '');
  segs[0].setAttribute('aria-current', 'true');
  root.classList.remove('is-pre'); root.classList.add('is-ready'); root.classList.toggle('is-single', slides.length < 2);
  etat();
}

const root = document.getElementById('phares');
if (root) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init(root), { once: true }); else init(root); }
