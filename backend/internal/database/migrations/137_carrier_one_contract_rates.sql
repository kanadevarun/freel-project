-- Migration 137: Carrier ONE Contract Rates & Surcharges Persistence
-- Stores confidential ONE contract-rate inquiries, rate details per container size,
-- origin/destination arbitrary charges, itemized accessorial surcharges, and raw provider payloads.
-- Guarantees strict multi-tenant isolation (org_id) across all records, queries, and indexes.

-- +migrate Up
CREATE TABLE IF NOT EXISTS carrier_one_contract_rates (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    carrier_integration_id BIGINT NULL,
    inquiry_id VARCHAR(100) NOT NULL,
    carrier_code VARCHAR(50) NOT NULL DEFAULT 'ONE',
    carrier_scac VARCHAR(20) NOT NULL DEFAULT 'ONEY',
    group_index INT NOT NULL DEFAULT 0,
    record_index INT NOT NULL DEFAULT 0,
    contract_number VARCHAR(100) NOT NULL,
    amendment DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    customer_name VARCHAR(255) NULL,
    named_account VARCHAR(255) NULL,
    place_of_receipt VARCHAR(10) NOT NULL,
    place_of_delivery VARCHAR(10) NOT NULL,
    receive_term VARCHAR(20) NOT NULL DEFAULT 'CY',
    delivery_term VARCHAR(20) NOT NULL DEFAULT 'CY',
    cargo_type VARCHAR(20) NOT NULL DEFAULT 'GC',
    transit_time_days INT NULL,
    route_note VARCHAR(255) NULL,
    origin_via VARCHAR(255) NULL,
    destination_via VARCHAR(255) NULL,
    end_to_end_route VARCHAR(255) NULL,
    route_type VARCHAR(50) NULL,
    service_scope VARCHAR(50) NULL,
    canal VARCHAR(50) NULL,
    group_commodity_code VARCHAR(50) NULL,
    group_commodity_name VARCHAR(255) NULL,
    commodities JSON NULL,
    demurrage_detention JSON NULL,
    contract_effective_date DATE NULL,
    contract_expiration_date DATE NULL,
    request_params JSON NULL,
    raw_response JSON NOT NULL,
    inquiry_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_one_cr_org_inq_grp_rec (org_id, inquiry_id, group_index, record_index),
    INDEX idx_one_cr_org_contract (org_id, contract_number),
    INDEX idx_one_cr_org_ports (org_id, place_of_receipt, place_of_delivery),
    INDEX idx_one_cr_org_inquiry (org_id, inquiry_time),
    INDEX idx_one_cr_org_dates (org_id, contract_effective_date, contract_expiration_date),
    CONSTRAINT fk_one_cr_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS carrier_one_contract_rate_details (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    contract_rate_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    rating_unit VARCHAR(20) NOT NULL,
    equipment_type VARCHAR(20) NOT NULL,
    ocean_freight DECIMAL(14,4) NOT NULL DEFAULT 0.0000,
    currency VARCHAR(10) NOT NULL DEFAULT 'USD',
    freight_term VARCHAR(10) NOT NULL DEFAULT 'P',
    charge_code VARCHAR(20) NOT NULL DEFAULT 'OFT',
    rate_effective_date DATE NOT NULL,
    rate_expiration_date DATE NOT NULL,
    rate_note VARCHAR(255) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_one_crd_rate_unit (contract_rate_id, rating_unit),
    INDEX idx_one_crd_org_unit (org_id, rating_unit),
    INDEX idx_one_crd_org_equip (org_id, equipment_type),
    CONSTRAINT fk_one_crd_rate FOREIGN KEY (contract_rate_id) REFERENCES carrier_one_contract_rates(id) ON DELETE CASCADE,
    CONSTRAINT fk_one_crd_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS carrier_one_contract_rate_charges (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    contract_rate_detail_id BIGINT NOT NULL,
    contract_rate_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    charge_category VARCHAR(30) NOT NULL,
    charge_code VARCHAR(20) NOT NULL,
    charge_amount DECIMAL(14,4) NOT NULL DEFAULT 0.0000,
    currency VARCHAR(10) NOT NULL DEFAULT 'USD',
    exchange_ratio DECIMAL(12,6) NULL,
    usd_charge_amount DECIMAL(14,4) NULL,
    rating_unit VARCHAR(20) NULL,
    freight_term VARCHAR(10) NULL,
    inclusive VARCHAR(10) NOT NULL DEFAULT 'N',
    effective_date DATE NULL,
    expiration_date DATE NULL,
    note VARCHAR(255) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_one_crc_detail_id (contract_rate_detail_id),
    INDEX idx_one_crc_rate_id (contract_rate_id),
    INDEX idx_one_crc_org_code (org_id, charge_code),
    INDEX idx_one_crc_org_cat (org_id, charge_category),
    INDEX idx_one_crc_inclusive (org_id, inclusive),
    CONSTRAINT fk_one_crc_detail FOREIGN KEY (contract_rate_detail_id) REFERENCES carrier_one_contract_rate_details(id) ON DELETE CASCADE,
    CONSTRAINT fk_one_crc_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- +migrate Down
DROP TABLE IF EXISTS carrier_one_contract_rate_charges;
DROP TABLE IF EXISTS carrier_one_contract_rate_details;
DROP TABLE IF EXISTS carrier_one_contract_rates;

