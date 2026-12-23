-- Migration 135: Carrier API Consumption Snapshots, Endpoint Metrics & Sync Metadata
-- Stores historical snapshots of API consumption metrics for integrated ocean carriers
-- (e.g. MSC Reporting API v1.0 and LogisticsHQ Observed Internal Telemetry).
-- Supports multi-carrier aggregation, API-level breakdown, trend analysis, and auditability.

-- +migrate Up
CREATE TABLE IF NOT EXISTS carrier_consumption_snapshots (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    carrier_code VARCHAR(50) NOT NULL,
    reporting_source VARCHAR(50) NOT NULL,
    period VARCHAR(50) NOT NULL,
    start_date VARCHAR(30) NULL,
    end_date VARCHAR(30) NULL,
    total_requests BIGINT NOT NULL DEFAULT 0,
    successful_requests BIGINT NOT NULL DEFAULT 0,
    failed_requests BIGINT NOT NULL DEFAULT 0,
    success_percentage DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    error_percentage DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    sync_status VARCHAR(50) NOT NULL DEFAULT 'SUCCESS',
    last_error TEXT NULL,
    raw_payload JSON NULL,
    fetched_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_cons_snapshot (org_id, carrier_code, reporting_source, period, start_date, end_date),
    INDEX idx_cons_carrier_period (carrier_code, period),
    INDEX idx_cons_source_date (reporting_source, fetched_at),
    INDEX idx_cons_org_created (org_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS carrier_consumption_endpoint_metrics (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    snapshot_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    carrier_code VARCHAR(50) NOT NULL,
    api_name VARCHAR(100) NOT NULL,
    client_id VARCHAR(100) NULL,
    caller VARCHAR(100) NULL,
    total_count BIGINT NOT NULL DEFAULT 0,
    success_count BIGINT NOT NULL DEFAULT 0,
    failed_count BIGINT NOT NULL DEFAULT 0,
    success_percentage DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    error_percentage DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_endpoint_snap (snapshot_id),
    INDEX idx_endpoint_api (carrier_code, api_name),
    INDEX idx_endpoint_org_api (org_id, api_name),
    FOREIGN KEY (snapshot_id) REFERENCES carrier_consumption_snapshots(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS carrier_consumption_sync_metadata (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    carrier_code VARCHAR(50) NOT NULL,
    reporting_source VARCHAR(50) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'IDLE',
    last_synced_at DATETIME NULL,
    last_error TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_cons_sync_meta (org_id, carrier_code, reporting_source),
    INDEX idx_cons_sync_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- +migrate Down
DROP TABLE IF EXISTS carrier_consumption_sync_metadata;
DROP TABLE IF EXISTS carrier_consumption_endpoint_metrics;
DROP TABLE IF EXISTS carrier_consumption_snapshots;

