// Planche de vérification des photos : génère docs/verification-photos.html à partir de data/catalogue.json
// (source du serveur ; le catalogue n'est jamais modifié). Usage : npm run photos:planche
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cat = JSON.parse(readFileSync(path.join(ROOT, 'data/catalogue.json'), 'utf8'));
const cols = JSON.parse(readFileSync(path.join(ROOT, 'public/assets/data/catalogue.json'), 'utf8')).collections;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const chf = (n) => (n > 0 ? `CHF ${Number(n).toFixed(2)}` : 'prix manquant');
const produits = cat.produits;
const actifs = produits.filter((p) => p.actif !== false); const masques = produits.filter((p) => p.actif === false);
const manquantes = [];
const img = (src) => { const ok = existsSync(path.join(ROOT, 'public', src)); if (!ok) manquantes.push(src); return ok; };

function carte(p) {
  const imgs = (p.images || []).filter((i) => i?.src);
  const principale = imgs[0]; const autres = imgs.slice(1);
  const vue = principale && img(principale.src)
    ? `<a class="photo" href="../public/${esc(principale.src)}" target="_blank" rel="noopener" title="Ouvrir en grand"><img src="../public/${esc(principale.src)}" alt="${esc(p.nom)} — ${esc(principale.label || 'photo')}" loading="lazy"></a>`
    : `<div class="photo vide">${principale ? 'Fichier photo introuvable' : 'Aucune photo'}</div>`;
  const mini = autres.map((i) => (img(i.src) ? `<a href="../public/${esc(i.src)}" target="_blank" rel="noopener" title="${esc(i.label || '')}"><img src="../public/${esc(i.src)}" alt="${esc(p.nom)} — ${esc(i.label || 'vue')}" loading="lazy"></a>` : '')).join('');
  const n = `r-${esc(p.ref)}`;
  return `<article class="carte" data-ref="${esc(p.ref)}" data-nom="${esc(p.nom)}">
    ${vue}${mini ? `<div class="minis">${mini}</div>` : ''}
    <div class="infos"><h3>${esc(p.nom)} <small>${esc(p.ref)}</small></h3>
      <p class="meta"><span>${chf(p.prix)}</span><span>stock ${Number(p.stock) || 0}</span><span>${imgs.length} photo${imgs.length > 1 ? 's' : ''}</span></p>
      <fieldset><legend class="sr">Photo de ${esc(p.nom)}</legend>
        <label class="choix ok"><input type="radio" name="${n}" value="ok"> Photo conforme</label>
        <label class="choix ko"><input type="radio" name="${n}" value="refaire"> À refaire</label></fieldset>
      <label class="rem"><span class="sr">Remarque pour ${esc(p.nom)}</span><textarea name="${n}-note" rows="2" placeholder="Remarque (prix, stock, nom, photo…)"></textarea></label></div></article>`;
}

const groupes = cols.map((c) => ({ c, items: actifs.filter((p) => p.collection === c.id) })).filter((g) => g.items.length);
const sansCollection = actifs.filter((p) => !cols.some((c) => c.id === p.collection));
const date = new Date().toLocaleDateString('fr-CH', { day: 'numeric', month: 'long', year: 'numeric' });

const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>MAGALAÏ — Vérification des photos (${actifs.length} pièces)</title>
<style>
@font-face { font-family: 'Cormorant Garamond'; src: url(../public/assets/fonts/cormorant-garamond-latin-wght-normal.woff2) format('woff2'); font-weight: 300 700; font-display: swap; }
@font-face { font-family: 'Josefin Slab'; src: url(../public/assets/fonts/josefin-slab-latin-wght-normal.woff2) format('woff2'); font-weight: 100 700; font-display: swap; }
:root { --bordeaux: #6E1423; --bordeaux-deep: #3D0A13; --or: #F1D682; --or-deep: #B8923A; --or-pale: #FBF4DC; --creme: #F6EFE2; --ligne: #E8DFD0; --gris: #6F6466; --vert: #26503A; --rouge: #A3121F;
  --f-titre: 'Cormorant Garamond', Georgia, serif; --f-texte: 'Josefin Slab', 'Avenir Next', system-ui, sans-serif; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--creme); color: #2A1E20; font: 16px/1.5 var(--f-texte); }
