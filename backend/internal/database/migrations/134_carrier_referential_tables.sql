-- Migration 134: Carrier Referential Master Data Caching & Persistence
-- Stores Equipment Activity Codes, Vessels, UN/LOCODEs, HS Codes, and Sync Metadata
-- retrieved from carrier referential APIs (e.g. MSC Referential API v1.0).
-- Provides high-performance local searching and protects external carrier APIM quotas.

-- +migrate Up
CREATE TABLE IF NOT EXISTS carrier_referential_equipment_activities (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    carrier_code VARCHAR(50) NOT NULL DEFAULT 'MSC',
    activity_code VARCHAR(50) NOT NULL,
    description VARCHAR(255) NOT NULL,
    glossary VARCHAR(255) NULL,
    event_type VARCHAR(50) NULL,
    event_classifier VARCHAR(50) NULL,
    transport_mode VARCHAR(50) NULL,
    facility_type VARCHAR(50) NULL,
    equipment_status VARCHAR(50) NULL,
    shipment_status VARCHAR(50) NULL,
    edi_mappings JSON NULL,
    raw_payload JSON NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_ref_activity_code (carrier_code, activity_code),
    INDEX idx_ref_activity_carrier (carrier_code),
    INDEX idx_ref_activity_status (equipment_status),
    INDEX idx_ref_activity_event (event_type, event_classifier)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS carrier_referential_vessels (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    carrier_code VARCHAR(50) NOT NULL DEFAULT 'MSC',
    vessel_imo_number VARCHAR(20) NOT NULL,
    vessel_name VARCHAR(150) NOT NULL,
    vessel_flag VARCHAR(10) NULL,
    vessel_call_sign VARCHAR(20) NULL,
    status VARCHAR(50) NULL,
    raw_payload JSON NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_ref_vessel_imo (carrier_code, vessel_imo_number),
    INDEX idx_ref_vessel_name (vessel_name),
    INDEX idx_ref_vessel_call_sign (vessel_call_sign),
    INDEX idx_ref_vessel_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS carrier_referential_unlocodes (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    carrier_code VARCHAR(50) NOT NULL DEFAULT 'MSC',
    un_location_code VARCHAR(10) NOT NULL,
    country_code VARCHAR(5) NOT NULL,
    location_code VARCHAR(10) NOT NULL,
    location_name VARCHAR(150) NOT NULL,
    status VARCHAR(50) NULL,
    raw_payload JSON NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_ref_unlocode (carrier_code, un_location_code),
    INDEX idx_ref_unlocode_country (country_code),
    INDEX idx_ref_unlocode_name (location_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS carrier_referential_hs_codes (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    carrier_code VARCHAR(50) NOT NULL DEFAULT 'MSC',
    hs_code VARCHAR(10) NOT NULL,
    code_description VARCHAR(500) NOT NULL,
    status VARCHAR(50) NULL,
    raw_payload JSON NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_ref_hscode (carrier_code, hs_code),
    INDEX idx_ref_hscode_prefix (hs_code),
    INDEX idx_ref_hscode_desc (code_description(100))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS carrier_referential_sync_metadata (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    carrier_code VARCHAR(50) NOT NULL DEFAULT 'MSC',
    dataset_type VARCHAR(50) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'PENDING',
    record_count INT NOT NULL DEFAULT 0,
    last_synced_at DATETIME NULL,
    last_error TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_ref_sync_dataset (carrier_code, dataset_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- +migrate Down
DROP TABLE IF EXISTS carrier_referential_sync_metadata;
DROP TABLE IF EXISTS carrier_referential_hs_codes;
DROP TABLE IF EXISTS carrier_referential_unlocodes;
DROP TABLE IF EXISTS carrier_referential_vessels;
DROP TABLE IF EXISTS carrier_referential_equipment_activities;

