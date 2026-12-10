// E-mails : modèles, file d'attente (table emails), envoi SMTP ou rangement dans outbox/
import { randomUUID } from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';
import os from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { config, SHOP } from './config.mjs';
import { notificationConfig } from './notification-config.mjs';
import { insertEmail, emailsToSend, markEmail, getEmail, getDb } from './db.mjs';

// ------------------------------------------------------------------ outils
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const chf = (n) => `CHF ${Number(n).toFixed(2)}`;
const base = () => (config.publicUrl || `http://localhost:${config.port}`).replace(/\/$/, '');
const modeNom = (id) => SHOP.livraison.find((x) => x.id === id)?.nom || id;

function layout(titre, corpsHtml) {
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#f7f1e6;font-family:Georgia,'Times New Roman',serif;color:#2b1519">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f7f1e6;padding:24px 12px"><tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #eadfcb">
<tr><td style="background:#6e1423;padding:26px 28px;text-align:center"><span style="font:300 30px Georgia,serif;letter-spacing:.32em;color:#f1d682">MAGALAÏ</span><br><span style="font:12px Arial,sans-serif;letter-spacing:.2em;color:#f1d682;text-transform:uppercase">Every earring tells her story</span></td></tr>
<tr><td style="padding:28px"><h1 style="margin:0 0 14px;font:400 22px Georgia,serif;color:#6e1423">${esc(titre)}</h1>${corpsHtml}</td></tr>
<tr><td style="padding:18px 28px;border-top:1px solid #eadfcb;font:12px Arial,sans-serif;color:#7a6b6b;text-align:center">MAGALAÏ · ${esc(SHOP.contact.email)} · ${esc(SHOP.contact.tel)}</td></tr>
</table></td></tr></table></body></html>`;
}
const p = (t) => `<p style="margin:0 0 12px;font:15px/1.6 Arial,sans-serif">${t}</p>`;
const lignesHtml = (o) => `<table width="100%" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font:14px Arial,sans-serif">${o.lignes.map((l) =>
  `<tr style="border-bottom:1px solid #eadfcb"><td>${esc(l.nom)} × ${l.qty}</td><td align="right">${chf(l.prix * l.qty)}</td></tr>`).join('')}
${o.ecrins ? `<tr><td>Écrin cadeau × ${o.ecrins}</td><td align="right">${chf(o.ecrins * o.ecrinPrix)}</td></tr>` : ''}
<tr><td>Livraison ${esc(modeNom(o.livraison))}</td><td align="right">${o.frais ? chf(o.frais) : 'offerte'}</td></tr>
<tr><td><b>Total</b></td><td align="right"><b>${chf(o.total)}</b></td></tr></table>`;
const lignesTexte = (o) => o.lignes.map((l) => `  - ${l.nom} × ${l.qty} : ${chf(l.prix * l.qty)}`).join('\n')
  + (o.ecrins ? `\n  Écrin cadeau × ${o.ecrins} : ${chf(o.ecrins * o.ecrinPrix)}` : '')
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
    const pay = o.statut === 'payee' ? 'Paiement reçu — merci !' : 'Votre commande est enregistrée ; elle sera préparée dès réception du paiement.';
    const text = `Bonjour ${o.client.prenom},\n\nMerci pour votre commande ${o.numero}.\n${pay}\n\n${lignesTexte(o)}\n\nLivraison ${modeNom(o.livraison)} (${SHOP.livraison.find((x) => x.id === o.livraison)?.delai || ''}) :\n${adresseTexte(o)}\n\nSuivi de commande : ${base()}/merci?n=${o.numero}&t=${o.token}\n\nEvery earring tells her story.\nMAGALAÏ`;
    return { to: o.client.email, subject: `Votre commande MAGALAÏ ${o.numero}`, type: 'commande-cliente', ref: o.numero, text,
      html: layout(`Merci, ${o.client.prenom}`, p(`Votre commande <b>${esc(o.numero)}</b> est bien enregistrée. ${esc(pay)}`) + lignesHtml(o)
        + p(`Livraison ${esc(modeNom(o.livraison))} : ${esc(SHOP.livraison.find((x) => x.id === o.livraison)?.delai || '')}.`)
        + p(`<a href="${base()}/merci?n=${o.numero}&t=${o.token}" style="color:#6e1423">Voir ma commande</a>`)) };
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

async function resendSend(message) {
  if (!notificationConfig.resendKey) throw new Error('Resend : clé API manquante');
  const db = getDb();
  db.prepare('UPDATE emails SET resend_key = ?, resend_started_at = ? WHERE id = ? AND resend_key IS NULL')
    .run('magalai-email/' + randomUUID(), Date.now(), message.id);
  const { resend_key: key, resend_started_at: started } = getEmail(message.id);
  // Les nouvelles tentatives automatiques utilisent la même clé pendant la fenêtre de déduplication Resend.
  if (Date.now() - started >= 23 * 3600000) {
    throw new Error('Resend : délai de nouvelle tentative dépassé, vérifier la livraison avant de renvoyer');
  }
  const attachments = JSON.parse(message.pj || '[]').map((file) => ({
    filename: file.name, content: file.b64,
  }));
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + notificationConfig.resendKey,
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
    },
    body: JSON.stringify({
      from: config.mailFrom, to: [message.destinataire], subject: message.sujet,
      text: message.texte, ...(message.html && { html: message.html }),
      ...(attachments.length && { attachments }),
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Resend : envoi refusé (HTTP ${response.status})`);
  const { id } = await response.json();
  if (typeof id !== 'string' || !id) throw new Error('Resend : identifiant d’envoi manquant');
  db.prepare('UPDATE emails SET provider_id = ? WHERE id = ?').run(id, message.id);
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
        if (config.mailMode === 'resend') {
          await resendSend(m);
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
  // Pour un échec, réutiliser la clé tant que la réponse précédente peut être incertaine.
  if (m.statut === 'envoye' || (m.resend_started_at && Date.now() - m.resend_started_at >= 23 * 3600000)) {
    getDb().prepare('UPDATE emails SET resend_key = NULL, resend_started_at = NULL, provider_id = NULL WHERE id = ?').run(id);
  }
  markEmail(id, 'en_attente');
  return flush();
}
