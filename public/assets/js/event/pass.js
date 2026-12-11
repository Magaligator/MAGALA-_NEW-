// /event/pass — « Votre pass personnel » : QR individuel, numéro de commande, état en direct (préparation, prête, paiement, remise).
// Aucune échéance tant que la commande n'est pas prête ; ensuite compte à rebours (heure du serveur) jusqu'à l'échéance réelle.
import { asset } from '../api.js';
import { api, ApiError, syncClock, serverNow, mmss, sel, passes, renderHeader, watchOnline, qrSvgMarkup, passUrl, esc, $, nom, etapesHtml, sansSaut } from './common.js';
import { T, chf, heure } from './textes.js';

const root = $('#contenu');
let token = null; let pass = null; let erreur = ''; let confirmAnnul = false; let copie = false; let timer = null; let polling = null;

// ------------------------------------------------------------------ jeton : fragment d'URL (jamais envoyé au serveur par la navigation), sinon dernier pass de cet appareil
function findToken() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (/^[A-Za-z0-9_-]{30,120}$/.test(h)) { if (!passes.list().some((p) => p.token === h)) passes.add(h, ''); else passes.promote(h); return h; }
  return passes.current()?.token || null;
}

let sigPass = ''; let busy = false; const svgCache = new Map();   // dessins Brown Sugar des prénoms : demandés une seule fois (les interrogations suivantes restent légères)
async function refresh() {
  if (!token || busy) return;
  busy = true;
  try {
    const r = await api('pass', { method: 'POST', body: { token, svg: !pass || pass.items.some((i) => !svgCache.has(i.base || i.name)) } });
    pass = r.pass; syncClock(pass.serverNow); erreur = '';
    for (const i of pass.items) { if (i.nomSvg) svgCache.set(i.base || i.name, i.nomSvg); else i.nomSvg = svgCache.get(i.base || i.name) || null; }
    if (pass.firstName && !passes.list().find((p) => p.token === token)?.firstName) passes.add(token, pass.firstName);
    const sig = JSON.stringify({ ...pass, serverNow: 0 });   // rien n'a changé : on ne redessine pas (la lecture n'est jamais interrompue)
    if (sig !== sigPass) { sigPass = sig; draw(); }
  } catch (e) {
    if (e instanceof ApiError && e.code === 'unknown_pass') { passes.drop(token); const nxt = passes.current(); busy = false; if (nxt) { token = nxt.token; return refresh(); } token = null; pass = null; erreur = T.passIntrouvable; draw(); }
    else if (e instanceof ApiError && e.code === 'rate_limited') { /* on réessaiera au prochain cycle */ }
    /* réseau indisponible : on garde le dernier état affiché ; le bandeau « hors ligne » prévient la cliente */
  } finally { busy = false; }
}

