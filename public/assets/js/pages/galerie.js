// Page « Occasions spéciales » : galerie des boucles d'oreilles MAGALAÏ portées — mise à jour en direct.
// Les photos viennent de l'administration (onglet Galerie) : dès qu'elle en ajoute, retire, masque ou modifie une, cette page se met à jour toute seule
// (elle compare l'empreinte de la galerie toutes les 20 secondes, et dès qu'on revient sur l'onglet).
import { initLayout } from '../layout.js';
import { ROOT, asset } from '../api.js';
import { esc, $, toast, urlProduit } from '../ui.js';

await initLayout({ active: 'occasions' });
const grille = $('#gal-grille'), puces = $('#gal-puces'), vide = $('#gal-vide'), maj = $('#gal-maj'), lb = $('#gal-lb');
const fmtJour = new Intl.DateTimeFormat('fr-CH', { day: 'numeric', month: 'long', year: 'numeric' });
const jour = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? fmtJour.format(new Date(d + 'T12:00:00')) : (d || ''));
let items = [], version = null, filtre = '', vus = new Set(), premier = true, courant = [];

async function charger(v) {
  try {
    const r = await fetch(`${ROOT}api/galerie${v ? `?v=${encodeURIComponent(v)}` : ''}`, { cache: 'no-store' });
    if (r.ok && /json/.test(r.headers.get('content-type') || '')) return await r.json();
  } catch { /* pas de serveur : aperçu statique */ }
  const r = await fetch(ROOT + 'assets/data/galerie.json'); return r.json();
}
const heure = () => new Date().toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' });

function dessine() {
  const evs = [...new Set(items.map((i) => i.evenement).filter(Boolean))];
  puces.hidden = evs.length < 2;
  puces.innerHTML = ['', ...evs].map((e) => `<button type="button" class="puce" data-f="${esc(e)}" aria-pressed="${filtre === e}">${e ? esc(e) : 'Toutes'}</button>`).join('');
  courant = items.filter((i) => !filtre || i.evenement === filtre);
  vide.hidden = courant.length > 0;
  grille.innerHTML = courant.map((it, k) => {
    const nom = it.titre || 'Boucles d’oreilles MAGALAÏ portées'; const neuf = !premier && !vus.has(it.id); const port = it.w && it.h && it.h / it.w > 1.1;
    return `<figure class="gal-item${port ? ' portrait' : ''}${neuf ? ' neuf' : ''}" data-k="${k}">
      <button type="button" class="gal-btn" aria-label="Agrandir la photo : ${esc(nom)}"><img src="${asset(it.src)}"${/^assets\/img\/photos\/[a-z0-9-]+\.webp$/.test(it.src) && it.w ? ` srcset="${asset(it.src.replace(/\.webp$/, '-600.webp'))} 600w, ${asset(it.src)} ${it.w}w" sizes="(max-width: 700px) 50vw, 25vw"` : ''} alt="${esc(nom + (it.legende ? ' — ' + it.legende : ''))}" loading="${k < 4 ? 'eager' : 'lazy'}" decoding="async"${it.w && it.h ? ` width="${it.w}" height="${it.h}"` : ''}></button>
      <figcaption>${it.evenement ? `<span class="gal-ev">${esc(it.evenement)}</span>` : ''}<b>${esc(it.titre)}</b>${it.date ? `<small>${esc(jour(it.date))}</small>` : ''}</figcaption></figure>`;
  }).join('');
  items.forEach((i) => vus.add(i.id)); premier = false;
}

// ---- agrandissement
let cur = 0;
function montre(k) {
  cur = (k + courant.length) % courant.length; const it = courant[cur]; if (!it) return;
  $('#gal-lb-img').src = asset(it.src); $('#gal-lb-img').alt = it.titre || 'Boucles d’oreilles MAGALAÏ portées';
  $('#gal-lb-cap').innerHTML = `${it.evenement ? `<span class="gal-ev">${esc(it.evenement)}</span>` : ''}<b>${esc(it.titre)}</b>${it.legende ? `<p>${esc(it.legende)}</p>` : ''}${it.date ? `<small>${esc(jour(it.date))}</small>` : ''}${it.boucle ? `<a class="btn" href="${urlProduit(it.boucle.slug)}">Découvrir ${esc(it.boucle.nom)}</a>` : ''}`;
}
grille.addEventListener('click', (e) => { const f = e.target.closest('.gal-item'); if (!f) return; montre(Number(f.dataset.k)); if (!lb.open) lb.showModal(); });
$('.gal-x', lb).addEventListener('click', () => lb.close());
$('.gal-prec', lb).addEventListener('click', () => montre(cur - 1)); $('.gal-suiv', lb).addEventListener('click', () => montre(cur + 1));
lb.addEventListener('click', (e) => { if (e.target === lb) lb.close(); });
lb.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') montre(cur - 1); else if (e.key === 'ArrowRight') montre(cur + 1); });
puces.addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (!b) return; filtre = b.dataset.f; dessine(); });

// ---- en direct
async function verifie() {
  try {
    const j = await charger(version); maj.textContent = `Mis à jour à ${heure()}`;
    if (j.inchange) return;
    const avant = new Set(items.map((i) => i.id)); items = j.items || []; version = j.version;
    const nouvelles = items.filter((i) => !avant.has(i.id)).length;
    if (filtre && !items.some((i) => i.evenement === filtre)) filtre = '';
    dessine();
    if (nouvelles && avant.size) toast(nouvelles > 1 ? `${nouvelles} nouvelles photos viennent d’arriver` : 'Une nouvelle photo vient d’arriver');
  } catch { maj.textContent = 'Connexion interrompue — nouvelle tentative…'; }
}
await verifie();
setInterval(() => { if (!document.hidden) verifie(); }, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) verifie(); });
