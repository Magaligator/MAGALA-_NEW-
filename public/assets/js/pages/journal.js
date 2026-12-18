// Le Journal : en-tête/pied de page communs + mesure des clics sur les boutons vers la boutique.
// Mesure : événement GA4 « journal_cta_click » SEULEMENT si le site charge déjà Google Analytics (window.gtag) — aucun nouveau traceur, aucun cookie ajouté ici.
import { initLayout } from '../layout.js';

await initLayout({ active: 'journal' });

document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[data-cta]'); if (!a || typeof window.gtag !== 'function') return;
  try { window.gtag('event', 'journal_cta_click', { article_slug: a.dataset.slug || '', cta_location: a.dataset.loc || 'fin-article', destination_type: a.dataset.dest || 'boutique' }); } catch { /* la mesure ne doit jamais gêner la lecture */ }
});
