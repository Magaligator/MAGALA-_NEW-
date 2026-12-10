// /event/boutique — le catalogue de la vente privée (après la porte d'entrée) : recherche par prénom, disponibilité en direct, coups de cœur enregistrés par le serveur
import { asset } from '../api.js';
import { catalog, sel, onChange, loadGuest, renderHeader, watchOnline, toast, nomHtml, esc, $, norm, lev, etapesHtml, sansSaut } from './common.js';
import { T, chf, quand } from './textes.js';

let DATA = { products: [], collections: [], event: null };
let query = ''; let colId = '';
const grille = $('#grille');

const phase = () => DATA.event?.phase || 'none';
const canSelect = () => ['open', 'before'].includes(phase());
const colNom = (id) => DATA.collections.find((c) => c.id === id)?.nom || '';

// ------------------------------------------------------------------ chargement
let lastSig = '';
async function load() {
  try {
    DATA = await catalog.refresh(); const sig = catalog.signature();
    if (sig !== lastSig) { lastSig = sig; renderAll(); }          // rien n'a changé : on ne touche pas à la page (pas de scintillement, aucun appui perdu)
  } catch { /* hors ligne : on conserve le dernier catalogue connu, le bandeau l'indique */ }
}

// ------------------------------------------------------------------ recherche (insensible à la casse et aux accents)
function search() {
  const q = norm(query); let list = DATA.products.filter((p) => !colId || p.collection === colId);
  if (!q) return { list, near: [] };
  const scored = [];
  for (const p of list) {
    const n = norm(p.nom); const sku = norm(p.sku);
    const s = n === q ? 0 : n.startsWith(q) ? 1 : n.split(' ').some((w) => w.startsWith(q)) ? 1 : n.includes(q) ? 2 : sku.includes(q) ? 3
      : norm(`${colNom(p.collection)} ${p.pierre || ''} ${p.matiere || ''}`).includes(q) ? 4 : 99;
    if (s < 99) scored.push([s, p]);
  }
  scored.sort((a, b) => a[0] - b[0] || a[1].nom.localeCompare(b[1].nom, 'fr'));
  if (scored.length) return { list: scored.map((x) => x[1]), near: [] };
  const near = q.length >= 3 ? list.map((p) => [lev(norm(p.nom), q), p]).filter(([d]) => d <= (q.length > 5 ? 2 : 1)).sort((a, b) => a[0] - b[0]).map((x) => x[1]).slice(0, 3) : [];
  return { list: [], near };
}

