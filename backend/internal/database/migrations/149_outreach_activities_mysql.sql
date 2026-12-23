-- +migrate Up
-- 073_outreach_activities.sql is PostgreSQL-only, so MySQL never got this table and
-- every lead page failed to load its outreach history. Its sample rows are not copied.
CREATE TABLE IF NOT EXISTS outreach_activities (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id        BIGINT NOT NULL,
    lead_id       BIGINT NULL,
    customer_id   BIGINT NULL,
    activity_type VARCHAR(50) NOT NULL,
    subject       VARCHAR(255) NOT NULL,
    description   TEXT NULL,
    status        VARCHAR(50) NOT NULL DEFAULT 'PENDING',
    priority      VARCHAR(50) NOT NULL DEFAULT 'MEDIUM',
    scheduled_at  DATETIME NULL,
    completed_at  DATETIME NULL,
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created_by    BIGINT NULL,
    KEY idx_outreach_activities_lead (org_id, lead_id, created_at),
    KEY idx_outreach_activities_customer (org_id, customer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- +migrate Down
DROP TABLE IF EXISTS outreach_activities;
