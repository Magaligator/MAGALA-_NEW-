// E-mails : modèles, file d'attente (table emails), envoi SMTP ou rangement dans outbox/
import net from 'node:net';
import tls from 'node:tls';
import os from 'node:os';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { config, SHOP } from './config.mjs';
import { insertEmail, emailsToSend, markEmail, getEmail } from './db.mjs';

// ------------------------------------------------------------------ outils
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const chf = (n) => `CHF ${Number(n).toFixed(2)}`;
const base = () => (config.publicUrl || `http://localhost:${config.port}`).replace(/\/$/, '');
const modeNom = (id) => SHOP.livraison.find((x) => x.id === id)?.nom || id;

function layout(titre, corpsHtml) {
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#f7f1e6;font-family:Georgia,'Times New Roman',serif;color:#2b1519">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f7f1e6;padding:24px 12px"><tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #eadfcb">
<tr><td align="center" bgcolor="#6e1423" style="background:#6e1423;padding:26px 28px;text-align:center"><img src="${base()}/assets/img/email/logo-entete.png" width="230" alt="MAGALAÏ" style="display:block;margin:0 auto;border:0;width:230px;max-width:100%;height:auto"><div style="font:11px Arial,sans-serif;letter-spacing:.24em;color:#f1d682;text-transform:uppercase;margin-top:12px">Every earring tells her story</div></td></tr>
<tr><td style="padding:28px"><h1 style="margin:0 0 14px;font:400 22px Georgia,serif;color:#6e1423">${esc(titre)}</h1>${corpsHtml}</td></tr>
<tr><td style="padding:18px 28px;border-top:1px solid #eadfcb;font:12px Arial,sans-serif;color:#7a6b6b;text-align:center">MAGALAÏ · ${esc(SHOP.contact.email)} · ${esc(SHOP.contact.tel)}</td></tr>
</table></td></tr></table></body></html>`;
}
const p = (t) => `<p style="margin:0 0 12px;font:15px/1.6 Arial,sans-serif">${t}</p>`;
const lignesHtml = (o) => `<table width="100%" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font:14px Arial,sans-serif">${o.lignes.map((l) =>
  `<tr style="border-bottom:1px solid #eadfcb"><td>${esc(l.nom)} × ${l.qty}</td><td align="right">${chf(l.prix * l.qty)}</td></tr>`).join('')}
