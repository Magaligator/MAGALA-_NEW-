// Commande : coordonnées, adresse, 3 modes de livraison (Express mis en avant), cadeau, paiement
import * as Profil from '../profil.js';
import { initLayout } from '../layout.js';
import * as S from '../store.js';
import { asset, envoyerCommande, verifierCodePromo, mode } from '../api.js';
import { icon } from '../icons.js';
import { esc, $, $$, nom, money, moneyExact, urlPage, urlProduit, toast } from '../ui.js';

await initLayout({ active: '' });
const wrap = $('#commande-wrap');
const L = S.livraisons();
const SANS_NPA = ['Côte d’Ivoire', 'Ghana'];   // même liste que le serveur
const paysChoisi = () => $('#pays')?.value || 'Suisse';
/** NPA facultatif au Ghana et en Côte d’Ivoire ; prix de livraison recalculés selon le pays */
function majPays() {
  const libre = SANS_NPA.includes(paysChoisi()); const i = $('#npa'); if (!i) return;
  i.required = !libre; const l = $('label[for="npa"]'); if (l) l.textContent = libre ? 'NPA (facultatif)' : 'NPA';
  $$('[data-px]').forEach((x) => { const sh = S.shipping(x.dataset.px, S.cartSubtotal(), paysChoisi()); x.textContent = sh.frais ? moneyExact(sh.frais) : 'Offerte'; });
  recap(); verifZone();
}
const iconeLiv = { express: 'bolt', rapide: 'clock', standard: 'truck' };
let livraison = sessionStorage.getItem('mg.liv') || 'express';
if (!L.some((x) => x.id === livraison)) livraison = L[0]?.id;
const payMode = S.state.cat.paiement || 'demo';
let cartLie = false;   // l'écoute du panier n'est branchée qu'une fois, même si la page est redessinée
let promo = null;   // code promo appliqué : { code, libelle, remise } (aperçu ; le serveur recalcule la remise à la commande)
const lignesPanier = () => S.state.cart.map((l) => ({ slug: l.slug, qty: l.qty }));
const remiseAff = () => (promo ? Math.min(promo.remise, S.cartSubtotal()) : 0);

function vide() {
  wrap.innerHTML = `<div class="aucun"><span class="italique">Votre panier est vide</span><p>Choisissez d’abord une ou plusieurs pièces.</p><a class="btn" href="${urlPage('boutique')}">Découvrir la boutique</a></div>`;
}

