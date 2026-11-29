// Sliders MAGALAÏ — sans dépendance, accessibles (clavier, tactile, lecteurs d'écran), sobres.
//   heroSlider(root)  : diaporama plein cadre (fondu + entrée échelonnée), lecture automatique avec pause
//   carousel(root)    : rangée défilante (scroll-snap) avec flèches, barre de progression et glisser à la souris
// Le mouvement s'arrête quand : le pointeur est dessus, le focus est dedans, l'onglet est masqué, la visiteuse a appuyé sur « pause »,
// ou que le système demande de réduire les animations (alors : aucune lecture automatique, changement instantané).
const REDUIT = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pad = (n) => String(n).padStart(2, '0');

export function heroSlider(root, { delay = 7000 } = {}) {
  let slides = []; let dots = []; let i = 0; let timer = 0; let startAt = 0; let remaining = delay;
  let survol = false; let focus = false; let pause = false;      // pause = demandée par la visiteuse
  const track = root.querySelector('.hero-track'); const dotsBox = root.querySelector('.hero-dots'); const count = root.querySelector('.hero-count');
  const btnPrev = root.querySelector('.hero-prev'); const btnNext = root.querySelector('.hero-next'); const btnPause = root.querySelector('.hero-pause');
  root.style.setProperty('--delay', `${delay}ms`);

  const peutLire = () => !REDUIT.matches && !pause && !survol && !focus && !document.hidden;
  function build() {
    slides = [...root.querySelectorAll('.hero-slide')];
    i = clamp(i, 0, Math.max(0, slides.length - 1));
    slides.forEach((s, k) => { s.setAttribute('aria-roledescription', 'slide'); s.setAttribute('aria-label', `${k + 1} sur ${slides.length}`); s.classList.toggle('is-active', k === i); s.setAttribute('aria-hidden', k === i ? 'false' : 'true'); s.inert = k !== i; });
    dotsBox.innerHTML = slides.map((s, k) => `<button type="button" class="hero-dot${k === i ? ' is-active' : ''}" role="tab" aria-selected="${k === i}" aria-label="Diapositive ${k + 1} : ${(s.dataset.titre || '').replace(/"/g, '')}" data-k="${k}"><i></i></button>`).join('');
    dots = [...dotsBox.children];
    const multi = slides.length > 1; for (const el of [btnPrev, btnNext, btnPause, dotsBox, count]) if (el) el.hidden = !multi;
    refreshCount();
  }
  function refreshCount() { if (count) count.innerHTML = `<b>${pad(i + 1)}</b><span>/ ${pad(slides.length)}</span>`; }
  function schedule() { clearTimeout(timer); root.classList.toggle('is-paused', !peutLire()); if (slides.length > 1 && peutLire()) { startAt = performance.now(); timer = setTimeout(() => go(i + 1), remaining); } }
  function stop() { if (timer) { remaining = Math.max(400, remaining - (performance.now() - startAt)); clearTimeout(timer); timer = 0; } root.classList.add('is-paused'); }
  function go(n, { manual = false } = {}) {
    if (slides.length < 2) return;
    n = (n + slides.length) % slides.length; if (n === i && !manual) return;
    slides[i].classList.remove('is-active'); slides[i].setAttribute('aria-hidden', 'true'); slides[i].inert = true;
    dots[i]?.classList.remove('is-active'); dots[i]?.setAttribute('aria-selected', 'false');
    i = n; slides[i].classList.add('is-active'); slides[i].setAttribute('aria-hidden', 'false'); slides[i].inert = false;
    dots[i]?.classList.add('is-active'); dots[i]?.setAttribute('aria-selected', 'true'); refreshCount();
    remaining = delay; root.classList.remove('is-restart'); void root.offsetWidth; root.classList.add('is-restart');   // relance la barre de progression
    root.setAttribute('aria-live', peutLire() ? 'off' : 'polite'); schedule();
  }
  // contrôles
  btnPrev?.addEventListener('click', () => go(i - 1, { manual: true })); btnNext?.addEventListener('click', () => go(i + 1, { manual: true }));
  dotsBox.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) go(Number(b.dataset.k), { manual: true }); });
  btnPause?.addEventListener('click', () => { pause = !pause; btnPause.setAttribute('aria-pressed', pause); btnPause.setAttribute('aria-label', pause ? 'Reprendre le défilement automatique' : 'Mettre en pause le défilement automatique'); pause ? stop() : schedule(); root.setAttribute('aria-live', pause ? 'polite' : 'off'); });
  root.addEventListener('mouseenter', () => { survol = true; stop(); }); root.addEventListener('mouseleave', () => { survol = false; schedule(); });
  root.addEventListener('focusin', () => { focus = true; stop(); }); root.addEventListener('focusout', (e) => { if (!root.contains(e.relatedTarget)) { focus = false; schedule(); } });
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : schedule()));
  REDUIT.addEventListener?.('change', () => schedule());
  root.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') { go(i - 1, { manual: true }); } else if (e.key === 'ArrowRight') { go(i + 1, { manual: true }); } else if (e.key === 'Home') go(0, { manual: true }); else if (e.key === 'End') go(slides.length - 1, { manual: true }); });
  // glisser au doigt (le défilement vertical de la page reste libre : touch-action: pan-y)
  let x0 = 0; let y0 = 0; let actif = false;
  track.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; x0 = e.clientX; y0 = e.clientY; actif = true; });
  addEventListener('pointerup', (e) => { if (!actif) return; actif = false; const dx = e.clientX - x0; const dy = e.clientY - y0; if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) go(dx < 0 ? i + 1 : i - 1, { manual: true }); });
  build(); root.setAttribute('aria-live', 'off');
  requestAnimationFrame(() => { root.classList.add('is-ready', 'is-restart'); schedule(); });
  return { go, refresh() { build(); schedule(); }, get index() { return i; } };
}