${o.ecrins ? `<tr><td>Écrin cadeau × ${o.ecrins}</td><td align="right">${chf(o.ecrins * o.ecrinPrix)}</td></tr>` : ''}
${o.remise ? `<tr><td>Code promo ${esc(o.codePromo)}</td><td align="right">−${chf(o.remise)}</td></tr>` : ''}
<tr><td>Livraison ${esc(modeNom(o.livraison))}</td><td align="right">${o.frais ? chf(o.frais) : 'offerte'}</td></tr>
<tr><td><b>Total</b></td><td align="right"><b>${chf(o.total)}</b></td></tr></table>`;
const lignesTexte = (o) => o.lignes.map((l) => `  - ${l.nom} × ${l.qty} : ${chf(l.prix * l.qty)}`).join('\n')
  + (o.ecrins ? `\n  Écrin cadeau × ${o.ecrins} : ${chf(o.ecrins * o.ecrinPrix)}` : '')
  + (o.remise ? `\n  Code promo ${o.codePromo} : −${chf(o.remise)}` : '')
  + `\n  Livraison ${modeNom(o.livraison)} : ${o.frais ? chf(o.frais) : 'offerte'}\n  TOTAL : ${chf(o.total)}`;
const adresseTexte = (o) => `${o.client.prenom} ${o.client.nom}\n${o.adresse.rue}${o.adresse.complement ? '\n' + o.adresse.complement : ''}\n${o.adresse.npa} ${o.adresse.ville}\n${o.adresse.pays}\nTél. ${o.client.tel || '—'} · ${o.client.email}`;

// ------------------------------------------------------------------ modèles
export const templates = {
  /** « Plus en stock » → info@magalai.ch */
  stockEpuise(prod, { enAttente = 0 } = {}) {
    const url = `${base()}/admin`;
    const text = `La pièce ${prod.nom} (${prod.ref}) n'est plus en stock.\n\nCollection : ${prod.collection}\nPrix : ${chf(prod.prix)}\n${enAttente ? `${enAttente} cliente(s) attendent son retour.\n` : ''}\nRéapprovisionner : ${url}\n`;
    return { to: config.ownerEmail, subject: `Plus en stock : ${prod.nom} (${prod.ref})`, type: 'stock-epuise', ref: prod.slug, text,
      html: layout(`${prod.nom} n'est plus en stock`, p(`La pièce <b>${esc(prod.nom)}</b> (${esc(prod.ref)}, ${esc(prod.collection)}) vient de passer à <b>0</b> en stock.`)
        + (enAttente ? p(`${enAttente} cliente(s) ont demandé à être prévenue(s) de son retour.`) : '')
        + p(`<a href="${url}" style="color:#6e1423">Mettre à jour le stock dans l'admin</a>`)) };
  },
  /** Paiement Stripe reçu alors qu'une autre cliente a payé la dernière pièce avant : la boutique doit rembourser ou réapprovisionner → info@magalai.ch */
  paiementSansStock(o, manque = []) {
    const url = `${base()}/admin`;
    const liste = manque.map((m) => `${m.nom} (voulu ${m.voulu}, en stock ${m.dispo})`).join(' ; ');
    const text = `ATTENTION : la commande ${o.numero} (${o.client.prenom} ${o.client.nom}, ${chf(o.total)}) est payée, mais le stock ne suffit plus : ${liste}.\nUne autre cliente a payé la pièce avant elle.\nRéapprovisionnez, ou remboursez cette commande dans Stripe puis annulez-la dans l'admin. La cliente n'a PAS reçu de confirmation.\n${url}\n`;
    return { to: config.ownerEmail, subject: `À traiter : ${o.numero} payée mais pièce déjà vendue`, type: 'paiement-sans-stock', ref: o.numero, text,
      html: layout(`Commande ${o.numero} payée, pièce déjà vendue`, p(`La commande <b>${esc(o.numero)}</b> (${esc(o.client.prenom)} ${esc(o.client.nom)}, ${chf(o.total)}) est payée, mais le stock ne suffit plus : ${esc(liste)}.`)
        + p('Une autre cliente a payé cette pièce avant elle. Réapprovisionnez, ou remboursez cette commande dans Stripe puis annulez-la dans l’admin.')
        + p('La cliente n’a <b>pas</b> reçu de confirmation.')
        + p(`<a href="${url}" style="color:#6e1423">Ouvrir l'admin</a>`)) };
  },
  stockBas(prod) {
    const text = `Il ne reste que ${prod.stock} exemplaire(s) de ${prod.nom} (${prod.ref}).\n${base()}/admin\n`;
    return { to: config.ownerEmail, subject: `Stock bas : ${prod.nom} (${prod.stock} restant)`, type: 'stock-bas', ref: prod.slug, text,
      html: layout(`Stock bas : ${prod.nom}`, p(`Il ne reste que <b>${prod.stock}</b> exemplaire(s) de ${esc(prod.nom)} (${esc(prod.ref)}).`)) };
  },
  /** Une cliente demande à être prévenue du retour d'une pièce épuisée → info@magalai.ch */
  demandeRetour(prod, email) {
    const text = `${email} souhaite être prévenue du retour en stock de ${prod.nom} (${prod.ref}).\n`;
    return { to: config.ownerEmail, subject: `Demande de retour en stock : ${prod.nom}`, type: 'demande-retour', ref: prod.slug, text,
      html: layout(`Demande de retour en stock`, p(`<b>${esc(email)}</b> souhaite être prévenue du retour de <b>${esc(prod.nom)}</b> (${esc(prod.ref)}).`)) };
  },
  /** La pièce est de retour → cliente */
  retourEnStock(prod, email) {
    const url = `${base()}/produit/${prod.slug}`;
    const text = `Bonne nouvelle : ${prod.nom} est de retour chez MAGALAÏ.\n${url}\n\nEvery earring tells her story.\n`;
    return { to: email, subject: `${prod.nom} est de retour`, type: 'retour-en-stock', ref: prod.slug, text,
      html: layout(`${prod.nom} est de retour`, p(`La pièce que vous attendiez est de nouveau disponible.`) + p(`<a href="${url}" style="color:#6e1423">Voir ${esc(prod.nom)}</a>`)) };
  },
  commandeProprietaire(o) {
    const text = `Nouvelle commande ${o.numero} — ${chf(o.total)} (${modeNom(o.livraison)}) — statut : ${o.statut}\n\n${lignesTexte(o)}\n\nLivrer à :\n${adresseTexte(o)}\n${o.cadeau?.actif ? `\nCADEAU — message : ${o.cadeau.message || '(aucun)'} ${o.cadeau.de ? '— de ' + o.cadeau.de : ''}\n` : ''}${o.note ? `\nNote : ${o.note}\n` : ''}\nAdmin : ${base()}/admin\n`;
    return { to: config.ownerEmail, subject: `Nouvelle commande ${o.numero} — ${chf(o.total)} (${modeNom(o.livraison)})`, type: 'commande', ref: o.numero, text,
      html: layout(`Nouvelle commande ${o.numero}`, lignesHtml(o) + p(`<b>Livrer à :</b><br>${esc(adresseTexte(o)).replace(/\n/g, '<br>')}`)
        + (o.cadeau?.actif ? p(`<b>Cadeau</b> — « ${esc(o.cadeau.message || '')} » ${o.cadeau.de ? '— ' + esc(o.cadeau.de) : ''}`) : '')) };
  },
  commandeCliente(o) {
    const payee = o.statut === 'payee';
    const suivi = `${base()}/merci?n=${o.numero}&t=${o.token}`;
    const liv = SHOP.livraison.find((x) => x.id === o.livraison);
    const quand = new Intl.DateTimeFormat('fr-CH', { timeZone: 'Europe/Zurich', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(o.createdAt || Date.now()));
    const enLigne = o.paiement === 'stripe';
    const payDetail = payee ? 'Votre règlement a bien été reçu, merci !'
      : enLigne ? 'Réglez par carte bancaire ou TWINT sur la page sécurisée de notre partenaire Stripe. Votre commande part dès réception du paiement.'
      : `Réglez par TWINT au ${config.twintNumber}, en indiquant « ${o.numero} » dans le message. Votre commande part dès réception du paiement.`;
    const payTexte = (payee ? 'Paiement reçu — ' : 'Paiement en attente — ') + payDetail;
    const gift = o.cadeau?.actif ? `Cadeau — message : « ${o.cadeau.message || '(aucun)'} »${o.cadeau.de ? ' — de ' + o.cadeau.de : ''}` : '';
    const text = `Bonjour ${o.client.prenom},\n\nMerci pour votre commande ${o.numero}, passée le ${quand}.\n${payTexte}\n${!payee && enLigne ? `Payer ma commande : ${suivi}\n` : ''}\n${lignesTexte(o)}\n\nLivraison ${modeNom(o.livraison)} (${liv?.delai || ''}) :\n${adresseTexte(o)}\n${gift ? `\n${gift}\n` : ''}\nSuivi de commande : ${suivi}\n\nÉchange possible sous ${SHOP.retours.jours} jours. Une question : ${SHOP.contact.email} · ${SHOP.contact.tel}\n\nEvery earring tells her story.\nMAGALAÏ — ${SHOP.contact.site}`;
    const serif = "Georgia,'Times New Roman',serif"; const sans = "Arial,Helvetica,sans-serif";
    const th = `font:11px ${sans};letter-spacing:.18em;text-transform:uppercase;color:#8a6a1c`;
    const miniature = (l) => (/^[a-z0-9-]+$/i.test(String(l.slug || '')) && existsSync(new URL(`../public/assets/img/email/${l.slug}.jpg`, import.meta.url))
      ? `<img src="${base()}/assets/img/email/${esc(l.slug)}.jpg" width="72" height="72" alt="" style="display:block;border:0;width:72px;height:72px;background:#f6f1e8">`
      : `<table width="72" height="72" cellpadding="0" cellspacing="0" bgcolor="#f6f1e8"><tr><td align="center" style="font:22px Georgia,serif;color:#b8923a">&#9670;</td></tr></table>`);
    const lignes = o.lignes.map((l) => `<tr>
<td width="84" valign="top" style="padding:14px 0;border-bottom:1px solid #e2d8c7">${miniature(l)}</td>
<td valign="top" style="padding:14px 8px;border-bottom:1px solid #e2d8c7;font:15px/1.4 ${serif};color:#2b1519"><b style="font-weight:600">${esc(l.nom)}</b><br><span style="font:13px ${sans};color:#6e6163">Quantité ${l.qty} × ${chf(l.prix)}</span></td>
<td valign="top" align="right" style="padding:14px 0;border-bottom:1px solid #e2d8c7;font:15px ${sans};color:#2b1519;white-space:nowrap">${chf(l.prix * l.qty)}</td></tr>`).join('');
    const ligneTotal = (nom, val, fort) => `<tr><td style="padding:6px 0;font:${fort ? '600 16px' : '14px'} ${sans};color:${fort ? '#6e1423' : '#6e6163'}">${nom}</td><td align="right" style="padding:6px 0;font:${fort ? '600 18px' : '14px'} ${sans};color:${fort ? '#6e1423' : '#2b1519'};white-space:nowrap">${val}</td></tr>`;
    const bouton = (url, label) => `<table cellpadding="0" cellspacing="0" style="margin:0 auto"><tr><td align="center" bgcolor="#6e1423" style="background:#6e1423;border-radius:2px"><a href="${url}" style="display:inline-block;padding:14px 34px;font:600 12px ${sans};letter-spacing:.2em;text-transform:uppercase;color:#f1d682;text-decoration:none">${label}</a></td></tr></table>`;
    const carte = (titre, corps) => `<td width="50%" valign="top" style="padding:0 8px 0 0"><div style="${th};margin-bottom:8px">${titre}</div><div style="font:14px/1.6 ${sans};color:#2b1519">${corps}</div></td>`;
    const adresse = `${esc(o.client.prenom)} ${esc(o.client.nom)}<br>${esc(o.adresse.rue)}${o.adresse.complement ? '<br>' + esc(o.adresse.complement) : ''}<br>${esc(o.adresse.npa)} ${esc(o.adresse.ville)}<br>${esc(o.adresse.pays)}`;
    const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>Votre commande MAGALAÏ ${esc(o.numero)}</title></head>
<body style="margin:0;padding:0;background:#f6f1e8;color:#2b1519">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#f6f1e8">Merci ${esc(o.client.prenom)} — votre commande ${esc(o.numero)} (${chf(o.total)}) est bien enregistrée.</div>
<table width="100%" cellpadding="0" cellspacing="0" bgcolor="#f6f1e8" style="background:#f6f1e8"><tr><td align="center" style="padding:24px 10px">
<table width="600" cellpadding="0" cellspacing="0" bgcolor="#fcfaf6" style="width:100%;max-width:600px;background:#fcfaf6;border:1px solid #e2d8c7">
<tr><td align="center" bgcolor="#6e1423" style="background:#6e1423;padding:30px 24px 24px"><img src="${base()}/assets/img/email/logo-entete.png" width="240" alt="MAGALAÏ" style="display:block;margin:0 auto;border:0;width:240px;max-width:100%;height:auto"><div style="font:11px ${sans};letter-spacing:.26em;color:#f1d682;text-transform:uppercase;margin-top:14px">Every earring tells her story</div></td></tr>
<tr><td height="3" style="height:3px;line-height:3px;font-size:0;background:#f1d682">&nbsp;</td></tr>
<tr><td style="padding:34px 32px 8px;text-align:center"><div style="${th}">Confirmation de commande</div>
<h1 style="margin:10px 0 12px;font:400 32px/1.2 ${serif};color:#6e1423">Merci, ${esc(o.client.prenom)}</h1>
<p style="margin:0;font:15px/1.7 ${sans};color:#4a3a3d">Votre commande est bien enregistrée. Voici votre reçu.</p></td></tr>
<tr><td style="padding:22px 32px 6px"><table width="100%" cellpadding="0" cellspacing="0" bgcolor="#f6f1e8" style="background:#f6f1e8;border:1px solid #e2d8c7"><tr>
<td width="50%" style="padding:14px 16px"><div style="${th}">Commande</div><div style="font:600 17px ${sans};color:#2b1519;margin-top:4px">${esc(o.numero)}</div></td>
<td width="50%" style="padding:14px 16px"><div style="${th}">Date</div><div style="font:14px ${sans};color:#2b1519;margin-top:5px">${esc(quand)}</div></td></tr></table></td></tr>
<tr><td style="padding:14px 32px 4px"><table width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:14px 16px;border-left:3px solid ${payee ? '#3f7a4f' : '#b8923a'};background:${payee ? '#eef5ef' : '#fbf4dc'};font:14px/1.6 ${sans};color:#2b1519"><b>${payee ? 'Paiement reçu' : 'Paiement en attente'}</b><br>${esc(payDetail)}</td></tr></table>
${!payee && enLigne ? `<div style="padding:18px 0 4px">${bouton(suivi, 'Payer ma commande')}</div>` : ''}</td></tr>
<tr><td style="padding:22px 32px 0"><div style="${th};padding-bottom:6px;border-bottom:1px solid #b8923a">Votre sélection</div>
<table width="100%" cellpadding="0" cellspacing="0">${lignes}</table>
<table width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px">${ligneTotal('Sous-total', chf(o.sousTotal))}${o.ecrins ? ligneTotal(`Écrin cadeau × ${o.ecrins}`, chf(o.ecrins * o.ecrinPrix)) : ''}${o.remise ? ligneTotal(`Code promo ${esc(o.codePromo)}`, `−${chf(o.remise)}`) : ''}${ligneTotal(`Livraison ${esc(modeNom(o.livraison))}`, o.frais ? chf(o.frais) : 'offerte')}<tr><td colspan="2" style="border-top:1px solid #b8923a;font-size:0;line-height:0;height:6px">&nbsp;</td></tr>${ligneTotal('Total', chf(o.total), true)}</table></td></tr>
<tr><td style="padding:26px 32px 0"><table width="100%" cellpadding="0" cellspacing="0"><tr>
${carte('Livraison', `<b>${esc(modeNom(o.livraison))}</b> · ${esc(liv?.delai || '')}<br>${adresse}`)}
${carte('Contact', `${esc(o.client.email)}${o.client.tel ? '<br>' + esc(o.client.tel) : ''}`)}</tr></table></td></tr>
${gift ? `<tr><td style="padding:20px 32px 0"><table width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:14px 16px;background:#f7ecec;border-left:3px solid #6e1423;font:italic 15px/1.6 ${serif};color:#3d0a13">${esc(gift)}</td></tr></table></td></tr>` : ''}
<tr><td style="padding:30px 32px 10px">${bouton(suivi, 'Suivre ma commande')}</td></tr>
<tr><td style="padding:14px 32px 30px;text-align:center;font:13px/1.7 ${sans};color:#6e6163">Échange possible sous ${SHOP.retours.jours} jours. Une question ? Écrivez-nous à <a href="mailto:${esc(SHOP.contact.email)}" style="color:#6e1423">${esc(SHOP.contact.email)}</a> ou appelez le ${esc(SHOP.contact.tel)}.</td></tr>
<tr><td align="center" bgcolor="#3d0a13" style="background:#3d0a13;padding:20px 24px;font:12px/1.8 ${sans};color:#d9c9a8"><span style="letter-spacing:.3em;color:#f1d682;font:300 15px ${serif}">MAGALAÏ</span><br>${esc(SHOP.contact.site)} · ${esc(SHOP.contact.email)} · ${esc(SHOP.contact.tel)}<br>Instagram @${esc(SHOP.contact.instagram)}</td></tr>
</table></td></tr></table></body></html>`;
    return { to: o.client.email, subject: `Votre commande MAGALAÏ ${o.numero}`, type: 'commande-cliente', ref: o.numero, text, html };
  },
  /** Demande de retour (07/12/2026) → boutique, puis accusé de réception → cliente */
  retourProprietaire(x) {
    const lignes = x.items.map((i) => `· ${i.name} × ${i.qty}`).join('\n');
    const text = `Demande de retour ${x.ref}\nCommande : ${x.orderRef} (${x.source === 'online' ? 'boutique en ligne' : 'vente privée'})\nCliente : ${x.firstName} ${x.lastName || ''} <${x.email}>\nMotif : ${x.motif}\n\n${lignes}\n\nRaison :\n${x.reason}\n\nPhotos : ${x.photos}\nÀ traiter dans l'administration (onglet Retours) : ${base()}/admin\nAucun remboursement ni remise en stock n'est automatique.\n`;
    return { to: config.ownerEmail, subject: `Demande de retour ${x.ref} — ${x.motif} (${x.orderRef})`, type: 'retour-demande', ref: x.ref, text,
      html: layout(`Demande de retour ${x.ref}`, p(`<b>${esc(x.firstName)} ${esc(x.lastName || '')}</b> (${esc(x.email)}) — commande <b>${esc(x.orderRef)}</b> (${x.source === 'online' ? 'boutique en ligne' : 'vente privée'}).`)
        + p(`Motif : <b>${esc(x.motif)}</b>`) + p(x.items.map((i) => `${esc(i.name)} × ${i.qty}`).join('<br>')) + p(esc(x.reason).replace(/\n/g, '<br>'))
        + p(`${x.photos} photo(s) jointe(s) à la demande. <a href="${base()}/admin" style="color:#6e1423">Traiter dans l'administration (onglet Retours)</a>. Aucun remboursement ni remise en stock n'est automatique.`)) };
  },
  retourCliente(x) {
    const lignes = x.items.map((i) => `· ${i.name} × ${i.qty}`).join('\n');
    const text = `Bonjour ${x.firstName},\n\nNous avons bien reçu votre demande de retour ${x.ref} pour la commande ${x.orderRef} :\n${lignes}\n\nMotif : ${x.motif}.\nNous l'examinons et revenons vers vous rapidement par e-mail.\n\nMAGALAÏ — info@magalai.ch\n`;
    return { to: x.email, subject: `Votre demande de retour MAGALAÏ ${x.ref}`, type: 'retour-accuse', ref: x.ref, text,
      html: layout(`Demande de retour ${x.ref}`, p(`Bonjour ${esc(x.firstName)},`) + p(`Nous avons bien reçu votre demande de retour pour la commande <b>${esc(x.orderRef)}</b> :`)
        + p(x.items.map((i) => `${esc(i.name)} × ${i.qty}`).join('<br>')) + p(`Motif : ${esc(x.motif)}. Nous l'examinons et revenons vers vous rapidement par e-mail.`)) };
  },
  contact(m) {
    return { to: config.ownerEmail, subject: `Message du site : ${m.sujet || 'contact'}`, type: 'contact', ref: m.email,
      text: `De : ${m.nom} <${m.email}>\n\n${m.message}\n`,
      html: layout('Nouveau message', p(`<b>${esc(m.nom)}</b> (${esc(m.email)})`) + p(esc(m.message).replace(/\n/g, '<br>'))) };
  },
};