const ZONES = ['1201', '1202', '1203', '1204', '1205', '1206', '1207', '1208', '1212', '1223', '1227'];   // repli : la liste du serveur (catalogue.livraison[express].zones) prime
/** « 1223 Cologny » ou « CH-1223 » saisi dans la case NPA : on garde seulement le numéro (4 à 5 chiffres) */
const npaNet = (s) => { const m = String(s || '').match(/\d{4,5}/); return m ? m[0] : String(s || '').replace(/\s/g, ''); };
const zonesExpress = () => S.livraisons().find((m) => m.id === 'express')?.zones || ZONES;
const devisHref = (npa = '', ville = '') => `mailto:info@magalai.ch?subject=${encodeURIComponent('Devis livraison Express')}&body=${encodeURIComponent(`Bonjour, je souhaite un devis pour une livraison Express à l’adresse suivante : ${npa} ${ville}`.trim())}`;
/** Express : la zone est vérifiée dès la saisie du NPA (même règle que le serveur) ; hors zone, on propose le devis de livraison */
function verifZone() {
  const e = $('#err-livraison'); if (!e) return true;
  const npa = npaNet($('#npa')?.value); const pays = $('#pays')?.value || 'Suisse';
  const hors = livraison === 'express' && (npa.length >= 4 || pays !== 'Suisse') && (pays !== 'Suisse' || !zonesExpress().includes(npa));
  e.innerHTML = hors ? `L’Express est réservé à Genève (NPA ${zonesExpress().join(', ')}). Pour cette adresse, la livraison est sur devis : <a class="lien" style="display:inline" href="tel:+41798510079">appelez le +41 79 851 00 79</a> ou <a class="lien" style="display:inline" href="${devisHref(npa, $('#ville')?.value || '')}">écrivez à info@magalai.ch</a>, ou choisissez Rapide ou Standard.` : '';
  return !hors;
}
/** Pause des livraisons (décision du 28/12/2026) : l'avis disparaît tout seul le 8 janvier 2027 */
const avisReprise = () => (Date.now() < Date.parse('2027-01-08T00:00:00+01:00') ? '<p class="avis-reprise" style="margin:.4rem 0;padding:.65rem .8rem;border:1px solid #c9a45c;background:#f4ecdf;color:#6e1423;font-size:.92rem;text-align:center">Votre commande sera livrée à partir du 8 janvier.</p>' : '');
function recap() {
  const lines = S.cartLines(); const sub = S.cartSubtotal(); const sh = S.shipping(livraison, sub, paysChoisi()); const nEc = S.ecrins(); const tEc = S.ecrinsTotal();
  $('#recap').innerHTML = `<h2>Récapitulatif</h2>
    ${lines.map((l) => { const { p, qty } = l; return `<div class="ligne-panier"><a class="vignette" href="${urlProduit(p.slug)}"><img src="${S.imgLigne(l)}" alt="${esc(`Boucles d’oreilles ${p.nom}`)}"></a><div>${nom(p, '1.15rem')}<small>${l.couleur ? `Couleur : <b>${esc(l.couleur)}</b> · ` : ''}× ${qty}</small></div><div class="prix">${money(p.prix * qty)}</div></div>`; }).join('')}
    <div class="tot"><span>Sous-total</span><span>${moneyExact(sub)}</span></div>
    ${nEc ? `<div class="tot"><span>Écrin cadeau × ${nEc}</span><span>${moneyExact(tEc)}</span></div>` : ''}
    ${promo ? `<div class="tot"><span>Code promo ${esc(promo.code)}</span><span>−${moneyExact(remiseAff())}</span></div>` : ''}
    <div class="tot"><span>Livraison ${esc(sh?.nom || '')}</span><span>${sh ? (sh.frais ? moneyExact(sh.frais) : 'offerte') : '—'}</span></div>
    <div class="tot final"><span>Total</span><span>${moneyExact(sub - remiseAff() + (sh?.frais || 0) + tEc)}</span></div>
    ${avisReprise()}
    <p class="aide" style="margin:.8rem 0 0">${icon('gift')} Écrin cadeau en option (${moneyExact(S.ecrinPrix())} l’écrin) : étape 04.</p>`;
  const b = $('#btn-confirmer'); if (b) b.textContent = `Confirmer la commande — ${moneyExact(sub - remiseAff() + (sh?.frais || 0) + tEc)}`;
}

function champ(id, label, { type = 'text', req = true, auto = '', ph = '', extra = '' } = {}) {
  return `<div class="champ" data-champ="${id}"><label for="${id}">${label}${req ? '' : ' <span style="font-weight:400;letter-spacing:.1em;color:var(--gris)">(facultatif)</span>'}</label><input id="${id}" name="${id}" type="${type}" ${req ? 'required' : ''} autocomplete="${auto}" placeholder="${ph}" ${extra}><span class="err" role="alert"></span></div>`;
}

