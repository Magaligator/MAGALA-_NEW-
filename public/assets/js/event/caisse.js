// /event/staff/caisse — scanner un pass, encaisser (confirmation manuelle), remettre le paquet
// Rien n'est jamais marqué « payé » sans action explicite de la caissière ; aucune donnée de carte n'est manipulée.
import { boot, api, ApiError, syncClock, connectLive, watchHors, esc, $, chf, heure, METHODE, ETAT_PREP, ETAT_PAIE, ETAT_RESA, articlesHtml, chipsHtml, tempsHtml, tickTemps, chip, handle401, serverNow, notifHtml, notifAction, NOTIF_ACTS, mmss } from './staff-common.js';
import { randomKey, tokenFromScan } from './common.js';

const root = $('#contenu');
const CONFIRM_A = 'info@magalai.ch et magalimurithk@gmail.com';
// la caissière ne peut pas passer à autre chose tant que le paiement n’est pas approuvé ET la facture envoyée (ou l’encaissement annulé)
const verrou = () => !!R && !['expired', 'cancelled'].includes(R.state) && (R.payState === 'in_progress' || (R.payState === 'paid' && !R.invoiceSentAt && !!R.email));
let R = null;                 // réservation affichée
let ready = [];               // commandes prêtes (aide à la recherche)
let attente = [];             // délai de retrait passé, encore réservées : « Payer maintenant »
let results = null; let q = ''; let message = ''; let succes = ''; let scanOn = false; let scanMsg = '';
let pay = { method: '', reference: '', verifie: false };   // saisie locale de l'encaissement en cours
const keys = new Map();       // clé d'idempotence par réservation : un nouvel essai ne peut pas créer un second paiement
let working = false; let incertain = false;

// ------------------------------------------------------------------ caméra
const scanner = (() => {
  let stream = null; let active = false; let starting = false; let detector = null; let video = null; const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d', { willReadFrequently: true });
  async function start(el, onCode, onError) {
    video = el;
    if (starting) return;
    if (active && stream) { video.srcObject = stream; video.muted = true; await video.play().catch(() => {}); return; }   // l'écran a été redessiné : on rebranche le flux sur le nouvel élément
    starting = true;
    try { await begin(onCode, onError); } finally { starting = false; }
  }
  async function begin(onCode, onError) {
    if (!window.isSecureContext) return onError('La caméra exige une connexion sécurisée (HTTPS). Utilisez la recherche manuelle ci-dessous.');
    if (!navigator.mediaDevices?.getUserMedia) return onError('Ce navigateur ne donne pas accès à la caméra. Utilisez la recherche manuelle ci-dessous.');
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
    catch (e) { return onError(e.name === 'NotAllowedError' || e.name === 'SecurityError' ? 'L’accès à la caméra a été refusé. Autorisez-le dans les réglages du navigateur pour ce site, ou utilisez la recherche manuelle.' : `Caméra indisponible (${e.name}). Utilisez la recherche manuelle.`); }
    video.srcObject = stream; video.setAttribute('playsinline', ''); video.muted = true; await video.play().catch(() => {});
    if ('BarcodeDetector' in window) { try { if ((await BarcodeDetector.getSupportedFormats()).includes('qr_code')) detector = new BarcodeDetector({ formats: ['qr_code'] }); } catch { detector = null; } }
    if (!detector && !window.jsQR) return onError('Aucun lecteur de QR disponible sur cet appareil. Utilisez la recherche manuelle.');
    active = true; loop(onCode);
  }
  async function loop(onCode) {
    if (!active) return;
    try {
      let text = null;
      if (detector) { const c = await detector.detect(video); if (c.length) text = c[0].rawValue; }
      else if (video.videoWidth) {
        const w = Math.min(720, video.videoWidth); const h = Math.round(video.videoHeight * w / video.videoWidth); canvas.width = w; canvas.height = h; ctx.drawImage(video, 0, 0, w, h);
        const img = ctx.getImageData(0, 0, w, h); const c = window.jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' }); if (c?.data) text = c.data;
      }
      if (text) { onCode(text); return; }
    } catch { if (detector && window.jsQR) detector = null; /* BarcodeDetector présent mais défaillant (ex. service de lecture absent sur certains Android) : repli définitif sur jsQR ; sinon image pas prête → on réessaie */ }
    setTimeout(() => active && requestAnimationFrame(() => loop(onCode)), 110);
  }
  function stop() { active = false; stream?.getTracks().forEach((t) => t.stop()); stream = null; if (video) video.srcObject = null; }
  return { start, stop };
})();

