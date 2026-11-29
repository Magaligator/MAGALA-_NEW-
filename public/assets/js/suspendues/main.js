// Maquette 4 « Suspendues » — assemblage de la page.
// Le panier, la recherche et le pied de page viennent de la boutique (layout.js) : même stock, mêmes commandes que les autres maquettes.
import { initLayout, eventInfo, jourLong, heureDes } from '../layout.js';
import * as S from '../store.js';
import { esc, $, $$, toast, reveal } from '../ui.js';
import { icon } from '../icons.js';
import { reduit, enStock, heureLimiteExpress, secondesZurich } from './common.js';
import { initHero } from './pendulum.js';
import { initFinder } from './finder.js';
import { initWall } from './wall.js';
import { initQuickView } from './quickview.js';
import { initRoulette } from './roulette.js';

await initLayout({ active: 'suspendues' });
const qs = (id) => document.getElementById(id);
const allerA = (id) => qs(id)?.scrollIntoView({ behavior: reduit ? 'auto' : 'smooth', block: 'start' });

// ------------------------------------------------------------ fiche rapide + surprise (créées d'abord : les autres les appellent)
const qv = initQuickView({ root: qs('sp-qv'), card: qs('sp-qv-card'), imgEl: qs('sp-qv-img'), mainEl: qs('sp-qv-main'), thumbsEl: qs('sp-qv-thumbs'), infoEl: qs('sp-qv-info'), prevBtn: qs('sp-qv-prev'), nextBtn: qs('sp-qv-next') });
const ouvrirFiche = (slug, liste, from) => qv.ouvrir(slug, liste, from);

const finder = initFinder({ filtersEl: qs('sp-filters'), sumEl: qs('sp-sum'), gridEl: qs('sp-grid'), videEl: qs('sp-vide'), onOpen: ouvrirFiche });
const roulette = initRoulette({ root: qs('sp-rl'), nomEl: qs('sp-rl-nom'), resEl: qs('sp-rl-res'), labEl: qs('sp-rl-lab'), spkEl: qs('sp-rl-spk'), getPool: () => finder.liste(), onOpen: ouvrirFiche });
document.addEventListener('click', (e) => { if (e.target.closest('[data-surprise]')) { e.preventDefault(); roulette.lancer(); } });

// ------------------------------------------------------------ arrivée : cinq paires suspendues
initHero({
  stage: qs('sp-stage'), cols: qs('sp-cols'), back: qs('sp-back'), hero: qs('accueil'), light: qs('sp-light'),
  onPick: (id) => {
    finder.setFamille(id); const c = S.collection(id);
    allerA('trouver'); toast(`<span>${esc(c?.nom || '')} : ${S.parCollection(id).length} paires</span>`, 2200);
  },
});
$$('[data-go]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); allerA('trouver'); }));

// ------------------------------------------------------------ mur des prénoms
initWall({ namesEl: qs('sp-names'), inputEl: qs('sp-q'), msgEl: qs('sp-q-msg'), peek: qs('sp-peek'), onOpen: ouvrirFiche });

// ------------------------------------------------------------ navigation : verre au défilement, recherche, panier, pastilles
const nav = qs('sp-nav'); const majNav = () => nav.classList.toggle('scrolled', scrollY > 24); majNav(); addEventListener('scroll', majNav, { passive: true });
const clic = (id) => document.getElementById(id)?.click();
qs('sp-search').addEventListener('click', () => clic('btn-search'));
qs('sp-cart').addEventListener('click', () => clic('btn-cart')); qs('sp-d-cart').addEventListener('click', () => clic('btn-cart'));
document.addEventListener('keydown', (e) => {
  const t = e.target; if (t.matches?.('input, textarea, select, [contenteditable]')) return;
  if ((e.key === '/' && !e.metaKey && !e.ctrlKey) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); clic('btn-search'); }
});
const pastille = (id, n) => { const el = qs(id); if (!el) return; el.textContent = n > 9 ? '9+' : String(n); el.hidden = n === 0; };
const majBadges = () => { const c = S.cartCount(); const f = S.state.favs.length; pastille('sp-n-cart', c); pastille('sp-d-n', c); pastille('sp-n-favs', f); pastille('sp-d-favs', f); };
S.on('cart', () => { majBadges(); }); S.on('favs', majBadges); majBadges();
// liens d'ancre doux (barre du haut et du bas)
document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="#"][data-spy]'); if (!a) return; e.preventDefault(); allerA(a.getAttribute('href').slice(1)); });
// section courante
{
  const ids = ['accueil', 'trouver', 'prenoms'];
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) $$('[data-spy]').forEach((a) => a.classList.toggle('on', a.dataset.spy === e.target.id)); }), { rootMargin: '-45% 0px -50% 0px' });
  ids.forEach((id) => qs(id) && io.observe(qs(id)));
}