const INDICATIFS = [['CH', '+41', '79 000 00 00'], ['FR', '+33', '6 00 00 00 00'], ['LI', '+423', '791 00 00'], ['DE', '+49', '151 0000 0000'], ['IT', '+39', '312 000 0000'], ['AT', '+43', '660 000 0000'], ['BE', '+32', '470 00 00 00'], ['LU', '+352', '621 000 000'], ['ES', '+34', '612 00 00 00'], ['PT', '+351', '912 000 000'], ['GB', '+44', '7400 000000'], ['US', '+1', '202 555 0100'], ['CI', '+225', '07 00 00 00 00'], ['GH', '+233', '24 000 0000']];
function champTel() {
  return `<div class="champ" data-champ="tel"><label for="tel">Téléphone <span style="font-weight:400;letter-spacing:.1em;color:var(--gris)">(facultatif)</span></label>
    <div class="tel-ligne"><select id="tel-ind" aria-label="Indicatif téléphonique" autocomplete="off">${INDICATIFS.map(([p, i]) => `<option value="${i}">${p} ${i}</option>`).join('')}</select><input id="tel" name="tel" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="${INDICATIFS[0][2]}"></div><span class="err" role="alert"></span></div>`;
}
/** numéro complet (indicatif + numéro) ; un numéro saisi avec « + » ou « 00 » est gardé tel quel */
function telComplet() {
  const brut = ($('#tel')?.value || '').trim(); if (!brut) return '';
  if (/^(\+|00)/.test(brut)) return brut.replace(/^00/, '+');
  let num = brut.replace(/[^\d]/g, ''); if ($('#tel-ind').value !== '+225') num = num.replace(/^0+/, ''); return num ? `${$('#tel-ind').value} ${num}` : '';
}
/** si le numéro est écrit avec son indicatif (« +33 6 12… »), on règle le menu et on garde le reste dans la case */
function rangeTel() {
  const t = $('#tel'); if (!t) return; const m = t.value.trim().replace(/^00/, '+');
  if (!m.startsWith('+')) return;
  const ind = INDICATIFS.map((x) => x[1]).sort((a, b) => b.length - a.length).find((i) => m.replace(/\s/g, '').startsWith(i));
  if (!ind) return;
  let reste = m.slice(1), n = ind.length - 1; while (n > 0 && reste) { if (/\d/.test(reste[0])) n--; reste = reste.slice(1); }
  $('#tel-ind').value = ind; t.value = (ind === '+225' ? reste.replace(/^[\s().-]*/, '') : reste.replace(/^[\s().-]*0?(?=\d)/, '')).trim();
  majPhTel();
}
function majPhTel() { const t = $('#tel'); const x = INDICATIFS.find((i) => i[1] === $('#tel-ind').value); if (t && x) t.placeholder = x[2]; }

