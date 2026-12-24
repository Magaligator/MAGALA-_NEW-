// Administration : pièces (prénom, prix, stock, photos), commandes, alertes et e-mails
import { LOGO } from '/assets/js/brand.js';
import { teintes } from '/assets/js/teintes.js';
import '/assets/js/oeil.js';   // œil « afficher le mot de passe » (09/12/2026)

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const chf = (n) => `CHF ${Number(n).toFixed(2)}`;
const dt = (s) => (s ? new Date(s).toLocaleString('fr-CH', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const app = $('#app');
let D = null; let tab = 'produits';
const COLS = () => (D?.collections || []).map((c) => [c.id, c.nom]);
const OCC = [['cadeau', 'Cadeau'], ['soiree', 'Soirée'], ['evenement', 'Événement'], ['quotidien', 'Au quotidien'], ['bureau', 'Au bureau']];
const TYPES = [['creoles', 'Créoles & huggies'], ['puces', 'Puces'], ['pendantes', 'Pendantes'], ['grimpantes', 'Grimpantes'], ['statement', 'Statement']];
const STATUTS = { en_attente_paiement: 'En attente de paiement', payee: 'Payée', preparation: 'En préparation', expediee: 'Expédiée', livree: 'Livrée', annulee: 'Annulée' };

async function api(path, body) {
  const r = await fetch('/api/admin/' + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (r.status === 401) { D = null; render(); throw new Error('Connexion requise'); }
  if (!r.ok) throw new Error(j.erreur || 'Erreur'); return j;
}
const nomSvg = (n, size = '1.5rem') => (n?.d && !n.missing?.length ? `<span class="nom" style="font-size:${size}"><svg width="${n.w / 1000}em" height="${n.h / 1000}em" viewBox="0 0 ${n.w} ${n.h}" style="vertical-align:${-(n.h - n.baseline) / 1000}em"><path d="${n.d}"/></svg></span>` : '');

async function load() { D = await api('tableau'); render(); }
async function boot() { try { await load(); } catch { render(); } }

function render() {
  if (!D) {
    app.innerHTML = `<form class="login" id="f-login"><div style="width:160px;color:var(--bordeaux);margin-bottom:1rem"><svg viewBox="0 0 ${LOGO.w} ${LOGO.h}" style="fill:currentColor;width:100%"><path d="${LOGO.d}"/></svg></div><h1 style="font-size:1.8rem;margin-bottom:.4rem">Administration</h1><p style="margin:0 0 1rem;color:var(--gris);font-size:.92rem">Boutique en ligne et soirée : une seule connexion.</p><div class="champ"><label for="uid">Identifiant</label><input id="uid" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="magali" autofocus></div><div class="champ"><label for="pw">Mot de passe</label><input id="pw" type="password" autocomplete="current-password"></div><p class="err" id="lerr" style="color:#a5221f"></p><button class="btn plein" type="submit">Entrer</button></form>`;
    $('#f-login').onsubmit = async (e) => { e.preventDefault(); try { await api('connexion', { identifiant: $('#uid').value.trim(), motDePasse: $('#pw').value }); await load(); } catch (er) { $('#lerr').textContent = er.message; } };
    return;
  }
  const tabs = [['produits', 'Pièces'], ['galerie', `Galerie (${(D.galerie || []).length})`], ['commandes', `Commandes (${D.commandes.length})`], ['mails', `Messages & e-mails${(D.messages || []).length ? ` (${D.messages.length})` : ''}`], ['retours', 'Retours'], ['journal', 'Journal'], ['aide', 'Aide']];
  app.innerHTML = `<div class="adm-top"><a class="logo" href="/"><svg viewBox="0 0 ${LOGO.w} ${LOGO.h}"><path d="${LOGO.d}"/></svg></a><div class="adm-espaces" role="navigation" aria-label="Espace d’administration"><a href="/admin" aria-current="page">Boutique en ligne</a><a href="/event/admin">Soirée · vente privée</a><a href="/event/live">Live</a></div><nav>${tabs.map(([k, l]) => `<button data-tab="${k}" aria-current="${tab === k}">${l}</button>`).join('')}</nav><button id="b-out" style="font-size:.72rem;letter-spacing:.16em;text-transform:uppercase;color:#fff">Quitter</button></div><div class="adm" id="adm-body"></div>`;
  $$('[data-tab]').forEach((b) => (b.onclick = () => { tab = b.dataset.tab; render(); }));
  $('#b-out').onclick = async () => { await api('deconnexion', {}); D = null; render(); };
  ({ produits: viewProduits, galerie: viewGalerie, commandes: viewCommandes, mails: viewMails, retours: viewRetours, journal: viewJournal, aide: viewAide })[tab]();
}

// ------------------------------------------------------------------ pièces
/** Tri de la liste (15/12/2026) : ordre du site, prénom A→Z / Z→A, référence, collection — choix gardé dans le navigateur */
const TRIS = { site: 'Ordre du site', az: 'Prénom A → Z', za: 'Prénom Z → A', ref: 'Référence (MG-…)', collection: 'Collection puis prénom' };
let triPieces = (() => { try { const v = localStorage.getItem('mg-admin-tri'); return TRIS[v] ? v : 'site'; } catch { return 'site'; } })();
const parNom = (a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' });
function piecesTriees() {
  const l = [...D.produits];
  if (triPieces === 'az') l.sort(parNom);
  else if (triPieces === 'za') l.sort((a, b) => parNom(b, a));
  else if (triPieces === 'ref') l.sort((a, b) => String(a.ref).localeCompare(String(b.ref), 'fr', { numeric: true }));
  else if (triPieces === 'collection') { const nomCol = (p) => D.collections.find((c) => c.id === p.collection)?.nom || p.collection || ''; l.sort((a, b) => nomCol(a).localeCompare(nomCol(b), 'fr') || parNom(a, b)); }
  return l;
}
function viewProduits() {
  const b = $('#adm-body'); const bas = D.produits.filter((p) => p.stock === 0).length;
  const masq = D.produits.filter((p) => !p.actif).map((p) => p.nom);
  b.innerHTML = `${masq.length ? `<div class="note"><b>${masq.length} pièce(s) masquée(s) sur le site :</b> ${esc(masq.join(', '))}. Choisissez leur collection (Modifier) puis cochez « Visible sur le site ».</div>` : ''}<div class="barre"><div><h1 style="font-size:2.2rem">Pièces <em>(${D.produits.length})</em></h1><span class="aide">${bas} épuisée(s) · le stock se modifie ici ; à 0, un e-mail part vers ${esc(D.config.ownerEmail)}.</span></div><div style="display:flex;gap:.8rem;align-items:center;flex-wrap:wrap"><label class="aide" for="tri-pieces" style="display:flex;gap:.5rem;align-items:center">Trier <select id="tri-pieces">${Object.entries(TRIS).map(([k, l]) => `<option value="${k}" ${triPieces === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label><button class="btn" id="b-new">Nouvelle pièce</button></div></div>
  <table><thead><tr><th></th><th>Prénom</th><th>Collection</th><th>Prix</th><th>Stock</th><th>Infos</th><th></th></tr></thead><tbody>${piecesTriees().map((p) => `<tr class="${p.actif ? '' : 'off'}" data-slug="${p.slug}"><td><img class="th" src="/${esc(p.images[0]?.src || '')}" alt=""></td><td>${nomSvg(p.nomSvg) || ''}<br><b>${esc(p.nom)}</b> <small style="color:var(--gris)">${esc(p.ref)}</small>${p.nomSource && p.nomSource !== p.nom ? `<br><small style="color:var(--gris)">dans ta liste : « ${esc(p.nomSource)} »</small>` : ''}${p.nomSvg?.missing?.length ? `<br><span class="pill wait" title="Lettres Brown Sugar manquantes">repli : ${esc(p.nomSvg.missing.join(' '))}</span>` : ''}</td><td>${esc(D.collections.find((c) => c.id === p.collection)?.nom || p.collection)}</td><td><span class="prix-edit">CHF <input type="number" min="0.05" step="0.05" value="${Number(p.prix).toFixed(2)}" data-prix aria-label="Prix de ${esc(p.nom)}"></span>${p.prixModifieLe ? `<br><span class="prix-ok" title="Prix modifié le ${dt(p.prixModifieLe)}">✓ modifié le ${dt(p.prixModifieLe)}</span>` : ''}</td>
   <td><span class="stock-edit"><button data-d="-1" aria-label="Moins">−</button><input type="number" min="0" value="${p.stock}" aria-label="Stock de ${esc(p.nom)}"><button data-d="1" aria-label="Plus">+</button></span> ${p.stock === 0 ? '<span class="pill ko">épuisée</span>' : p.stock <= 2 ? '<span class="pill wait">bas</span>' : ''}</td>
   <td>${p.nouveau ? '<span class="pill ok">nouveau</span> ' : ''}${p.vedette ? '<span class="pill">vedette</span> ' : ''}${p.provisoire ? '<span class="pill wait" title="Photos, prix et textes provisoires">provisoire</span> ' : ''}${p.actif ? '' : '<span class="pill ko">masquée</span>'}</td><td><button class="lien" data-edit>Modifier</button></td></tr>`).join('')}</tbody></table>`;
  $('#b-new').onclick = () => openForm(null);
  $('#tri-pieces').onchange = (e) => { triPieces = e.target.value; try { localStorage.setItem('mg-admin-tri', triPieces); } catch { /* navigation privée */ } viewProduits(); };
  $$('tr[data-slug]').forEach((tr) => {
    const slug = tr.dataset.slug; const inp = $('.stock-edit input', tr);
    const px = $('[data-prix]', tr); px.onchange = async () => { try { await api('prix', { slug, prix: px.value }); await load(); } catch (e) { alert(e.message); await load(); } };   // 16/12/2026 : même prix pour la vente privée
    const save = async (v) => { try { await api('stock', { slug, stock: Math.max(0, Math.floor(v)) }); await load(); } catch (e) { alert(e.message); } };
    $$('[data-d]', tr).forEach((bt) => (bt.onclick = () => save(Number(inp.value) + Number(bt.dataset.d))));
    inp.onchange = () => save(Number(inp.value)); $('[data-edit]', tr).onclick = () => openForm(D.produits.find((p) => p.slug === slug));
  });
}

async function processImage(file, { removeWhite = false, maxSide = 1100 } = {}) {
  const bmp = await createImageBitmap(file); const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, c.width, c.height);
  if (removeWhite) { const im = g.getImageData(0, 0, c.width, c.height); const d = im.data; for (let i = 0; i < d.length; i += 4) { const m = Math.min(d[i], d[i + 1], d[i + 2]); if (m >= 247) d[i + 3] = 0; else if (m > 228) d[i + 3] = Math.round(255 * (247 - m) / 19); } g.putImageData(im, 0, 0); }
  return new Promise((res) => c.toBlob(res, 'image/webp', 0.9));
}
const b64 = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(blob); });

function openForm(p) {
  const isNew = !p; const v = p || { collection: COLS()[0]?.[0], type: 'puces', prix: 49, stock: 5, actif: true, occasions: [], couleurs: [], images: [] };
  const dlg = document.createElement('dialog');
  dlg.innerHTML = `<form method="dialog" id="f-prod"><h2 style="font-size:1.9rem">${isNew ? 'Nouvelle pièce' : 'Modifier ' + esc(p.nom)}</h2>
  <div class="note">Le prénom est dessiné automatiquement en <b>Brown Sugar</b> (lettres disponibles : A B C D E G I L M N O P R S T U É Ï). Pour F, H, J, K, Q, V, W, X, Y, Z et les autres accents, exportez l’alphabet depuis Canva (voir l’onglet Aide).</div>
  <div class="g3"><div class="champ"><label>Prénom</label><input name="nom" required value="${esc(v.nom || '')}" ${isNew ? '' : 'readonly'}></div><div class="champ"><label>Collection</label><select name="collection">${COLS().map(([id, n]) => `<option value="${id}" ${v.collection === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div><div class="champ"><label>Type</label><select name="type">${TYPES.map(([id, n]) => `<option value="${id}" ${v.type === id ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
  <div class="g3"><div class="champ"><label>Prix (CHF)</label><input name="prix" type="number" step="0.05" min="0" required value="${v.prix}"></div><div class="champ"><label>Stock</label><input name="stock" type="number" min="0" required value="${v.stock}"></div><div class="champ"><label>Pierre</label><input name="pierre" placeholder="zircon, perle…" value="${esc(v.pierre || '')}"></div></div>
  <div class="g2"><div class="champ"><label>Matière</label><input name="matiere" placeholder="Argent 925, argent plaqué or 14 k, argent plaqué or rose 14 k, zircon…" value="${esc(v.matiere || '')}"></div><div class="champ"><label>Couleurs (séparées par des virgules)</label><input name="couleurs" placeholder="or, vert, blanc" value="${esc((v.couleurs || []).join(', '))}"></div></div>
  ${(() => { const T = teintes(v); return T.length ? `<div class="champ"><label>Couleurs épuisées</label><div class="cases">${T.map((t) => `<label><input type="checkbox" name="epu" value="${t.cle}" ${t.epuisee ? 'checked' : ''}>${esc(t.nom)} (épuisée)</label>`).join('')}</div><p class="aide" style="margin:.3rem 0 0">Cocher une couleur qui n’existe plus : elle disparaît de la boutique, du panier et de la vente privée (photos, pastilles, filtres). Les anciennes ventes restent comptées. Pensez à corriger le stock ci-dessus.</p></div>` : ''; })()}
  <div class="champ"><label>Occasions</label><div class="cases">${OCC.map(([id, n]) => `<label><input type="checkbox" name="occ" value="${id}" ${(v.occasions || []).includes(id) ? 'checked' : ''}>${n}</label>`).join('')}</div></div>
  <div class="champ"><label>Description de la boucle d’oreilles</label><textarea name="description" rows="2">${esc(v.description || '')}</textarea></div>
  <div class="champ"><label>Petite phrase liée à la personnalité</label><textarea name="personnalite" rows="2" placeholder="Nala assume : …">${esc(v.personnalite || '')}</textarea></div>
  <div class="g3"><div class="champ"><label>Dimensions</label><input name="dimensions" placeholder="H 32 mm" value="${esc(v.dimensions || '')}"></div><div class="champ"><label>Poids</label><input name="poids" value="${esc(v.poids || '')}"></div><div class="champ"><label>Fermoir</label><input name="fermoir" placeholder="Tige & papillon" value="${esc(v.fermoir || '')}"></div></div>
  <div class="cases"><label><input type="checkbox" name="nouveau" ${v.nouveau ? 'checked' : ''}>Nouveau</label><label><input type="checkbox" name="vedette" ${v.vedette ? 'checked' : ''}>Pièce vedette de sa collection</label><label><input type="checkbox" name="actif" ${v.actif !== false ? 'checked' : ''}>Visible sur le site</label><label><input type="checkbox" name="provisoire" ${v.provisoire ? 'checked' : ''}>Photos et textes provisoires</label></div>
  <div class="champ"><label>Photos (sur fond blanc ou détourées)</label><div class="vignettes-up">${[['ensemble', 'Vue d’ensemble'], ['vue-1', 'Vue 1'], ['vue-2', 'Vue 2'], ['porte-1', 'Portée 1 (mannequin)'], ['porte-2', 'Portée 2 (mannequin)']].map(([id, l]) => { const im = (v.images || []).find((i) => i.id === id); return `<div class="cell" data-id="${id}"><img src="${im ? '/' + im.src : 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='}" alt=""><b>${l}</b><input type="file" accept="image/*" hidden><button type="button" class="lien" data-pick>Choisir…</button></div>`; }).join('')}</div>
  <label class="coche" style="margin-top:.5rem"><input type="checkbox" id="rm-white" checked>Retirer le fond blanc (photos prises sur fond blanc)</label><p class="aide" style="margin:.3rem 0 0">« Portée » : photo d’un mannequin portant la pièce ; elle s’affiche après les vues du bijou et au survol dans la boutique (le fond n’est jamais retiré).</p></div>
  <p class="err" id="ferr" style="color:#a5221f"></p>
  <div style="display:flex;gap:.8rem;justify-content:space-between;flex-wrap:wrap">${isNew ? '<span></span>' : '<button type="button" class="lien" id="b-del" style="color:#a5221f">Supprimer cette pièce</button>'}<span style="display:flex;gap:.8rem"><button type="button" class="btn contour" id="b-cancel">Annuler</button><button class="btn" type="submit">Enregistrer</button></span></div></form>`;
  document.body.append(dlg); dlg.showModal();
  const files = {};
  $$('.cell', dlg).forEach((cell) => { const inp = $('input', cell); $('[data-pick]', cell).onclick = () => inp.click(); inp.onchange = async () => { if (!inp.files[0]) return; files[cell.dataset.id] = inp.files[0]; $('img', cell).src = URL.createObjectURL(inp.files[0]); }; });
  $('#b-cancel', dlg).onclick = () => { dlg.close(); dlg.remove(); };
  const del = $('#b-del', dlg); if (del) del.onclick = async () => { if (confirm(`Supprimer définitivement ${p.nom} ?`)) { await api('supprimer', { slug: p.slug }); dlg.close(); dlg.remove(); load(); } };
  $('#f-prod', dlg).onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target); const err = $('#ferr', dlg); err.textContent = '';
    const body = { slug: p?.slug, nom: f.get('nom').trim(), collection: f.get('collection'), type: f.get('type'), prix: Number(f.get('prix')), stock: Number(f.get('stock')), pierre: f.get('pierre').trim() || null, matiere: f.get('matiere').trim() || null,
      couleurs: f.get('couleurs').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean), occasions: f.getAll('occ'), couleursEpuisees: $('[name="epu"]', dlg) ? f.getAll('epu') : (p?.couleursEpuisees || []), description: f.get('description').trim(), personnalite: f.get('personnalite').trim(),
      dimensions: f.get('dimensions').trim() || null, poids: f.get('poids').trim() || null, fermoir: f.get('fermoir').trim() || null, nouveau: !!f.get('nouveau'), vedette: !!f.get('vedette'), actif: !!f.get('actif'), provisoire: !!f.get('provisoire'), images: p?.images || [] };
    try {
      const r = await api('produit', body); const slug = r.produit.slug; const rm = $('#rm-white', dlg).checked;
      for (const [id, file] of Object.entries(files)) {
        const label = { ensemble: 'Vue d’ensemble', 'vue-1': 'Vue 1', 'vue-2': 'Vue 2', 'porte-1': 'Portée', 'porte-2': 'Portée, autre vue' }[id];
        const big = await processImage(file, { removeWhite: rm && !id.startsWith('porte'), maxSide: id.startsWith('porte') ? 1600 : 1100 }); await api('image', { slug, nom: `${id}.webp`, id, label, data: await b64(big) });
        if (id === 'ensemble') { const mini = await processImage(file, { removeWhite: rm, maxSide: 520 }); await api('image', { slug, nom: 'mini.webp', data: await b64(mini) }); }
      }
      dlg.close(); dlg.remove(); await load();
    } catch (er) { err.textContent = er.message; }
  };
}

// ------------------------------------------------------------------ galerie « Occasions spéciales »
function viewGalerie() {
  const b = $('#adm-body'); const L = D.galerie || [];
  const nomBoucle = (slug) => D.produits.find((p) => p.slug === slug)?.nom || '';
  b.innerHTML = `<div class="barre"><h1 style="font-size:2.2rem">Galerie « Occasions spéciales »</h1><button class="btn" id="b-gal-add">Ajouter des photos</button></div>
  <div class="note"><b>La page publique « Occasions spéciales » se met à jour toute seule</b> (en moins de 20 secondes) dès que vous ajoutez, masquez, déplacez ou supprimez une photo ici.
  Choisissez des photos de vos boucles d’oreilles portées lors d’événements ; pensez à demander l’accord des personnes photographiées.
  ${L.some((p) => p.provisoire) ? '<br><b>Les photos marquées « provisoire »</b> sont des images de démonstration (visuels de marques tierces) : remplacez-les par vos propres photos avant toute mise en ligne.' : ''}</div>
  ${L.length ? `<table><thead><tr><th></th><th>Titre</th><th>Occasion / événement</th><th>Date</th><th>Boucle d’oreille</th><th>Visible</th><th>Ordre</th><th></th></tr></thead><tbody>${L.map((p) => `<tr class="${p.actif ? '' : 'off'}" data-id="${p.id}">
    <td><img class="th" src="/${esc(p.src)}" alt="" style="object-fit:cover"></td><td>${esc(p.titre || '—')}${p.provisoire ? ' <span class="pill wait">provisoire</span>' : ''}</td><td>${esc(p.evenement || '—')}</td><td>${esc(p.date || '—')}</td><td>${esc(nomBoucle(p.slug) || '—')}</td>
    <td><input type="checkbox" data-vis ${p.actif ? 'checked' : ''} aria-label="Visible sur le site"></td>
    <td><button data-mv="-1" aria-label="Monter">↑</button> <button data-mv="1" aria-label="Descendre">↓</button></td>
    <td><button class="lien" data-edit>Modifier</button> · <button class="lien" data-del style="color:#a5221f">Supprimer</button></td></tr>`).join('')}</tbody></table>` : '<p>Aucune photo pour l’instant : cliquez sur « Ajouter des photos ».</p>'}`;
  $('#b-gal-add').onclick = () => openPhotoForm(null);
  $$('tr[data-id]', b).forEach((tr) => {
    const id = Number(tr.dataset.id); const p = L.find((x) => x.id === id);
    $('[data-vis]', tr).onchange = async (e) => { try { await api('galerie-modifier', { ...p, actif: e.target.checked }); await load(); } catch (er) { alert(er.message); } };
    $$('[data-mv]', tr).forEach((bt) => (bt.onclick = async () => { await api('galerie-ordre', { id, delta: Number(bt.dataset.mv) }); await load(); }));
    $('[data-edit]', tr).onclick = () => openPhotoForm(p);
    $('[data-del]', tr).onclick = async () => { if (confirm('Supprimer cette photo de la galerie ? (elle disparaît immédiatement du site)')) { await api('galerie-supprimer', { id }); await load(); } };
  });
}
function openPhotoForm(p) {
  const isNew = !p; const evs = [...new Set((D.galerie || []).map((x) => x.evenement).filter(Boolean))];
  const dlg = document.createElement('dialog');
  dlg.innerHTML = `<form method="dialog" id="f-photo"><h2 style="font-size:1.9rem">${isNew ? 'Ajouter des photos' : 'Modifier la photo'}</h2>
  ${isNew ? '<div class="champ"><label>Photos (une ou plusieurs — JPEG, PNG ou WebP)</label><input type="file" id="ph-files" accept="image/*" multiple required></div>' : `<img src="/${esc(p.src)}" alt="" style="max-height:200px;max-width:100%;object-fit:contain;margin-bottom:.6rem">`}
  <div class="g2"><div class="champ"><label>Titre (affiché sous la photo)</label><input name="titre" maxlength="120" value="${esc(p?.titre || '')}" placeholder="Soirée de lancement"></div>
  <div class="champ"><label>Occasion / événement (sert de filtre)</label><input name="evenement" maxlength="80" list="ev-liste" value="${esc(p?.evenement || '')}" placeholder="Mariages"><datalist id="ev-liste">${evs.map((e) => `<option value="${esc(e)}">`).join('')}</datalist></div></div>
  <div class="g2"><div class="champ"><label>Date</label><input name="date" type="date" value="${/^\d{4}-\d{2}-\d{2}$/.test(p?.date || '') ? esc(p.date) : ''}"></div>
  <div class="champ"><label>Boucle d’oreille portée (lien « Découvrir »)</label><select name="slug"><option value="">— aucune —</option>${D.produits.filter((x) => x.actif).map((x) => `<option value="${esc(x.slug)}" ${p?.slug === x.slug ? 'selected' : ''}>${esc(x.nom)}</option>`).join('')}</select></div></div>
  <div class="champ"><label>Légende (visible quand on agrandit la photo)</label><textarea name="legende" rows="2" maxlength="400" placeholder="Camille porte Hermès au cocktail du 11 décembre.">${esc(p?.legende || '')}</textarea></div>
  <p class="err" id="phe" style="color:#a5221f"></p><div style="display:flex;gap:.8rem;justify-content:flex-end"><button type="button" class="lien" id="ph-cancel">Annuler</button><button class="btn" type="submit">${isNew ? 'Publier' : 'Enregistrer'}</button></div></form>`;
  document.body.append(dlg); dlg.showModal();
  $('#ph-cancel', dlg).onclick = () => { dlg.close(); dlg.remove(); };
  $('#f-photo', dlg).onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target); const err = $('#phe', dlg); err.textContent = '';
    const champs = { titre: f.get('titre').trim(), evenement: f.get('evenement').trim(), date: f.get('date'), slug: f.get('slug'), legende: f.get('legende').trim() };
    try {
      if (!isNew) await api('galerie-modifier', { id: p.id, ...champs, actif: p.actif });
      else {
        const fichiers = [...$('#ph-files', dlg).files]; let n = 0;
        for (const file of fichiers) {
          err.textContent = `Envoi ${++n} / ${fichiers.length}…`;
          const blob = await processImage(file, { removeWhite: false, maxSide: 1600 }); const bmp = await createImageBitmap(blob);
          await api('galerie-ajouter', { ...champs, w: bmp.width, h: bmp.height, data: await b64(blob) });
        }
      }
      dlg.close(); dlg.remove(); await load();
    } catch (er) { err.textContent = er.message; }
  };
}
// ------------------------------------------------------------------ commandes
const age = (iso) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${Math.floor(m / 1440)} j`; };
/** Paiements TWINT à valider : la pièce reste retenue tant que la commande n'est ni validée ni annulée */
function attenteHtml() {
  const l = D.commandes.filter((o) => o.statut === 'en_attente_paiement').sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt)));
  if (!l.length) return '';
  return `<section class="adm-attente" style="border:2px solid var(--or, #d4b15a);background:#fbf4df;padding:1rem 1.1rem;margin:0 0 1.4rem">
    <h2 style="font-size:1.4rem;margin:0 0 .3rem">Paiements TWINT à valider (${l.length})</h2>
    <p style="margin:0 0 .8rem;font-size:.9rem">Vérifiez la réception dans l’application TWINT, puis validez. Les pièces restent retenues (invisibles à la vente) tant que la commande n’est ni validée ni annulée.</p>
    <table><thead><tr><th>N°</th><th>Cliente</th><th>Total</th><th>En attente depuis</th><th></th></tr></thead><tbody>${l.map((o) => `<tr data-attente="${o.id}"><td><b>${esc(o.numero)}</b></td><td>${esc(o.client.prenom)} ${esc(o.client.nom)}<br><small>${esc(o.client.tel || o.client.email)}</small></td><td>${chf(o.total)}</td><td>${age(o.createdAt)}</td>
      <td><div style="display:flex;gap:.5rem;flex-wrap:wrap;justify-content:flex-end"><button type="button" class="btn petit" data-valider="${o.id}">Paiement reçu</button><button type="button" class="btn petit contour" data-annuler="${o.id}">Annuler (remet en stock)</button></div></td></tr>`).join('')}</tbody></table></section>`;
}
/** Paiements en ligne (Stripe) pas encore confirmés : ce ne sont pas des commandes, on ne les liste pas ; une simple ligne d'information */
function impayeesHtml() {
  const n = D.impayeesStripe || 0;
  return n ? `<p class="aide" style="margin:0 0 1.2rem">${n} paiement${n > 1 ? 's' : ''} en ligne en cours ou non terminé${n > 1 ? 's' : ''} : ${n > 1 ? 'ils apparaîtront' : 'il apparaîtra'} ici comme commande dès que Stripe confirme le paiement. Sans paiement, ${n > 1 ? 'ils sont annulés' : 'il est annulé'} au bout de 2 h et les pièces reviennent en vente.</p>` : '';
}
function viewCommandes() {
  const b = $('#adm-body');
  b.innerHTML = `<div class="barre"><h1 style="font-size:2.2rem">Commandes</h1></div>${attenteHtml()}${impayeesHtml()}${D.commandes.length ? `<table><thead><tr><th>N°</th><th>Date</th><th>Cliente</th><th>Pièces</th><th>Livraison</th><th>Total</th><th>Statut</th></tr></thead><tbody>${D.commandes.map((o) => `<tr data-id="${o.id}" class="cmd-ligne" title="Voir le détail de la commande" style="cursor:pointer"><td><button type="button" class="lien" data-detail="${o.id}" style="font-weight:700">${esc(o.numero)}</button></td><td>${dt(o.createdAt)}</td><td>${esc(o.client.prenom)} ${esc(o.client.nom)}<br><small>${esc(o.client.email)} · ${esc(o.client.tel || '')}</small><br><small>${esc(o.adresse.rue)}, ${esc(o.adresse.npa)} ${esc(o.adresse.ville)}</small></td><td>${o.lignes.map((l) => `${esc(l.nom)} ×${l.qty}`).join('<br>')}${o.cadeau?.actif ? `<br><span class="pill wait">cadeau</span> <small>${esc(o.cadeau.message || '')}</small>` : ''}</td><td>${esc(o.livraison)}${o.livraison === 'express' ? ' ⚡' : ''}</td><td>${chf(o.total)}</td><td><select>${Object.entries(STATUTS).map(([k, l]) => `<option value="${k}" ${o.statut === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table>` : '<p class="aide">Aucune commande pour le moment.</p>'}`;
  $$('[data-valider],[data-annuler]').forEach((btn) => (btn.onclick = async () => {
    const id = Number(btn.dataset.valider || btn.dataset.annuler); const statut = btn.dataset.valider ? 'payee' : 'annulee';
    if (statut === 'annulee' && !confirm('Annuler la commande ? Les pièces seront remises en stock.')) return;
    btn.disabled = true; try { await api('commande-statut', { id, statut }); await load(); } catch (e) { btn.disabled = false; alert(e.message); }
  }));
  $$('tr.cmd-ligne').forEach((tr) => (tr.onclick = (e) => { if (e.target.closest('select, a')) return; const o = D.commandes.find((x) => x.id === Number(tr.dataset.id)); if (o) openCommande(o); }));
  $$('tr[data-id] select').forEach((s) => (s.onchange = async () => { if (s.value === 'annulee' && !confirm('Annuler la commande ? Les pièces seront remises en stock.')) { await load(); return; } try { await api('commande-statut', { id: Number(s.closest('tr').dataset.id), statut: s.value }); await load(); } catch (e) { alert(e.message); } }));
}

/** Détail d'une commande (15/12/2026) : fenêtre ouverte en cliquant sur la ligne */
function openCommande(o, info = '') {
  const prod = (slug) => D.produits.find((p) => p.slug === slug);
  const a = o.adresse || {}, c = o.client || {}, k = o.cadeau || {};
  const mails = (D.emails || []).filter((m) => m.ref === o.numero || String(m.sujet || '').includes(o.numero));
  const ligne = (l) => { const p = prod(l.slug); const img = p?.images?.[0]?.src;
    return `<tr><td style="width:64px">${img ? `<img class="th" src="/${esc(img)}" alt="">` : ''}</td><td><b>${esc(l.nom)}</b>${p ? `<br><small style="color:var(--gris)">${esc(p.ref)}</small>` : ''}</td><td class="num">${chf(l.prix)}</td><td class="num">×${l.qty}</td><td class="num"><b>${chf(l.prix * l.qty)}</b></td><td class="no-print">${o.statut !== 'annulee' && l.id ? `<button type="button" class="btn contour petit" data-remplacer="${l.id}">Remplacer</button>` : ''}</td></tr>`; };
  const dlg = document.createElement('dialog');
  dlg.innerHTML = `<form method="dialog" class="cmd-detail">
    <div class="barre" style="margin:0"><h2 style="font-size:1.9rem;margin:0">Commande ${esc(o.numero)}</h2><span class="pill ${o.statut === 'annulee' ? 'ko' : o.statut === 'en_attente_paiement' ? 'wait' : 'ok'}">${esc(STATUTS[o.statut] || o.statut)}</span></div>
    <p class="aide" style="margin:.2rem 0 1rem">Passée le ${dt(o.createdAt)}${o.updatedAt && o.updatedAt !== o.createdAt ? ` · mise à jour le ${dt(o.updatedAt)}` : ''} · paiement : ${esc(o.paiement || '—')}</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:1rem">
      <div><h3 style="font-size:1.1rem;margin:0 0 .3rem">Cliente</h3><p style="margin:0;line-height:1.6"><b>${esc(c.prenom)} ${esc(c.nom)}</b>${c.email ? `<br><a class="lien" href="mailto:${esc(c.email)}?subject=${encodeURIComponent('Votre commande MAGALAÏ ' + o.numero)}">${esc(c.email)}</a>` : ''}${c.tel ? `<br><a class="lien" href="tel:${esc(String(c.tel).replace(/\s/g, ''))}">${esc(c.tel)}</a>` : ''}</p></div>
      <div><h3 style="font-size:1.1rem;margin:0 0 .3rem">Livraison</h3><p style="margin:0;line-height:1.6">${esc(a.rue)}${a.complement ? `<br>${esc(a.complement)}` : ''}<br>${esc(a.npa)} ${esc(a.ville)}${a.pays ? `<br>${esc(a.pays)}` : ''}<br><small>Mode : <b>${esc(o.livraison)}</b>${o.livraison === 'express' ? ' ⚡' : ''}</small></p></div>
    </div>
    ${k.actif ? `<div class="note" style="margin-top:1rem"><b>🎁 Cadeau</b>${k.de ? ` — de la part de <b>${esc(k.de)}</b>` : ''}${k.message ? `<br><span style="white-space:pre-line">« ${esc(k.message)} »</span>` : '<br><small>Sans message.</small>'}</div>` : ''}
    ${o.note ? `<div class="note" style="margin-top:1rem"><b>Note de la cliente :</b><br><span style="white-space:pre-line">${esc(o.note)}</span></div>` : ''}
    ${info ? `<div class="note" style="margin-top:1rem;border-color:#1f7a3a"><b>✓</b> ${esc(info)}</div>` : ''}
    <h3 style="font-size:1.1rem;margin:1.2rem 0 .3rem">Pièces</h3>
    <table><thead><tr><th></th><th>Pièce</th><th class="num">Prix</th><th class="num">Qté</th><th class="num">Total</th><th class="no-print"></th></tr></thead><tbody>${o.lignes.map(ligne).join('')}</tbody>
      <tfoot>
        <tr><td colspan="4" class="num">Sous-total</td><td class="num">${chf(o.sousTotal)}</td></tr>
        ${o.remise ? `<tr><td colspan="4" class="num">Code promo ${esc(o.codePromo)}</td><td class="num">−${chf(o.remise)}</td></tr>` : ''}
        ${o.ecrins ? `<tr><td colspan="4" class="num">Écrins cadeau (${o.ecrins} × ${chf(o.ecrinPrix)})</td><td class="num">${chf(o.ecrins * o.ecrinPrix)}</td></tr>` : ''}
        <tr><td colspan="4" class="num">Livraison (${esc(o.livraison)})</td><td class="num">${Number(o.frais) ? chf(o.frais) : 'offerte'}</td></tr>
        <tr><td colspan="4" class="num"><b>Total</b></td><td class="num"><b>${chf(o.total)}</b></td></tr>
      </tfoot></table>
    ${mails.length ? `<h3 style="font-size:1.1rem;margin:1.2rem 0 .3rem">E-mails liés</h3><table><tbody>${mails.map((m) => `<tr><td>${dt(m.created_at)}</td><td>${esc(m.sujet)}</td><td>${esc(m.destinataire)}</td><td><span class="pill ${m.statut === 'envoye' ? 'ok' : m.statut === 'erreur' ? 'ko' : 'wait'}">${esc(m.statut)}</span></td></tr>`).join('')}</tbody></table>` : ''}
    <div id="cd-remplacer" class="no-print"></div>
    <div class="champ" style="margin-top:1.2rem;max-width:22rem"><label for="cd-statut">Statut</label><select id="cd-statut">${Object.entries(STATUTS).map(([s, l]) => `<option value="${s}" ${o.statut === s ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <p class="err" id="cd-err" style="color:#a3231f;margin:.3rem 0"></p>
    <div style="display:flex;gap:.6rem;justify-content:flex-end;flex-wrap:wrap"><button type="button" class="btn contour" id="cd-imprimer">Imprimer</button><button class="btn" value="fermer">Fermer</button></div>
  </form>`;
  document.body.append(dlg); dlg.showModal();
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });   // clic à côté = fermer
  $('#cd-imprimer', dlg).onclick = () => window.print();
  // 15/12/2026 : « Remplacer » une pièce de la commande (pièce, prix de la ligne, quantité) — le stock, le sous-total et le total suivent
  $$('[data-remplacer]', dlg).forEach((bt) => (bt.onclick = () => {
    const l = o.lignes.find((x) => x.id === Number(bt.dataset.remplacer)); if (!l) return;
    const pieces = [...D.produits].filter((p) => p.actif !== false).sort((x, y) => x.nom.localeCompare(y.nom, 'fr'));
    const zone = $('#cd-remplacer', dlg);
    zone.innerHTML = `<div class="note" style="margin-top:1rem"><b>Remplacer « ${esc(l.nom)} » (×${l.qty}, ${chf(l.prix)})</b>
      <div class="champ" style="margin-top:.6rem"><label for="rp-slug">Nouvelle pièce</label><select id="rp-slug">${pieces.map((p) => `<option value="${esc(p.slug)}" data-prix="${Number(p.prix).toFixed(2)}">${esc(p.nom)} — ${chf(p.prix)} · ${p.stock} en stock</option>`).join('')}</select></div>
      <div class="champ"><label for="rp-prix">Prix de cette ligne (CHF, par pièce)</label><input id="rp-prix" inputmode="decimal" autocomplete="off" style="max-width:10rem"><small class="aide">Ce prix ne vaut que pour cette commande : le prix de la boutique ne change pas.</small></div>
      ${l.qty > 1 ? `<div class="champ"><label for="rp-qty">Nombre de pièces remplacées</label><input id="rp-qty" type="number" min="1" max="${l.qty}" value="${l.qty}" style="max-width:6rem"></div>` : ''}
      <p class="aide" style="margin:.4rem 0">L’ancienne pièce est remise en stock, la nouvelle en est retirée ; le sous-total et le total sont recalculés. Les frais de livraison restent ceux de la commande.</p>
      <p class="err" id="rp-err" style="color:#a3231f;margin:.3rem 0"></p>
      <div style="display:flex;gap:.6rem;flex-wrap:wrap"><button type="button" class="btn" id="rp-go">Remplacer</button><button type="button" class="btn contour" id="rp-annuler">Annuler</button></div></div>`;
    const sel = $('#rp-slug', dlg); const prixIn = $('#rp-prix', dlg); const maj = () => { prixIn.value = (sel.selectedOptions[0]?.dataset.prix || '').replace('.', ','); }; sel.onchange = maj; maj();
    $('#rp-annuler', dlg).onclick = () => { zone.innerHTML = ''; };
    $('#rp-go', dlg).onclick = async () => {
      const err = $('#rp-err', dlg); err.textContent = ''; if (!prixIn.value.trim()) { prixIn.focus(); return; }
      try {
        const r = await api('commande-ligne', { id: o.id, ligneId: l.id, slug: sel.value, prix: prixIn.value.trim(), qty: $('#rp-qty', dlg) ? Number($('#rp-qty', dlg).value) : l.qty });
        const diff = Math.round((r.totalTo - r.totalFrom) * 100) / 100; const ancien = o.statut === 'en_attente_paiement';
        const msg = `Pièce remplacée. Total de la commande : ${chf(r.totalFrom)} → ${chf(r.totalTo)}${diff ? (diff > 0 ? ` — ${ancien ? 'à régler' : 'à encaisser'} en plus : ${chf(diff)}` : ` — ${ancien ? 'en moins à régler' : 'à rendre à la cliente'} : ${chf(-diff)}`) : ''}.`;
        dlg.close(); await load(); const neuf = D.commandes.find((x) => x.id === o.id); if (neuf) openCommande(neuf, msg);
      } catch (er) { err.textContent = er.message; }
    };
    zone.scrollIntoView({ block: 'nearest' });
  }));
  $('#cd-statut', dlg).onchange = async (e) => {
    const statut = e.target.value; const err = $('#cd-err', dlg); err.textContent = '';
    if (statut === 'annulee' && !confirm('Annuler la commande ? Les pièces seront remises en stock.')) { e.target.value = o.statut; return; }
    try { await api('commande-statut', { id: o.id, statut }); dlg.close(); await load(); } catch (er) { err.textContent = er.message; e.target.value = o.statut; }
  };
}

// ------------------------------------------------------------------ alertes + e-mails
function viewMails() {
  const b = $('#adm-body'); const c = D.config;
  b.innerHTML = `<div class="barre"><h1 style="font-size:2.2rem">Messages &amp; e-mails</h1><button class="btn" id="b-flush">Envoyer les e-mails en attente</button></div>
  <div class="note"><b>Boîte ${esc(c.ownerEmail)} :</b> ${c.mailMode === 'smtp' && c.smtp ? 'envoi SMTP actif.' : 'pas encore activée → les e-mails sont rangés dans le dossier <code>outbox/</code> (fichiers .eml lisibles dans Mail). Dès que la boîte existe : renseignez MAIL_MODE=smtp et SMTP_* dans le fichier .env, puis redémarrez.'}</div>
  <h2 style="font-size:1.6rem;margin:1.2rem 0 .6rem">Messages reçus (formulaires de contact)</h2><table><thead><tr><th>Date</th><th>De</th><th>Sujet</th><th>Message</th><th></th></tr></thead><tbody>${(D.messages || []).filter((m) => m.sujet !== 'Inscription newsletter').map((m) => `<tr><td>${dt(m.created_at)}</td><td>${esc(m.nom || '')}<br><small>${esc(m.email || '')}</small></td><td>${esc(m.sujet || '—')}</td><td style="white-space:pre-line;max-width:46ch">${esc(m.message || '')}</td><td><a class="lien" href="mailto:${esc(m.email || '')}?subject=${encodeURIComponent('Re : ' + (m.sujet || 'votre message à MAGALAÏ'))}">Répondre</a></td></tr>`).join('') || '<tr><td colspan="5">Aucun message pour l’instant.</td></tr>'}</tbody></table>
  <h2 style="font-size:1.6rem;margin:1.6rem 0 .6rem">Inscriptions aux nouveautés</h2><p class="aide">${(D.messages || []).filter((m) => m.sujet === 'Inscription newsletter').map((m) => esc(m.email || '')).join(' · ') || 'Aucune inscription.'}</p>
  <h2 style="font-size:1.6rem;margin:1.6rem 0 .6rem">E-mails</h2><table><thead><tr><th>Date</th><th>Destinataire</th><th>Sujet</th><th>Type</th><th>Statut</th><th></th></tr></thead><tbody>${D.emails.map((m) => `<tr><td>${dt(m.created_at)}</td><td>${esc(m.destinataire)}</td><td>${esc(m.sujet)}</td><td><small>${esc(m.type || '')}</small></td><td><span class="pill ${m.statut === 'envoye' ? 'ok' : m.statut === 'fichier' ? 'wait' : m.statut === 'erreur' ? 'ko' : ''}">${esc(m.statut)}</span>${m.erreur ? `<br><small>${esc(m.erreur)}</small>` : ''}</td><td>${m.statut !== 'envoye' ? `<button class="lien" data-re="${m.id}">Renvoyer</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6">Aucun e-mail.</td></tr>'}</tbody></table>
  <h2 style="font-size:1.6rem;margin:1.6rem 0 .6rem">Demandes « me prévenir du retour »</h2><table><thead><tr><th>Date</th><th>Pièce</th><th>E-mail</th><th>Prévenue</th></tr></thead><tbody>${D.alertes.map((a) => `<tr><td>${dt(a.created_at)}</td><td>${esc(a.slug)}</td><td>${esc(a.email)}</td><td>${a.notified_at ? dt(a.notified_at) : '—'}</td></tr>`).join('') || '<tr><td colspan="4">Aucune demande.</td></tr>'}</tbody></table>
  <h2 style="font-size:1.6rem;margin:1.6rem 0 .6rem">Mouvements de stock</h2><table><thead><tr><th>Date</th><th>Pièce</th><th>Δ</th><th>Stock après</th><th>Raison</th></tr></thead><tbody>${D.mouvements.map((m) => `<tr><td>${dt(m.created_at)}</td><td>${esc(m.slug)}</td><td>${m.delta > 0 ? '+' : ''}${m.delta}</td><td>${m.stock_apres}</td><td>${esc(m.raison || '')} ${esc(m.ref || '')}</td></tr>`).join('') || '<tr><td colspan="5">—</td></tr>'}</tbody></table>`;
  $('#b-flush').onclick = async () => { const r = await api('emails-envoyer', {}); alert(`Envoyés : ${r.envoyes} · rangés en fichier : ${r.fichiers} · erreurs : ${r.erreurs}`); await load(); };
  $$('[data-re]').forEach((x) => (x.onclick = async () => { await api('email-renvoyer', { id: Number(x.dataset.re) }); await load(); }));
}

// ------------------------------------------------------------------ retours (07/12/2026) : examen manuel, aucun remboursement ni remise en stock automatique
async function viewRetours() {
  const b = $('#adm-body') || app.querySelector('main') || app; const zone = document.createElement('section'); zone.className = 'adm-retours';
  zone.innerHTML = '<p>Chargement…</p>'; (b === app ? app : b).append(zone);
  let R; try { R = await api('retours'); } catch (e) { zone.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  const ouvertes = R.retours.filter((r) => ['nouvelle', 'en_cours'].includes(r.status)).length;
  zone.innerHTML = `<div class="barre"><h1 style="font-size:2.2rem">Retours</h1><span>${ouvertes} à traiter · ${R.retours.length} au total</span></div>
    <p style="color:var(--gris);margin:.2rem 0 1rem">Demandes faites par les clientes dans les 3 jours suivant la réception (page « Demande de retour »). Changer le statut n’effectue <b>aucun remboursement</b> et <b>aucune remise en stock</b> : ces gestes restent manuels.</p>
    ${R.retours.length ? R.retours.map((r) => `<article class="rt-adm${['nouvelle', 'en_cours'].includes(r.status) ? ' ouverte' : ''}" data-rt="${r.id}">
      <header><b>${esc(r.ref)}</b> · ${dt(r.createdAt)} · commande <b>${esc(r.orderRef)}</b> (${r.source === 'online' ? 'boutique en ligne' : 'vente privée'}) · reçue le ${dt(r.receivedAt)}</header>
      <p><b>${esc(r.firstName)} ${esc(r.lastName || '')}</b> — <a href="mailto:${esc(r.email)}?subject=${encodeURIComponent('Votre demande de retour ' + r.ref)}">${esc(r.email)}</a></p>
      <p><span class="rt-kind ${r.kind}">${esc(R.motifs[r.kind])}</span> ${r.items.map((i) => `${esc(i.name)} × ${i.qty}`).join(', ')}</p>
      <blockquote>${esc(r.reason).replace(/\n/g, '<br>')}</blockquote>
      ${r.photos.length ? `<div class="rt-ph">${r.photos.map((id) => `<a href="/api/admin/retour-photo?id=${id}" target="_blank" rel="noopener"><img src="/api/admin/retour-photo?id=${id}" alt="Photo jointe à ${esc(r.ref)}" loading="lazy"></a>`).join('')}</div>` : '<p style="color:var(--gris)">Aucune photo.</p>'}
      <div class="rt-dec"><label>Statut <select data-st>${Object.entries(R.statuts).map(([k, l]) => `<option value="${k}" ${k === r.status ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <label style="flex:1">Note interne <input data-note value="${esc(r.adminNote || '')}" maxlength="2000" placeholder="Ex. échange proposé, colis reçu le…"></label><button class="btn plein" data-save>Enregistrer</button></div>
      ${r.decidedAt ? `<small style="color:var(--gris)">Décision le ${dt(r.decidedAt)}</small>` : ''}</article>`).join('') : '<p>Aucune demande de retour pour l’instant.</p>'}`;
  zone.querySelectorAll('[data-save]').forEach((btn) => (btn.onclick = async () => {
    const a = btn.closest('[data-rt]'); btn.disabled = true;
    try { await api('retour', { id: Number(a.dataset.rt), status: a.querySelector('[data-st]').value, note: a.querySelector('[data-note]').value }); btn.textContent = 'Enregistré ✓'; setTimeout(() => render(), 700); }
    catch (e) { btn.disabled = false; alert(e.message); }
  }));
}

// ------------------------------------------------------------------ Journal (magazine) : articles, brouillons, publication
let J = null;   // { articles, categories, collections, produits }
const STATUT_LIB = { brouillon: 'Brouillon', programme: 'Programmé', publie: 'Publié' };
const localDT = (iso) => { if (!iso) return ''; const d = new Date(iso); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
async function viewJournal() {
  const b = $('#adm-body'); b.innerHTML = '<p>Chargement du Journal…</p>';
  try { J = await api('journal'); } catch (e) { b.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  const catNom = (id) => J.categories.find((c) => c.id === id)?.nom || id;
  const nPub = J.articles.filter((a) => a.public).length;
  b.innerHTML = `<div class="barre"><h1 style="font-size:2.2rem">Le Journal <small style="font-size:1rem;color:var(--gris)">${nPub} publié${nPub > 1 ? 's' : ''} · ${J.articles.length - nPub} en préparation</small></h1><span><a class="lien" href="/journal" target="_blank" rel="noopener">Voir le Journal ↗</a> &nbsp; <button class="btn" id="j-new">Nouvel article</button></span></div>
  <div class="note"><b>Rien n’est publié sans vous.</b> Les articles arrivent en <b>brouillon</b> : lisez-les avec « Aperçu » (visible seulement ici, jamais indexé), vérifiez la photo et le bouton, puis « Publier » (tout de suite) ou programmez une date.
  Le Journal apparaît dans le menu du site dès le premier article publié ; la page d’accueil affiche alors les 3 derniers articles. Pas de pop-up, pas d’article vide.</div>
  <table><thead><tr><th></th><th>Article</th><th>Catégorie</th><th>Statut</th><th>Publication</th><th></th></tr></thead><tbody>${J.articles.map((a) => `<tr data-slug="${esc(a.slug)}">
   <td style="width:64px">${a.coverSrc ? `<img class="th" src="/${esc(a.coverSrc)}" alt="" style="object-fit:cover">` : '<span class="pill wait" title="Photo à produire">sans photo</span>'}</td>
   <td><b>${esc(a.titre)}</b><br><small style="color:var(--gris)">/journal/${esc(a.slug)} · ${a.minutes} min${a.ctaLabel ? ` · bouton « ${esc(a.ctaLabel)} » → ${esc(a.ctaDest)}` : ''}</small></td>
   <td>${esc(catNom(a.categorie))}</td>
   <td><span class="pill ${a.public ? 'ok' : a.statut === 'programme' ? 'wait' : ''}">${a.public ? 'Publié' : STATUT_LIB[a.statut]}</span></td>
   <td>${a.publieLe ? esc(dt(a.publieLe)) : '—'}</td>
   <td style="white-space:nowrap"><a class="lien" href="/journal/${esc(a.slug)}" target="_blank" rel="noopener">${a.public ? 'Voir' : 'Aperçu'} ↗</a> · <button class="lien" data-edit>Modifier</button> · ${a.public ? '<button class="lien" data-undo>Dépublier</button>' : '<button class="lien" data-pub style="color:#1f7a3a;font-weight:700">Publier</button>'}</td></tr>`).join('')}</tbody></table>`;
  $('#j-new').onclick = () => openArticle(null);
  $$('tr[data-slug]', b).forEach((tr) => {
    const a = J.articles.find((x) => x.slug === tr.dataset.slug);
    $('[data-edit]', tr).onclick = () => openArticle(a);
    const pub = $('[data-pub]', tr); if (pub) pub.onclick = async () => {
      const manque = [!a.coverSrc && 'la photo de couverture', !a.ctaLabel && 'le bouton'].filter(Boolean);
      if (!confirm(`Publier « ${a.titre} » maintenant ?${manque.length ? `\n\nAttention : il manque ${manque.join(' et ')}.` : ''}\nL’article devient public et entre dans le plan du site.`)) return;
      try { await api('journal-enregistrer', { ...a, ancienSlug: a.slug, statut: 'publie', publieLe: null }); await viewJournal(); } catch (e) { alert(e.message); }
    };
    const undo = $('[data-undo]', tr); if (undo) undo.onclick = async () => { if (!confirm('Repasser cet article en brouillon ? Il disparaît du site.')) return; try { await api('journal-enregistrer', { ...a, ancienSlug: a.slug, statut: 'brouillon', publieLe: null }); await viewJournal(); } catch (e) { alert(e.message); } };
  });
}
function openArticle(a) {
  const isNew = !a; const v = a || { slug: '', titre: '', categorie: J.categories[0].id, auteur: 'MAGALAÏ', chapeau: '', corps: '', coverSrc: '', coverAlt: '', ctaLabel: '', ctaDest: '/boutique', selection: [], produits: [], associes: [], notes: '', statut: 'brouillon', publieLe: null, seoTitre: '', seoDescription: '', motCle: '', ordre: J.articles.length + 1 };
  const dests = ['/boutique', ...J.collections.map((c) => `/boutique/${c.id}`), '/boutique?type=creoles', '/boutique?type=puces', '/boutique?type=pendantes', '/boutique?occasion=cadeau', '/boutique?couleur=or,argent', '/boutique?matiere=argent%20925', '/boutique?matiere=acier', '/boutique?matiere=laiton'];
  const dlg = document.createElement('dialog'); dlg.style.width = 'min(980px, 96vw)';
  dlg.innerHTML = `<form method="dialog" id="f-art"><h2 style="font-size:1.9rem">${isNew ? 'Nouvel article' : 'Modifier l’article'}</h2>
  <div class="g2"><div class="champ"><label>Titre (H1)</label><input name="titre" required maxlength="200" value="${esc(v.titre)}"></div><div class="champ"><label>Adresse : /journal/…</label><input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" value="${esc(v.slug)}" title="minuscules, chiffres et tirets"></div></div>
  <div class="g3"><div class="champ"><label>Catégorie</label><select name="categorie">${J.categories.map((c) => `<option value="${c.id}" ${v.categorie === c.id ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}</select></div>
   <div class="champ"><label>Auteur affiché</label><input name="auteur" maxlength="80" value="${esc(v.auteur)}"></div>
   <div class="champ"><label>Ordre (liste d’administration)</label><input name="ordre" type="number" min="1" value="${v.ordre}"></div></div>
  <div class="champ"><label>Chapeau (introduction en italique, 1 à 2 phrases)</label><textarea name="chapeau" rows="2" maxlength="600">${esc(v.chapeau)}</textarea></div>
  <div class="champ"><label>Texte de l’article</label><textarea name="corps" rows="16" style="font-family:ui-monospace,Menlo,monospace;font-size:.88rem">${esc(v.corps)}</textarea>
   <p class="aide" style="margin:.3rem 0 0"><code>### Intertitre</code> (H2) · <code>#### Sous-titre</code> (H3) · <code>**gras**</code> · <code>*italique*</code> · <code>- liste</code> · <code>[texte](/boutique/eclatantes)</code> · tableau : <code>| A | B |</code> puis <code>|---|---|</code> · photo : <code>![description](/assets/img/…)</code>. Une ligne vide sépare les paragraphes.</p></div>
  <fieldset style="border:1px solid var(--ligne);padding:.8rem 1rem;margin:.4rem 0"><legend>Photo de couverture</legend>
   <div style="display:flex;gap:1rem;align-items:flex-start;flex-wrap:wrap"><img id="j-prev" alt="" style="width:110px;aspect-ratio:4/5;object-fit:cover;background:var(--creme);${v.coverSrc ? '' : 'display:none'}" src="${v.coverSrc ? '/' + esc(v.coverSrc) : ''}">
   <div style="flex:1;min-width:260px;display:grid;gap:.4rem"><div class="champ"><label>Fichier du site</label><input name="coverSrc" value="${esc(v.coverSrc)}" placeholder="assets/img/ivoire/alana/porte-1.webp" list="j-covers"><datalist id="j-covers">${J.produits.filter((p) => p.actif).map((p) => `<option value="assets/img/ivoire/${esc(p.slug)}/porte-1.webp">${esc(p.nom)}, portée</option>`).join('')}</datalist></div>
   <div><button type="button" class="lien" id="j-up">Envoyer une nouvelle photo…</button><input type="file" id="j-file" accept="image/*" hidden></div>
   <div class="champ"><label>Texte alternatif (ALT) : décrit la photo telle qu’elle est</label><input name="coverAlt" maxlength="300" value="${esc(v.coverAlt)}"></div></div></div>
   ${v.coverSrc ? '' : '<p class="aide" style="color:#a5221f;margin:.4rem 0 0">Photo à produire : sans photo, l’article s’affiche avec un bandeau bordeaux (aucune image générique).</p>'}</fieldset>
  <fieldset style="border:1px solid var(--ligne);padding:.8rem 1rem;margin:.4rem 0"><legend>Bouton de fin d’article (vers la boutique)</legend>
   <div class="g2"><div class="champ"><label>Libellé du bouton</label><input name="ctaLabel" maxlength="120" value="${esc(v.ctaLabel)}"></div><div class="champ"><label>Destination (adresse interne du site)</label><input name="ctaDest" maxlength="300" value="${esc(v.ctaDest)}" list="j-dests"><datalist id="j-dests">${dests.map((d) => `<option value="${esc(d)}">`).join('')}</datalist></div></div></fieldset>
  <fieldset style="border:1px solid var(--ligne);padding:.8rem 1rem;margin:.4rem 0"><legend>« La sélection MAGALAÏ » (pièces réellement en stock)</legend>
   <div class="g2"><div class="champ"><label>Automatique : un filtre par ligne</label><textarea name="selection" rows="3" placeholder="collection=eclatantes&#10;type=creoles">${esc(v.selection.join('\n'))}</textarea><p class="aide" style="margin:.2rem 0 0">collection=, type=, couleur=, matiere=, occasion= — 3 pièces au plus, tour de table entre les filtres.</p></div>
   <div class="champ"><label>Ou choix manuel (prénoms, séparés par une virgule — remplace l’automatique)</label><input name="produits" value="${esc(v.produits.join(', '))}" placeholder="christel, camila" list="j-prods"><datalist id="j-prods">${J.produits.filter((p) => p.actif).map((p) => `<option value="${esc(p.slug)}">${esc(p.nom)}${p.stock ? '' : ' (épuisée)'}</option>`).join('')}</datalist></div></div>
   <p class="aide" style="margin:.2rem 0 0">Aucune pièce disponible = le bloc n’apparaît pas.</p></fieldset>
  <div class="champ"><label>Articles associés (« À lire aussi »)</label><div class="cases">${J.articles.filter((x) => x.slug !== v.slug).map((x) => `<label><input type="checkbox" name="associes" value="${esc(x.slug)}" ${v.associes.includes(x.slug) ? 'checked' : ''}>${esc(x.titre.length > 52 ? x.titre.slice(0, 50) + '…' : x.titre)}</label>`).join('')}</div></div>
  <fieldset style="border:1px solid var(--ligne);padding:.8rem 1rem;margin:.4rem 0"><legend>Référencement (SEO)</legend>
   <div class="champ"><label>Title de la page <span id="c-t" class="aide"></span></label><input name="seoTitre" maxlength="120" value="${esc(v.seoTitre)}"></div>
   <div class="champ"><label>Méta-description <span id="c-d" class="aide"></span></label><textarea name="seoDescription" rows="2" maxlength="300">${esc(v.seoDescription)}</textarea></div>
   <div class="champ"><label>Mot-clé principal</label><input name="motCle" maxlength="120" value="${esc(v.motCle)}"></div></fieldset>
  <div class="champ"><label>Notes internes (jamais publiées : visuels à produire, vérifications)</label><textarea name="notes" rows="3" maxlength="4000">${esc(v.notes)}</textarea></div>
  <fieldset style="border:1px solid var(--ligne);padding:.8rem 1rem;margin:.4rem 0"><legend>Publication</legend>
   <div class="g2"><div class="champ"><label>Statut</label><select name="statut">${Object.entries(STATUT_LIB).map(([k, n]) => `<option value="${k}" ${v.statut === k ? 'selected' : ''}>${n}${k === 'programme' ? ' (à une date)' : k === 'publie' ? ' (visible sur le site)' : ' (privé)'}</option>`).join('')}</select></div>
   <div class="champ"><label>Date et heure de publication</label><input name="publieLe" type="datetime-local" value="${localDT(v.publieLe)}"><p class="aide" style="margin:.2rem 0 0">« Publié » sans date = maintenant. « Programmé » : l’article apparaît tout seul à cette heure.</p></div></div></fieldset>
  <p class="err" id="j-err" style="color:#a5221f"></p>
  <div style="display:flex;gap:.8rem;justify-content:space-between;flex-wrap:wrap">${isNew || v.statut !== 'brouillon' ? '<span></span>' : '<button type="button" class="lien" id="j-del" style="color:#a5221f">Supprimer ce brouillon</button>'}<span><button type="button" class="lien" id="j-cancel">Annuler</button> <button class="btn" type="submit">Enregistrer</button></span></div></form>`;
  document.body.append(dlg); dlg.showModal();
  const f = $('#f-art', dlg); const el = (n) => f.elements[n];
  const compte = () => { $('#c-t', dlg).textContent = `(${el('seoTitre').value.length} / 60 caractères conseillés)`; $('#c-d', dlg).textContent = `(${el('seoDescription').value.length} / 160 caractères conseillés)`; };
  el('seoTitre').oninput = compte; el('seoDescription').oninput = compte; compte();
  el('coverSrc').onchange = () => { const p = $('#j-prev', dlg); p.src = el('coverSrc').value ? '/' + el('coverSrc').value.replace(/^\//, '') : ''; p.style.display = el('coverSrc').value ? '' : 'none'; };
  $('#j-up', dlg).onclick = () => $('#j-file', dlg).click();
  $('#j-file', dlg).onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return; const err = $('#j-err', dlg); err.textContent = '';
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(el('slug').value)) { err.textContent = 'Renseignez d’abord l’adresse de l’article (slug).'; return; }
    try { const blob = await processImage(file, { maxSide: 1600 }); const r = await api('journal-image', { slug: el('slug').value, data: await b64(blob) }); el('coverSrc').value = r.src; el('coverSrc').onchange(); }
    catch (er) { err.textContent = er.message; }
  };
  $('#j-cancel', dlg).onclick = () => { dlg.close(); dlg.remove(); };
  const del = $('#j-del', dlg); if (del) del.onclick = async () => { if (!confirm('Supprimer définitivement ce brouillon ?')) return; try { await api('journal-supprimer', { slug: v.slug }); dlg.close(); dlg.remove(); viewJournal(); } catch (er) { $('#j-err', dlg).textContent = er.message; } };
  f.onsubmit = async (e) => {
    e.preventDefault(); const err = $('#j-err', dlg); err.textContent = ''; const d = new FormData(f);
    const body = { ancienSlug: a?.slug, slug: d.get('slug').trim(), titre: d.get('titre'), categorie: d.get('categorie'), auteur: d.get('auteur'), ordre: Number(d.get('ordre')), chapeau: d.get('chapeau'), corps: d.get('corps'), coverSrc: d.get('coverSrc'), coverAlt: d.get('coverAlt'),
      ctaLabel: d.get('ctaLabel'), ctaDest: d.get('ctaDest'), selection: d.get('selection').split('\n').map((x) => x.trim()).filter(Boolean), produits: d.get('produits'), associes: d.getAll('associes'), seoTitre: d.get('seoTitre'), seoDescription: d.get('seoDescription'), motCle: d.get('motCle'),
      notes: d.get('notes'), statut: d.get('statut'), publieLe: d.get('publieLe') ? new Date(d.get('publieLe')).toISOString() : null };
    try { await api('journal-enregistrer', body); dlg.close(); dlg.remove(); await viewJournal(); } catch (er) { err.textContent = er.message; }
  };
}

function viewAide() {
  $('#adm-body').innerHTML = `<div class="prose" style="margin:0"><h1 style="font-size:2.2rem">Aide</h1>
  <h2>Ajouter ou renommer une pièce</h2><p>Onglet Pièces → « Nouvelle pièce ». Le prénom est dessiné en Brown Sugar ; envoyez 1 à 3 photos (fond blanc : la case « retirer le fond blanc » les détoure).</p>
  <h2>Compléter l’alphabet Brown Sugar</h2><p>Brown Sugar est une police Canva : le site ne contient que les lettres récupérées dans vos PDF (A B C D E G I L M N O P R S T U É Ï). Pour les autres : dans Canva, tapez <i>ABCDEFGHIJKLMNOPQRSTUVWXYZ ÀÂÄÇÈÉÊËÎÏÔÖÙÛÜ</i> en Brown Sugar, téléchargez en <b>PDF</b>, puis demandez-moi d’intégrer les lettres.</p>
  <h2>Paiements TWINT</h2><p>Onglet Commandes → « Paiements TWINT à valider » : vérifiez la réception dans l’application TWINT, puis « Paiement reçu ». Tant que vous n’avez ni validé ni annulé, la pièce reste retenue (invisible à la vente, sur le site comme à la vente privée).</p>
  <h2>Vente privée et MAGALAÏ Live</h2><p>Liens « Vente privée » et « Live » en haut : ils ouvrent l’espace de l’équipe avec <b>votre compte nominatif</b> (rôle administration) — pas le mot de passe de cette page.</p>
  <h2>Stock &amp; e-mails</h2><p>Quand une pièce passe à 0 (commande ou réglage manuel), un e-mail « Plus en stock » part vers ${esc(D.config.ownerEmail)}. Une cliente peut aussi demander à être prévenue du retour : elle reçoit un e-mail dès que vous remettez du stock.</p>
  <h2>Galerie « Occasions spéciales »</h2><p>Onglet Galerie → « Ajouter des photos » : les photos de vos boucles d’oreilles portées lors d’événements apparaissent aussitôt sur la page publique (mise à jour en direct, moins de 20 secondes). Vous pouvez les titrer, les classer par occasion, lier la boucle d’oreille portée, changer leur ordre ou les masquer.</p>
  <h2>Mot de passe</h2><p>Définissez ADMIN_PASSWORD dans le fichier .env (et SESSION_SECRET) avant la mise en ligne.</p></div>`;
}
boot();
