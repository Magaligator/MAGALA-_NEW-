// Confirmation de commande
import { initLayout } from '../layout.js';
import * as S from '../store.js';
import { lireCommande, asset } from '../api.js';
import { esc, $, money, moneyExact, urlPage, qs } from '../ui.js';

await initLayout({ active: '' });
const wrap = $('#merci-wrap');
const P = qs();
try {
  const { commande: c, paiement } = await lireCommande(P.get('n') || '', P.get('t') || '');
  const liv = S.livraisons().find((x) => x.id === c.livraison);
  const attente = c.statut === 'en_attente_paiement';
  wrap.innerHTML = `<div class="merci">
    <span class="kicker centre">Commande enregistrée</span>
    <h1 style="margin:.8rem 0">Merci, <em>${esc(c.client?.prenom || '')}</em></h1>
    <p class="numero">${esc(c.numero)}</p>
    <p class="chapo">${attente ? 'Votre commande sera préparée dès réception de votre paiement.' : 'Votre paiement est bien reçu. Nous préparons votre colis avec soin.'}</p>
    <div class="recap-cmd">
      ${c.lignes.map((l) => `<div class="tot" style="display:flex;justify-content:space-between;padding:.3rem 0"><span>${esc(l.nom)} × ${l.qty}</span><span>${money(l.prix * l.qty)}</span></div>`).join('')}
      ${c.ecrins ? `<div class="tot" style="display:flex;justify-content:space-between;padding:.3rem 0"><span>Écrin cadeau × ${c.ecrins}</span><span>${moneyExact(c.ecrins * (c.ecrinPrix || 0))}</span></div>` : ''}
      <div class="tot" style="display:flex;justify-content:space-between;padding:.3rem 0"><span>Livraison ${esc(liv?.nom || c.livraison)} (${esc(liv?.delai || '')})</span><span>${c.frais ? moneyExact(c.frais) : 'offerte'}</span></div>
      <div class="tot final" style="display:flex;justify-content:space-between;border-top:1px solid var(--ligne);margin-top:.5rem;padding-top:.8rem;font-weight:700;font-size:1.2rem"><span>Total</span><span>${moneyExact(c.total)}</span></div>
    </div>
    ${attente && c.paiement === 'twint' ? `<div class="bandeau-demo" style="text-align:left"><b>Pour finaliser : TWINT</b> au <b>${esc(paiement?.twint || '')}</b> avec le numéro <b>${esc(c.numero)}</b> en message. La préparation démarre dès réception.</div>` : ''}
    ${c.paiement === 'demo' ? `<div class="bandeau-demo" style="text-align:left"><b>Démonstration</b> — aucun paiement réel n’a été effectué ; un e-mail de confirmation a été rangé dans <code>outbox/</code> (la boîte info@magalai.ch n’est pas encore active).</div>` : ''}
    ${c.client?.canalRecu === 'sms' ? `<p class="italique">Votre reçu vous est envoyé par SMS au numéro indiqué.</p>` : `<p class="italique">Votre reçu vous est envoyé par e-mail.</p>`}
    ${c.livraison === 'express' ? `<p class="italique" style="color:var(--bordeaux)">Votre coursier Express vous appellera avant de se présenter.</p>` : ''}
    <img class="photo-fill" src="${asset('assets/img/packaging/ecrin-photo-700.webp')}" alt="Sac cadeau, écrin texturé et pochette en velours bordeaux MAGALAÏ, estampés or" style="width:min(100%,360px);aspect-ratio:4/3;border-radius:4px;margin:1.5rem auto 0" loading="lazy">
    <p style="margin-top:2rem"><a class="btn" href="${urlPage('boutique')}">Continuer ma visite</a></p></div>`;
} catch {
  wrap.innerHTML = `<div class="aucun"><span class="italique">Commande introuvable</span><p>Le lien est peut-être incomplet.</p><a class="btn" href="${urlPage('boutique')}">Retour à la boutique</a></div>`;
}