function render() {
  if (!S.cartCount()) return vide();
  const g = S.state.cadeau;
  wrap.innerHTML = `<div class="commande">
  <form id="form-commande" novalidate>
    ${S.state.cat.mode === 'statique' ? `<div class="bandeau-demo"><b>Commande en ligne bientôt disponible.</b> Sur cette version du site, aucune commande n’est enregistrée : écrivez-nous à <a class="lien" style="display:inline" href="mailto:info@magalai.ch">info@magalai.ch</a> et nous vous réservons la pièce.</div>` : (payMode === 'demo' ? `<div class="bandeau-demo"><b>Mode démonstration</b> — aucun vrai paiement n’est prélevé. Les e-mails sont rangés dans le dossier <code>outbox/</code> tant que la boîte info@magalai.ch n’est pas activée.</div>` : '')}
    <section class="etape"><h2><b>01</b> Vos coordonnées</h2>
      ${champ('email', 'E-mail', { type: 'email', auto: 'email', ph: 'prenom@exemple.ch' })}
      <div class="ligne2">${champ('prenom', 'Prénom', { auto: 'given-name' })}${champ('nom', 'Nom', { auto: 'family-name' })}</div>
      ${champTel()}
      <p class="aide" style="margin:0">Le téléphone est indispensable pour une livraison Express (le coursier vous appelle) ou si vous choisissez le reçu par SMS.</p>
      <div class="canal-recu" style="margin-top:1.2rem"><b style="display:block;margin-bottom:.5rem">Comment souhaitez-vous recevoir votre reçu ?</b>
        <div class="liv-choix" role="radiogroup" aria-label="Canal du reçu de commande">
          <label class="liv-carte"><input type="radio" name="canal" value="email" checked>${icon('mail')}<span><b>Par e-mail</b><small>Reçu détaillé et lien de suivi.</small></span></label>
          <label class="liv-carte"><input type="radio" name="canal" value="sms">${icon('phone')}<span><b>Par SMS</b><small>Récapitulatif court et lien de suivi sur votre téléphone.</small></span></label></div>
        <label class="interrupteur" style="margin-top:.8rem"><input type="checkbox" id="promo"><span id="promo-txt"></span></label>
        <p class="aide" style="margin:.4rem 0 0">Facultatif. Désinscription possible à tout moment, sur simple demande à info@magalai.ch.</p></div>
      <label class="retenir"><input type="checkbox" id="retenir" checked><span>Retenir mes coordonnées sur cet appareil pour la prochaine fois<small>Enregistrées dans votre navigateur seulement. Décochez pour les effacer.</small></span></label></section>
    <section class="etape"><h2><b>02</b> Adresse de livraison</h2>
      <p class="aide" style="margin:-.3rem 0 1rem">À la maison ou au bureau : indiquez le lieu où vous serez le jour de la livraison.</p>
      ${champ('rue', 'Rue et numéro', { auto: 'address-line1' })}${champ('complement', 'Société, étage, code d’accès', { auto: 'address-line2', req: false })}
      <div class="ligne3">${champ('npa', 'NPA', { auto: 'postal-code', extra: 'inputmode="numeric"' })}${champ('ville', 'Ville', { auto: 'address-level2' })}</div>
      <div class="champ" data-champ="pays"><label for="pays">Pays</label><select id="pays" autocomplete="country-name"><option>Suisse</option><option>France</option><option>Liechtenstein</option><option>Côte d’Ivoire</option><option>Ghana</option></select><span class="err" role="alert"></span></div>
      <p class="aide" style="margin:0">Livraison offerte en Suisse uniquement. Autre pays : livraison sur offre, écrivez à info@magalai.ch.</p></section>
    <section class="etape"><h2><b>03</b> Livraison</h2>
      <div class="liv-choix" role="radiogroup" aria-label="Mode de livraison">${L.map((m) => { const sh = S.shipping(m.id); return `<label class="liv-carte${m.vedette ? ' vedette' : ''}">${m.vedette ? '<span class="ruban">Le jour même</span>' : ''}<input type="radio" name="livraison" value="${m.id}" ${m.id === livraison ? 'checked' : ''}>${icon(iconeLiv[m.id] || 'truck')}<span><b>${esc(m.nom)} · ${esc(m.delai)}</b><small>${esc(m.note || '')}</small></span><span class="px" data-px="${m.id}">${sh.frais ? moneyExact(sh.frais) : 'Offerte'}</span></label>`; }).join('')}</div>
      <p class="aide" style="margin:.8rem 0 0">Express (CHF 15, le jour même) : Genève, NPA <b>${zonesExpress().join(', ').replace('1203, 1204, 1205, 1206, 1207, 1208', '1203 à 1208')}</b>. Autre adresse : livraison sur devis — <a class="lien" style="display:inline" href="tel:+41798510079">appelez le +41 79 851 00 79</a> ou <a class="lien" style="display:inline" href="${devisHref()}">écrivez à info@magalai.ch</a>.</p>
      <p class="err" id="err-livraison" role="alert" style="color:#a5221f;margin:.5rem 0 0"></p></section>
    <section class="etape"><h2><b>04</b> Un cadeau ?</h2>
      <div class="ecrin-choix"><div><b>Écrin cadeau MAGALAÏ</b><small>${moneyExact(S.ecrinPrix())} l’écrin — écrin texturé et pochette en velours. Un écrin par paire au maximum.</small></div><div class="qte-mini" role="group" aria-label="Quantité d’écrins cadeau"><button type="button" data-ecrin="-1" aria-label="Retirer un écrin cadeau">−</button><span id="ecrin-n" aria-live="polite">${S.ecrins()}</span><button type="button" data-ecrin="1" aria-label="Ajouter un écrin cadeau">+</button></div></div>
      <div class="cadeau-bloc ${g.actif ? 'on' : ''}" id="cadeau"><label class="interrupteur"><input type="checkbox" id="cadeau-actif" ${g.actif ? 'checked' : ''}><span><b>C’est pour offrir</b><br><small>Prix non indiqué dans le colis, message personnel glissé avec la pièce.</small></span></label>
        <div class="detail"><div class="champ"><label for="cadeau-msg">Votre message</label><textarea id="cadeau-msg" maxlength="400" placeholder="Pour toi, parce que chaque boucle d’oreilles raconte une histoire…">${esc(g.message || '')}</textarea></div><div class="champ"><label for="cadeau-de">Signé</label><input id="cadeau-de" maxlength="80" value="${esc(g.de || '')}" placeholder="Camille"></div></div></div></section>
    <section class="etape"><h2><b>05</b> Paiement</h2>
      <div class="champ code-promo" id="code-promo"><label for="code-promo-in">Code promo <span style="font-weight:400;letter-spacing:.1em;color:var(--gris)">(facultatif)</span></label>
        <div style="display:flex;gap:.6rem"><input id="code-promo-in" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" style="flex:1;text-transform:uppercase" value="${esc(promo?.code || '')}" ${promo ? 'readonly' : ''}>
          <button class="btn" type="button" id="code-promo-btn">${promo ? 'Retirer' : 'Appliquer'}</button></div>
        <p class="aide" id="code-promo-msg" role="status" style="margin:.4rem 0 0;${promo ? 'color:#1f7a3a' : ''}">${promo ? `Code ${esc(promo.code)} appliqué : ${esc(promo.libelle)} sur vos pièces.` : ''}</p></div>
      <div class="liv-choix">
        ${payMode !== 'demo' ? '' : `<label class="liv-carte"><input type="radio" name="paiement" value="demo" checked>${icon('sparkle')}<span><b>Paiement de démonstration</b><small>Simule un paiement réussi — aucun débit.</small></span><span class="px"></span></label>`}
        ${payMode === 'stripe' ? `<label class="liv-carte"><input type="radio" name="paiement" value="stripe" checked>${icon('check')}<span><b>Carte bancaire ou TWINT</b><small>Paiement sécurisé sur la page de notre partenaire Stripe, à l’étape suivante. Votre commande part dès réception du paiement.</small></span><span class="px"></span></label>` : `<label class="liv-carte"><input type="radio" name="paiement" value="twint" ${payMode !== 'demo' ? 'checked' : ''}>${icon('phone')}<span><b>TWINT</b><small>Les instructions s’affichent à la confirmation. Votre commande part dès réception du paiement.</small></span><span class="px"></span></label>`}</div></section>
    <p class="err" id="err-global" role="alert" style="color:#a5221f"></p>
    <button class="btn plein" id="btn-confirmer" type="submit" ${S.state.cat.mode === 'statique' ? 'disabled' : ''}>Confirmer la commande</button>
    <p class="aide" style="text-align:center;margin-top:.8rem">En confirmant, vous acceptez les <a class="lien" style="display:inline" href="${urlPage('infos')}">conditions de vente</a>.</p>
  </form>
  <aside class="recap" id="recap" aria-label="Récapitulatif"></aside></div>`;
  recap(); bind();
}

