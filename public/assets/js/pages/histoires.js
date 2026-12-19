// Maquette 3 « Les Histoires » — récit en chapitres, aide « Comment pouvons-nous vous aider ? », perle guide, prénoms filtrables.
// Tout vient du catalogue (mêmes pièces, même stock que les maquettes 1 et 2). Les mouvements s'arrêtent si le système demande de réduire les animations.
import { initLayout, eventInfo, jourLong, heureDes } from '../layout.js';
import * as S from '../store.js';
import { asset } from '../api.js';
import { icon } from '../icons.js';
import { esc, $, $$, colNom, nom, urlCollection, urlBoutique, reveal, carte } from '../ui.js';
import { carousel } from '../slider.js';

await initLayout({ active: 'histoires' });
const reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const TINTS = { essentielles: '#F3EBDD', eclatantes: '#F6E6E4', precieuses: '#F1E9D6', nomades: '#EFDCC8', audacieuses: '#F2E1DA' };
const PERLES = { essentielles: ['#FFFFFF', '#E6CFC4'], eclatantes: ['#FFFFFF', '#D9C4DD'], precieuses: ['#FBEFC0', '#D2A93E'], nomades: ['#F2C7A0', '#B5683A'], audacieuses: ['#D98A98', '#6E1423'] };
const ROMAINS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const FLECHE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12h15M13.5 6l6 6-6 6"/></svg>';
const FLECHES = `<div class="wrap car-foot"><div class="car-bar" aria-hidden="true"><i></i></div><div class="car-nav">
  <button class="car-btn car-prev" type="button" aria-label="Précédent"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 12h-15M10.5 6l-6 6 6 6"/></svg></button>
  <button class="car-btn car-next" type="button" aria-label="Suivant"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12h15M13.5 6l6 6-6 6"/></svg></button></div></div>`;
const avecPhoto = (list) => list.filter((p) => p.images?.length);
const tri = (list) => [...list].sort((a, b) => (Number(b.stock > 0) - Number(a.stock > 0)) || (Number(!!b.vedette) - Number(!!a.vedette)) || (Number(!!b.nouveau) - Number(!!a.nouveau)));
// trois pièces avec trois phrases différentes d'abord (plusieurs pièces provisoires partagent la même phrase)
const variees = (list, n) => { const vues = new Set(); const out = []; for (const p of list) { const k = p.personnalite || p.slug; if (!vues.has(k)) { vues.add(k); out.push(p); } if (out.length === n) return out; } for (const p of list) { if (!out.includes(p)) out.push(p); if (out.length === n) break; } return out; };
const sentence = (p) => (p.personnalite ? `<p class="h-sent">« ${esc(p.personnalite)} »</p>` : '');
const ouvrirRecherche = () => $('#btn-search')?.click();

// perles décoratives : couleurs portées par les attributs data-a / data-b
const colorerPerles = (root = document) => $$('.perle[data-a]', root).forEach((el) => { el.style.setProperty('--pa', el.dataset.a); el.style.setProperty('--pb', el.dataset.b); });
colorerPerles();

// ------------------------------------------------------------------ aide « Comment pouvons-nous vous aider ? »
const AIDE = [
  { ic: 'bolt', t: 'Je la veux aujourd’hui', s: 'Express à Genève : livrée le jour même', href: urlBoutique({ dispo: 1 }), star: true },
  { ic: 'gift', t: 'Je cherche un cadeau', s: 'Écrin signature offert', href: urlBoutique({ occasion: 'cadeau' }) },
  { ic: 'moon', t: 'Une paire pour ce soir', s: 'Zircons, dorures, lumière', href: urlBoutique({ occasion: 'soiree' }) },
  { ic: 'search', t: 'Je cherche mon prénom', s: 'Tapez-le, on la retrouve', search: true },
];
const carteAide = (a) => {
  const dedans = `<span class="ico">${icon(a.ic)}</span><span><b>${esc(a.t)}</b><small>${esc(a.s)}</small></span><span class="fl">${FLECHE}</span>`;
  return a.search ? `<button type="button" class="h-aide-c" data-search>${dedans}</button>` : `<a class="h-aide-c${a.star ? ' star' : ''}" href="${a.href}">${dedans}</a>`;
};
$('#h-aide').innerHTML = AIDE.map(carteAide).join('');
document.addEventListener('click', (e) => { if (e.target.closest('[data-search]')) { e.preventDefault(); ouvrirRecherche(); } });
$$('[data-go]').forEach((a) => a.addEventListener('click', (e) => { const cible = $(a.getAttribute('href')); if (cible) { e.preventDefault(); cible.scrollIntoView({ behavior: reduit ? 'auto' : 'smooth', block: 'start' }); } }));