// ------------------------------------------------------------------ états
const ACTIFS = ['reserved', 'preparing', 'ready', 'unpack', 'in_progress'];
function etapes(p) {
  const prep = p.prepState; const paid = ['paid', 'refunded'].includes(p.payState); const rem = p.handoverState === 'handed_over';
  const flags = [true, prep === 'preparing' || prep === 'ready', prep === 'ready', paid, rem];
  const labels = [T.etats.reservee, T.etats.preparation, T.etats.prete, T.etats.payee, T.etats.remise];
  const ici = flags.lastIndexOf(true);   // étape la plus avancée atteinte (la préparation et le paiement peuvent avancer dans n'importe quel ordre)
  return `<ol class="ev-etapes" aria-label="Avancement">${labels.map((l, i) => `<li class="${flags[i] ? 'fait' : ''}${i === ici ? ' ici' : ''}"${i === ici ? ' aria-current="step"' : ''}>${l}</li>`).join('')}</ol>`;
}
function entete(p) {
  const d = p.display;
  if (['paid', 'paid_ready', 'handed_over'].includes(d)) return { titre: T.merci(p.firstName), sous: T.apresPaiement };
  if (d === 'expired') return { titre: p.firstName, sous: T.expiree };
  if (d === 'cancelled') return { titre: p.firstName, sous: T.annulee };
  if (d === 'refunded') return { titre: p.firstName, sous: T.rembourse };
  return { titre: T.merci(p.firstName), sous: T.precieusementReservees };
}
function etatPrincipal(p) {
  const d = p.display;
  const badge = (txt, cls = '') => `<span class="ev-badge ${cls}">${txt}</span>`;
  switch (d) {
    case 'reserved': return `${badge(T.etats.reservee)}<p class="grand">${T.commandeNo(esc(p.ref))}</p><p>${T.merciSelection(esc(p.ref))}</p><p>${p.notifyPref === 'whatsapp' ? T.prevenueWhatsapp : T.prevenueEmail}</p>`;
    case 'preparing': return `${badge(T.etats.preparation, 'or')}<p class="grand">${T.preparation}</p><p>${T.enPreparation(p.prepMinutes || 10)}</p><p>${p.notifyPref === 'whatsapp' ? T.prevenueWhatsapp : T.prevenueEmail}</p>`;
    case 'ready': return `${badge(T.etats.prete, 'vert')}<p class="grand">${T.pretReste(Math.max(1, Math.ceil(((p.expiresAt || serverNow()) - serverNow()) / 60000)))}</p>${p.expiresAt ? `<p>${T.reserveeJusqua(heure(p.expiresAt))}</p>` : ''}`;
    case 'unpack': return `${badge(T.etats.attend, 'or')}<p class="grand">${T.attendEncore}</p>${p.expiresAt && p.expiresAt <= serverNow() ? `<p>${T.attendEncoreFin}</p>` : ''}`;
    case 'in_progress': return `${badge(T.etats.enCours, 'or')}<p class="grand">${T.enCours}</p>`;
    case 'paid': return `${badge(T.etats.payee, 'vert')}<p class="grand">${T.achatConfirme}</p><p>${T.preparation}</p>`;
    case 'paid_ready': return `${badge(T.etats.payee, 'vert')}<p class="grand">${T.achatConfirme}</p><p>${T.prete}</p>`;
    case 'handed_over': return `${badge(T.etats.remise, 'vert')}<p class="grand">${T.achatConfirme}</p><p>${T.remise.handed_over}</p>`;
    case 'expired': return `${badge(T.etats.expiree, 'gris')}`;
    case 'cancelled': return `${badge(T.etats.annulee, 'gris')}`;
    case 'refunded': return `${badge(T.etats.remboursee, 'gris')}`;
    default: return '';
  }
}
const actif = (p) => ACTIFS.includes(p.display);
/** Messages de suivi (SMS + WhatsApp automatique) : texte reçu (ou simulé), heure, état de l'envoi */
function smsHtml(p) {
  const L = p.sms || []; const wa = !!p.waNumero && p.waMode !== 'assiste';
  if (!L.length && p.smsMode !== 'simulation' && p.smsNumero && !wa) return '';
  const cls = { envoye: 'vert', simule: 'or', en_cours: '', echec: 'rouge', ignore: 'gris' };
  return `<section class="ev-sms" aria-label="${T.sms.titre}"><h2>${T.sms.titre}</h2>
    ${wa ? `<p class="ev-aide">${esc(T.sms.versWa(p.waNumero))}</p>` : ''}
    ${p.smsNumero ? `<p class="ev-aide">${esc(T.sms.vers(p.smsNumero))}</p>` : `<p class="ev-aide">${T.sms.aucunNumero}</p>`}
    ${wa && p.waMode === 'simulation' ? `<p class="ev-sms-mode">${T.sms.simulationWa}</p>` : ''}
    ${p.smsMode === 'simulation' ? `<p class="ev-sms-mode">${T.sms.simulation}</p>` : ''}
    ${L.length ? `<ul>${L.map((m) => `<li><div class="ev-sms-tete"><span class="ev-sms-canal ${m.canal === 'whatsapp' ? 'wa' : ''}">${T.sms.canaux[m.canal] || 'SMS'}</span><b>${esc(T.sms.etapes[m.kind] || m.kind)}</b><span class="ev-badge ${cls[m.etat] || ''}">${T.sms.etats[m.etat] || m.etat}</span><small>${heure(m.at)}</small></div>
      ${m.texte ? `<p class="ev-sms-bulle${m.canal === 'whatsapp' ? ' wa' : ''}">${esc(m.texte)}</p>` : ''}${m.erreur ? `<p class="ev-sms-erreur">${esc(m.erreur)}</p>` : ''}</li>`).join('')}</ul>` : p.smsNumero ? `<p class="ev-aide">${T.sms.aucun}</p>` : ''}
  </section>`;
}

