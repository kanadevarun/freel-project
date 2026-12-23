-- Migration 142: Communications AI Insights, Intent Classification & RFQ Extraction Telemetry
-- Enables asynchronous triage, logistics relevance filtering, field validation, and RFQ creation auditing.

CREATE TABLE IF NOT EXISTS comm_ai_insights (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    account_id BIGINT NOT NULL,
    thread_id BIGINT NOT NULL,
    message_id BIGINT NOT NULL,
    is_logistics_related BOOLEAN NOT NULL DEFAULT FALSE,
    intent VARCHAR(64) NOT NULL DEFAULT 'GENERAL_INQUIRY',
    confidence FLOAT NOT NULL DEFAULT 0.0,
    sentiment VARCHAR(32) NOT NULL DEFAULT 'NEUTRAL',
    extracted_entities_json JSON NULL,
    missing_fields_json JSON NULL,
    ambiguous_fields_json JSON NULL,
    source_evidence_json JSON NULL,
    suggested_clarification_draft TEXT NULL,
    processing_status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    processing_error TEXT NULL,
    review_status VARCHAR(32) NOT NULL DEFAULT 'PENDING_REVIEW',
    created_rfq_id INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uk_comm_msg_insight UNIQUE (org_id, message_id),
    INDEX idx_comm_insights_thread (org_id, thread_id),
    INDEX idx_comm_insights_status (org_id, processing_status, is_logistics_related),
    INDEX idx_comm_insights_rfq (org_id, created_rfq_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

