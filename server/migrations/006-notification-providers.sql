ALTER TABLE emails ADD COLUMN resend_key TEXT;
ALTER TABLE emails ADD COLUMN resend_started_at INTEGER;
ALTER TABLE emails ADD COLUMN provider_id TEXT;

ALTER TABLE notifications ADD COLUMN cloud_started_at INTEGER;
ALTER TABLE notifications ADD COLUMN provider_id TEXT;
ALTER TABLE notifications ADD COLUMN delivered_at INTEGER;
CREATE UNIQUE INDEX idx_notifications_provider_id ON notifications(provider_id) WHERE provider_id IS NOT NULL;
ALTER TABLE notifications ADD COLUMN cloud_enabled INTEGER NOT NULL DEFAULT 0;