header { background: var(--bordeaux); color: #fff; padding: 1.6rem 1.2rem 1.2rem; }
header h1 { font: 400 2rem/1.1 var(--f-titre); margin: 0 0 .4rem; color: var(--or); }
header p { margin: .3rem 0; max-width: 62rem; }
.barre { position: sticky; top: 0; z-index: 5; background: var(--or-pale); border-bottom: 1px solid var(--or-deep); padding: .7rem 1.2rem; display: flex; flex-wrap: wrap; gap: .6rem 1.2rem; align-items: center; }
.barre b { color: var(--bordeaux); } .barre .actions { margin-left: auto; display: flex; gap: .5rem; flex-wrap: wrap; }
button { font: 700 .78rem/1 var(--f-texte); letter-spacing: .1em; text-transform: uppercase; padding: .75rem 1rem; min-height: 44px; border: 1px solid var(--bordeaux); background: var(--bordeaux); color: #fff; cursor: pointer; }
button.contour { background: transparent; color: var(--bordeaux); }
main { padding: 1rem 1.2rem 3rem; max-width: 1400px; margin: 0 auto; }
h2 { font: 400 1.7rem/1.2 var(--f-titre); color: var(--bordeaux); margin: 1.8rem 0 .2rem; } h2 + p { margin: 0 0 .8rem; color: var(--gris); }
.grille { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: .9rem; }
.carte { background: #fff; border: 1px solid var(--ligne); display: grid; align-content: start; }
.carte.ok { border-color: var(--vert); box-shadow: inset 0 0 0 1px var(--vert); } .carte.refaire { border-color: var(--rouge); box-shadow: inset 0 0 0 1px var(--rouge); }
.photo { display: block; aspect-ratio: 1; background: #fff; border-bottom: 1px solid var(--ligne); }
.photo img { width: 100%; height: 100%; object-fit: contain; display: block; }
.photo.vide { display: grid; place-items: center; color: var(--rouge); font-weight: 700; background: #FBEDED; }
.minis { display: flex; gap: .3rem; padding: .4rem; border-bottom: 1px solid var(--ligne); overflow-x: auto; }
.minis img { width: 56px; height: 56px; object-fit: contain; border: 1px solid var(--ligne); display: block; background: #fff; }
.infos { padding: .6rem .7rem .8rem; display: grid; gap: .45rem; }
h3 { font: 400 1.35rem/1.1 var(--f-titre); margin: 0; color: var(--bordeaux-deep); } h3 small { font: .78rem var(--f-texte); color: var(--gris); letter-spacing: .06em; }
.meta { margin: 0; display: flex; flex-wrap: wrap; gap: .2rem .8rem; font-size: .88rem; color: var(--gris); }
fieldset { border: 0; padding: 0; margin: 0; display: grid; grid-template-columns: 1fr 1fr; gap: .4rem; }
.choix { display: flex; align-items: center; gap: .4rem; border: 1px solid var(--ligne); padding: .55rem .5rem; min-height: 44px; cursor: pointer; font-size: .9rem; }
.choix input { width: 1.15rem; height: 1.15rem; margin: 0; accent-color: var(--bordeaux); }
.choix.ok:has(input:checked) { background: #E8F2EC; border-color: var(--vert); color: var(--vert); font-weight: 700; }
.choix.ko:has(input:checked) { background: #FBEDED; border-color: var(--rouge); color: var(--rouge); font-weight: 700; }
textarea { width: 100%; font: inherit; font-size: .9rem; padding: .45rem .55rem; border: 1px solid #CDBFAE; resize: vertical; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
#sortie { width: 100%; min-height: 10rem; margin-top: .8rem; font-family: ui-monospace, Menlo, monospace; font-size: .85rem; }
.note { background: #fff; border-left: 4px solid var(--or-deep); padding: .8rem 1rem; margin: 1rem 0; }
@media print { .barre .actions, #zone-sortie { display: none; } body { background: #fff; } header { background: none; color: #000; } header h1 { color: var(--bordeaux); }
  .grille { grid-template-columns: repeat(3, 1fr); } .carte { break-inside: avoid; } .minis { display: none; } textarea { border: 1px solid #999; } }
</style></head>
<body>
<header><h1>Vérification des photos</h1>
  <p><b>${actifs.length} pièces en vente</b> · planche générée le ${date} à partir du catalogue du site (data/catalogue.json).</p>
  <p>Pour chaque pièce : <b>« Photo conforme »</b> si la photo montre exactement la pièce vendue (bonne couleur, bonne forme, bonne finition). Sinon <b>« À refaire »</b>. Profitez-en pour vérifier le prix et le stock ; notez toute correction dans la remarque.</p>
</header>
<div class="barre" role="status" aria-live="polite"><span><b id="n-fait">0</b> / ${actifs.length} vérifiées</span><span><b id="n-ok">0</b> conformes</span><span><b id="n-ko">0</b> à refaire</span>
  <div class="actions"><button type="button" id="b-copier">Copier ma réponse</button><button type="button" class="contour" id="b-txt">Télécharger (.txt)</button><button type="button" class="contour" onclick="print()">Imprimer</button></div></div>
<main>
  <div class="note"><b>Pourquoi ?</b> Aujourd’hui, toutes les photos sont marquées « provisoires » : pendant la vraie vente privée, elles sont <b>masquées</b> pour ne jamais montrer une image qui ne correspond pas à la pièce. Seules les pièces que vous cochez « conforme » afficheront leur photo le 11 décembre. Vos choix restent enregistrés dans ce navigateur : vous pouvez fermer la page et reprendre plus tard.</div>
  ${groupes.map(({ c, items }) => `<section><h2>${esc(c.nom)}</h2><p>${items.length} pièce${items.length > 1 ? 's' : ''}</p><div class="grille">${items.map(carte).join('')}</div></section>`).join('\n  ')}
  ${sansCollection.length ? `<section><h2>Sans collection</h2><p>${sansCollection.length} pièce(s)</p><div class="grille">${sansCollection.map(carte).join('')}</div></section>` : ''}
  ${masques.length ? `<section><h2>Masquées sur le site (${masques.length})</h2><p>Pas en vente aujourd’hui (collection à choisir dans /admin). À vérifier seulement si vous comptez les vendre.</p><div class="grille">${masques.map(carte).join('')}</div></section>` : ''}
  <section id="zone-sortie"><h2>Ma réponse</h2><p>« Copier ma réponse » met ce texte dans le presse-papiers : collez-le dans la conversation.</p><textarea id="sortie" readonly aria-label="Réponse à transmettre"></textarea></section>
</main>
<script>
const CLE = 'mg.verif-photos.v1';
const etat = (() => { try { return JSON.parse(localStorage.getItem(CLE) || '{}'); } catch { return {}; } })();
const cartes = [...document.querySelectorAll('.carte')]; const total = ${actifs.length};
const enVente = new Set(${JSON.stringify(actifs.map((p) => p.ref))});
function sauver() { try { localStorage.setItem(CLE, JSON.stringify(etat)); } catch {} }
function texte() {
  const l = (v) => cartes.filter((c) => etat[c.dataset.ref]?.v === v).map((c) => c.dataset.ref + ' ' + c.dataset.nom);
  const notes = cartes.filter((c) => (etat[c.dataset.ref]?.note || '').trim()).map((c) => '- ' + c.dataset.ref + ' ' + c.dataset.nom + ' : ' + etat[c.dataset.ref].note.trim());
  const reste = cartes.filter((c) => enVente.has(c.dataset.ref) && !etat[c.dataset.ref]?.v).map((c) => c.dataset.ref + ' ' + c.dataset.nom);
  return ['Vérification des photos MAGALAÏ — ' + new Date().toLocaleString('fr-CH'), '',
    'PHOTOS CONFORMES (' + l('ok').length + ') : ' + (l('ok').join(', ') || '—'), '',
    'À REFAIRE (' + l('refaire').length + ') : ' + (l('refaire').join(', ') || '—'), '',
    'REMARQUES :', ...(notes.length ? notes : ['—']), '',
    'PAS ENCORE VÉRIFIÉES (' + reste.length + ') : ' + (reste.join(', ') || '—')].join('\\n');
}
function maj() {
  let ok = 0, ko = 0;
  for (const c of cartes) { const v = etat[c.dataset.ref]?.v; c.classList.toggle('ok', v === 'ok'); c.classList.toggle('refaire', v === 'refaire'); if (enVente.has(c.dataset.ref)) { if (v === 'ok') ok++; if (v === 'refaire') ko++; } }
  document.getElementById('n-ok').textContent = ok; document.getElementById('n-ko').textContent = ko; document.getElementById('n-fait').textContent = ok + ko;
  document.getElementById('sortie').value = texte();
}
for (const c of cartes) {
  const r = c.dataset.ref; const e = etat[r] || {};
  for (const i of c.querySelectorAll('input[type=radio]')) { i.checked = e.v === i.value; i.addEventListener('change', () => { etat[r] = { ...(etat[r] || {}), v: i.value }; sauver(); maj(); }); }
  const t = c.querySelector('textarea'); t.value = e.note || ''; t.addEventListener('input', () => { etat[r] = { ...(etat[r] || {}), note: t.value }; sauver(); maj(); });
}
document.getElementById('b-copier').addEventListener('click', async (ev) => {
  const b = ev.currentTarget; const s = document.getElementById('sortie');
  try { await navigator.clipboard.writeText(s.value); b.textContent = 'Copié ✓'; } catch { s.focus(); s.select(); document.execCommand('copy'); b.textContent = 'Copié ✓'; }
  setTimeout(() => { b.textContent = 'Copier ma réponse'; }, 2500);
});
document.getElementById('b-txt').addEventListener('click', () => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texte()], { type: 'text/plain;charset=utf-8' }));
  a.download = 'magalai-verification-photos.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
maj();
</script>
</body></html>
`;
writeFileSync(path.join(ROOT, 'docs/verification-photos.html'), html);
console.log(`ok : ${actifs.length} en vente, ${masques.length} masquées, ${manquantes.length} fichier(s) photo introuvable(s)${manquantes.length ? ' : ' + manquantes.join(', ') : ''}`);