// ------------------------------------------------------------------ file d'attente + envoi
export function queue(msg) {
  const id = insertEmail(msg);
  return id;
}

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');
const encWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);
const addrOf = (s) => (String(s).match(/<([^>]+)>/)?.[1] || String(s)).trim();

export function buildMime(msg, from = config.mailFrom) {
  const boundary = '=_magalai_' + Math.random().toString(36).slice(2);
  const fromName = String(from).match(/^(.*?)\s*</)?.[1]?.replace(/^"|"$/g, '') || '';
  const head = [
    `From: ${fromName ? `${encWord(fromName)} <${addrOf(from)}>` : addrOf(from)}`,
    `To: ${msg.destinataire || msg.to}`,
    `Subject: ${encWord(msg.sujet || msg.subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${Date.now().toString(36)}.${Math.random().toString(36).slice(2)}@magalai.local>`,
    'MIME-Version: 1.0',
  ];
  const text = msg.texte ?? msg.text ?? '';
  const html = msg.html ?? '';
  const parts = [`--${boundary}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(text)}`];
  if (html) parts.push(`--${boundary}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(html)}`);
  const alt = `${parts.join('\r\n')}\r\n--${boundary}--\r\n`;
  let pj = []; try { pj = msg.pj ? JSON.parse(msg.pj) : (msg.attachments || []).map((a) => ({ name: a.name, mime: a.mime, b64: Buffer.from(a.data).toString('base64') })); } catch { pj = []; }
  if (!pj.length) return `${head.join('\r\n')}\r\nContent-Type: multipart/alternative; boundary="${boundary}"\r\n\r\n${alt}`;
  // pièce jointe (facture PDF) : multipart/mixed = [texte + HTML] puis les fichiers
  const mixed = '=_magalai_m_' + Math.random().toString(36).slice(2);
  const files = pj.map((a) => `--${mixed}\r\nContent-Type: ${a.mime}; name="${encWord(a.name)}"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename="${encWord(a.name)}"\r\n\r\n${a.b64.replace(/(.{76})/g, '$1\r\n')}`);
  return `${head.join('\r\n')}\r\nContent-Type: multipart/mixed; boundary="${mixed}"\r\n\r\n--${mixed}\r\nContent-Type: multipart/alternative; boundary="${boundary}"\r\n\r\n${alt}${files.join('\r\n')}\r\n--${mixed}--\r\n`;
}

