-- +migrate Up
-- The flights an air shipment travels on, in order (BOM → DOH, then DOH → LHR).
-- A direct flight is one leg. shipments.flight_number keeps the first leg's flight
-- so lists and tracking keep working unchanged.
CREATE TABLE IF NOT EXISTS shipment_flight_legs (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    shipment_id BIGINT NOT NULL,
    leg_no INT NOT NULL,
    flight_number VARCHAR(20) NOT NULL,
    origin_airport CHAR(3) NOT NULL,
    destination_airport CHAR(3) NOT NULL,
    etd DATETIME NULL,
    eta DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_shipment_leg (shipment_id, leg_no),
    KEY idx_flight_legs_org (org_id, shipment_id),
    CONSTRAINT fk_flight_legs_shipment FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE
);

-- +migrate Down
DROP TABLE IF EXISTS shipment_flight_legs;
