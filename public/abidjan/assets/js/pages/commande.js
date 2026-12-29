// Commande Abidjan : le panier part par WhatsApp (aucun paiement en ligne, aucune commande enregistrée sur le site)
import { initLayout } from '../layout.js';
import * as S from '../store.js';
import { esc, $, nom, money, urlPage, urlProduit } from '../ui.js';

await initLayout({ active: '' });
const wrap = $('#commande-wrap');
const champ = (id, label, extra = '') => `<div class="champ"><label for="${id}">${label}</label><input id="${id}" name="${id}" ${extra}></div>`;
function render() {
  const lines = S.cartLines();
  if (!lines.length) { wrap.innerHTML = `<div class="aucun"><span class="italique">Votre panier est vide</span><p>Choisissez d’abord une ou plusieurs pièces.</p><a class="btn" href="${urlPage('boutique')}">Découvrir la boutique</a></div>`; return; }
  const total = S.cartSubtotal() + S.ecrinsTotal();
  wrap.innerHTML = `<div style="max-width:34rem;margin:0 auto">
    ${lines.map((l) => `<div class="ligne-panier"><a class="vignette" href="${urlProduit(l.p.slug)}"><img src="${S.imgLigne(l)}" alt="${esc(l.p.nom)}"></a><div>${nom(l.p, '1.15rem')}<small>${l.couleur ? `Couleur : <b>${esc(l.couleur)}</b> · ` : ''}× ${l.qty}</small></div><div class="prix">${money(l.p.prix * l.qty)}</div></div>`).join('')}
    ${S.ecrins() ? `<div class="total-ligne"><span>Écrin cadeau × ${S.ecrins()}</span><b>${money(S.ecrinsTotal())}</b></div>` : ''}
    <div class="total-ligne total-final"><span>Total hors livraison</span><b>${money(total)}</b></div>
    <form id="wa">${champ('prenom', 'Prénom', 'required autocomplete="given-name"')}${champ('tel', 'Téléphone', 'required type="tel" autocomplete="tel"')}${champ('quartier', 'Commune / quartier à Abidjan', 'required')}
    <button class="btn plein" type="submit">Envoyer ma commande par WhatsApp</button></form></div>`;
  $('#wa').addEventListener('submit', (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    const articles = S.cartLines().map((l) => `- ${l.p.nom}${l.couleur ? ` (${l.couleur})` : ''} × ${l.qty} : ${money(l.p.prix * l.qty)}`).join('\n');
    const texte = `Bonjour MAGALAÏ, je souhaite commander (Abidjan) :\n${articles}${S.ecrins() ? `\n- Écrin cadeau × ${S.ecrins()} : ${money(S.ecrinsTotal())}` : ''}\nTotal hors livraison : ${money(S.cartSubtotal() + S.ecrinsTotal())}\n\n${f.get('prenom')} · ${f.get('tel')}\n${f.get('quartier')}`;
    window.open(`https://wa.me/41798510079?text=${encodeURIComponent(texte)}`, '_blank', 'noopener');
  });
}
S.on?.('cart', render);
render();