// ------------------------------------------------------------------ rendu : accueil
function homeHtml() {
  return `<div class="st-titre"><h2>Caisse</h2></div>
    ${succes ? `<p class="st-succes" role="status">${esc(succes)}</p>` : ''}${message ? `<p class="st-erreur" role="alert">${esc(message)}</p>` : ''}
    ${scanOn ? `<div class="st-scan"><video id="video" playsinline muted></video><div class="viseur"></div><p>${scanMsg || 'Présentez le QR du pass dans le cadre'}</p></div>
      <p style="margin:.6rem 0"><button type="button" class="st-btn contour plein" data-act="stopscan">Arrêter le scan</button></p>`
      : `<button type="button" class="st-btn gros plein" data-act="scan">Scanner un pass</button>${scanMsg ? `<p class="st-erreur" role="alert">${esc(scanMsg)}</p>` : ''}`}
    <form class="st-section" id="form-q" style="margin-top:1rem" novalidate><h3 style="font-size:1.2rem">Recherche de secours</h3>
      <div class="st-recherche"><div class="st-champ" style="margin:0"><label for="q" class="sr-only">Nom, prénom ou numéro de commande</label><input id="q" value="${esc(q)}" placeholder="Nom, prénom ou numéro (ex. R-012)" autocomplete="off" autocapitalize="words" enterkeyhint="search"></div><button class="st-btn" type="submit">Chercher</button></div>
      ${results ? resultsHtml() : ''}</form>
    ${attente.length ? `<section class="st-section"><h3 style="font-size:1.2rem;color:#A3121F">Délai passé — encore réservées (${attente.length})</h3><p class="st-aide" style="margin:.2rem 0 .6rem">La cliente a été prévenue : il lui reste 10 minutes pour venir régler. Les pièces restent réservées jusqu’au déballage par la préparation.</p><div class="st-liste">${attente.map((r) => `<div class="st-resultat" style="display:flex;gap:.6rem;align-items:center;justify-content:space-between"><span><b>${esc(r.firstName)} ${esc(r.lastName || '')}</b><small>${esc(r.ref)} · ${chf(r.totalCents)} · <span data-expire="${r.expiresAt}"><b>${mmss(r.expiresAt - serverNow())}</b></span></small></span><button type="button" class="st-btn ok" data-paynow="${r.id}">Payer maintenant</button></div>`).join('')}</div></section>` : ''}
    ${ready.length ? `<section class="st-section"><h3 style="font-size:1.2rem">Commandes prêtes (${ready.length})</h3><div class="st-liste">${ready.map((r) => `<button type="button" class="st-resultat" data-open="${r.id}"><span><b>${esc(r.firstName)} ${esc(r.lastName || '')}</b><small>${esc(r.ref)} · ${r.payState === 'paid' ? 'payée' : 'à régler ' + chf(r.totalCents)}</small></span><span>${chip(ETAT_PREP.ready, 'vert')}</span></button>`).join('')}</div></section>` : ''}`;
}
function resultsHtml() {
  if (!results.length) return '<p class="st-vide" style="padding:1rem">Aucune réservation ne correspond.</p>';
  const norms = new Map(); for (const r of results) norms.set(r.firstName.toLowerCase(), (norms.get(r.firstName.toLowerCase()) || 0) + 1);
  const homonyme = [...norms.values()].some((n) => n > 1);
  return `${homonyme ? '<p class="st-bandeau or" style="margin-top:.8rem">Plusieurs réservations portent ce prénom : vérifiez le détail (articles, montant, référence) avant de continuer.</p>' : ''}
    <div class="st-liste" style="margin-top:.8rem">${results.map((r) => `<button type="button" class="st-resultat" data-open="${r.id}"><span><b>${esc(r.firstName)} ${esc(r.lastName || '')}</b><small>${esc(r.ref)} · ${chf(r.totalCents)} · ${r.items.map((i) => `${esc(i.name)}×${i.qty}`).join(', ')}</small><small>${esc(ETAT_RESA[r.state])} · ${esc(ETAT_PREP[r.prepState])} · ${esc(ETAT_PAIE[r.payState])}</small></span><span>›</span></button>`).join('')}</div>`;
}

