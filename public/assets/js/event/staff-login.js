// /event/staff — connexion de l'équipe et accès aux écrans selon le rôle
import '../oeil.js';   // œil « afficher le mot de passe » (09/12/2026)
import { api, ApiError, esc, $, logoSvg } from './common.js';
import { ROLES, hasRole } from './staff-common.js';

const root = $('#contenu');
const next = (() => { const n = new URLSearchParams(location.search).get('next') || ''; return /^\/event\/(staff|admin|live)(\/|$)/.test(n) ? n : ''; })();

function hub(user) {
  root.innerHTML = `<div class="st-login"><div style="width:150px;color:var(--bordeaux);margin-bottom:.8rem">${logoSvg()}</div>
    <h2>Bonjour ${esc(user.displayName)}</h2><p style="margin:0;color:var(--gris)">${user.roles.map((r) => ROLES[r]).join(' · ')}</p>
    <nav class="st-hub" aria-label="Écrans de l’équipe">
      ${hasRole(user, ['vente']) ? '<a href="/event/staff/vente"><b>Vente</b><span>Accompagner une cliente : QR, sélection partagée, validation, suivi, encaissement</span></a>' : ''}
      ${hasRole(user, ['preparation']) ? '<a href="/event/staff/preparation"><b>Préparation</b><span>File des réservations à préparer, paquets prêts</span></a>' : ''}
      ${hasRole(user, ['caisse']) ? '<a href="/event/staff/caisse"><b>Caisse</b><span>Scanner un pass, encaisser, remettre le paquet</span></a>' : ''}
      ${hasRole(user, ['administration']) ? '<a href="/event/live"><b>MAGALAÏ Live</b><span>La soirée en direct : invitées, paniers, commandes, alertes, chiffres</span></a><a href="/event/admin"><b>Administration</b><span>Stock, réservations, paiements, exports, comptes</span></a>' : ''}
    </nav><p style="margin-top:1.2rem"><button type="button" class="st-btn contour petit" id="sortir">Déconnexion</button></p></div>`;
  $('#sortir').addEventListener('click', async () => { try { await api('staff/logout', { method: 'POST', body: {}, staff: true }); } catch { /* */ } form(); });
}
function form(msg = '', user = '') {
  root.innerHTML = `<form class="st-login" id="f" novalidate><div style="width:150px;color:var(--bordeaux);margin-bottom:.8rem">${logoSvg()}</div>
    <h2>Équipe</h2><p style="margin:0 0 .6rem;color:var(--gris)">Vente privée — accès réservé au personnel.</p>
    <div class="st-champ"><label for="u">Identifiant</label><input id="u" name="u" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" value="${esc(user)}" required></div>
    <div class="st-champ"><label for="p">Mot de passe</label><input id="p" name="p" type="password" autocomplete="current-password" required></div>
    ${msg ? `<p class="st-erreur" role="alert">${esc(msg)}</p>` : ''}
    <button type="submit" class="st-btn plein" id="go" style="margin-top:.6rem">Se connecter</button></form>`;
  (user ? $('#p') : $('#u')).focus();
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault(); const b = $('#go'); b.disabled = true;
    try { const r = await api('staff/login', { method: 'POST', body: { username: $('#u').value, password: $('#p').value } }); if (next) location.assign(next); else hub(r.user); }
    catch (err) { form(err instanceof ApiError && err.code !== 'network' ? err.message : 'Connexion impossible : vérifiez le réseau.', $('#u').value); }
  });
}
(async () => {
  try { const me = await api('staff/session'); if (!me.user) return form(); if (next && hasRole(me.user, /\/(admin|live)/.test(next) ? ['administration'] : next.includes('caisse') ? ['caisse'] : next.includes('vente') ? ['vente'] : ['preparation'])) { location.replace(next); return; } hub(me.user); }
  catch { form(); }
})();