/** Client SMTP minimal (TLS implicite sur 465 ou STARTTLS sur 587) */
export function smtpSend(cfg, msg, { timeout = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    let sock; let buf = ''; let waiting = null; let done = false;
    const fail = (e) => { if (done) return; done = true; clearTimeout(timer); try { sock?.destroy(); } catch { /* */ } reject(e instanceof Error ? e : new Error(String(e))); };
    const timer = setTimeout(() => fail(new Error('SMTP : délai dépassé')), timeout);
    const finish = () => { if (done) return; done = true; clearTimeout(timer); try { sock.end(); } catch { /* */ } resolve(true); };
    const onData = (d) => {
      buf += d.toString('utf8');
      const lines = buf.split(/\r?\n/);
      while (lines.length > 1) {
        // une réponse complète = dernière ligne « 250 texte » (sans tiret après le code)
        const idx = lines.findIndex((l) => /^\d{3} /.test(l));
        if (idx === -1) break;
        const reply = lines.splice(0, idx + 1);
        buf = lines.join('\r\n');
        const w = waiting; waiting = null;
        if (w) w(reply);
      }
    };
    const expect = (okPrefix) => new Promise((res, rej) => { waiting = (reply) => { const last = reply[reply.length - 1]; if (okPrefix.some((x) => last.startsWith(x))) res(reply); else rej(Object.assign(new Error('SMTP : ' + last), { reply })); }; });
    const send = async (line, ok) => { const w = expect(ok); sock.write(line + '\r\n'); return w; };
    const run = async () => {
      const greet = expect(['220']);
      await greet;
      let ehlo = await send(`EHLO ${os.hostname() || 'localhost'}`, ['250']);
      if (!cfg.secure && ehlo.some((l) => /STARTTLS/i.test(l))) {
        await send('STARTTLS', ['220']);
        sock.removeListener('data', onData);
        sock = tls.connect({ socket: sock, servername: cfg.host, rejectUnauthorized: cfg.rejectUnauthorized !== false });
        sock.on('data', onData); sock.on('error', fail);
        await new Promise((r) => sock.once('secureConnect', r));
        ehlo = await send(`EHLO ${os.hostname() || 'localhost'}`, ['250']);
      }
      if (cfg.user) {
        await send('AUTH LOGIN', ['334']);
        await send(Buffer.from(cfg.user).toString('base64'), ['334']);
        await send(Buffer.from(cfg.pass || '').toString('base64'), ['235']);
      }
      await send(`MAIL FROM:<${addrOf(cfg.from || config.mailFrom)}>`, ['250']);
      await send(`RCPT TO:<${addrOf(msg.destinataire || msg.to)}>`, ['250', '251']);
      await send('DATA', ['354']);
      const mime = buildMime(msg, cfg.from || config.mailFrom).replace(/^\./gm, '..');
      await send(mime + '.', ['250']);
      try { await send('QUIT', ['221']); } catch { /* */ }
      finish();
    };
    const connect = cfg.secure
      ? () => tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host, rejectUnauthorized: cfg.rejectUnauthorized !== false })
      : () => net.connect({ host: cfg.host, port: cfg.port });
    sock = connect();
    sock.on('data', onData); sock.on('error', fail);
    run().catch(fail);
  });
}