function majPromo() {
  const sms = $('input[name="canal"]:checked')?.value === 'sms';
  const t = $('#promo-txt'); if (t) t.innerHTML = sms ? '<b>Oui, je souhaite recevoir les nouveautés et offres MAGALAÏ par SMS</b>' : '<b>Oui, je souhaite recevoir les nouveautés, offres et la newsletter MAGALAÏ par e-mail</b>';
  const l = $('#err-canal'); if (l) l.textContent = '';
}

/** Redessine la page en gardant ce que la cliente a déjà saisi (champs, cases, menus) */
function renderGarde() {
  const saisies = $$('#form-commande [id]').filter((x) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(x.tagName) && x.id !== 'code-promo-in').map((x) => [x.id, x.type === 'checkbox' ? x.checked : x.value]);
  const canal = $('input[name="canal"]:checked')?.value;
  render();
  for (const [id, v] of saisies) { const x = $('#' + id); if (x) { if (x.type === 'checkbox') x.checked = v; else x.value = v; } }
  if (canal) { const r = $(`input[name="canal"][value="${canal}"]`); if (r) r.checked = true; }
  $('#cadeau')?.classList.toggle('on', !!$('#cadeau-actif')?.checked); majPromo(); majPhTel(); verifZone();
}
/** Applique ou retire le code promo saisi (aperçu serveur) ; le total et le bouton se mettent à jour */
async function codePromo() {
  const msg = $('#code-promo-msg'); const inp = $('#code-promo-in'); const btn = $('#code-promo-btn');
  if (promo) { promo = null; renderGarde(); return; }
  const code = inp.value.trim(); if (!code) { msg.style.color = '#a5221f'; msg.textContent = 'Saisissez un code promo.'; return; }
  btn.disabled = true; msg.style.color = ''; msg.textContent = 'Vérification…';
  try { const r = await verifierCodePromo(code, lignesPanier(), ($('#email')?.value || '').trim()); promo = { code: r.code, libelle: r.libelle, remise: r.remise }; renderGarde(); }
  catch (er) { btn.disabled = false; msg.style.color = '#a5221f'; msg.textContent = er.message || 'Ce code promo n’est pas valide.'; }
}
function bind() {
  $('#code-promo-btn').addEventListener('click', codePromo); $('#code-promo-in').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); codePromo(); } });
  $$('input[name="canal"]').forEach((r) => r.addEventListener('change', majPromo)); majPromo();
  $$('input[name="livraison"]').forEach((r) => r.addEventListener('change', () => { livraison = r.value; sessionStorage.setItem('mg.liv', livraison); recap(); verifZone(); }));
  $('#npa').addEventListener('input', verifZone); $('#pays').addEventListener('change', majPays);
  const cad = $('#cadeau'); $('#cadeau-actif').addEventListener('change', (e) => { cad.classList.toggle('on', e.target.checked); S.setCadeau({ actif: e.target.checked }); });
  $('#cadeau-msg').addEventListener('input', (e) => S.setCadeau({ message: e.target.value })); $('#cadeau-de').addEventListener('input', (e) => S.setCadeau({ de: e.target.value }));
  if (!cartLie) { cartLie = true; S.on('cart', () => { if (!S.cartCount()) vide(); else { if (promo) { verifierCodePromo(promo.code, lignesPanier(), ($('#email')?.value || '').trim()).then((r) => { promo = { code: r.code, libelle: r.libelle, remise: r.remise }; recap(); }).catch(() => { promo = null; renderGarde(); }); } recap(); const n = $('#ecrin-n'); if (n) n.textContent = S.ecrins(); } }); }
  $('#tel-ind').addEventListener('change', majPhTel); $('#tel').addEventListener('change', rangeTel);
  const connu = Profil.remplirCommande(); rangeTel(); if (connu) majPays();   // coordonnées retenues lors d’une commande précédente
  $('#form-commande').addEventListener('submit', submit);
}

