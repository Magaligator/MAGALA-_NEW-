// Page boutique : grille, filtres, tri, recherche en langage naturel, collections
import { initLayout } from '../layout.js';
import { asset } from '../api.js';
import * as S from '../store.js';
import { search, facettes, LABELS, COULEURS_HEX, matchesMatiere } from '../search.js';
import { carte, colNom, urlBoutique, urlCollection, urlPage, esc, $, $$, qs, reveal, nom, money } from '../ui.js';
import { pourVous, recemmentVues } from '../reco.js';

await initLayout({ active: 'boutique' });

const url = new URL(location.href);
const pathCol = /\/boutique\/([a-z0-9-]+)/.exec(url.pathname)?.[1];
const P = qs();
const list = (k) => (P.get(k) || '').split(',').filter(Boolean);
const st = {
  collection: pathCol || P.get('collection') || '', q: P.get('q') || '', type: list('type'), couleur: list('couleur'), matiere: list('matiere'),
  occasion: list('occasion'), max: Number(P.get('max')) || 0, dispo: P.get('dispo') === '1', tri: P.get('tri') || (pathCol || P.get('collection') ? 'nom' : 'pertinence'), favoris: P.get('favoris') === '1',
};
const col = st.collection ? S.collection(st.collection) : null;
const prixMax = Math.ceil(Math.max(...S.produits().map((p) => p.prix)) / 10) * 10;

// ---- en-tête de page
function renderHead() {
  const w = $('#tete .wrap');
  if (col) {
    const star = S.produits().find((p) => p.collection === col.id && p.vedette) || S.parCollection(col.id)[0];
    document.title = `${col.nom} — boucles d’oreilles | MAGALAÏ`;
    w.innerHTML = `<nav class="fil" aria-label="Fil d’Ariane"><a href="${urlPage('index')}">Accueil</a><span>/</span><a href="${urlPage('boutique')}">Boutique</a><span>/</span>${esc(col.nom)}</nav>
      <h1 class="nom-xl">${colNom(col, 'clamp(2.6rem,6.4vw,5.4rem)')}</h1>
      <p class="kicker centre" style="margin-top:1rem">${esc(col.accroche)}</p><p class="chapo">${esc(col.texte)}</p>`;
    const seo = $('#seotexte'); if (seo && col.long?.length && !seo.children.length) seo.innerHTML = `<div class="univers-texte seo-texte"><div class="ut-tete"><span class="kicker">Notre univers</span><h2>${esc(col.nom)}</h2></div><div class="ut-corps">${col.long.map((t) => `<p>${esc(t)}</p>`).join('')}</div></div>`;
  } else if (st.favoris) {
    { const seo = $('#seotexte'); if (seo) seo.innerHTML = ''; }
    document.title = 'Mes favoris | MAGALAÏ';
    w.innerHTML = `<nav class="fil"><a href="${urlPage('index')}">Accueil</a><span>/</span>Favoris</nav><h1>Mes <em>favoris</em></h1><p class="chapo">Les pièces que vous avez aimées, gardées au chaud.</p>`;
  } else if (st.q) {
    { const seo = $('#seotexte'); if (seo) seo.innerHTML = ''; }
    w.innerHTML = `<nav class="fil"><a href="${urlPage('index')}">Accueil</a><span>/</span>Recherche</nav><h1>Résultats pour <em>« ${esc(st.q)} »</em></h1>`;
  } else {
    { const seo = $('#seotexte'); if (seo && !seo.children.length) seo.innerHTML = `<div class="univers-texte seo-texte"><div class="ut-tete"><span class="kicker">Choisir sa paire</span><h2>Quelle paire pour <em>quelle envie ?</em></h2></div><div class="ut-corps"><h3>Créoles</h3><p>Elles encadrent le visage et se portent du matin au soir : le geste libre et facile.</p><p class="modeles"><span>Notre modèle :</span> <a class="mod" href="/produit/yara"><img src="/assets/img/ivoire/yara/mini.webp" alt="Boucles d’oreilles Yara" width="72" height="90" loading="lazy" decoding="async"><b>Yara</b></a></p><h3>Puces</h3><p>Légères et discrètes, elles suivent toutes les tenues et s’associent à d’autres bijoux.</p><p class="modeles"><span>Notre modèle :</span> <a class="mod" href="/produit/christel"><img src="/assets/img/ivoire/christel/mini.webp" alt="Boucles d’oreilles Christel" width="72" height="90" loading="lazy" decoding="async"><b>Christel</b></a></p><h3>Pendantes</h3><p>Elles bougent avec vous, allongent le cou et donnent du mouvement à la silhouette.</p><p class="modeles"><span>Notre modèle :</span> <a class="mod" href="/produit/natalia"><img src="/assets/img/ivoire/natalia/mini.webp" alt="Boucles d’oreilles Natalia" width="72" height="90" loading="lazy" decoding="async"><b>Natalia</b></a></p><h3>Statement</h3><p>La pièce qui s’impose : une seule suffit à faire la tenue.</p><p class="modeles"><span>Nos modèles :</span> <a class="mod" href="/produit/cleopatre"><img src="/assets/img/ivoire/cleopatre/mini.webp" alt="Boucles d’oreilles Cléopâtre" width="72" height="90" loading="lazy" decoding="async"><b>Cléopâtre</b></a> <span class="ou"></span> <a class="mod" href="/produit/soraia"><img src="/assets/img/ivoire/soraia/mini.webp" alt="Boucles d’oreilles Soraia" width="72" height="90" loading="lazy" decoding="async"><b>Soraia</b></a></p></div></div>`; }
    w.innerHTML = `<nav class="fil"><a href="${urlPage('index')}">Accueil</a><span>/</span>Boutique</nav><h1>La <em>boutique</em></h1><p class="chapo">Une seule signature : chaque boucle d’oreilles porte un prénom et raconte une histoire.</p>`;
  }
}