/** Transport injectable (tests) */
export const transport = { fetch: (...a) => globalThis.fetch(...a) };

/** Envoi via l'API HTTPS de Resend (https://resend.com/docs/api-reference/emails/send-email) */
export async function resendSend(cfg, msg, { timeout = 15000 } = {}) {
  const body = { from: cfg.from || config.mailFrom, to: [String(msg.destinataire || msg.to)], subject: msg.sujet || msg.subject || '', text: msg.texte ?? msg.text ?? '' };
  const html = msg.html ?? ''; if (html) body.html = html;
  // pièces jointes (facture PDF) : même stockage que pour le SMTP (colonne pj, base64)
  let pj = []; try { pj = msg.pj ? JSON.parse(msg.pj) : (msg.attachments || []).map((a) => ({ name: a.name, mime: a.mime, b64: Buffer.from(a.data).toString('base64') })); } catch { pj = []; }
  if (pj.length) body.attachments = pj.map((a) => ({ filename: a.name, content: a.b64, content_type: a.mime }));
  const res = await transport.fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `magalai-email-${msg.id}` },
    body: JSON.stringify(body), signal: AbortSignal.timeout(timeout),
  });
  const txt = await res.text().catch(() => '');
  if (!res.ok) throw new Error(`Resend ${res.status} ${txt.slice(0, 200)}`);
  return txt;
}

