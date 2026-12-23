-- ==============================================================================
-- 140_communications_outbound_operations.sql
-- LogisticsHQ Communications Workspace: Outbound Operations & Idempotency Tracking
-- Target Engine: MySQL 8.0 GA / MariaDB / AWS RDS MySQL
-- ==============================================================================

-- +migrate Up
-- 1. Outbound Email Operations & Idempotency Tracker
CREATE TABLE IF NOT EXISTS comm_outbound_operations (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    account_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    idempotency_key VARCHAR(128) NOT NULL,
    operation_type VARCHAR(50) NOT NULL, -- 'SEND_NEW', 'SEND_DRAFT', 'REPLY', 'REPLY_ALL', 'FORWARD'
    status VARCHAR(50) NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED'
    target_draft_id BIGINT NULL,
    provider_draft_id VARCHAR(255) NULL,
    provider_message_id VARCHAR(255) NULL,
    error_message TEXT NULL,
    payload_hash VARCHAR(64) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_comm_outbound_idempotency (org_id, account_id, idempotency_key),
    INDEX idx_comm_outbound_status (account_id, status),
    CONSTRAINT fk_comm_outbound_account FOREIGN KEY (account_id) REFERENCES comm_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- +migrate Down
DROP TABLE IF EXISTS comm_outbound_operations;