function renderChips() {
  const all = [{ id: '', nom: 'Toutes' }, ...S.collections()];
  const chips = $('#chips-col');
  chips.innerHTML = all.map((c) => `<a class="puce${st.collection === c.id ? ' actif' : ''}" role="tab" aria-selected="${st.collection === c.id}" href="${c.id ? urlCollection(c.id) : urlBoutique()}">${esc(c.nom)}</a>`).join('');
  // mobile : la rangée défile à l'horizontale ; l'univers actif est amené au centre
  const actif = chips.querySelector('.actif'); if (actif) chips.scrollLeft = Math.max(0, actif.offsetLeft - (chips.clientWidth - actif.offsetWidth) / 2);
}

/** Fin de page d'un univers : les autres univers, pour poursuivre sans repasser par le menu */
function renderAutres() {
  const box = $('#autres-univers'); if (!box) return;
  const autres = st.collection ? S.collections().filter((c) => c.id !== st.collection) : [];
  box.innerHTML = autres.length ? `<div class="autres-tete"><span class="kicker">Poursuivre</span><h2>Découvrir <em>un autre univers</em></h2></div>
    <div class="autres-rang">${autres.map((c) => { const p = S.produits().find((x) => x.collection === c.id && x.vedette) || S.parCollection(c.id)[0];
      return `<a class="autre-carte" href="${urlCollection(c.id)}"><span class="arche">${p?.images?.[0] ? `<img src="${asset(p.images[0].src)}" alt="${esc(`Boucles d’oreilles ${p.nom} — ${c.nom}`)}" loading="lazy" width="320" height="320">` : ''}</span><b>${esc(c.nom)}</b><small>${esc(c.accroche)}</small></a>`; }).join('')}</div>` : '';
}

