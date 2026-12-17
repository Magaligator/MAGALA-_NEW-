// Page « Occasions spéciales » — section « Soirée de lancement » : bouton « Voir toutes les photos » + agrandissement (flèches, clavier).
// Les photos sont dans le HTML (indexables par Google) ; ce script ne fait que l'affichage progressif et la visionneuse.
import { initLayout } from '../layout.js';

await initLayout({ active: 'occasions' });          // en-tête, pied de page, panier, assistant (avant : chargés par l'ancienne galerie)
const grille = document.getElementById('soiree-grille'), lb = document.getElementById('soiree-lb');
if (grille && lb) {
  const plus = document.getElementById('soiree-plus'), figs = [...grille.querySelectorAll('.soiree-item')];
  const img = document.getElementById('soiree-lb-img'), cap = document.getElementById('soiree-lb-cap');
  let cur = 0;
  // Mosaïque en colonnes : chaque photo va dans la colonne la moins haute, dans l'ordre de la page. Les 12 premières ont donc exactement
  // la même place avec ou sans « Voir toutes les photos » (les colonnes CSS, elles, redistribuaient tout à l'ouverture).
  const nbCol = () => (matchMedia('(max-width: 900px)').matches ? 2 : 3);
  let colsActuelles = 0;
  const range = () => {
    const n = nbCol(); if (n === colsActuelles) return; colsActuelles = n;
    const cols = Array.from({ length: n }, () => { const c = document.createElement('div'); c.className = 'soiree-col'; return c; }), h = new Array(n).fill(0);
    for (const f of figs) {
      const i = h.indexOf(Math.min(...h)); cols[i].append(f);
      const im = f.querySelector('img'); h[i] += (Number(im.getAttribute('height')) / Number(im.getAttribute('width'))) || 1;
    }
    grille.replaceChildren(...cols); grille.classList.add('en-colonnes');
  };
  range(); matchMedia('(max-width: 900px)').addEventListener('change', range);
  const montre = (k) => {
    cur = (k + figs.length) % figs.length; const src = figs[cur].querySelector('img');
    const base = src.currentSrc || src.src;
    img.src = base.replace(/-(480|800)\.webp/, '-1400.webp'); img.alt = src.alt;
    cap.innerHTML = `<span class="gal-ev">Soirée de lancement · 11 décembre 2026</span><small>${cur + 1} / ${figs.length}</small>`;
    const proche = figs[(cur + 1) % figs.length].querySelector('img'); new Image().src = proche.src.replace(/-(480|800)\.webp/, '-1400.webp');
  };
  grille.addEventListener('click', (e) => { const f = e.target.closest('.soiree-item'); if (!f) return; montre(figs.indexOf(f)); if (!lb.open) lb.showModal(); });
  lb.querySelector('.gal-x').addEventListener('click', () => lb.close());
  lb.querySelector('.gal-prec').addEventListener('click', () => montre(cur - 1)); lb.querySelector('.gal-suiv').addEventListener('click', () => montre(cur + 1));
  lb.addEventListener('click', (e) => { if (e.target === lb) lb.close(); });
  lb.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') montre(cur - 1); else if (e.key === 'ArrowRight') montre(cur + 1); });
  plus?.addEventListener('click', () => {
    const ouvert = grille.classList.toggle('tout');
    plus.setAttribute('aria-expanded', ouvert); plus.textContent = ouvert ? 'Réduire la galerie' : `Voir toutes les photos (${figs.length - figs.filter((f) => !f.classList.contains('plus')).length} de plus)`;
    if (!ouvert) grille.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}
