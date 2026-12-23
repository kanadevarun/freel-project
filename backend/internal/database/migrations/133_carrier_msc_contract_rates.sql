-- Migration 133: Carrier MSC Contract Rates & Accessorial Charges Persistence
-- Stores confidential contract-rate quotations, accessorial charge breakdowns,
-- version history, and raw provider payloads retrieved from MSC Rate Integration API v1.0.
-- Guarantees strict multi-tenant isolation (org_id) across all records and indexes.

-- +migrate Up
CREATE TABLE IF NOT EXISTS carrier_msc_contract_rates (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    carrier_integration_id BIGINT NULL,
    carrier_code VARCHAR(50) NOT NULL DEFAULT 'MSC',
    carrier_scac VARCHAR(20) NOT NULL DEFAULT 'MSCU',
    offer_reference VARCHAR(100) NOT NULL,
    version INT NOT NULL DEFAULT 1,
    external_reference VARCHAR(100) NULL,
    rate_card_type VARCHAR(50) NULL,
    tariff_tier BIGINT NULL,
    rate_holder_code VARCHAR(100) NOT NULL,
    rate_holder_name VARCHAR(255) NULL,
    origin_port VARCHAR(10) NULL,
    destination_port VARCHAR(10) NULL,
    origin_name VARCHAR(255) NULL,
    destination_name VARCHAR(255) NULL,
    equipment_type VARCHAR(50) NULL,
    shipment_terms VARCHAR(50) NULL,
    freight_amount DECIMAL(14,4) NOT NULL DEFAULT 0.0000,
    freight_currency VARCHAR(10) NOT NULL DEFAULT 'USD',
    free_days INT NULL,
    valid_from DATETIME NULL,
    valid_to DATETIME NULL,
    quote_expiration_date DATETIME NULL,
    accessorial_charges JSON NULL,
    container_specifications JSON NULL,
    raw_response JSON NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_msc_cr_org_offer_ver (org_id, offer_reference, version),
    INDEX idx_msc_cr_org_created (org_id, created_at),
    INDEX idx_msc_cr_org_offer (org_id, offer_reference),
    INDEX idx_msc_cr_org_rateholder (org_id, rate_holder_code),
    INDEX idx_msc_cr_org_ports (org_id, origin_port, destination_port)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS carrier_msc_contract_rate_charges (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    contract_rate_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    charge_code VARCHAR(20) NOT NULL,
    charge_name VARCHAR(255) NULL,
    charge_group VARCHAR(50) NULL,
    applicability VARCHAR(50) NULL,
    applicability_to_freight VARCHAR(50) NULL,
    is_invoiced_as_all_in BOOLEAN NOT NULL DEFAULT FALSE,
    is_local BOOLEAN NOT NULL DEFAULT FALSE,
    is_waived BOOLEAN NOT NULL DEFAULT FALSE,
    currency VARCHAR(10) NOT NULL DEFAULT 'USD',
    amount DECIMAL(14,4) NOT NULL DEFAULT 0.0000,
    charge_level VARCHAR(50) NULL,
    calculation_type VARCHAR(50) NULL,
    rates_detail JSON NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_msc_crc_rate_id (contract_rate_id),
    INDEX idx_msc_crc_org_code (org_id, charge_code),
    CONSTRAINT fk_msc_crc_rate FOREIGN KEY (contract_rate_id) REFERENCES carrier_msc_contract_rates(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- +migrate Down
DROP TABLE IF EXISTS carrier_msc_contract_rate_charges;
DROP TABLE IF EXISTS carrier_msc_contract_rates;

