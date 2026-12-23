-- Migration 131: Add booking_id to carrier_webhook_events for direct correlation and auditing
-- Additive, nullable, and non-destructive.

-- +migrate Up
ALTER TABLE carrier_webhook_events
ADD COLUMN booking_id BIGINT NULL AFTER carrier_integration_id,
ADD INDEX idx_cwe_booking (org_id, booking_id);

-- +migrate Down
ALTER TABLE carrier_webhook_events
DROP INDEX idx_cwe_booking,
DROP COLUMN booking_id;
