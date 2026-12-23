-- Migration 132: Carrier Just-in-Time (JIT) Timestamp Submissions Audit Table
-- Tracks all outbound operational milestone submissions to MSC / ocean carriers,
-- supporting deterministic idempotency hashing, submission audit history,
-- tenant isolation, and status tracking for ambiguous timeouts.

-- +migrate Up
CREATE TABLE IF NOT EXISTS carrier_jit_timestamp_submissions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    carrier_integration_id BIGINT NULL,
    carrier_code VARCHAR(50) NOT NULL DEFAULT 'MSC',
    carrier_scac VARCHAR(20) NOT NULL DEFAULT 'MSCU',
    vessel_imo_number VARCHAR(20) NOT NULL,
    vessel_name VARCHAR(255) NULL,
    un_location_code VARCHAR(10) NOT NULL,
    facility_type_code VARCHAR(10) NULL,
    operations_event_type_code VARCHAR(10) NULL,
    event_classifier_code VARCHAR(10) NULL,
    event_date_time VARCHAR(50) NOT NULL,
    carrier_voyage_number VARCHAR(50) NULL,
    idempotency_fingerprint VARCHAR(64) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'SUBMITTED' COMMENT 'SUBMITTED, FAILED, AMBIGUOUS_TIMEOUT, REJECTED_DUPLICATE',
    provider_status_code INT NULL,
    correlation_id VARCHAR(100) NULL,
    error_message TEXT NULL,
    payload_json JSON NOT NULL,
    response_json JSON NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_jit_sub_org (org_id, created_at),
    INDEX idx_jit_sub_vessel (org_id, vessel_imo_number),
    INDEX idx_jit_sub_port (org_id, un_location_code),
    INDEX idx_jit_sub_fingerprint (org_id, idempotency_fingerprint, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- +migrate Down
DROP TABLE IF EXISTS carrier_jit_timestamp_submissions;

