-- +migrate Up
-- Company switch for emailing customers when an air shipment departs, arrives
-- or is delivered. Off by default: emailing a forwarder's customers is the
-- forwarder's choice, never automatic.
ALTER TABLE org_notification_preferences
    ADD COLUMN customer_status_emails BOOLEAN NOT NULL DEFAULT FALSE AFTER shipment_status_updates;

-- +migrate Down
ALTER TABLE org_notification_preferences DROP COLUMN customer_status_emails;