// ------------------------------------------------------------------ rendu
function renderIntro() {
  const e = DATA.event || {}; let msg = '';
  if (phase() === 'before') msg = T.pasCommence(quand(e.startsAt)); else if (phase() === 'closed') msg = T.terminee; else if (['draft', 'none'].includes(phase())) msg = T.pasOuverte;
  $('#intro').innerHTML = `<h1 class="ev-titre titre">${T.introTitre}</h1>${msg ? `<p class="ev-etat" role="status">${esc(msg)}</p>` : ''}
    ${etapesHtml({ prep: e.prepMinutes || 10, retrait: e.pickupMinutes || 30 })}`;
}
function renderPuces() {
  const cols = DATA.collections.filter((c) => DATA.products.some((p) => p.collection === c.id));
  $('#puces').innerHTML = cols.length > 1 ? `<button type="button" class="puce${colId ? '' : ' actif'}" data-col="" aria-pressed="${!colId}">${T.toutes}</button>${cols.map((c) => `<button type="button" class="puce${colId === c.id ? ' actif' : ''}" data-col="${esc(c.id)}" aria-pressed="${colId === c.id}">${esc(c.nom)}</button>`).join('')}` : '';
}
// couleur choisie sur chaque carte (10/12/2026) : la photo change et c'est cette couleur qui part dans la sélection
const choix = new Map();
const teinteDe = (p) => (p.teintes || [])[choix.get(p.sku) || 0] || null;
function cardHtml(p) {
  const T2 = p.teintes || []; const t = teinteDe(p); const couleur = t?.nom || '';
  const q = sel.qty(p.sku, couleur); const tot = sel.qty(p.sku); const dispo = p.available; const off = dispo <= 0; const full = tot >= dispo && dispo > 0;
  const src = t?.image || p.image;
  const ph = src ? `<img src="${asset(src)}" alt="Boucles d’oreilles ${esc(p.nom)}${couleur ? ' — ' + esc(couleur) : ''}" loading="lazy" decoding="async" width="520" height="520">` : `<span class="sans-photo">${T.photoAVenir.replace(' ', '<br>')}</span>`;
  const dots = T2.length > 1 ? `<div class="teintes ev-teintes" role="group" aria-label="Couleurs disponibles">${T2.map((x, k) => `<button type="button" class="teinte${x === t ? ' on' : ''}" data-teinte="${esc(p.sku)}" data-k="${k}" style="--t:${x.fond}" aria-label="${T.couleur} : ${esc(x.nom)}" aria-pressed="${x === t}" title="${esc(x.nom)}"></button>`).join('')}</div><span class="ev-meta ev-couleur">${T.couleur} : <b>${esc(couleur)}</b>${tot > q ? ` · ${tot - q} autre(s) couleur(s) déjà choisie(s)` : ''}</span>` : '';
  const dispoTxt = off ? T.indisponible : dispo === 1 ? T.derniere : T.disponibles(dispo);
  let action;
  if (!canSelect()) action = '';
  else if (off) action = `<span class="ev-dispo non">${T.indisponible}</span>`;
  else if (q === 0) action = `<button type="button" class="ev-btn" data-add="${esc(p.sku)}">${T.ajouter}</button>`;
  else action = `<div class="ev-pas" role="group" aria-label="${T.quantite} — ${esc(p.nom)}"><button type="button" data-moins="${esc(p.sku)}" aria-label="${T.moins}">−</button><output aria-live="polite">${q}</output><button type="button" data-plus="${esc(p.sku)}" aria-label="${T.plus}" ${full ? 'disabled' : ''}>+</button></div>
      ${full ? `<span class="ev-aide" style="margin:0">${T.toutesDansSelection}</span>` : ''}<button type="button" class="ev-retirer" data-del="${esc(p.sku)}">${T.retirer}</button>`;
  return `<article class="ev-carte${off ? ' epuise' : ''}" data-sku="${esc(p.sku)}">
    <div class="ev-visuel">${ph}${off ? '' : dispo === 1 ? `<span class="ev-pastille">${T.derniere}</span>` : ''}</div>
    <div class="ev-carte-bas"><h2 style="font-size:1rem">${nomHtml(p, '1.45rem')}</h2>${p.finition ? `<span class="ev-meta">Finition ${esc(p.finition)}</span>` : ''}<span class="ev-meta">${esc(colNom(p.collection))}${p.pierre ? ' · ' + esc(p.pierre) : ''}</span><span class="ev-prix">${chf(p.priceCents)}</span>${dots}
      <span class="ev-dispo${dispo === 1 ? ' derniere' : off ? ' non' : ''}">${dispoTxt}</span><span class="ev-sku">${esc(p.sku)}</span></div>
    ${action ? `<div class="ev-action">${action}</div>` : ''}</article>`;
}
function renderList() {
  const { list, near } = search();
  $('#compte').textContent = query || colId ? T.creations(list.length) : T.creations(DATA.products.length);
  $('#suggest').innerHTML = !list.length && near.length ? `<p class="ev-suggest">${T.vouliezVous} ${near.map((p) => `<button type="button" data-suggest="${esc(p.nom)}">${esc(p.nom)}</button>`).join(', ')} ?</p>` : '';
  grille.innerHTML = list.length ? list.map(cardHtml).join('') : `<div class="ev-vide" style="grid-column:1/-1"><span class="italique">${DATA.products.length ? T.aucunResultat : ''}</span></div>`;
  $('#q-effacer').hidden = !query;
}
function renderBar() {
  const bar = $('#barre'); const items = sel.read().items; const lines = items.map((i) => ({ ...i, p: DATA.products.find((p) => p.sku === i.sku) })).filter((l) => l.p);
  const n = lines.reduce((s, l) => s + l.qty, 0);
  if (!n || !canSelect()) { bar.hidden = true; return; }
  const total = lines.reduce((s, l) => s + l.p.priceCents * l.qty, 0);
  bar.hidden = false;
  bar.innerHTML = `<div class="ev-barre-in"><div class="tot"><b>${chf(total)}</b><span>${T.creations(n)}</span></div><a class="ev-btn" href="/event/selection">${T.voirSelection}</a><small class="ev-barre-note">${T.notePermanente}</small></div>`;
}
function renderAll() { sansSaut(() => { renderHeader({ event: DATA.event }); renderIntro(); renderPuces(); renderList(); renderBar(); }); }