// ------------------------------------------------------------------ un prénom en grand (geste 02)
const exemple = tri(avecPhoto(S.produits())).find((p) => p.nomSvg && !(p.nomSvg.missing || []).length) || S.produits()[0];
if (exemple) $('#geste-nom').innerHTML = nom(exemple);

// ------------------------------------------------------------------ chapitres : une collection chacun
const cols = S.collections().filter((c) => S.parCollection(c.id).length);
$('#chapitres').innerHTML = cols.map((c, i) => {
  const liste = tri(avecPhoto(S.parCollection(c.id)));
  const emblem = liste.find((p) => p.vedette) || liste[0];
  const pieces = variees(liste.filter((p) => p !== emblem), 3);
  const [pa, pb] = PERLES[c.id] || PERLES.essentielles;
  const inv = i % 2 === 1;
  return `<section class="h-ch" id="ch-${c.id}" data-ch="${i}" style="--tint:${TINTS[c.id] || '#EDE4D6'}" aria-labelledby="t-ch-${c.id}">
    <span class="h-num" aria-hidden="true">${ROMAINS[i] || ''}</span>
    <div class="wrap h-ch-in${inv ? ' inv' : ''}">
      <div class="h-ch-txt">
        <p class="h-count rev">0${i + 1} <span>/ 0${cols.length}</span></p>
        <h2 id="t-ch-${c.id}" class="rev d1">${colNom(c, 'clamp(2.8rem,6.4vw,6.2rem)')}</h2>
        <p class="h-acc rev d1">${esc(c.accroche)}</p>
        <p class="h-p rev d2">${esc(c.texte)}</p>
        <p class="h-mat rev d2">${esc(c.matieres || '')} · ${S.parCollection(c.id).length} créations</p>
        <a class="lien rev d3" href="${urlCollection(c.id)}">Découvrir ${esc(c.nom)} ${icon('arrow')}</a>
      </div>
      <figure class="h-ch-fig rev">
        <div class="h-arche">${emblem ? `<img src="${asset(emblem.images[0].src)}" alt="Boucles d’oreilles ${esc(emblem.nom)} — ${esc(c.nom)}" loading="lazy" width="800" height="800">` : ''}</div>
        <i class="perle" aria-hidden="true" style="--s:clamp(40px,5vw,72px);${inv ? 'left:-7%' : 'right:-7%'};top:8%" data-sp=".18" data-a="${pa}" data-b="${pb}"></i>
        ${emblem ? `<figcaption>${esc(emblem.nom)} · pièce emblème</figcaption>` : ''}
      </figure>
    </div>
    <div class="wrap h-pieces">${pieces.map((p, k) => `<div class="h-piece rev d${k}">${carte(p)}${sentence(p)}</div>`).join('')}</div>
  </section>`;
}).join('');
colorerPerles($('#chapitres'));

// ------------------------------------------------------------------ détails qui comptent + chiffres
const jours = S.state.cat?.retours?.jours ?? 14;
$('#h-pil').innerHTML = [
  ['bolt', 'Express', 'Commandée le matin, livrée le jour même, par coursier.'],
  ['gift', 'Écrin offert', 'Avec chaque commande : sac, écrin texturé, pochette en velours.'],
  ['box', 'Retours', `${jours} jours pour changer d’avis, sans discussion.`],
  ['diamond', 'Un prénom', 'Chaque pièce a le sien, et une phrase qui lui ressemble.'],
].map(([i, t, s]) => `<div class="h-pil-i rev"><span class="med">${icon(i)}</span><h3>${t}</h3><p>${esc(s)}</p></div>`).join('');
const nbPrenoms = S.produits().length;
$('#h-stats').innerHTML = [[nbPrenoms, '', 'prénoms à retrouver, chacun avec son histoire.'], [cols.length, '', 'collections, du quotidien aux grandes soirées.'], [1, ' jour', 'pour être livrée, en Express, quand on ne veut pas attendre.']]
  .map(([n, suf, t]) => `<div class="h-stat rev"><b data-n="${n}" data-suf="${suf}">0${suf}</b><p>${esc(t)}</p></div>`).join('');