// ---- base de résultats (recherche) puis filtres
function baseList() {
  let items = S.produits();
  let info = null;
  if (st.q) { info = search(st.q); items = info.items; }
  if (st.collection) items = items.filter((p) => p.collection === st.collection);
  if (st.favoris) items = items.filter((p) => S.isFav(p.slug));
  return { items, info };
}
function applyFacets(items) {
  return items.filter((p) =>
    (!st.type.length || st.type.includes(p.type)) &&
    (!st.couleur.length || st.couleur.some((c) => (p.couleurs || []).includes(c))) &&
    (!st.matiere.length || st.matiere.some((m) => matchesMatiere(p, m))) &&
    (!st.occasion.length || st.occasion.some((o) => (p.occasions || []).includes(o))) &&
    (!st.max || p.prix <= st.max) && (!st.dispo || p.stock > 0));
}
function sorted(items) {
  const a = [...items];
  const rank = (p) => (p.stock > 0 ? 0 : 1);
  switch (st.tri) {
    case 'nouveautes': return a.sort((x, y) => (y.nouveau - x.nouveau) || rank(x) - rank(y));
    case 'prix-asc': return a.sort((x, y) => x.prix - y.prix);
    case 'prix-desc': return a.sort((x, y) => y.prix - x.prix);
    case 'nom': return a.sort((x, y) => x.nom.localeCompare(y.nom, 'fr'));
    case 'univers': { const ordre = S.collections().map((c) => c.id); const o = (p) => { const i = ordre.indexOf(p.collection); return i < 0 ? 99 : i; }; return a.sort((x, y) => o(x) - o(y) || x.nom.localeCompare(y.nom, 'fr')); }   // par univers, puis A–Z
    default: return st.q ? a : a.sort((x, y) => rank(x) - rank(y) || (y.vedette - x.vedette) || (y.nouveau - x.nouveau));
  }
}

// ---- filtres (cases à cocher)
function renderFacets(items) {
  const f = facettes(items);
  const group = (key, titre, entries0, swatch) => { const entries = entries0.filter(([v]) => v && v !== 'null' && v !== 'undefined'); return entries.length ? `<div class="facette"><h3>${titre}</h3>${entries.map(([v, n]) => `<label class="coche"><input type="checkbox" data-f="${key}" value="${esc(v)}" ${st[key].includes(v) ? 'checked' : ''}>${swatch ? `<i class="pastille-couleur" style="background:${COULEURS_HEX[v] || '#ccc'}"></i>` : ''}${esc((LABELS[key] || {})[v] || v)}<small>${n}</small></label>`).join('')}</div>` : ''; };
  const sortE = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]);
  $('#facettes').innerHTML = `<div class="tete-facettes"><span class="kicker">Filtres</span><button class="icon-btn" data-close-facettes aria-label="Fermer">×</button></div>
    ${group('type', 'Type', sortE(f.type))}${group('matiere', 'Matière', sortE(f.matiere))}${group('couleur', 'Couleur', sortE(f.couleur), true)}${group('occasion', 'Occasion', sortE(f.occasion))}
    <div class="facette"><h3>Prix maximum</h3><div class="prix-range"><input type="range" id="f-max" min="20" max="${prixMax}" step="5" value="${st.max || prixMax}" aria-label="Prix maximum"><output id="f-max-out">${st.max ? 'jusqu’à ' + money(st.max) : 'Tous les prix'}</output></div></div>
    <div class="facette"><label class="coche"><input type="checkbox" id="f-dispo" ${st.dispo ? 'checked' : ''}>En stock uniquement</label></div>
    <button class="btn contour plein petit" id="f-reset" type="button" style="margin-top:1rem">Réinitialiser</button><button class="btn plein fermer-facettes" data-close-facettes type="button">Voir les pièces</button>`;
}

function syncUrl() {
  const params = { q: st.q, collection: pathCol ? '' : st.collection, type: st.type.join(','), couleur: st.couleur.join(','), matiere: st.matiere.join(','), occasion: st.occasion.join(','), max: st.max || '', dispo: st.dispo ? 1 : '', tri: st.tri !== (pathCol || st.collection ? 'nom' : 'pertinence') ? st.tri : '', favoris: st.favoris ? 1 : '' };
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  history.replaceState(null, '', location.pathname + (q ? '?' + q : ''));
}

