-- Migration 008 — WhatsApp automatique par Twilio (11/12/2026).
-- Les messages WhatsApp passent par la même file que les SMS (table « sms ») : canal = 'sms' | 'whatsapp'.
-- content_sid / variables : modèle WhatsApp approuvé (Twilio Content API), obligatoire hors bac à sable pour écrire en premier à une cliente.
ALTER TABLE sms ADD COLUMN canal TEXT NOT NULL DEFAULT 'sms';
ALTER TABLE sms ADD COLUMN content_sid TEXT;
ALTER TABLE sms ADD COLUMN variables TEXT;