function erreurs(map) {
  $$('.champ').forEach((c) => { c.classList.remove('invalide'); const e = c.querySelector('.err'); if (e) e.textContent = ''; });
  let first = null;
  for (const [k, msg] of Object.entries(map || {})) {
    const id = k.replace(/^(client|adresse)\./, ''); const c = $(`[data-champ="${id}"]`);
    if (c) { c.classList.add('invalide'); c.querySelector('.err').textContent = msg; first ||= c; } else if (k === 'livraison') $('#err-livraison').textContent = msg;
  }
  first?.querySelector('input')?.focus();
}

async function submit(e) {
  e.preventDefault();
  const v = (id) => ($('#' + id)?.value || '').trim();
  const local = {};
  if (!v('prenom')) local.prenom = 'Prénom requis'; if (!v('nom')) local.nom = 'Nom requis';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v('email'))) local.email = 'E-mail invalide';
  if (!v('rue')) local.rue = 'Adresse requise'; if (!v('npa') && !SANS_NPA.includes(paysChoisi())) local.npa = 'NPA requis'; if (!v('ville')) local.ville = 'Ville requise';
  const telNum = telComplet().replace(/\D/g, '');
  if (livraison === 'express' && telNum.length < 9) local.tel = 'Téléphone requis pour la livraison Express';
  const canalRecu = $('input[name="canal"]:checked')?.value === 'sms' ? 'sms' : 'email';
  if (canalRecu === 'sms' && telNum.length < 9) local.tel = 'Numéro de téléphone requis pour recevoir le reçu par SMS';
  erreurs(local); $('#err-global').textContent = '';
  if (!verifZone()) { $('#err-global').textContent = 'Cette adresse est hors de la zone Express : demandez un devis de livraison (appelez le +41 79 851 00 79 ou écrivez à info@magalai.ch) ou choisissez un autre mode.'; return; }
  if (Object.keys(local).length) { $('#err-global').textContent = 'Merci de compléter les champs en rouge.'; return; }
  if ($('#retenir')?.checked) Profil.enregistrer({ email: v('email'), prenom: v('prenom'), nom: v('nom'), tel: telComplet(), rue: v('rue'), complement: v('complement'), npa: v('npa'), ville: v('ville'), pays: $('#pays').value }); else Profil.oublier();
  const btn = $('#btn-confirmer'); btn.disabled = true; btn.textContent = 'Enregistrement…';
  const g = S.state.cadeau;
  const payload = {
    client: { prenom: v('prenom'), nom: v('nom'), email: v('email'), tel: telComplet(), canalRecu, promo: !!$('#promo')?.checked },
    adresse: { rue: v('rue'), complement: v('complement'), npa: npaNet(v('npa')), ville: v('ville'), pays: $('#pays').value },
    lang: document.documentElement.lang || 'fr', livraison, paiement: $('input[name="paiement"]:checked')?.value || '',   // vide : le serveur applique le mode configuré (TWINT hors démo)
    ...(promo ? { codePromo: promo.code } : {}), ecrins: S.ecrins(), cadeau: { actif: g.actif, message: g.message, de: g.de }, lignes: S.state.cart.map((l) => ({ slug: l.slug, qty: l.qty, ...(l.couleur ? { couleur: l.couleur } : {}) })),
  };
  try {
    const r = await envoyerCommande(payload);
    S.clearCart();
    if (r.paiement?.url) { location.href = r.paiement.url; return; }   // Stripe : page de paiement sécurisée (carte / TWINT), puis retour sur la confirmation
    location.href = `${urlPage('merci')}?n=${encodeURIComponent(r.commande.numero)}&t=${encodeURIComponent(r.token || 'demo')}`;
  } catch (er) {
    btn.disabled = false; recap();
    const d = er.data || {};
    if (d.champs?.manque) {
      for (const m of d.champs.manque) { S.majStock(m.slug, m.disponible ?? 0); S.rabote(m.slug, m.disponible ?? 0); }
      $('#err-global').textContent = `Certaines pièces ne sont plus disponibles en quantité suffisante : ${d.champs.manque.map((m) => `${m.nom || m.slug} (${m.disponible ?? 0} restant)`).join(', ')}. Votre panier a été mis à jour.`;
      render();
    } else if (d.champs?.couleurEpuisee) { const c = d.champs.couleurEpuisee; S.removeFromCart(c.slug, c.couleur); $('#err-global').textContent = `${er.message} Elle a été retirée de votre panier.`; render(); }
    else if (d.champs?.codePromo) { promo = null; renderGarde(); $('#code-promo-msg').style.color = '#a5221f'; $('#code-promo-msg').textContent = `${er.message} Le code a été retiré : vérifiez le total puis confirmez.`; $('#err-global').textContent = ''; }
    else if (d.champs) { erreurs(d.champs); $('#err-global').textContent = er.message; } else $('#err-global').textContent = er.message || 'Une erreur est survenue, réessayez.';
  }
}

render();
