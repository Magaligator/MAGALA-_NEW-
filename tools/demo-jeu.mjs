// Jeu d'essai commun aux démonstrations : sur le Mac (tools/demo-soiree.mjs) et sur Render (tools/render-demo.mjs).
// Crée les comptes de l'équipe, ouvre une soirée fictive (mode répétition) et la fait « vivre » :
// invitées à toutes les étapes + une commande en ligne TWINT en attente. Le serveur doit déjà tourner sur `B`.
// Les modules du serveur sont importés ici, APRÈS que l'appelant a réglé l'environnement (base, mots de passe…).

export const SLUG = 'lancement-2026';
// Équipe du 11/12/2026 (organisation du 07/12/2026). Thimothée et son ami (service), Oscar (photographe) et Fabrice (DJ) n'ont AUCUN compte :
// ils n'ont accès à aucune donnée commerciale.
// Accès (décision du 09/12/2026) : Préparation + Vente pour toute l'équipe ; Caisse : Nolann, Claire et Magali ; Administration et Live : Magali seule.
export const COMPTES = [['magali', 'Magali', ['administration', 'vente', 'caisse', 'preparation']], ['claire', 'Claire', ['vente', 'preparation', 'caisse']], ['nolann', 'Nolann', ['caisse', 'preparation', 'vente']], ['diego', 'Diego', ['preparation', 'vente']]];
/** Mot de passe d'un compte : variable MDP_<IDENTIFIANT> (Render, ou fichier .env sur le Mac — jamais dans le code ni sur GitHub), sinon la valeur de repli */
export const mdpDe = (u, repli) => process.env[`MDP_${u.toUpperCase()}`] || repli;