// ------------------------------------------------------------------ rendu : détail d'une réservation
function contactHtml(r) {
  return `<p class="st-contact"><b>${esc(r.firstName)} ${esc(r.lastName || '')}</b>${r.email ? ` · <a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : ' · <span style="color:var(--bordeaux)">e-mail manquant</span>'}${r.phone ? ` · <a href="tel:${esc(String(r.phone).replace(/\s/g, ''))}">${esc(r.phone)}</a>` : ''}</p>`;
}
/** Facture PDF : générée automatiquement à l'approbation du paiement (plus d'aperçu intégré : la page défile librement) */
function factureHtml(r) {
  if (!['paid', 'refunded'].includes(r.payState)) return '';
  return `<p class="st-facture-lien"><a class="st-btn contour petit" href="/event/api/staff/invoice.pdf?id=${r.id}" target="_blank" rel="noopener">Voir la facture PDF${r.invoiceNo ? ` ${esc(r.invoiceNo)}` : ''}</a></p>`;
}
function etat(l, v, cls = '') { return `<div class="st-etat ${cls}"><small>${l}</small><b>${esc(v)}</b></div>`; }
function detailHtml() {
  const r = R; const expiree = r.state === 'expired' || r.state === 'cancelled';
  const peutProlonger = r.state === 'active' && r.payState === 'unpaid' && !!r.readyAt && r.extendedCount < r.maxExtensions;   // le délai de 30 min n'existe qu'après « prête »
  let corps = '';
  if (expiree) {
    corps = `<div class="st-bandeau rouge">${r.state === 'expired' ? 'Réservation expirée' : 'Réservation annulée'} — aucun encaissement avant une nouvelle réservation valide. Invitez la cliente à vérifier sa sélection sur son pass.</div>
      ${r.prepState === 'return_required' ? '<div class="st-bandeau rouge">Le paquet était prêt : il attend d’être déballé par la préparation (« À déballer »).</div>' : ''}`;
  } else if (r.payState === 'refunded') {
    corps = '<div class="st-bandeau or">Réservation remboursée — gérée par l’administration.</div>';
  } else if (r.handoverState === 'handed_over') {
    corps = `<div class="st-bandeau vert">Remise effectuée à ${heure(r.handedOverAt)}. Rien d’autre à faire.</div>${payBlock(r)}`;
  } else if (r.payState === 'paid' && !r.invoiceSentAt) {
    corps = `${payBlock(r)}<div class="st-bandeau ${r.email ? 'or' : 'vert'}" role="status">Paiement approuvé. ${r.email ? 'L’envoi automatique de la facture n’a pas abouti : réessayez.' : 'Facture PDF émise.'}</div>
      ${r.email ? `<button type="button" class="st-btn ok gros plein" data-act="invoice" ${working ? 'disabled' : ''}>Envoyer la facture à ${esc(r.email)}</button>` : ''}
      ${r.email ? '' : '<div class="st-bandeau rouge">Aucune adresse e-mail pour cette commande : impossible d’envoyer la facture. Demandez-la à la cliente.</div>'}
      <p class="st-aide" style="margin:.5rem 0 0">Une confirmation de commande part aussi à ${esc(CONFIRM_A)}.</p>`;
  } else if (r.payState === 'paid') {
    corps = `${payBlock(r)}<div class="st-bandeau vert">Facture ${esc(r.invoiceNo || '')} envoyée à ${esc(r.email)} à ${heure(r.invoiceSentAt)} ; confirmation envoyée à ${esc(CONFIRM_A)}. <button type="button" class="st-lien" data-act="invoice-resend">Renvoyer</button></div>${r.prepState === 'ready'
      ? `<div class="st-lieu">Commande prête</div><div class="st-bandeau or">Retirer l’étiquette (prénom + référence) avant la remise.</div>
         <button type="button" class="st-btn ok gros plein" data-act="handover" ${working ? 'disabled' : ''}>Confirmer la remise</button>`
      : `<div class="st-bandeau or">Paiement enregistré — le paquet n’est pas encore prêt (${esc(ETAT_PREP[r.prepState])}). Remise impossible tant qu’il n’est pas prêt.</div><button type="button" class="st-btn contour plein" data-act="refresh">Actualiser</button>`}`;
  } else if (r.payState === 'in_progress') {
    corps = encaissementHtml(r);
  } else {   // active, non payée
    corps = `${r.unpackAt ? '<div class="st-bandeau rouge">Délai de retrait passé — la commande est <b>encore réservée</b> : la cliente peut payer maintenant (elle a été prévenue : 10 minutes).</div>' : r.prepState !== 'ready' ? `<div class="st-bandeau or">${r.prepState === 'preparing' ? 'En préparation' : 'Commande pas encore préparée'} — vous pouvez encaisser si la réservation est valide ; ne remettez rien tant que « Commande prête » n’apparaît pas.</div>` : '<div class="st-lieu">Commande prête</div>'}
      ${r.helpRequested ? '<div class="st-bandeau rouge">La cliente a demandé un accompagnement à l’espace Magalaï.</div>' : ''}
      <button type="button" class="st-btn gros plein${r.unpackAt ? ' ok' : ''}" data-act="cashin" ${working ? 'disabled' : ''}>${r.unpackAt ? 'Payer maintenant' : 'Commencer l’encaissement'}</button>
      ${peutProlonger ? `<label class="st-motif"><span>Motif de la prolongation (journalisé)</span><input id="motif" maxlength="120" autocomplete="off" placeholder="Ex. : la cliente revient après le discours"></label>
        <button type="button" class="st-btn contour plein" data-act="extend" ${working ? 'disabled' : ''}>Prolonger de ${r.extensionMinutes} min (une seule fois)</button>` : ''}`;
  }
  return `<div class="st-titre">${verrou() ? '<span class="st-chip or">Commande en cours — terminez-la avant de passer à une autre</span>' : '<button type="button" class="st-btn contour petit" data-act="back">‹ Retour</button>'}<button type="button" class="st-btn contour petit" data-act="refresh">Actualiser</button></div>
    ${succes ? `<p class="st-succes" role="status">${esc(succes)}</p>` : ''}${message ? `<p class="st-erreur" role="alert">${esc(message)}</p>` : ''}
    <article class="st-carte ${r.prepState === 'ready' ? 'ready' : ''}${r.payState === 'paid' ? ' paid' : ''}${expiree ? ' inactive' : ''}">
      <div class="st-tete-carte"><div><h3 class="st-prenom">${esc(r.firstName)} ${esc(r.lastName || '')}</h3><span class="st-ref" aria-label="Numéro de commande">Commande ${esc(r.ref)}</span></div><img class="st-qr" src="/event/api/staff/order-qr.svg?id=${r.id}" width="96" height="96" alt="QR du numéro de commande ${esc(r.ref)}">${tempsHtml(r)}</div>
      ${contactHtml(r)}
      ${r.internalNote ? `<div class="st-bandeau or" role="note">Note : ${esc(r.internalNote)}</div>` : ''}
      ${notifHtml(r, { resend: true, wa: false })}
      <div class="st-etats">${etat('Réservation', ETAT_RESA[r.state], r.state === 'active' ? 'or' : r.state === 'consumed' ? 'bon' : 'mal')}${etat('Préparation', ETAT_PREP[r.prepState], r.prepState === 'ready' ? 'bon' : r.prepState === 'return_required' ? 'mal' : '')}${etat('Paiement', ETAT_PAIE[r.payState], r.payState === 'paid' ? 'bon' : r.payState === 'in_progress' ? 'or' : '')}${etat('Remise', r.handoverState === 'handed_over' ? 'Remise' : 'Non remise', r.handoverState === 'handed_over' ? 'bon' : '')}</div>
      ${articlesHtml(r.items)}
      <div class="st-total"><span>Total à régler</span><b>${chf(r.totalCents)}</b></div>
      ${factureHtml(r)}
      ${corps}</article>`;
}
function payBlock(r) {
  if (!r.payment) return '';
  return `<div class="st-bandeau vert">Payée — ${chf(r.payment.amountCents)} · ${METHODE[r.payment.method]} · ${heure(r.payment.at)} · ${esc(r.payment.operator || '')}${r.payment.reference ? ` · réf. ${esc(r.payment.reference)}` : ''}</div>`;
}
function encaissementHtml(r) {
  return `<div class="st-confirmation"><div style="text-align:center"><small style="letter-spacing:.14em;text-transform:uppercase;color:var(--gris)">Montant à encaisser</small><div class="montant">${chf(r.totalCents)}</div></div>
    <fieldset class="st-champ" style="border:0;padding:0;margin:0"><legend>Moyen de paiement réel</legend><div class="st-radios">${['card', 'twint', 'cash'].map((m) => `<label class="st-radio"><input type="radio" name="methode" value="${m}" ${pay.method === m ? 'checked' : ''}>${METHODE[m]}</label>`).join('')}</div>
      ${pay.method ? '' : '<span class="aide" style="color:var(--bordeaux);font-weight:700">Choisissez le moyen de paiement pour continuer : espèces, TWINT ou carte.</span>'}</fieldset>
    <div class="st-champ" style="margin:0"><label for="ref">Référence de transaction (facultatif)</label><input id="ref" value="${esc(pay.reference)}" maxlength="60" autocomplete="off" placeholder="N° de reçu du terminal, réf. TWINT…"><span class="aide">Ne saisissez jamais de numéro de carte.</span></div>
    <label class="st-coche"><input type="checkbox" id="verifie" ${pay.verifie ? 'checked' : ''} ${pay.method ? '' : 'disabled'}><span>J’ai vérifié ${pay.method === 'cash' ? 'les espèces reçues' : pay.method === 'twint' ? 'la réception TWINT' : 'sur le terminal que le paiement est accepté'} : <b>${chf(r.totalCents)}</b> exactement.</span></label>
    ${incertain ? '<div class="st-bandeau or">La réponse du serveur n’est pas arrivée. L’écran vient d’être actualisé : vérifiez l’état avant de réessayer (un nouvel essai ne peut pas créer de second paiement).</div>' : ''}
    <button type="button" class="st-btn ok gros plein" data-act="confirm" id="btn-confirm" ${pay.method && pay.verifie && !working ? '' : 'disabled'}>Approuver le paiement${pay.method ? ` — ${METHODE[pay.method]}` : ''}</button>
    <div class="st-ligne-btn"><button type="button" class="st-btn danger" data-act="fail" ${working ? 'disabled' : ''}>Paiement échoué / annuler l’encaissement</button></div></div>`;
}

function render() {
  const scroll = window.scrollY;
  root.innerHTML = R ? detailHtml() : homeHtml();
  if (scanOn && !R) scanner.start($('#video'), onCode, (m) => { scanOn = false; scanMsg = m; scanner.stop(); render(); });
  window.scrollTo({ top: scroll, behavior: 'instant' });
}

// ------------------------------------------------------------------ actions
const refFromScan = (text) => /[?&]o=(R-?\d{1,4})\b/i.exec(String(text || ''))?.[1] || (/^R-?\d{1,4}$/i.test(String(text || '').trim()) ? String(text).trim() : null);
async function scanRef(ref) {
  message = ''; succes = ''; scanMsg = ''; incertain = false;
  try { const r = await api('staff/scan', { method: 'POST', body: { ref }, staff: true }); R = r.reservation; syncClock(R.serverNow); pay = { method: '', reference: '', verifie: false }; succes = 'Commande scannée : elle s’affiche aussi sur les autres écrans de caisse.'; }
  catch (e) { if (handle401(e)) return; R = null; scanMsg = e.code === 'unknown_pass' ? 'Commande inconnue.' : e.message; }
  render();
}
async function onCode(text) {
  scanner.stop(); scanOn = false;
  const ref = refFromScan(text); if (ref) return scanRef(ref);
  const token = tokenFromScan(text);
  if (!token) { scanMsg = 'Ce QR n’est ni un pass individuel ni un numéro de commande. Scannez le pass de la cliente ou le QR de la commande.'; render(); return; }
  await open({ token });
}
async function open(body) {
  message = ''; succes = ''; scanMsg = ''; incertain = false;
  try { const r = await api('staff/resolve', { method: 'POST', body, staff: true }); R = r.reservation; syncClock(R.serverNow); pay = { method: '', reference: '', verifie: false }; }
  catch (e) { if (handle401(e)) return; R = null; scanMsg = e.code === 'unknown_pass' ? 'Pass inconnu : ce QR ne correspond à aucune réservation. Utilisez la recherche de secours.' : e.message; }
  render();
}
async function reload() {
  if (!R) { await loadReady(); return; }
  try { const r = await api('staff/reservation', { method: 'POST', body: { id: R.id }, staff: true }); R = r.reservation; syncClock(R.serverNow); }
  catch (e) { if (handle401(e)) return; message = e.message; }
}
async function loadReady() {
  try { const q2 = await api('staff/queue'); syncClock(q2.event?.serverNow); ready = q2.reservations.filter((r) => r.prepState === 'ready' && r.handoverState === 'pending' && r.state !== 'expired' && r.state !== 'cancelled'); attente = q2.reservations.filter((r) => r.prepState === 'return_required' && r.unpackAt && r.state === 'active'); if (!R && !scanOn) render(); } catch { /* le bandeau hors ligne s'en charge */ }
}
async function run(fn, okMsg = '') {
  if (working) return; working = true; message = ''; succes = ''; render();
  try { const r = await fn(); if (r?.reservation) { R = r.reservation; syncClock(R.serverNow); if (R.payState !== 'in_progress') pay = { method: '', reference: '', verifie: false }; } succes = okMsg; incertain = false; return r; }
  catch (e) {
    if (handle401(e)) return;
    if (e instanceof ApiError && e.code === 'network') { incertain = true; message = 'Réseau indisponible : l’action n’a peut-être pas été enregistrée. Vérifiez l’état affiché avant de continuer.'; await reload(); }
    else { message = e.message; await reload(); }
  } finally { working = false; render(); }
}
const post = (path, body) => api(path, { method: 'POST', body, staff: true });

root.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.open) return open({ id: Number(b.dataset.open) });
  if (b.dataset.paynow) { await open({ id: Number(b.dataset.paynow) }); if (R && R.payState === 'unpaid' && R.state === 'active') await run(() => post('staff/cashin/start', { id: R.id })); return; }
  const a = b.dataset.act; if (!a) return;
  if (a === 'scan') { scanOn = true; scanMsg = ''; message = ''; succes = ''; render(); }
  else if (a === 'stopscan') { scanner.stop(); scanOn = false; render(); }
  else if (a === 'back') { if (verrou()) return; R = null; results = null; q = ''; incertain = false; succes = ''; message = ''; await loadReady(); render(); }
  else if (a === 'refresh') { await reload(); render(); }
  else if (a === 'cashin') await run(() => post('staff/cashin/start', { id: R.id }));
  else if (a === 'extend') { const reason = ($('#motif')?.value || '').trim(); await run(() => post('staff/extend', { id: R.id, reason }), 'Prolongation accordée (journalisée) ; la cliente est prévenue de la nouvelle heure.'); }
  else if (NOTIF_ACTS.includes(a)) { let m = ''; await run(async () => { m = await notifAction(a, R.id); return post('staff/reservation', { id: R.id }); }); if (m && !message) { succes = m; render(); } }
  else if (a === 'handover') await run(() => post('staff/handover', { id: R.id }), 'Remise confirmée. Merci !');
  else if (a === 'fail') { if (!R) return; await run(() => post('staff/cashin/fail', { id: R.id, reason: 'paiement refusé / non abouti' }), 'Encaissement annulé : la réservation est revenue à l’état « non payée » si elle est encore valide.'); }
  else if (a === 'invoice' || a === 'invoice-resend') { const r = await run(() => post('staff/invoice/send', { id: R.id, resend: a === 'invoice-resend' }), 'Facture envoyée au client et confirmation envoyée à ' + CONFIRM_A + '.'); if (r?.mailMode === 'outbox') succes += ' (la boîte e-mail n’est pas encore activée : les messages sont rangés dans outbox/ et dans l’administration)'; render(); }
  else if (a === 'confirm') {
    if (!keys.has(R.id)) keys.set(R.id, randomKey(18));
    const r = await run(() => post('staff/cashin/confirm', { id: R.id, method: pay.method, amountCents: R.totalCents, reference: pay.reference.trim() || undefined, idemKey: keys.get(R.id) }), 'Paiement enregistré.');
    if (r?.reservation?.payState === 'paid') keys.delete(R.id);
    if (r?.invoice?.sent) { succes = `Paiement enregistré. Facture PDF envoyée automatiquement à ${R.email} (confirmation à ${CONFIRM_A}).${r.invoice.mailMode === 'outbox' ? ' La boîte e-mail n’est pas encore activée : le message est rangé dans le dossier outbox.' : ''}`; render(); }
    else if (r?.invoice && !r.invoice.sent) { message = `Paiement enregistré, mais la facture n’a pas pu partir : ${r.invoice.erreur}`; render(); }
  }
});
root.addEventListener('change', (e) => {
  if (e.target.name === 'methode') { pay.method = e.target.value; pay.verifie = false; render(); }
  else if (e.target.id === 'verifie') { pay.verifie = e.target.checked; const bt = $('#btn-confirm'); if (bt) bt.disabled = !pay.verifie || working; }
});
root.addEventListener('input', (e) => { if (e.target.id === 'ref') pay.reference = e.target.value; });
root.addEventListener('submit', async (e) => {
  e.preventDefault(); if (e.target.id !== 'form-q') return;
  q = $('#q').value.trim(); if (!q) { results = null; render(); return; }
  try { const r = await post('staff/search', { q }); results = r.results; message = ''; } catch (err) { if (handle401(err)) return; message = err.message; }
  render(); $('#q')?.focus();
});

(async () => {
  await boot({ roles: ['caisse'], titre: 'Caisse', active: 'caisse' });
  watchHors('Hors ligne — n’enregistrez aucun paiement tant que la connexion n’est pas revenue. En cas de coupure prolongée : procédure de secours (papier).');
  connectLive({ onRefresh: async (s) => {
    if (s.kind === 'scan' && s.id != null && !verrou() && !working && !(R && R.id === s.id)) {   // un QR de commande vient d’être scanné (téléphone) : la commande s’ouvre ici, sans rien toucher
      try { const r = await api('staff/reservation', { method: 'POST', body: { id: s.id }, staff: true }); R = r.reservation; syncClock(R.serverNow); pay = { method: '', reference: '', verifie: false }; succes = 'Commande scannée — ouverte automatiquement.'; message = ''; render(); } catch (e) { if (handle401(e)) return; }
      return;
    } if (R && (s.id == null || s.id === R.id || ['poll', 'open', 'online', 'visible'].includes(s.kind))) { if (!working) { await reload(); const typing = document.activeElement?.id === 'ref'; if (!typing) render(); } } else if (!R) loadReady(); } });
  setInterval(() => tickTemps(root), 1000);
  const o = new URLSearchParams(location.search).get('o'); if (o) { history.replaceState(null, '', location.pathname); await scanRef(o); } else { loadReady(); render(); }
})();