function draw() { sansSaut(dessiner); }
function dessiner() {
  renderHeader({ event: pass?.event, active: 'pass' });
  if (!token || !pass) {
    root.innerHTML = `<div class="ev-vide"><span class="italique">${esc(erreur || T.aucunPass)}</span><a class="ev-btn" href="/event/boutique" style="max-width:320px;margin:0 auto">${T.decouvrirCreations}</a></div>`; return;
  }
  const p = pass; const h = entete(p); const inactif = !['reserved', 'preparing', 'ready', 'unpack', 'in_progress', 'paid', 'paid_ready'].includes(p.display);
  const impaye = ACTIFS.includes(p.display);
  root.innerHTML = `<article class="ev-pass" aria-labelledby="pass-titre">
    <div class="ev-pass-tete"><p class="kicker centre">${T.passTitre}${p.ref ? ` · ${esc(T.commandeNo(p.ref))}` : ''}</p><h1 id="pass-titre">${esc(h.titre)}</h1><p>${esc(h.sous)}</p></div>
    <div class="ev-qr${inactif ? ' inactif' : ''}" id="qr">${qrSvgMarkup(passUrl(token), { label: `QR code du pass de ${p.firstName}` })}</div>
    <div class="ev-pass-corps">
      <div class="ev-etat-pass" role="status" aria-live="polite">${etatPrincipal(p)}</div>
      ${impaye ? `<div class="ev-regler"><b>${T.aRegler}</b>${p.expiresAt ? `<div class="ev-compte" id="compte" role="timer" aria-label="${T.tempsRestant}"></div>` : ''}</div>` : ''}
      <div id="rappel"></div>
      ${['expired', 'cancelled'].includes(p.display) ? '' : etapes(p)}
      ${impaye ? `<p style="text-align:center;margin:0">${T.presenter}</p>` : ''}
      ${['paid', 'paid_ready', 'handed_over'].includes(p.display) && p.paid ? `<div class="ev-regler" style="background:#EEF5F0;border-color:#26503A"><b style="color:#26503A">${T.montantRegle} : ${chf(p.paid.amountCents)}</b><span>${T.moyens[p.paid.method] || ''} · ${heure(p.paid.at)}</span></div>` : ''}
      <section class="ev-detail" aria-label="${T.detailCreations}"><h2>${T.detailCreations}</h2><ul>${p.items.map((i) => `<li><span>${nom({ nom: i.base || i.name, nomSvg: i.nomSvg }, '1.25rem')}<small>${i.couleur ? `${esc(T.couleur)} : <b>${esc(i.couleur)}</b> · ` : ''}${i.qty} × ${chf(i.unitCents)}</small></span><b>${chf(i.unitCents * i.qty)}</b></li>`).join('')}</ul>
        <div class="ev-total"><span>${T.total}</span><b>${chf(p.totalCents)}</b></div>
        ${p.paid ? `<p class="ev-aide" style="margin:0">${T.moyenTitre} : ${T.moyens[p.paid.method] || ''}</p>` : ''}</section>
      ${impaye ? etapesHtml({ prep: p.prepMinutes || 10, retrait: p.pickupMinutes || 30, compact: true }) : ''}
      ${impaye ? `<p class="ev-note discrete" style="margin:0">${T.pasUnRecu}</p>` : ''}
      ${['expired', 'cancelled'].includes(p.display) ? `<button type="button" class="ev-btn" id="verifier">${T.verifier}</button>` : ''}
      ${erreur ? `<p class="ev-alerte" role="alert">${esc(erreur)}</p>` : ''}
      ${smsHtml(p)}
      <section class="ev-conserver" aria-label="${T.conserverTitre}"><h2>${T.conserverTitre}</h2>
        <div class="rang"><button type="button" class="ev-btn contour petit" id="copier">${copie ? T.lienCopie : T.copierLien}</button>${navigator.share ? `<button type="button" class="ev-btn contour petit" id="partager">${T.partager}</button>` : ''}</div>
        <p class="ev-aide" style="margin:0">${T.conserverAide}</p>
        ${p.display === 'reserved' || p.display === 'preparing' || p.display === 'ready' ? (confirmAnnul ? `<div class="ev-alerte" style="margin:.4rem 0 0"><p style="margin:0 0 .6rem">${T.annulerConfirm}</p><div class="rang"><button type="button" class="ev-btn petit" id="annuler-oui">${T.annulerReservation}</button><button type="button" class="ev-btn contour petit" id="annuler-non">${T.conserverPass}</button></div></div>` : `<button type="button" class="ev-retirer" id="annuler">${T.annulerReservation}</button>`) : ''}
      </section>
    </div></article>
    ${passes.list().length > 1 ? `<section class="ev-pass-liste"><h2>${T.autresPass}</h2>${passes.list().filter((x) => x.token !== token).map((x) => `<a href="/event/pass#${x.token}" data-token="${x.token}">${esc(x.firstName || T.passTitre)} · ${new Date(x.at).toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Zurich' })}</a>`).join('')}</section>` : ''}
    <p class="ev-pied"><span class="tagline">${T.slogan}</span><a class="ev-lien-texte" href="/event/boutique">${T.retourVente}</a></p>`;
  tick();
}

