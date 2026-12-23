-- ==============================================================================
-- 139_communications_sync_telemetry.sql
-- LogisticsHQ Communications Workspace: Sync Telemetry, Webhook Deduplication, and Checkpoints
-- Target Engine: MySQL 8.0 GA / MariaDB / AWS RDS MySQL
-- ==============================================================================

-- +migrate Up
-- 1. Webhook Notification Event Ingestion & Deduplication
CREATE TABLE IF NOT EXISTS comm_webhook_events (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    account_id BIGINT NOT NULL,
    subscription_id VARCHAR(255) NOT NULL,
    event_id VARCHAR(255) NOT NULL,
    change_type VARCHAR(50) NOT NULL,
    resource VARCHAR(500) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'RECEIVED', -- 'RECEIVED', 'PROCESSED', 'DUPLICATE_IGNORED', 'ERROR'
    error_message TEXT NULL,
    received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    processed_at DATETIME NULL,
    UNIQUE KEY uq_comm_webhook_dedup (account_id, subscription_id, event_id),
    INDEX idx_comm_webhook_status (status, received_at),
    CONSTRAINT fk_comm_webhook_account FOREIGN KEY (account_id) REFERENCES comm_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Add in-flight synchronization tracking to comm_accounts
ALTER TABLE comm_accounts ADD COLUMN last_sync_attempt_at DATETIME NULL;
ALTER TABLE comm_accounts ADD COLUMN sync_retry_count INT NOT NULL DEFAULT 0;

-- +migrate Down
ALTER TABLE comm_accounts DROP COLUMN sync_retry_count;
ALTER TABLE comm_accounts DROP COLUMN last_sync_attempt_at;
DROP TABLE IF EXISTS comm_webhook_events;