export function carousel(root, { pas = 0.88 } = {}) {
  const track = root.querySelector('.car-track'); const prev = root.querySelector('.car-prev'); const next = root.querySelector('.car-next'); const thumb = root.querySelector('.car-bar i');
  const maj = () => {
    const max = track.scrollWidth - track.clientWidth; const x = track.scrollLeft;
    root.classList.toggle('car-ajuste', max <= 4);
    if (prev) prev.disabled = x < 4; if (next) next.disabled = x > max - 4;
    if (thumb) { const w = max > 4 ? (track.clientWidth / track.scrollWidth) * 100 : 100; thumb.style.width = `${w}%`; thumb.style.left = `${max > 4 ? (x / max) * (100 - w) : 0}%`; }
  };
  const bouger = (dir) => track.scrollBy({ left: dir * track.clientWidth * pas, behavior: REDUIT.matches ? 'auto' : 'smooth' });
  prev?.addEventListener('click', () => bouger(-1)); next?.addEventListener('click', () => bouger(1));
  track.addEventListener('scroll', () => requestAnimationFrame(maj), { passive: true });
  track.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); bouger(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); bouger(-1); } });
  if ('ResizeObserver' in window) new ResizeObserver(maj).observe(track);
  // glisser à la souris (au tactile, le défilement natif suffit)
  let down = false; let moved = false; let sx = 0; let sl = 0;
  track.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || e.button !== 0) return; down = true; moved = false; sx = e.clientX; sl = track.scrollLeft; });
  addEventListener('pointermove', (e) => { if (!down) return; const dx = e.clientX - sx; if (Math.abs(dx) > 4) { moved = true; track.classList.add('glisse'); } if (moved) track.scrollLeft = sl - dx; });
  addEventListener('pointerup', () => { if (!down) return; down = false; track.classList.remove('glisse'); });
  track.addEventListener('click', (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
  maj(); return { maj };
}