// ------------------------------------------------------------------ compte à rebours informatif + rappel à 35 minutes (page active uniquement)
function tick() {
  if (!pass) return;
  const p = pass; const c = $('#compte'); const echeance = p.expiresAt;             // null tant que la commande n'est pas prête : aucun compte à rebours
  const reste = echeance ? echeance - serverNow() : null;
  if (c && actif(p) && echeance) c.textContent = `${T.tempsRestant} ${mmss(reste)}`;      // compte à rebours (heure du serveur)
  const r = $('#rappel');
  if (r) r.innerHTML = actif(p) && echeance && p.display !== 'in_progress' && p.reminderAt && serverNow() >= p.reminderAt && reste > 0 ? `<p class="ev-rappel" role="status">${T.rappel}<br><b>${T.limite(heure(echeance))}</b></p>` : '';
  if (actif(p) && echeance && !['in_progress', 'unpack'].includes(p.display) && reste <= 0) refresh();      // c'est le serveur qui décide (fin du délai → « vous attend encore », jamais de remise en vente automatique)
}

// ------------------------------------------------------------------ actions
root.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'copier') {
    const url = passUrl(token);
    try { await navigator.clipboard.writeText(url); } catch { const t = document.createElement('textarea'); t.value = url; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.append(t); t.select(); try { document.execCommand('copy'); } catch { /* */ } t.remove(); }
    copie = true; draw(); setTimeout(() => { copie = false; if (pass) draw(); }, 2500);
  } else if (b.id === 'partager') { try { await navigator.share({ title: `${T.passTitre} — ${T.marque}`, url: passUrl(token) }); } catch { /* annulé */ } }
  else if (b.id === 'verifier') {                // nouvelle sélection à partir des mêmes créations (jamais de commande recréée sans elle) ; sans session : porte d'entrée
    try { const c = await sel.replace(pass.items.map((i) => ({ sku: i.sku, qty: i.qty }))); if (c?.skipped?.length) sessionStorage.setItem('mg.event.info', T.repriseAjustee); location.assign('/event/selection'); }
    catch (err) { if (err?.code !== 'identification_required') { erreur = T.erreurReseau; draw(); } }
  }
  else if (b.id === 'annuler') { confirmAnnul = true; draw(); }
  else if (b.id === 'annuler-non') { confirmAnnul = false; draw(); }
  else if (b.id === 'annuler-oui') {
    try { const r = await api('pass/cancel', { method: 'POST', body: { token } }); pass = r.pass; confirmAnnul = false; erreur = ''; } catch (err) { erreur = err.code === 'not_cancellable' ? 'Cette réservation ne peut plus être libérée ici : rapprochez-vous de notre équipe.' : T.erreurReseau; confirmAnnul = false; }
    draw(); refresh();
  }
});
root.addEventListener('click', (e) => { const a = e.target.closest('a[data-token]'); if (a) { e.preventDefault(); token = a.dataset.token; passes.promote(token); history.replaceState(null, '', `/event/pass#${token}`); pass = null; refresh(); } });
addEventListener('hashchange', () => { const t = findToken(); if (t && t !== token) { token = t; pass = null; refresh(); } });

function schedule() {
  clearInterval(timer); clearInterval(polling);
  timer = setInterval(tick, 1000);
  polling = setInterval(() => { if (!document.hidden) refresh(); }, 5000);          // état « préparation / prête / payée » en direct
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(); tick(); } });
addEventListener('focus', () => refresh());
watchOnline((on) => { if (on) refresh(); }, T.horsLignePass);

token = findToken(); renderHeader({ active: 'pass' }); schedule();
if (token) refresh(); else draw();
