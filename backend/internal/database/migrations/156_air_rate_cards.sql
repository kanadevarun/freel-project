-- +migrate Up
-- Airline buy rates by weight break, as airlines and their sales agents (GSAs) send
-- them in weekly rate sheets. One row is one airline on one airport pair for a
-- validity period. Rates are per chargeable kg; the minimum charge is per shipment.
CREATE TABLE IF NOT EXISTS air_rate_cards (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    airline_code VARCHAR(3) NOT NULL,
    airline_name VARCHAR(100) NOT NULL,
    origin_airport CHAR(3) NOT NULL,
    destination_airport CHAR(3) NOT NULL,
    currency CHAR(3) NOT NULL DEFAULT 'USD',
    min_charge DECIMAL(12,2) NOT NULL DEFAULT 0,
    rate_normal DECIMAL(10,2) NOT NULL,
    rate_45 DECIMAL(10,2) NULL,
    rate_100 DECIMAL(10,2) NULL,
    rate_300 DECIMAL(10,2) NULL,
    rate_500 DECIMAL(10,2) NULL,
    rate_1000 DECIMAL(10,2) NULL,
    fuel_per_kg DECIMAL(10,2) NOT NULL DEFAULT 0,
    security_per_kg DECIMAL(10,2) NOT NULL DEFAULT 0,
    valid_from DATE NOT NULL,
    valid_to DATE NOT NULL,
    source VARCHAR(100) NULL,
    notes VARCHAR(500) NULL,
    created_by VARCHAR(255) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_air_rate_cards_lane (org_id, origin_airport, destination_airport, valid_to),
    KEY idx_air_rate_cards_airline (org_id, airline_code)
);

-- +migrate Down
DROP TABLE IF EXISTS air_rate_cards;