function render() {
  const { items: base, info } = baseList();
  const filtered = sorted(applyFacets(base));
  renderFacets(base);
  $('#compte').textContent = `${filtered.length} pièce${filtered.length > 1 ? 's' : ''}`;
  const r = $('#resume-recherche');
  r.innerHTML = info ? `<div class="puces" style="margin:0 0 1.2rem">${info.filtres.map((x) => `<span class="puce filtre">${esc(x.l)}</span>`).join('')}${info.prix ? `<span class="puce filtre">${info.prix.min != null ? 'dès ' + info.prix.min + ' ' : ''}${info.prix.max != null ? '≤ ' + info.prix.max : ''} CHF</span>` : ''}</div>${info.relaxe ? `<p class="aide">Aucune pièce ne correspond exactement à « ${esc(st.q)} » : voici les idées les plus proches.</p>` : ''}` : '';
  $('#grille').innerHTML = filtered.length ? filtered.map((p) => carte(p)).join('') :
    `<div class="aucun" style="grid-column:1/-1"><span class="italique">${st.favoris ? 'Aucun favori pour le moment' : 'Aucune pièce ne correspond'}</span><p>${st.favoris ? 'Touchez le cœur d’une pièce pour la retrouver ici.' : 'Essayez de retirer un filtre.'}</p><button class="btn contour" id="f-reset2">Réinitialiser les filtres</button></div>`;
  syncUrl(); reveal();
}

function reset() { st.type = []; st.couleur = []; st.matiere = []; st.occasion = []; st.max = 0; st.dispo = false; render(); }

document.addEventListener('change', (e) => {
  const c = e.target.closest('input[data-f]');
  if (c) { const k = c.dataset.f; st[k] = c.checked ? [...st[k], c.value] : st[k].filter((x) => x !== c.value); render(); return; }
  if (e.target.id === 'f-dispo') { st.dispo = e.target.checked; render(); }
  if (e.target.id === 'tri') { st.tri = e.target.value; render(); }
});
document.addEventListener('input', (e) => { if (e.target.id === 'f-max') { const v = Number(e.target.value); st.max = v >= prixMax ? 0 : v; $('#f-max-out').textContent = st.max ? `jusqu’à ${money(st.max)}` : 'Tous les prix'; } });
document.addEventListener('pointerup', (e) => { if (e.target.id === 'f-max') render(); });
document.addEventListener('keyup', (e) => { if (e.target.id === 'f-max') render(); });
document.addEventListener('click', (e) => {
  if (e.target.closest('#f-reset,#f-reset2')) reset();
  if (e.target.closest('#btn-filtrer')) $('#facettes').classList.add('on');
  if (e.target.closest('[data-close-facettes]')) $('#facettes').classList.remove('on');
});
S.on('favs', () => { if (st.favoris) render(); });

renderHead(); renderChips(); renderAutres();
$('#tri').value = st.tri;
render();

// ---- « Pour vous » + récemment vues
(function reco() {
  const pv = pourVous(8); const rv = recemmentVues(8);
  const bloc = (titre, kick, arr) => arr.length ? `<div class="rev"><div class="rangee-titre"><div><span class="kicker">${kick}</span><h2 class="titre-l" style="margin-top:.5rem">${titre}</h2></div></div><div class="rangee">${arr.map((p) => carte(p)).join('')}</div></div>` : '';
  $('#reco').innerHTML = bloc('<em>Pour vous</em>', S.hasProfile() ? 'Selon vos goûts' : 'Notre sélection', pv) + (rv.length ? `<div style="margin-top:3rem">${bloc('Récemment <em>vues</em>', 'Vous y étiez', rv)}</div>` : '');
  reveal();
})();
