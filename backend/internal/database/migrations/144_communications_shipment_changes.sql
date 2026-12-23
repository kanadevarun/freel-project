-- Migration 144: LogisticsHQ Communications Shipment Change Detection & Audit
-- Detects changes in shipment parameters (origin, destination, weight, container, incoterms, ready date)
-- from follow-up customer emails on active RFQ threads, requiring human review before applying updates.

-- +migrate Up
CREATE TABLE IF NOT EXISTS comm_shipment_changes (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    rfq_id BIGINT NOT NULL,
    thread_id BIGINT NOT NULL,
    message_id BIGINT NOT NULL,
    field_name VARCHAR(64) NOT NULL, -- 'origin', 'destination', 'container_type', 'container_count', 'weight_kg', 'volume_cbm', 'incoterms', 'target_date', 'cargo_description'
    previous_value TEXT NULL,
    new_value TEXT NOT NULL,
    confidence FLOAT NOT NULL DEFAULT 0.0,
    source_snippet TEXT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING_APPROVAL', -- 'PENDING_APPROVAL', 'APPROVED', 'REJECTED'
    reviewed_by_user_id BIGINT NULL,
    reviewed_at DATETIME NULL,
    applied_at DATETIME NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_comm_changes_rfq_status (org_id, rfq_id, status),
    INDEX idx_comm_changes_thread (org_id, thread_id),
    INDEX idx_comm_changes_message (org_id, message_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- +migrate Down
DROP TABLE IF EXISTS comm_shipment_changes;
