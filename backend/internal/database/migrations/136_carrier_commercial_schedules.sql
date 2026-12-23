-- Migration 136: Carrier Commercial Schedules Persistence & Synchronization
-- Stores Point-to-Point routes, Port Schedules, Vessel Proforma Schedules, and Sync Metadata
-- retrieved from DCSA Commercial Schedules APIs (e.g. ONE Commercial Schedules v1.0.0).
-- Guarantees strict multi-tenant isolation (org_id) across all records, queries, and indexes.

-- +migrate Up
CREATE TABLE IF NOT EXISTS carrier_schedule_point_to_point_routes (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    carrier_integration_id BIGINT NULL,
    carrier_code VARCHAR(50) NOT NULL DEFAULT 'ONE',
    carrier_scac VARCHAR(20) NOT NULL DEFAULT 'ONEY',
    place_of_receipt VARCHAR(10) NOT NULL,
    place_of_delivery VARCHAR(10) NOT NULL,
    departure_start_date VARCHAR(20) NULL,
    departure_end_date VARCHAR(20) NULL,
    arrival_start_date VARCHAR(20) NULL,
    arrival_end_date VARCHAR(20) NULL,
    receipt_type_at_origin VARCHAR(10) NULL,
    delivery_type_at_destination VARCHAR(10) NULL,
    total_solutions INT NOT NULL DEFAULT 0,
    solutions_payload JSON NOT NULL,
    sync_status VARCHAR(50) NOT NULL DEFAULT 'SUCCESS',
    last_error TEXT NULL,
    fetched_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_sched_p2p_org_pair (org_id, carrier_code, place_of_receipt, place_of_delivery),
    INDEX idx_sched_p2p_org_carrier (org_id, carrier_code),
    INDEX idx_sched_p2p_ports (place_of_receipt, place_of_delivery),
    INDEX idx_sched_p2p_fetched (fetched_at),
    CONSTRAINT fk_sched_p2p_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS carrier_schedule_port_schedules (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    carrier_integration_id BIGINT NULL,
    carrier_code VARCHAR(50) NOT NULL DEFAULT 'ONE',
    carrier_scac VARCHAR(20) NOT NULL DEFAULT 'ONEY',
    un_location_code VARCHAR(10) NOT NULL,
    schedule_date VARCHAR(20) NOT NULL,
    total_port_schedules INT NOT NULL DEFAULT 0,
    schedules_payload JSON NOT NULL,
    sync_status VARCHAR(50) NOT NULL DEFAULT 'SUCCESS',
    last_error TEXT NULL,
    fetched_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_sched_port_org_date (org_id, carrier_code, un_location_code, schedule_date),
    INDEX idx_sched_port_org_carrier (org_id, carrier_code),
    INDEX idx_sched_port_unloc (un_location_code, schedule_date),
    INDEX idx_sched_port_fetched (fetched_at),
    CONSTRAINT fk_sched_port_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS carrier_schedule_vessel_schedules (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    carrier_integration_id BIGINT NULL,
    carrier_code VARCHAR(50) NOT NULL DEFAULT 'ONE',
    carrier_scac VARCHAR(20) NOT NULL DEFAULT 'ONEY',
    vessel_imo_number VARCHAR(20) NULL,
    vessel_name VARCHAR(150) NULL,
    carrier_service_code VARCHAR(50) NULL,
    start_date VARCHAR(20) NULL,
    end_date VARCHAR(20) NULL,
    search_query_key VARCHAR(150) NOT NULL,
    total_schedules INT NOT NULL DEFAULT 0,
    schedules_payload JSON NOT NULL,
    sync_status VARCHAR(50) NOT NULL DEFAULT 'SUCCESS',
    last_error TEXT NULL,
    fetched_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_sched_vessel_org_key (org_id, carrier_code, search_query_key),
    INDEX idx_sched_vessel_org_carrier (org_id, carrier_code),
    INDEX idx_sched_vessel_imo (vessel_imo_number),
    INDEX idx_sched_vessel_name (vessel_name),
    INDEX idx_sched_vessel_fetched (fetched_at),
    CONSTRAINT fk_sched_vessel_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS carrier_schedule_sync_metadata (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    carrier_integration_id BIGINT NULL,
    carrier_code VARCHAR(50) NOT NULL DEFAULT 'ONE',
    schedule_type VARCHAR(50) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'IDLE',
    record_count INT NOT NULL DEFAULT 0,
    last_synced_at DATETIME NULL,
    last_error TEXT NULL,
    sync_duration_ms BIGINT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_sched_sync_meta (org_id, carrier_code, schedule_type),
    INDEX idx_sched_sync_org (org_id, status),
    CONSTRAINT fk_sched_meta_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- +migrate Down
DROP TABLE IF EXISTS carrier_schedule_sync_metadata;
DROP TABLE IF EXISTS carrier_schedule_vessel_schedules;
DROP TABLE IF EXISTS carrier_schedule_port_schedules;
DROP TABLE IF EXISTS carrier_schedule_point_to_point_routes;

