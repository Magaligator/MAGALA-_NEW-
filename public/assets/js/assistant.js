// Assistance MAGALAÏ : bulle de discussion + bouton « Appeler ».
// L'assistante répond à partir des informations de la boutique (livraison, écrin cadeau, échanges, contact) et cherche des pièces dans le catalogue
// avec la même recherche en langage naturel que la loupe. Elle n'envoie rien à un service externe ; en cas de doute, elle propose d'appeler ou d'écrire.
// Actif seulement sur les pages qui chargent ambiance.css (boutique) : ni la visite 3D, ni les maquettes, ni la vente privée.
import * as S from './store.js';
import { search, EXEMPLES } from './search.js';
import { icon } from './icons.js';
import { esc, moneyExact, urlProduit, urlPage, urlBoutique } from './ui.js';

if (document.querySelector('link[href*="ambiance.css"]') && document.body.dataset.assistant !== 'off') {
  const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = new URL('../css/assistant.css', import.meta.url).href; document.head.appendChild(link);

  const reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const cfg = () => S.state.cat || {};
  const contact = () => ({ tel: '+41 79 851 00 79', email: 'info@magalai.ch', instagram: 'magalal_bouclesdoreilles', ...(cfg().contact || {}) });
  const telHref = () => 'tel:' + contact().tel.replace(/\s/g, '');
  const seuil = () => moneyExact(S.seuilGratuit() ?? 49.9);
  const ecrin = () => moneyExact(S.ecrinPrix());
  const jours = () => cfg().retours?.jours ?? 3;
  const livraisons = () => (S.livraisons?.() || []);

  // ---------------------------------------------------------------- les réponses (HTML court, valeurs lues dans la boutique)
  const liens = () => {
    const c = contact();
    return `<span class="as-actions"><a class="as-act" href="${telHref()}">${icon('phone')} Appeler ${esc(c.tel)}</a><a class="as-act" href="mailto:${esc(c.email)}">${icon('mail')} ${esc(c.email)}</a><a class="as-act" href="https://www.instagram.com/${esc(c.instagram)}" target="_blank" rel="noopener">${icon('instagram')} @${esc(c.instagram)}</a></span>`;
  };
  const R = {
    accueil: () => 'Bonjour, je suis l’assistante MAGALAÏ. Je peux vous renseigner sur la livraison, l’écrin cadeau, les échanges, ou vous aider à trouver une paire. Que souhaitez-vous savoir ?',
    livraison: () => {
      const L = livraisons();
      const ligne = (id, txt) => { const m = L.find((x) => x.id === id); return m ? `<li><b>${esc(m.nom)}</b> · ${esc(m.delai)} · ${moneyExact(m.prix)}${m.gratuitDes != null ? ` (offerte dès ${moneyExact(m.gratuitDes)})` : ''}${txt ? ' — ' + txt : ''}</li>` : ''; };
      return `Trois vitesses au choix :<ul>${ligne('express', 'chez vous ou à votre bureau, commande passée avant midi')}${ligne('rapide', '')}${ligne('standard', '')}</ul>La livraison <b>Standard est offerte dès ${seuil()}</b> d’achat. <a href="${urlPage('livraison')}">Tout savoir sur la livraison</a>`;
    },
    express: () => `L’<b>Express</b> est livré <b>le jour même, chez vous ou à votre bureau</b> pour ${moneyExact((livraisons().find((x) => x.id === 'express') || { prix: 15 }).prix)} : commandez <b>avant midi</b> (jours ouvrés). Passé midi, la commande part le jour ouvré suivant.`,
    gratuite: () => `La livraison <b>Standard est offerte dès ${seuil()}</b> d’achat (3 à 5 jours ouvrés). Express et Rapide restent payants. Le panier vous indique combien il manque pour l’obtenir.`,
    ecrin: () => `L’<b>écrin cadeau MAGALAÏ</b> coûte <b>${ecrin()}</b> l’écrin (écrin texturé et pochette en velours). Vous l’ajoutez dans le panier ou à l’étape « Un cadeau ? » de la commande, avec un écrin par paire au maximum. Pour offrir, vous pouvez aussi joindre un message : le prix n’apparaît pas dans le colis.`,
    echange: () => `Les <b>échanges sont acceptés sous ${jours()} jours</b> après réception. Par mesure d’hygiène, la pièce doit être intacte, non portée et dans son emballage d’origine. Écrivez-nous à <a href="mailto:${esc(contact().email)}">${esc(contact().email)}</a> : nous trouvons toujours une solution.`,
    paiement: () => 'Vous choisissez votre mode de paiement à la dernière étape de la commande. Si une question reste sans réponse, appelez-nous : nous vous guidons.',
    suivi: () => `Un numéro de suivi vous est envoyé par e-mail dès l’expédition (livraisons Rapide et Standard). Pour Express, le coursier vous appelle avant de se présenter : indiquez bien votre téléphone. Une question sur une commande ? ${liens()}`,
    stock: () => 'Chaque fiche indique l’état du stock en direct (« Plus que 2 exemplaires »). Si une pièce est épuisée, elle reste visible, marquée « Épuisée » : chaque pièce est limitée.',
    entretien: () => 'Rangez vos boucles d’oreilles dans leur pochette, à l’abri de l’humidité. Évitez parfums, crèmes, eau de mer ou de piscine, et essuyez-les d’un chiffon doux après le port.',
    matieres: () => `Nos collections : <b>Les Essentielles</b> (boucles faciles à porter au quotidien), <b>Les Éclatantes</b> (zircons et pierres scintillantes), <b>Les Précieuses</b> (argent, plaqué or 14 k, plaqué or rose 14 k ou rhodié), <b>Les Audacieuses</b> (pièces sculptées et affirmées) et <b>Les Nomades</b> (influences africaines, bohèmes ou venues d’ailleurs). <a href="${urlBoutique()}">Voir la boutique</a>`,
    privee: () => 'La vente privée se fait sur invitation. Si vous avez reçu la vôtre, utilisez le bouton « Vente privée » en haut du site (ou le QR code de votre invitation).',
    contact: () => `Nous sommes à votre écoute :${liens()}`,
    inconnu: () => `Je ne suis pas sûre d’avoir bien compris. Essayez avec un prénom, une couleur ou un style (« zircon vert », « créoles dorées », « soirée »), ou parlez directement à l’équipe :${liens()}`,
  };
  const INTENTS = [
    ['express', /express|avant midi|heure limite|jusqu.a quelle heure|le jour meme/],
    ['gratuite', /gratuit|offerte?|49|franco|frais de (port|livraison)/],
    ['livraison', /livr|expedi|colis|delai|express|rapide|standard|recevoir|port\b/],
    ['ecrin', /ecrin|emballage|pochette|coffret|offrir|cadeau/],
    ['echange', /echang|retour|rembours|renvoy|changer|taille|ne me (va|plait)/],
    ['paiement', /paie|payer|twint|carte (bancaire|de credit)|facture|virement/],
    ['suivi', /suivi|ma commande|numero de commande|ou est|tracking/],
    ['stock', /dispo|stock|epuis|rupture|reste|reassort/],
    ['entretien', /entretien|nettoy|allergi|noircit|ternir|rangement/],
    ['matieres', /matiere|collection|difference|essentiels?\b|eclatantes?\b|precieuses?\b|audacieuses?\b|nomades?\b/],
    ['privee', /vente privee|soiree de lancement|invitation/],
    ['contact', /contact|joindre|telephone|appel|appeler|mail|e-mail|ecrire|instagram|parler|conseill|humain|equipe/],
  ];

  // ---------------------------------------------------------------- recherche de pièces (même moteur que la loupe)
  function cherche(q) {
    try {
      const r = search(q, S.produits());
      const items = (r.items || []).slice(0, 3);
      if (!items.length) return null;
      const cartes = items.map((p) => `<a class="as-piece" href="${urlProduit(p.slug)}"><img src="${S.img(p, 0, 'mini')}" alt="${esc(`Boucles d’oreilles ${p.nom}`)}" loading="lazy"><span><b>${esc(p.nom)}</b><small>${esc(S.collection(p.collection)?.nom || '')} · ${moneyExact(p.prix)}</small></span></a>`).join('');
      return `${r.relaxe ? 'Voici des idées proches :' : 'Voici ce que j’ai trouvé :'}<span class="as-pieces">${cartes}</span><a href="${urlBoutique({ q })}">Voir tous les résultats</a>`;
    } catch { return null; }
  }
  function repondre(texte) {
    const t = norm(texte);
    if (/^(bonjour|bonsoir|salut|coucou|hello|hey)\b/.test(t) && t.length < 18) return R.accueil();
    for (const [id, re] of INTENTS) if (re.test(t)) return R[id]();
    return cherche(texte) || R.inconnu();
  }

  // ---------------------------------------------------------------- interface
  const root = document.createElement('div'); root.className = 'as'; root.dataset.page = document.body.dataset.page || '';
  root.innerHTML = `
    <div class="as-lanceurs">
      <a class="as-appel" href="${telHref()}" aria-label="Appeler MAGALAÏ au ${esc(contact().tel)}">${icon('phone')}<span>Appeler</span></a>
      <button type="button" class="as-ouvrir" aria-haspopup="dialog" aria-expanded="false" aria-controls="as-panneau">${icon('chat')}<span>Une question ?</span></button>
    </div>
    <section class="as-panneau" id="as-panneau" role="dialog" aria-label="Assistance MAGALAÏ" hidden>
      <header class="as-tete"><div><b>Assistance MAGALAÏ</b><small>Nous répondons à vos questions</small></div><button type="button" class="as-fermer" aria-label="Fermer l’assistance">${icon('close')}</button></header>
      <div class="as-fil" id="as-fil" role="log" aria-live="polite"></div>
      <div class="as-chips" id="as-chips"></div>
      <form class="as-form" id="as-form" autocomplete="off"><label class="sr-only" for="as-q">Votre question</label><input id="as-q" type="text" maxlength="200" placeholder="Votre question…" enterkeyhint="send"><button type="submit" aria-label="Envoyer">${icon('arrow')}</button></form>
      <footer class="as-pied"><a href="${telHref()}">${icon('phone')} ${esc(contact().tel)}</a><a href="mailto:${esc(contact().email)}">${icon('mail')} ${esc(contact().email)}</a></footer>
    </section>`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);
  const panneau = $('#as-panneau'), fil = $('#as-fil'), chips = $('#as-chips'), ouvrir = $('.as-ouvrir'), champ = $('#as-q');
  let debute = false;

  const bulle = (html, qui) => { const d = document.createElement('div'); d.className = `as-msg ${qui}`; d.innerHTML = html; fil.appendChild(d); fil.scrollTop = fil.scrollHeight; return d; };
  const CHIPS = () => [['Livraison', 'livraison'], [`Offerte dès ${seuil()}`, 'gratuite'], ['Écrin cadeau', 'ecrin'], [`Échanges sous ${jours()} jours`, 'echange'], ['Trouver une paire', 'trouver'], ['Parler à l’équipe', 'contact']];
  function dessineChips(liste = CHIPS()) { chips.innerHTML = liste.map(([l, k]) => `<button type="button" class="as-chip" data-k="${esc(k)}">${esc(l)}</button>`).join(''); }
  function bot(html) {
    if (reduit) return bulle(html, 'bot');
    const t = bulle('<span class="as-pt"><i></i><i></i><i></i></span>', 'bot');
    setTimeout(() => { t.innerHTML = html; fil.scrollTop = fil.scrollHeight; }, 420);
    return t;
  }
  function demander(texte) { bulle(esc(texte), 'moi'); bot(repondre(texte)); }

  function ouvre() {
    panneau.hidden = false; root.classList.add('ouvert'); ouvrir.setAttribute('aria-expanded', 'true');
    if (!debute) { debute = true; bulle(R.accueil(), 'bot'); dessineChips(); }
    setTimeout(() => champ.focus(), 60);
  }
  function ferme() { panneau.hidden = true; root.classList.remove('ouvert'); ouvrir.setAttribute('aria-expanded', 'false'); ouvrir.focus(); }
  ouvrir.addEventListener('click', () => (panneau.hidden ? ouvre() : ferme()));
  $('.as-fermer').addEventListener('click', ferme);
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panneau.hidden) { ferme(); e.stopPropagation(); } });
  $('#as-form').addEventListener('submit', (e) => { e.preventDefault(); const q = champ.value.trim(); if (!q) return; champ.value = ''; demander(q); });
  chips.addEventListener('click', (e) => {
    const b = e.target.closest('.as-chip'); if (!b) return; const k = b.dataset.k;
    if (k === 'trouver') { bulle('Trouver une paire', 'moi'); bot(`Dites-moi ce qui vous plaît : un prénom, une couleur, une matière ou une occasion. Par exemple :`); dessineChips([...(EXEMPLES || []).slice(0, 4).map((x) => [x, 'q:' + x]), ['Retour aux questions', 'menu']]); return; }
    if (k === 'menu') { dessineChips(); return; }
    if (k.startsWith('q:')) { demander(k.slice(2)); dessineChips(); return; }
    bulle(esc(b.textContent), 'moi'); bot(R[k]());
  });
}
