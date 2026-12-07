// Demande de retour (07/12/2026) : retrouver la commande, choisir les articles, motif, photos (appareil photo ou galerie), envoyer.
import { initLayout } from '../layout.js';
import { ROOT } from '../api.js';
import { esc, $, $$ } from '../ui.js';

await initLayout({ active: 'retour' });
let CMD = null; let photos = []; let envoi = false;
const MAX = 6;
const post = async (path, body) => {
  const r = await fetch(ROOT + 'api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(d.erreur || 'Erreur, réessayez.'), { code: d.code }); return d;
};
const dateLim = (ms) => new Date(ms).toLocaleString('fr-CH', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

/** Réduit la photo (≤ 1600 px, JPEG) sur l'appareil : envoi rapide, même en 4G */
function reduire(file) {
  return new Promise((ok, ko) => {
    const url = URL.createObjectURL(file); const im = new Image();
    im.onload = () => { const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)); const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.82)); };
    im.onerror = () => { URL.revokeObjectURL(url); ko(new Error('Cette photo n’a pas pu être lue.')); }; im.src = url;
  });
}

function formulaire() {
  const f = $('#rt-demande'); f.hidden = false;
  f.innerHTML = `<h2 style="margin-bottom:.4rem">2. Votre demande</h2><p class="aide" style="margin:0 0 1rem">Commande <b>${esc(CMD.ref)}</b> — délai jusqu’au ${esc(dateLim(CMD.limite))}.</p>
    <fieldset class="champ rt-articles"><legend>Articles à retourner</legend>${CMD.items.map((i, k) => `<div class="rt-art"><label><input type="checkbox" data-art="${k}"> ${esc(i.name)}</label>${i.qty > 1 ? `<select data-q="${k}" aria-label="Quantité de ${esc(i.name)}">${Array.from({ length: i.qty }, (_, n) => `<option value="${n + 1}">${n + 1}</option>`).join('')}</select>` : '<span class="aide">× 1</span>'}</div>`).join('')}<span class="err" id="err-art"></span></fieldset>
    <fieldset class="champ rt-motif"><legend>Motif</legend><label class="rt-choix"><input type="radio" name="kind" value="insatisfaction"> <span><b>Insatisfaction</b><small>La pièce ne me convient pas (intacte, non portée, emballage d’origine).</small></span></label>
      <label class="rt-choix"><input type="radio" name="kind" value="defectueux"> <span><b>Article défectueux</b><small>La pièce présente un défaut : une photo du défaut est nécessaire.</small></span></label><span class="err" id="err-kind"></span></fieldset>
    <div class="champ"><label for="rt-raison">Expliquez-nous</label><textarea id="rt-raison" maxlength="2000" required placeholder="Ce qui ne va pas, en quelques mots"></textarea><span class="err" id="err-raison"></span></div>
    <div class="champ"><span class="rt-label">Photos (jusqu’à ${MAX})</span><div class="rt-photos" id="rt-photos"></div>
      <div class="rt-ajout"><label class="btn contour"><input type="file" accept="image/*" capture="environment" id="rt-cam" hidden>Prendre une photo</label><label class="btn contour"><input type="file" accept="image/*" multiple id="rt-gal" hidden>Choisir dans la galerie</label></div><span class="err" id="err-photos"></span></div>
    <button class="btn plein" type="submit" id="rt-go">Envoyer ma demande</button><p class="aide rt-msg" id="rt-msg2" role="alert"></p>`;
  vignettes();
}
function vignettes() {
  const box = $('#rt-photos'); if (!box) return;
  box.innerHTML = photos.map((p, i) => `<figure><img src="${p}" alt="Photo ${i + 1}"><button type="button" data-suppr="${i}" aria-label="Retirer la photo ${i + 1}">×</button></figure>`).join('');
  $$('.rt-ajout label').forEach((l) => l.classList.toggle('desactive', photos.length >= MAX));
}
async function ajouter(files) {
  $('#err-photos').textContent = '';
  for (const f of [...files]) { if (photos.length >= MAX) { $('#err-photos').textContent = `${MAX} photos au maximum.`; break; } try { photos.push(await reduire(f)); } catch (e) { $('#err-photos').textContent = e.message; } }
  vignettes();
}

$('#rt-trouver').addEventListener('submit', async (e) => {
  e.preventDefault(); const m = $('#rt-msg1'); m.textContent = '';
  try {
    CMD = (await post('retours/commande', { ref: $('#rt-ref').value, email: $('#rt-mail').value })).commande;
    if (CMD.demandeOuverte) { m.textContent = `Une demande est déjà en cours pour cette commande (${CMD.demandeOuverte}). Nous vous répondons au plus vite.`; return; }
    photos = []; formulaire(); $('#rt-demande').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (er) { m.textContent = er.message; $('#rt-demande').hidden = true; }
});
document.addEventListener('change', (e) => { if (e.target.id === 'rt-cam' || e.target.id === 'rt-gal') { ajouter(e.target.files); e.target.value = ''; } });
document.addEventListener('click', (e) => { const b = e.target.closest('[data-suppr]'); if (b) { photos.splice(Number(b.dataset.suppr), 1); vignettes(); } });
$('#rt-demande').addEventListener('submit', async (e) => {
  e.preventDefault(); if (envoi) return;
  const items = $$('[data-art]').filter((c) => c.checked).map((c) => { const k = Number(c.dataset.art); return { sku: CMD.items[k].sku, qty: Number($(`[data-q="${k}"]`)?.value || 1) }; });
  const kind = $('input[name="kind"]:checked')?.value; const reason = $('#rt-raison').value.trim();
  $('#err-art').textContent = items.length ? '' : 'Sélectionnez au moins un article.'; $('#err-kind').textContent = kind ? '' : 'Choisissez le motif.';
  $('#err-raison').textContent = reason.length >= 10 ? '' : 'Quelques mots, s’il vous plaît (10 caractères au moins).';
  $('#err-photos').textContent = kind === 'defectueux' && !photos.length ? 'Ajoutez au moins une photo du défaut.' : '';
  if (!items.length || !kind || reason.length < 10 || (kind === 'defectueux' && !photos.length)) return;
  envoi = true; const b = $('#rt-go'); b.disabled = true; b.textContent = 'Envoi…'; $('#rt-msg2').textContent = '';
  try {
    const r = await post('retours', { ref: CMD.ref, email: $('#rt-mail').value, items, kind, reason, photos: photos.map((data) => ({ data })) });
    $('#rt-trouver').hidden = true; $('#rt-demande').hidden = true; const ok = $('#rt-ok'); ok.hidden = false;
    ok.innerHTML = `<h2>Demande envoyée</h2><p>Merci. Votre demande <b>${esc(r.ref)}</b> est bien enregistrée et un e-mail de confirmation vous a été envoyé. Nous l’examinons et revenons vers vous rapidement.</p>`;
    ok.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (er) { $('#rt-msg2').textContent = er.message; b.disabled = false; b.textContent = 'Envoyer ma demande'; } finally { envoi = false; }
});