let flushing = false;
/** Envoie (ou range dans outbox/) tous les messages en attente. Retourne { envoyes, fichiers, erreurs } */
export async function flush() {
  if (flushing) return { envoyes: 0, fichiers: 0, erreurs: 0 };
  flushing = true;
  const r = { envoyes: 0, fichiers: 0, erreurs: 0 };
  try {
    for (const m of emailsToSend()) {
      try {
        if (config.mailMode === 'resend' && config.resend.apiKey) {
          await resendSend({ ...config.resend, from: config.mailFrom }, m);
          markEmail(m.id, 'envoye'); r.envoyes++;
        } else if (config.mailMode === 'smtp' && config.smtp.host) {
          await smtpSend({ ...config.smtp, from: config.mailFrom }, m);
          markEmail(m.id, 'envoye'); r.envoyes++;
        } else {
          mkdirSync(config.outboxDir, { recursive: true });
          const name = `${new Date().toISOString().replace(/[:.]/g, '-')}_${String(m.id).padStart(4, '0')}_${(m.type || 'mail')}.eml`;
          writeFileSync(path.join(config.outboxDir, name), buildMime(m));
          markEmail(m.id, 'fichier', { fichier: name }); r.fichiers++;
        }
      } catch (e) {
        markEmail(m.id, 'erreur', { erreur: String(e.message || e).slice(0, 300) }); r.erreurs++;
      }
    }
  } finally { flushing = false; }
  return r;
}

/** Met en file puis envoie sans bloquer la requête */
export function send(msg) {
  const id = queue(msg);
  setImmediate(() => { flush().catch(() => {}); });
  return id;
}

/** Pour les tests / l'admin : renvoyer un message précis */
export async function resend(id) {
  const m = getEmail(id);
  if (!m) throw new Error('Message introuvable');
  markEmail(id, 'en_attente');
  return flush();
}
