// Configuration : variables d'environnement (+ fichier .env facultatif à la racine du projet)
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadEnvFile(file) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    const v = m[2].replace(/^["']|["']$/g, '');
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
loadEnvFile(path.join(ROOT, '.env'));

/** Adresse de la visiteuse. Derrière un relais (Vercel, nginx d'Infomaniak) toutes les visites arrivent avec l'IP du relais :
 *  avec TRUST_PROXY=1 on lit X-Forwarded-For (sinon les limites anti-abus bloqueraient tout le monde en même temps). */
export function clientIp(req) {
  if (process.env.TRUST_PROXY === '1') {
    const f = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || String(req.headers['x-real-ip'] || '').trim();
    if (f) return f;
  }
  return req.socket.remoteAddress || '?';
}

const env = (k, d) =>(process.env[k] !== undefined && process.env[k] !== '' ? process.env[k] : d);

export const config = {
  port: Number(env('PORT', 8800)),
  host: env('HOST', '127.0.0.1'),
  dev: env('NODE_ENV', 'development') !== 'production',
  publicUrl: env('PUBLIC_URL', ''),                    // ex. https://www.magalai.ch (liens des e-mails)
  siteUrl: env('PUBLIC_URL', 'https://www.magalai.ch').replace(/\/$/, ''),   // adresse officielle : canonical, Open Graph, données structurées, sitemap
  gscVerification: env('GSC_VERIFICATION', ''),        // code de validation Google Search Console (balise meta)
  bingVerification: env('BING_VERIFICATION', ''),
  dbFile: path.resolve(ROOT, env('DB_FILE', 'data/magalai.db')),
  backupDir: path.resolve(ROOT, env('BACKUP_DIR', 'data/sauvegardes')),   // copies automatiques de la base (voir server/sauvegarde.mjs)
  publicDir: path.join(ROOT, 'public'),
  uploadDir: path.join(ROOT, 'public', 'assets', 'img', 'produits'),
  galerieDir: path.join(ROOT, 'public', 'assets', 'img', 'galerie'),   // photos de la page « Occasions spéciales » (ajoutées depuis l'admin)

  // E-mails : la boîte info@magalai.ch n'est pas encore activée → mode « outbox » (les messages sont rangés
  // dans le dossier outbox/ et dans l'admin). Dès que la boîte existe : MAIL_MODE=smtp + SMTP_*.
  ownerEmail: env('OWNER_EMAIL', 'info@magalai.ch'),
  // vente privée : la confirmation de chaque commande payée est envoyée à ces adresses (séparées par des virgules)
  eventNotifyEmails: env('EVENT_NOTIFY_EMAILS', 'info@magalai.ch,magalimurithk@gmail.com').split(',').map((s) => s.trim()).filter(Boolean),
  // en-tête des factures : seules les informations connues sont affichées ; adresse, n° IDE et TVA se complètent ici ou dans .env
  // aucune mention de TVA (entreprise non assujettie, 07/12/2026) ; téléphone des factures donné par Magali le 07/12/2026 — « à confirmer »
  invoice: { nom: env('INVOICE_NAME', 'MAGALAÏ'), adresse: env('INVOICE_ADDRESS', 'Genève, Suisse'), ide: env('INVOICE_IDE', ''), tel: env('INVOICE_PHONE', '+41 79 851 00 79') },
  mailFrom: env('MAIL_FROM', 'MAGALAÏ <info@magalai.ch>'),
  mailMode: env('MAIL_MODE', 'outbox'),                // outbox | smtp | resend
  resend: { apiKey: env('RESEND_API_KEY', '') },
  smtp: {
    host: env('SMTP_HOST', ''), port: Number(env('SMTP_PORT', 465)), secure: env('SMTP_SECURE', 'true') !== 'false',
    user: env('SMTP_USER', ''), pass: env('SMTP_PASS', ''),
  },
  // SMS (vente privée) : outbox = simulation (rien n'est envoyé) · twilio = envoi réel
  sms: {
    mode: env('SMS_MODE', 'outbox'),
    twilio: { accountSid: env('TWILIO_ACCOUNT_SID', ''), authToken: env('TWILIO_AUTH_TOKEN', ''), from: env('TWILIO_SMS_FROM', '') },   // from : MAGALAI (expéditeur alphanumérique) ou numéro Twilio +41…
  },
  // WhatsApp (vente privée, 11/12/2026) : twilio = envoi automatique réel · simulation = journalisé, visible sur le pass, rien ne part ·
  // assiste = ancien fonctionnement (l'équipe envoie depuis son téléphone, lien wa.me). Par défaut : twilio si TWILIO_WHATSAPP_FROM est renseigné, sinon simulation.
  whatsapp: {
    mode: env('WHATSAPP_MODE', env('TWILIO_WHATSAPP_FROM', '') ? 'twilio' : 'simulation'),
    from: env('TWILIO_WHATSAPP_FROM', ''),   // numéro WhatsApp Twilio : +14155238886 (bac à sable) ou votre numéro approuvé
    // modèles approuvés (Content SID « HX… ») par étape ; variables {{1}} prénom, {{2}} n° de commande, {{3}} minutes ou heure, {{4}} lien de suivi
    templates: { ready: env('TWILIO_WA_TPL_READY', ''), unpack: env('TWILIO_WA_TPL_UNPACK', ''), extended: env('TWILIO_WA_TPL_EXTENDED', ''), expired: env('TWILIO_WA_TPL_EXPIRED', '') },
  },
  outboxDir: path.join(ROOT, 'outbox'),
  lowStockAlert: Number(env('LOW_STOCK_ALERT', 0)),    // 0 = alerte seulement à l'épuisement ; 2 = aussi quand il reste ≤ 2

  // Admin : à changer avant la mise en ligne !
  adminPassword: env('ADMIN_PASSWORD', 'magalai-demo'),
  sessionSecret: env('SESSION_SECRET', 'dev-secret-change-me'),

  // Paiement : « demo » = simulation (aucun vrai débit) ; « twint-manuel » = instructions de virement TWINT
  paymentMode: env('PAYMENT_MODE', 'demo'),
  twintNumber: env('TWINT_NUMBER', '+41 79 953 12 97'),
  // Stripe (PAYMENT_MODE=stripe) : clé secrète et secret de signature des webhooks (jamais dans le dépôt : fichier .env du serveur)
  stripe: { secretKey: env('STRIPE_SECRET_KEY', ''), webhookSecret: env('STRIPE_WEBHOOK_SECRET', '') },
};

/** Livraison (3 modes) — prix et délais à confirmer par la boutique */
export const SHOP = {
  devise: 'CHF',
  livraison: [
    { id: 'standard', nom: 'Standard', delai: '3 à 5 jours ouvrés', prix: 3.9, gratuitDes: 49.9, note: 'En Suisse : offerte dès CHF 49.90' },
    { id: 'rapide', nom: 'Rapide', delai: '1 à 2 jours ouvrés', prix: 4.9, gratuitDes: null, note: 'Colis suivi' },
    { id: 'express', nom: 'Express', delai: 'Le jour même', prix: 15, gratuitDes: null, note: 'Coursier à la maison, au bureau ou au restaurant — vous choisissez · commande passée avant midi · livré l’après-midi · Genève ; hors zone : sur devis (appelez le +41 79 851 00 79 ou écrivez à info@magalai.ch)', vedette: true,
      zones: ['1201', '1202', '1203', '1204', '1205', '1206', '1207', '1208', '1212', '1223', '1227'] },   // 16/12/2026 : zones Express à CHF 15 ; hors zone : devis de livraison
  ],
  retours: { jours: 3 },                                   // échanges acceptés sous 3 jours
  ecrinCadeau: { prix: 2.9 },                              // écrin cadeau en option : CHF 2.90 pièce (n'entre pas dans le calcul de la livraison offerte)
  cadeau: { ecrin: true, message: true },
  contact: { email: 'info@magalai.ch', tel: '+41 79 851 00 79', instagram: 'magalal_bouclesdoreilles', site: 'www.magalai.ch' },
};