const compter = new IntersectionObserver((es) => es.forEach((e) => {
  if (!e.isIntersecting) return; compter.unobserve(e.target);
  const b = e.target; const n = Number(b.dataset.n); const suf = b.dataset.suf || '';
  if (reduit) { b.textContent = n + suf; return; }
  const t0 = performance.now(); const d = 1400;
  (function step(t) { const k = clamp((t - t0) / d); b.textContent = Math.round(n * (1 - Math.pow(1 - k, 3))) + suf; if (k < 1) requestAnimationFrame(step); })(t0);
}), { threshold: .6 });
$$('.h-stat b').forEach((b) => { if (reduit) b.textContent = b.dataset.n + (b.dataset.suf || ''); else compter.observe(b); });

// ------------------------------------------------------------------ les prénoms : filtre par collection + carrousel
let filtre = 'toutes';
const track = $('#h-rangee');
const chips = [['toutes', 'Toutes'], ...cols.map((c) => [c.id, c.nom.replace(/^Les /, '')])];
const rendreChips = () => { $('#h-chips').innerHTML = chips.map(([v, l]) => `<button class="puce" type="button" data-v="${v}" aria-pressed="${filtre === v}">${esc(l)}</button>`).join(''); };
const rendrePrenoms = () => {
  const liste = tri(avecPhoto(filtre === 'toutes' ? S.produits() : S.parCollection(filtre))).slice(0, 16);
  track.innerHTML = liste.map((p) => `<div class="h-piece">${carte(p)}${sentence(p)}</div>`).join(''); track.scrollLeft = 0; reveal();
};
rendreChips(); rendrePrenoms();
document.addEventListener('click', (e) => { const b = e.target.closest('#h-chips [data-v]'); if (!b) return; filtre = b.dataset.v; rendreChips(); rendrePrenoms(); car.maj(); });
const root = $('#prenoms .car'); root.insertAdjacentHTML('beforeend', FLECHES); const car = carousel(root);
S.on('favs', rendrePrenoms);

// ------------------------------------------------------------------ rail des chapitres
const NAV = [['accueil', 'Accueil'], ['gestes', 'Trois gestes'], ...cols.map((c) => [`ch-${c.id}`, c.nom]), ['details', 'Nos détails'], ['prenoms', 'Les prénoms']];
$('#h-rail').innerHTML = NAV.map(([id, l]) => `<a href="#${id}" data-id="${id}" aria-label="${esc(l)}"><span>${esc(l)}</span><i></i></a>`).join('');
$('#h-rail').addEventListener('click', (e) => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); $(a.getAttribute('href'))?.scrollIntoView({ behavior: reduit ? 'auto' : 'smooth', block: 'start' }); });

// ------------------------------------------------------------------ texte qui s'allume en défilant
const manif = $('#manif');
const mots = []; { const src = manif.dataset.t; let em = false; manif.textContent = '';
  for (const part of src.split(/(\*[^*]+\*)/)) { const isEm = part.startsWith('*'); const txt = isEm ? part.slice(1, -1) : part;
    for (const m of txt.split(/\s+/).filter(Boolean)) { const s = document.createElement('span'); s.className = 'w' + (isEm ? ' em' : ''); s.textContent = m; manif.append(s, ' '); mots.push(s); } } }

