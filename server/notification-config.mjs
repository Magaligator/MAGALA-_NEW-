// Charger le fichier .env local via la configuration commune, avant de lire les paramètres.
import './config.mjs';

export const notificationConfig = {
  resendKey: process.env.RESEND_API_KEY || '',
  autoExpirePickup: process.env.EVENT_AUTO_EXPIRE_PICKUP === '1',
  whatsappCloud: {
    enabled: process.env.WHATSAPP_MODE === 'cloud' && process.env.SITE_DEMO !== '1',
    token: process.env.WHATSAPP_ACCESS_TOKEN || '',
    phoneId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    version: process.env.WHATSAPP_GRAPH_VERSION || '',
    appSecret: process.env.WHATSAPP_APP_SECRET || '',
    verifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '',
  },
};