/** @param {{ B: string, motDePasse: (identifiant: string) => string }} o */
export async function preparerSoiree({ B, motDePasse }) {
  const D = await import('../server/event/domain.mjs');
  const A = await import('../server/event/auth.mjs');
  const db = await import('../server/db.mjs');
  const PW = {};
  const compte = (u, nom, roles) => { PW[u] = motDePasse(u); A.createStaff({ username: u, displayName: nom, roles, password: PW[u] }); return db.getDb().prepare('SELECT * FROM staff_users WHERE username = ?').get(u); };
  const [adm] = COMPTES.map(([u, nom, roles]) => compte(u, nom, roles));
  const EVT = D.createEvent({ name: 'Vente privée MAGALAÏ', slug: SLUG, venue: 'Salle Faguillon, Cologny', startsAt: Date.now() - 45 * 60000, endsAt: Date.now() + 12 * 3600000, mode: 'rehearsal' }, adm);
  D.openEvent(EVT, adm);

  const ck = {}; let n = 0; const cle = () => `demo-soiree-cle-${String(++n).padStart(6, '0')}`;
  async function J(p, { method = 'GET', body, cookie, staff = false, guest = false } = {}) {
    const r = await fetch(B + p, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...(staff ? { 'x-mg-staff': '1' } : {}), ...(guest ? { 'x-mg-guest': '1' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({})); if (!r.ok) console.log(`  (jeu d'essai) ${method} ${p} → ${r.status} ${j.code || ''}`); return { status: r.status, body: j, headers: r.headers };
  }
  for (const u of ['diego', 'nolann', 'claire']) ck[u] = (await J('/event/api/staff/login', { method: 'POST', body: { username: u, password: PW[u] } })).headers.get('set-cookie').split(';')[0];
  const equipe = (u, p, body) => J('/event/api/staff/' + p, { method: 'POST', body, cookie: ck[u], staff: true });
  async function invitee(prenom, nom, skus, valider) {
    const g = await J('/event/api/guest/identify', { method: 'POST', guest: true, body: { firstName: prenom, lastName: nom, email: `${prenom.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()}.${nom.toLowerCase()}@example.com`, phone: '079 000 00 00', slug: SLUG } });
    const c = g.headers.get('set-cookie').split(';')[0];
    for (const s of skus) await J(`/event/api/guest/cart/items/${s}`, { method: 'PUT', guest: true, cookie: c, body: { qty: 1 } });
    if (valider) await J('/event/api/reservations', { method: 'POST', guest: true, cookie: c, body: { idemKey: cle(), ...valider } });
    return { cookie: c, id: valider ? db.getDb().prepare('SELECT id FROM reservations WHERE event_id = ? AND first_name = ?').get(EVT, prenom)?.id : null };
  }
  const nina = await invitee('Nina', 'Rossi', [], null);   // identifiée, sans sélection
  const dispo = (await J('/event/api/catalogue', { cookie: nina.cookie })).body.products.filter((p) => p.available >= 3).map((p) => p.sku);
  const sku = (i) => dispo[i % dispo.length];
  const lea = await invitee('Léa', 'Rochat', [sku(0), sku(1)], { phone: '079 210 33 44', notifyPref: 'email', sameNumber: true });   // payée et remise
  await equipe('diego', 'claim', { id: lea.id }); await equipe('diego', 'ready', { id: lea.id });
  const total = (await equipe('nolann', 'reservation', { id: lea.id })).body.reservation?.totalCents;
  await equipe('nolann', 'cashin/start', { id: lea.id }); await equipe('nolann', 'cashin/confirm', { id: lea.id, method: 'card', amountCents: total, idemKey: cle() });
  await equipe('nolann', 'handover', { id: lea.id });   // la facture PDF part automatiquement à l'approbation du paiement
  const maya = await invitee('Maya', 'Keller', [sku(2)], { phone: '079 444 55 66', notifyPref: 'whatsapp', sameNumber: true });   // prête, WhatsApp à envoyer
  await equipe('diego', 'claim', { id: maya.id }); await equipe('diego', 'ready', { id: maya.id });
  const jade = await invitee('Jade', 'Martin', [sku(3)], { phone: '078 555 66 77', notifyPref: 'email', sameNumber: true });   // en préparation
  await equipe('diego', 'claim', { id: jade.id });
  await invitee('Sofia', 'Bianchi', [sku(4), sku(5)], { phone: '076 123 45 67', notifyPref: 'whatsapp', sameNumber: true });   // à préparer
  await invitee('Clara', 'Meier', [sku(6), sku(7)], null);   // sélection en cours, pas validée
  // délai de retrait passé : « À déballer », encore réservée (on avance son échéance pour la démonstration)
  const sarah = await invitee('Sarah', 'Dubois', [sku(8)], { phone: '079 333 22 11', notifyPref: 'email', sameNumber: true });
  await equipe('diego', 'claim', { id: sarah.id }); await equipe('diego', 'ready', { id: sarah.id });
  db.getDb().prepare('UPDATE reservations SET expires_at = ? WHERE id = ?').run(Date.now() - 1000, sarah.id); D.expireDue();
  // vente assistée : Claire saisit Zoé, ajoute deux pièces avec son accord (panier partagé), puis valide Emma
  const vente = (p, body, method = 'POST') => J('/event/api/vente/' + p, { method, body, cookie: ck.claire, staff: true });
  const zoe = (await vente('clients', { firstName: 'Zoé', lastName: 'Favre', email: 'zoe.favre@example.com' })).body.client;
  if (zoe) for (const x of [sku(9), sku(10)]) await vente('cart', { id: zoe.id, sku: x, qty: 1, consent: true }, 'PUT');
  const emma = (await vente('clients', { firstName: 'Emma', lastName: 'Roux', email: 'emma.roux@example.com' })).body.client;
  if (emma) { await vente('cart', { id: emma.id, sku: sku(11), qty: 1, consent: true }, 'PUT'); await vente('validate', { id: emma.id, phone: '078 222 11 00', notifyPref: 'email', idemKey: cle() }); }
  const prod = (await (await fetch(B + '/api/catalogue')).json()).produits.find((x) => x.stock > 2);   // boutique en ligne : commande TWINT en attente
  await fetch(B + '/api/commandes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client: { prenom: 'Lou', nom: 'Martin', email: 'lou.martin@example.com', tel: '079 123 45 67' }, adresse: { rue: 'Rue du Rhône 12', npa: '1204', ville: 'Genève' }, livraison: 'standard', paiement: 'twint', lignes: [{ slug: prod.slug, qty: 1 }] }) });
  return { PW, SLUG };
}

/** Les 5 interfaces : [lettre du cahier, nom, adresse, aide, identifiant (null = aucun, 'admin' = mot de passe seul)] */
export const LIENS = [
  ['A', 'Boutique en ligne', '/', 'Ce que voient les clientes du site. La commande se règle par TWINT.', null],
  ['B', 'Administration de la boutique', '/admin', 'Pièces, stock, galerie, commandes — « Paiements TWINT à valider ».', 'admin'],
  ['D', 'Vente privée — écran des invitées', `/event/${SLUG}`, 'Ce qu’ouvre le QR code. Pour jouer une 2ᵉ invitée : fenêtre de navigation privée (⌘⇧N).', null],
  ['V', 'Équipe — vente (vendeuses)', '/event/staff/vente', 'Claire et Magali : scanner ou chercher une cliente, sélection partagée, valider, suivre, encaisser.', 'claire'],
  ['C', 'Équipe — préparation', '/event/staff/preparation', 'Diego : « Préparer la commande », « Commande prête », « À déballer » → « Remettre en stock ».', 'diego'],
  ['C', 'Équipe — caisse', '/event/staff/caisse', 'Nolann : scanner, encaisser (facture PDF automatique), « Payer maintenant », remettre.', 'nolann'],
  ['B', 'Administration de la soirée', '/event/admin', 'Stock, réservations, exports, comptes, QR code, remise à zéro de la répétition.', 'magali'],
  ['E', 'MAGALAÏ Live', '/event/live', 'Ta soirée en direct : invitées, paniers, commandes, alertes, chiffres.', 'magali'],
];
export const RESUME_SOIREE = 'Dans la soirée fictive : Léa a payé et emporté ses boucles (facture PDF envoyée) · Maya est prête (WhatsApp à envoyer) · Jade est en préparation · Sofia et Emma (validée par Claire) attendent d’être préparées · Sarah a dépassé son délai : « À déballer », encore réservée · Zoé est accompagnée par Claire (sélection partagée) · Clara a un panier non validé · Nina vient d’arriver · Lou a commandé en ligne (TWINT à valider dans l’administration de la boutique). Magali a aussi accès à l’écran Vente.';
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Page « Démo MAGALAÏ » : les liens des 5 interfaces et leurs comptes.
 *  `secret(id)` renvoie le mot de passe à afficher, ou null pour ne pas l'écrire (site en ligne). */
export function pageLiens({ B, titre, sousTitre, note, secret }) {
  const ident = (id) => {
    if (!id) return '';
    const pw = secret(id);
    const qui = id === 'admin' ? '' : `identifiant : ${esc(id)} · `;
    return `<span class="id">${qui}mot de passe : ${pw ? esc(pw) : 'celui que tu as choisi (DEMO_PASSWORD)'}</span>`;
  };
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Démo MAGALAÏ — les 5 interfaces</title>
<style>body{margin:0;background:#FBF7F1;color:#2a1a1d;font:16px/1.5 Georgia,serif}header{background:#6E1423;color:#F1D682;padding:28px 20px;text-align:center}h1{margin:0;font-weight:400;letter-spacing:.04em}header p{margin:.4em 0 0;color:#f6ead0;font-size:14px}main{max-width:820px;margin:0 auto;padding:20px}.c{background:#fff;border:1px solid #ead9b8;border-left:4px solid #6E1423;padding:14px 16px;margin:12px 0}.c a{color:#6E1423;font-size:19px}.c small{display:block;color:#6b5a5d;margin:.2em 0;overflow-wrap:anywhere}.t{display:inline-block;background:#6E1423;color:#F1D682;font:700 11px/1 sans-serif;padding:4px 7px;margin-right:8px;vertical-align:middle}.id{font:14px ui-monospace,Menlo,monospace;background:#f6efe2;padding:3px 8px;display:inline-block;margin-top:4px}.n{font-size:14px;background:#fff8e6;border:1px solid #F1D682;padding:12px 16px}</style></head><body>
<header><h1>${esc(titre)}</h1><p>${esc(sousTitre)}</p></header><main>
<p class="n">${note}</p>
${LIENS.map(([t, nom, p, aide, id]) => `<div class="c"><span class="t">${t}</span><a href="${B}${p}" target="_blank" rel="noopener">${esc(nom)}</a><small>${esc(B + p)}</small><small>${esc(aide)}</small>${ident(id)}</div>`).join('\n')}
<p class="n">${esc(RESUME_SOIREE)}</p>
</main></body></html>`;
}