// ------------------------------------------------------------------ actions
function updateCard(sku) {
  const p = DATA.products.find((x) => x.sku === sku); const el = grille.querySelector(`[data-sku="${CSS.escape(sku)}"]`);
  if (p && el) { const had = document.activeElement?.dataset; const key = had?.plus ? 'plus' : had?.moins ? 'moins' : had?.add ? 'add' : null; el.outerHTML = cardHtml(p); if (key) { const n = grille.querySelector(`[data-sku="${CSS.escape(sku)}"]`); (n?.querySelector(`[data-${key === 'moins' ? 'moins' : key}]`) || n?.querySelector('[data-plus]'))?.focus({ preventScroll: true }); } }
  renderBar();
}
grille.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.teinte) { const p = DATA.products.find((x) => x.sku === b.dataset.teinte); if (p) { choix.set(p.sku, Number(b.dataset.k) || 0); updateCard(p.sku); grille.querySelector(`[data-sku="${CSS.escape(p.sku)}"] [data-k="${b.dataset.k}"]`)?.focus({ preventScroll: true }); } return; }
  const sku = b.dataset.add || b.dataset.plus || b.dataset.moins || b.dataset.del; if (!sku) return;
  const p = DATA.products.find((x) => x.sku === sku); if (!p) return;
  const couleur = teinteDe(p)?.nom || ''; const q = sel.qty(sku, couleur); const tot = sel.qty(sku);
  const onError = (err) => toast(err?.code === 'unavailable' ? T.toutesDansSelection : T.erreurReseau);   // le serveur a refusé : l'écran se réaligne sur la sélection enregistrée
  if (b.dataset.add) { if (tot >= p.available) { toast(T.toutesDansSelection); return; } sel.set(sku, 1, { onError, couleur }); toast(T.ajoutee, { lien: { href: '/event/selection', texte: T.voirSelection } }); }
  else if (b.dataset.plus) { if (tot >= p.available) { toast(T.toutesDansSelection); return; } sel.set(sku, q + 1, { onError, couleur }); }
  else if (b.dataset.moins) sel.set(sku, q - 1, { onError, couleur });
  else if (b.dataset.del) sel.set(sku, 0, { onError, couleur });
  updateCard(sku);
});
$('#suggest').addEventListener('click', (e) => { const b = e.target.closest('[data-suggest]'); if (b) { $('#q').value = query = b.dataset.suggest; renderList(); } });
$('#puces').addEventListener('click', (e) => { const b = e.target.closest('[data-col]'); if (!b) return; colId = b.dataset.col; renderPuces(); renderList(); });
$('#q').addEventListener('input', (e) => { query = e.target.value; renderList(); });
$('#q-effacer').addEventListener('click', () => { $('#q').value = query = ''; renderList(); $('#q').focus(); });
$('#q-label').textContent = T.rechercheLabel; $('#q').placeholder = T.recherchePlaceholder;

onChange(() => { renderBar(); const keep = grille.querySelectorAll('.ev-carte'); if (keep.length) for (const el of keep) { const p = DATA.products.find((x) => x.sku === el.dataset.sku); if (p && el.querySelector('output')?.textContent !== String(sel.qty(p.sku, teinteDe(p)?.nom || '')) && !el.contains(document.activeElement)) el.outerHTML = cardHtml(p); } });

// disponibilité actualisée : au retour sur la page et toutes les 15 s tant qu'elle est visible
setInterval(() => { if (!document.hidden) load(); }, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
watchOnline((on) => { if (on) load(); });
renderHeader({}); loadGuest().then((g) => { if (g) load(); }).catch(() => load());   // la sélection (serveur) d'abord, puis le catalogue