// ------------------------------------------------------------ l'objet qui vole jusqu'au panier
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-add]'); if (!b || reduit) return;
  const p = S.bySlug(b.dataset.add); if (!p || !enStock(p)) return;
  const cible = [...document.querySelectorAll('#sp-cart, #sp-d-cart')].find((x) => x.offsetParent !== null); if (!cible) return;
  const a = b.getBoundingClientRect(); const z = cible.getBoundingClientRect();
  const d = document.createElement('img'); d.className = 'sp-fly'; d.alt = ''; d.src = S.img(p, 0, 'mini'); d.style.left = `${a.left + a.width / 2 - 30}px`; d.style.top = `${a.top + a.height / 2 - 30}px`; document.body.append(d);
  const dx = z.left + z.width / 2 - (a.left + a.width / 2); const dy = z.top + z.height / 2 - (a.top + a.height / 2);
  d.animate([{ transform: 'translate(0,0) scale(1) rotate(0)', opacity: 1 }, { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 70}px) scale(1.15) rotate(-8deg)`, opacity: 1, offset: 0.42 }, { transform: `translate(${dx}px, ${dy}px) scale(.2) rotate(10deg)`, opacity: 0.5 }], { duration: 820, easing: 'cubic-bezier(.5,0,.2,1)' })
    .finished.then(() => { d.remove(); cible.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.28)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' }); }).catch(() => d.remove());
}, true);

// ------------------------------------------------------------ bandeau : Express en direct, franco, vente privée
const lim = heureLimiteExpress();
const majExpress = () => {
  const reste = lim * 3600 - secondesZurich(); const el = qs('sp-express');
  if (reste > 0) { const h = Math.floor(reste / 3600); const m = Math.floor((reste % 3600) / 60); el.innerHTML = `<b>Express</b> · commandez dans <time>${h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`}</time> : livrée aujourd’hui`; }
  else el.innerHTML = `<b>Express</b> · commandée avant ${lim} h, livrée le jour même`;
};
majExpress(); setInterval(majExpress, 30000);
const franco = S.seuilGratuit(); qs('sp-franco').textContent = franco ? `Livraison offerte dès CHF ${franco}` : 'Écrin signature offert';

// ------------------------------------------------------------ promesses
const jours = S.state.cat?.retours?.jours ?? 14;
qs('sp-prom').innerHTML = [['bolt', 'Express', 'Commandée avant l’heure limite, livrée le jour même, par coursier.'], ['gift', 'Écrin offert', 'Sac cadeau, écrin texturé, pochette en velours : avec chaque commande.'], ['box', 'Retours', `${jours} jours pour changer d’avis.`], ['diamond', 'Un prénom', 'Chaque pièce a le sien, et une phrase qui lui ressemble.']]
  .map(([i, t, s]) => `<div class="sp-prom-i rev"><span class="sp-prom-ico">${icon(i)}</span><h3>${t}</h3><p>${esc(s)}</p></div>`).join('');

// ------------------------------------------------------------ vente privée (seulement si l'événement existe)
eventInfo().then((ev) => {
  if (!ev) return;
  const a = qs('sp-strip-vp'); a.innerHTML = `Vente privée · <b>${esc(jourLong(ev.startsAt))}</b>`; a.hidden = false;
  const sec = qs('sp-vp'); sec.hidden = false; qs('sp-vp-date').innerHTML = `${esc(jourLong(ev.startsAt))} · dès ${esc(heureDes(ev.startsAt))}<br>${esc(ev.venue || 'Salle Faguillon, Cologny')}`;
  const off = (ev.serverNow ?? Date.now()) - Date.now(); const box = qs('sp-vp-compte');
  const cell = (n, l) => `<div><b>${String(n).padStart(2, '0')}</b><span>${l}</span></div>`;
  const tick = () => {
    const ms = ev.startsAt - (Date.now() + off);
    if (ev.phase === 'open' || ms <= 0) { box.innerHTML = '<div class="ouverte">La vente privée est ouverte</div>'; qs('sp-vp-bouton').textContent = 'Entrer dans la vente privée'; return false; }
    const s = Math.floor(ms / 1000); box.innerHTML = cell(Math.floor(s / 86400), 'jours') + cell(Math.floor((s % 86400) / 3600), 'heures') + cell(Math.floor((s % 3600) / 60), 'min') + cell(s % 60, 'sec'); return true;
  };
  if (tick()) { const t = setInterval(() => { if (!tick()) clearInterval(t); }, 1000); }
});

reveal();