// ------------------------------------------------------------------ perle guide (voyage d'une arche à l'autre) + parallaxe + progression
const guide = $('#guide'); const prog = $('#h-prog'); const flottantes = $$('.perle[data-sp]'); const ancres = [$('.h-hero-fig'), ...$$('.h-ch-fig')];
const liens = $$('#h-rail a'); let gx = innerWidth * .9; let gy = innerHeight * .5; let cx = gx; let cy = gy; let en = false; let raf = 0;
const cote = (i) => (i === 0 ? .94 : (i - 1) % 2 === 0 ? .06 : .94);
function cible() {
  const vh = innerHeight; let best = -1; let bd = Infinity;
  ancres.forEach((a, i) => { const r = a.getBoundingClientRect(); const d = Math.abs(r.top + r.height / 2 - vh / 2); if (d < bd) { bd = d; best = i; } });
  const r = ancres[best].getBoundingClientRect();
  guide.classList.toggle('on', bd < vh * .9 && scrollY > 40);
  const [pa, pb] = best === 0 ? ['#FFFFFF', '#E6CFC4'] : (PERLES[cols[best - 1]?.id] || PERLES.essentielles);
  guide.style.setProperty('--pa', pa); guide.style.setProperty('--pb', pb);
  cx = r.left + r.width * cote(best) - 27; cy = clamp(r.top + r.height * .2, 70, vh - 90) - 27;
}
function frame() {
  raf = 0;
  const vh = innerHeight; const max = document.documentElement.scrollHeight - vh;
  prog.style.transform = `scaleX(${max > 0 ? clamp(scrollY / max) : 0})`;
  // rail : la section au centre de l'écran
  let actif = null; for (const l of liens) { const s = document.getElementById(l.dataset.id); if (!s) continue; const r = s.getBoundingClientRect(); if (r.top <= vh * .5 && r.bottom > vh * .5) actif = l; }
  liens.forEach((l) => l.classList.toggle('on', l === actif));
  // texte qui s'allume
  const rm = manif.getBoundingClientRect(); const p = clamp((vh * .82 - rm.top) / (rm.height + vh * .25));
  const n = Math.ceil(p * mots.length); mots.forEach((w, i) => w.classList.toggle('on', i < n));
  if (reduit) return;
  // parallaxe des perles
  for (const el of flottantes) { const r = el.parentElement.getBoundingClientRect(); if (r.bottom < -200 || r.top > vh + 200) continue; el.style.transform = `translate3d(0, ${((r.top + r.height / 2 - vh / 2) * -Number(el.dataset.sp)).toFixed(1)}px, 0)`; }
  // perle guide
  if (innerWidth > 1100) { cible(); gx += (cx - gx) * .085; gy += (cy - gy) * .085; guide.style.transform = `translate3d(${gx.toFixed(1)}px, ${(gy + Math.sin(performance.now() / 700) * 5).toFixed(1)}px, 0)`; if (Math.abs(cx - gx) + Math.abs(cy - gy) > .6 || en) raf = requestAnimationFrame(frame); }
}
const lancer = () => { if (!raf) raf = requestAnimationFrame(frame); };
addEventListener('scroll', () => { en = true; lancer(); clearTimeout(lancer.t); lancer.t = setTimeout(() => { en = false; }, 1500); }, { passive: true });
addEventListener('resize', lancer);
frame();

// ------------------------------------------------------------------ arrivée : le titre se lève une fois les polices prêtes
const hero = $('#accueil');
(document.fonts?.ready || Promise.resolve()).then(() => requestAnimationFrame(() => hero.classList.add('pret')));
setTimeout(() => hero.classList.add('pret'), 1800);

// ------------------------------------------------------------------ vente privée (affichée seulement si l'événement existe)
eventInfo().then((ev) => {
  if (!ev) return;
  $('#h-aide').insertAdjacentHTML('beforeend', carteAide({ ic: 'calendar', t: 'La vente privée', s: `${jourLong(ev.startsAt)}, dès ${heureDes(ev.startsAt)}`, href: '/event' }));
  const lieu = ev.venue || 'Salle Faguillon, Cologny';
  const sec = $('#vente-privee'); sec.hidden = false;
  $('#vp-date').innerHTML = `${esc(jourLong(ev.startsAt))}<br>Dès ${esc(heureDes(ev.startsAt))} · ${esc(lieu)}`;
  const off = (ev.serverNow ?? Date.now()) - Date.now(); const box = $('#vp-compte');
  const cell = (n, l) => `<div><b>${String(n).padStart(2, '0')}</b><span>${l}</span></div>`;
  const tick = () => {
    const ms = ev.startsAt - (Date.now() + off);
    if (ev.phase === 'open' || ms <= 0) { box.innerHTML = '<div class="vp-ouverte">La vente privée est ouverte</div>'; $('#vp-bouton').textContent = 'Entrer dans la vente privée'; return false; }
    const s = Math.floor(ms / 1000); box.innerHTML = cell(Math.floor(s / 86400), 'jours') + cell(Math.floor(s % 86400 / 3600), 'heures') + cell(Math.floor(s % 3600 / 60), 'minutes') + cell(s % 60, 'secondes'); return true;
  };
  if (tick()) { const t = setInterval(() => { if (!tick()) clearInterval(t); }, 1000); }
  lancer();
});

reveal();
