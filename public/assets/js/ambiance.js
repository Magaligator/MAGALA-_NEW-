// Ambiance « Pièces phares » sur tout le site : anneaux orbitaux en parallaxe, titres qui se dévoilent, cartes produit qui suivent le pointeur.
// S'active seulement si la page charge ambiance.css (les maquettes et la visite 3D ne sont pas touchées) et jamais en réduction des animations pour les mouvements.
if (document.querySelector('link[href*="ambiance.css"]') && document.body.dataset.ambiance !== 'off') {
  const reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const racine = document.documentElement; racine.classList.add('am');

  // ---- anneaux orbitaux, posés une fois dans les sections
  const CIBLES = '.section, .page-tete';
  const poser = () => {
    let n = 0;
    document.querySelectorAll(CIBLES).forEach((s) => {
      if (s.dataset.amOrbe) return; s.dataset.amOrbe = '1'; n++;
      const droite = document.querySelectorAll('[data-am-orbe]').length % 2 === 0;
      const o = document.createElement('i'); o.className = 'am-orbe'; o.setAttribute('aria-hidden', 'true');
      o.style.cssText = `--d:${droite ? 560 : 440}px;${droite ? '--r:-14%' : '--x:-12%'};--t:${droite ? '4%' : '22%'}`;
      s.prepend(o);
    });
    document.querySelectorAll('.ph-bande').forEach((b) => { b.dataset.amOrbe = '1'; });   // la photo pleine largeur suit le défilement (parallaxe douce)
    return n;
  };

  // ---- titres : le texte monte d'un masque quand le titre entre à l'écran
  const TITRES = '.section-tete h2, .section-ligne h2, .page-tete h1:not(.nom-xl), .titre-l';
  let io = null;
  const titres = () => {
    if (reduit) return;
    io ||= new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('am-on'); io.unobserve(e.target); } }), { threshold: 0.25 });
    document.querySelectorAll(TITRES).forEach((h) => {
      if (h.dataset.am || h.closest('.phares, .hero')) return;
      h.dataset.am = '1'; h.innerHTML = `<span class="am-l"><span>${h.innerHTML}</span></span>`; io.observe(h);
    });
  };

  // ---- parallaxe des anneaux : un seul rAF au défilement, uniquement sur les sections visibles
  const visibles = new Set(); let raf = 0;
  const maj = () => {
    raf = 0; const mid = innerHeight / 2;
    visibles.forEach((s) => { const r = s.getBoundingClientRect(); s.style.setProperty('--am-y', `${((r.top + r.height / 2 - mid) * -0.09).toFixed(1)}px`); });
  };
  const suivre = () => {
    if (reduit) return;
    const vo = new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? visibles.add(e.target) : visibles.delete(e.target))), { rootMargin: '20% 0px' });
    document.querySelectorAll('[data-am-orbe]').forEach((s) => { if (!s.dataset.amVu) { s.dataset.amVu = '1'; vo.observe(s); } });
    maj();
  };
  addEventListener('scroll', () => { if (!raf && visibles.size) raf = requestAnimationFrame(maj); }, { passive: true });

  // ---- cartes produit : le visuel suit légèrement la souris (souris uniquement), reflet et inclinaison via variables CSS
  if (!reduit && matchMedia('(pointer: fine)').matches) {
    let cur = null;
    document.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const v = e.target.closest?.('.carte-visuel');
      if (cur && cur !== v) { cur.style.removeProperty('--tx'); cur.style.removeProperty('--ty'); }
      cur = v; if (!v) return;
      const r = v.getBoundingClientRect();
      v.style.setProperty('--tx', (((e.clientX - r.left) / r.width - 0.5) * 2).toFixed(3)); v.style.setProperty('--ty', (((e.clientY - r.top) / r.height - 0.5) * 2).toFixed(3));
    }, { passive: true });
    document.addEventListener('pointerleave', () => { if (cur) { cur.style.removeProperty('--tx'); cur.style.removeProperty('--ty'); cur = null; } }, true);
  }

  // ---- en-tête : blanc ou bordeaux selon la section qui passe dessous (« sombre » = photo de l'écrin, vente privée, pied de page)
  //      (l'en-tête et le pied de page sont injectés après coup par layout.js : on les cherche à chaque fois)
  let rafH = 0, etat = null;
  const marquer = () => document.querySelectorAll('.ph-bande, .vp, .footer, footer').forEach((e) => { if (!e.dataset.header) e.dataset.header = 'sombre'; });
  const sonder = () => {
    rafH = 0; const hd = document.getElementById('header'); if (!hd) return;
    const r = hd.getBoundingClientRect(); const y = Math.min(innerHeight - 1, Math.max(0, r.top + Math.min(r.height, 62) / 2));
    let sombre = false;
    for (const el of document.elementsFromPoint(innerWidth / 2, y)) { if (hd.contains(el)) continue; const z = el.closest('[data-header]'); if (z) { sombre = z.dataset.header === 'sombre'; break; } }
    if (sombre !== etat || hd.classList.contains('sombre') !== sombre) { etat = sombre; hd.classList.toggle('sombre', sombre); }
  };
  const planifier = () => { if (!rafH) rafH = requestAnimationFrame(sonder); };
  addEventListener('scroll', planifier, { passive: true }); addEventListener('resize', planifier);

  // ---- le contenu est dessiné par les scripts des pages : on applique, puis on surveille les ajouts
  const tout = () => { poser(); titres(); suivre(); marquer(); planifier(); };
  const demarrer = () => { tout(); let t = 0; new MutationObserver(() => { clearTimeout(t); t = setTimeout(tout, 80); }).observe(document.getElementById('contenu') || document.body, { childList: true, subtree: true }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer, { once: true }); else demarrer();
}
