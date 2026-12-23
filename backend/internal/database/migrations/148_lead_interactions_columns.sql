-- +migrate Up
-- lead_interactions on MySQL never got the columns the leads code reads and writes:
-- 013c_sales_crm.sql defines them in PostgreSQL syntax, so it is skipped on MySQL.
-- Without them, logging or reading any lead email fails ("Unknown column 'channel'").
-- Each ALTER is separate so a re-run skips columns that already exist.
ALTER TABLE lead_interactions ADD COLUMN channel VARCHAR(50) NOT NULL DEFAULT 'EMAIL';
ALTER TABLE lead_interactions ADD COLUMN subject VARCHAR(500) NULL;
ALTER TABLE lead_interactions ADD COLUMN content LONGTEXT NULL;
ALTER TABLE lead_interactions ADD COLUMN raw_email_id VARCHAR(255) NULL;
ALTER TABLE lead_interactions ADD COLUMN thread_id VARCHAR(255) NULL;
ALTER TABLE lead_interactions ADD COLUMN sentiment VARCHAR(50) NULL;
ALTER TABLE lead_interactions ADD COLUMN intent VARCHAR(50) NULL;
ALTER TABLE lead_interactions ADD COLUMN linked_rfq_id BIGINT NULL;
ALTER TABLE lead_interactions ADD COLUMN ai_confidence INT NOT NULL DEFAULT 0;
ALTER TABLE lead_interactions ADD COLUMN parent_interaction_id BIGINT NULL;
ALTER TABLE lead_interactions MODIFY COLUMN interaction_type VARCHAR(50) NOT NULL DEFAULT 'EMAIL';
CREATE INDEX idx_lead_interactions_thread ON lead_interactions (org_id, thread_id);
CREATE INDEX idx_lead_interactions_lead ON lead_interactions (org_id, lead_id, created_at);

-- Older rows kept the text in summary / full_body.
UPDATE lead_interactions SET channel = interaction_type WHERE interaction_type IN ('EMAIL', 'PHONE', 'LINKEDIN', 'WHATSAPP', 'NOTE', 'MEETING');
UPDATE lead_interactions SET content = COALESCE(full_body, summary, '') WHERE content IS NULL;

-- +migrate Down
ALTER TABLE lead_interactions DROP COLUMN parent_interaction_id;
ALTER TABLE lead_interactions DROP COLUMN ai_confidence;
ALTER TABLE lead_interactions DROP COLUMN linked_rfq_id;
ALTER TABLE lead_interactions DROP COLUMN intent;
ALTER TABLE lead_interactions DROP COLUMN sentiment;
ALTER TABLE lead_interactions DROP COLUMN thread_id;
ALTER TABLE lead_interactions DROP COLUMN raw_email_id;
ALTER TABLE lead_interactions DROP COLUMN content;
ALTER TABLE lead_interactions DROP COLUMN subject;
ALTER TABLE lead_interactions DROP COLUMN channel;
