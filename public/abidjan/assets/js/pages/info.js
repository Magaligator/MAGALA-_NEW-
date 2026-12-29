// Pages d'information : livraison, histoire, contact, occasions, légales, 404
import { initLayout } from '../layout.js';
import * as S from '../store.js';
import { envoyerContact, asset } from '../api.js';
import { icon } from '../icons.js';
import { esc, $, $$, money, nom, colNom, carte, urlPage, urlBoutique, urlCollection, urlProduit, reveal, toast } from '../ui.js';

const page = document.body.dataset.page;
await initLayout({ active: page });

// liens relatifs → bonnes URLs (serveur ou aperçu statique)
$$('main a[href]').forEach((a) => {
  const h = a.getAttribute('href'); const m = /^(\.\/|boutique|livraison|histoire|contact|infos|occasions|vente-privee|retour)(\?[^#]*)?(#.*)?$/.exec(h || '');
  if (m) a.href = urlPage(m[1] === './' ? 'index' : m[1], (m[2] || '') + (m[3] || ''));
});

const ico = { express: 'bolt', rapide: 'clock', standard: 'truck' };
const COLTINT = { essentielles: '#F3EBDD', eclatantes: '#F6E6E4', precieuses: '#F1E9D6', nomades: '#EFDCC8', audacieuses: '#F2E1DA' };
const colSvg = colNom;
const dispo = (arr) => arr.filter((p) => p.stock > 0);
const best = (arr, n) => dispo(arr).sort((a, b) => (b.vedette - a.vedette) || (b.nouveau - a.nouveau)).slice(0, n);

if (page === 'livraison') {
  // les trois modes sont des options cliquables ; le choix est mémorisé et repris à la commande (sessionStorage « mg.liv »)
  const L = S.livraisons();
  let choix = sessionStorage.getItem('mg.liv'); if (!L.some((m) => m.id === choix)) choix = (L.find((m) => m.vedette) || L[0])?.id;
  const zone = $('#liv-cartes');
  const dessiner = () => {
    zone.setAttribute('role', 'radiogroup'); zone.setAttribute('aria-label', 'Choisir un mode de livraison');
    zone.innerHTML = L.map((m) => `<button type="button" role="radio" aria-checked="${m.id === choix}" data-mode="${esc(m.id)}" class="liv-grand liv-opt${m.vedette ? ' vedette' : ''}${m.id === choix ? ' choisi' : ''}">${m.vedette ? '<span class="ruban">Le jour même</span>' : ''}<span class="liv-coche" aria-hidden="true">✓</span>${icon(ico[m.id] || 'truck')}<h3>${esc(m.nom)}</h3><p><b>${esc(m.delai)}</b></p><div class="px">${money(m.prix)}</div><p>${esc(m.note || '')}</p><span class="liv-etat">${m.id === choix ? 'Mode choisi' : 'Choisir ce mode'}</span></button>`).join('');
    const m = L.find((x) => x.id === choix);
    $('#liv-recap').innerHTML = m ? `<p>Votre mode de livraison : <b>${esc(m.nom)}</b> — ${esc(m.delai)} · ${money(m.prix)}${m.gratuitDes ? ` (offerte dès ${money(m.gratuitDes)})` : ''}</p><a class="btn" href="${S.cartCount() ? urlPage('commande') : urlBoutique()}">${S.cartCount() ? 'Commander avec ce mode' : 'Choisir mes boucles d’oreilles'}</a>` : '';
  };
  zone.addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (!b) return; choix = b.dataset.mode; sessionStorage.setItem('mg.liv', choix); dessiner(); zone.querySelector(`[data-mode="${choix}"]`)?.focus(); });
  zone.addEventListener('keydown', (e) => { const i = L.findIndex((m) => m.id === choix); const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); choix = L[(i + d + L.length) % L.length].id; sessionStorage.setItem('mg.liv', choix); dessiner(); zone.querySelector(`[data-mode="${choix}"]`)?.focus(); });
  dessiner();
}
if (page === 'histoire') {
  $('#histoire-cols').innerHTML = S.collections().map((c, i) => { const p = S.produits().find((x) => x.collection === c.id && x.vedette) || S.parCollection(c.id)[0];
    return `<a class="col-carte rev d${i}" href="${urlCollection(c.id)}" style="--tint:${COLTINT[c.id]}"><div class="arche">${p ? `<img src="${asset(p.images[0].src)}" alt="Boucles d’oreilles ${esc(p.nom)}" loading="lazy">` : ''}</div><div>${colSvg(c, 'clamp(1.8rem,2.6vw,2.4rem)')}<small>${esc(c.accroche)}</small></div><p>${esc(c.texte)}</p></a>`; }).join('');
}
if (page === 'contact') {
  const c = S.state.cat.contact || {};
  if (c.email) { const a = $('#c-mail-lien'); a.href = 'mailto:' + c.email; a.textContent = c.email; }
  $('#form-contact').addEventListener('submit', async (e) => {
    e.preventDefault(); const v = (id) => $('#' + id).value.trim(); let ok = true;
    for (const [id, test, msg] of [['c-nom', (x) => x, 'Votre nom, s’il vous plaît'], ['c-mail', (x) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(x), 'E-mail invalide'], ['c-msg', (x) => x, 'Écrivez-nous quelques mots']]) {
      const f = $(`[data-champ="${id}"]`); const good = test(v(id)); f.classList.toggle('invalide', !good); f.querySelector('.err').textContent = good ? '' : msg; ok &&= !!good;
    }
    if (!ok) return;
    try { const r = await envoyerContact({ nom: v('c-nom'), email: v('c-mail'), sujet: v('c-sujet'), message: v('c-msg') }); $('#c-retour').textContent = r?.mailto ? 'Votre messagerie s’ouvre avec votre message : il ne reste qu’à l’envoyer.' : 'Merci, votre message est bien parti. Nous vous répondons très vite.'; if (!r?.mailto) e.target.reset(); } catch { $('#c-retour').textContent = 'Une erreur est survenue. Écrivez-nous directement à info@magalai.ch.'; }
  });
}
if (page === 'occasions') {
  const prod = S.produits();
  const sel = (occ, n = 10) => dispo(prod.filter((p) => (p.occasions || []).includes(occ))).sort((a, b) => (b.nouveau - a.nouveau) || (b.vedette - a.vedette)).slice(0, n);
  $('#sel-cadeau').innerHTML = sel('cadeau').map((p) => carte(p)).join(''); $('#sel-soiree').innerHTML = sel('soiree').map((p) => carte(p)).join(''); $('#sel-evenement').innerHTML = sel('evenement').map((p) => carte(p)).join('');
  $('#budgets').innerHTML = [['Moins de 28 400 F CFA', { occasion: 'cadeau', max: 28400 }], ['Moins de 49 700 F CFA', { occasion: 'cadeau', max: 49700 }], ['Moins de 71 000 F CFA', { occasion: 'cadeau', max: 71000 }], ['Pièces d’exception', { occasion: 'cadeau', tri: 'prix-desc' }]].map(([l, q]) => `<a class="puce" href="${urlBoutique(q)}">${l}</a>`).join('');
  const SC = [
    { t: 'Le dîner d’anniversaire', k: 'Soirée', x: 'Une table, des bougies, des rires : des pièces qui accrochent la lumière sans voler la vedette.', occ: 'soiree', f: (p) => ['eclatantes', 'precieuses'].includes(p.collection) },
    { t: 'La grande soirée', k: 'Soirée', x: 'Quand on veut être regardée : volumes sculptés, éventails et éclats de zircon.', occ: 'soiree', f: (p) => ['statement', 'pendantes'].includes(p.type) },
    { t: 'Le mariage d’une amie', k: 'Événement', x: 'Élégantes, précieuses, photogéniques : de l’argent ou du plaqué or 14 carats.', occ: 'evenement', f: (p) => p.collection === 'precieuses' || p.pierre === 'perle' },
    { t: 'Le cocktail professionnel', k: 'Événement', x: 'Discrètes et soignées : elles disent le détail sans le crier.', occ: 'bureau', f: (p) => ['essentielles', 'precieuses'].includes(p.collection) },
    { t: 'Le cadeau de dernière minute', k: 'Cadeau', x: 'Une pochette en velours, un mot de votre main, la livraison à Abidjan : l’oubli devient un geste.', occ: 'cadeau', f: (p) => p.prix <= 49700 },
    { t: 'Le week-end au soleil', k: 'Au quotidien', x: 'Légères, solaires, faciles à glisser dans un sac : les pièces nomades font le voyage avec vous.', occ: 'quotidien', f: (p) => p.collection === 'nomades' || p.type === 'creoles' },
  ];
  $('#scenarios-grille').innerHTML = SC.map((s, i) => { const ps = best(prod.filter((p) => (p.occasions || []).includes(s.occ) && s.f(p)), 3);
    return `<article class="scenario rev d${i % 3}"><div class="ph">${ps.map((p) => `<img src="${S.img(p, 0, 'mini')}" alt="${esc(p.nom)}" loading="lazy">`).join('')}</div><div class="tx"><span class="kicker">${esc(s.k)}</span><h3>${esc(s.t)}</h3><p>${esc(s.x)}</p><p style="font-size:.9rem">${ps.map((p) => `<a class="lien" style="font-size:.72rem;margin-right:.9rem" href="${urlProduit(p.slug)}">${esc(p.nom)}</a>`).join('')}</p></div></article>`; }).join('');
}
reveal();
