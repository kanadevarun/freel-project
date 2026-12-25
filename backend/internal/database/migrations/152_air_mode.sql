-- +migrate Up
-- Air freight: every RFQ, booking and shipment has a mode (SEA or AIR; existing
-- rows stay SEA). Air bookings and shipments also keep the flight, chargeable
-- weight and special handling codes. A shipment's master and house air waybill
-- numbers go in mbl_number and hbl_number, the same master/house pair as a B/L.
-- Each ALTER is separate so a re-run skips columns that already exist.
ALTER TABLE rfqs ADD COLUMN transport_mode VARCHAR(10) NOT NULL DEFAULT 'SEA';
ALTER TABLE bookings ADD COLUMN transport_mode VARCHAR(10) NOT NULL DEFAULT 'SEA';
ALTER TABLE bookings ADD COLUMN flight_number VARCHAR(20) NULL;
ALTER TABLE bookings ADD COLUMN awb_number VARCHAR(12) NULL;
ALTER TABLE bookings ADD COLUMN chargeable_weight_kg DECIMAL(12,1) NULL;
ALTER TABLE bookings ADD COLUMN special_handling VARCHAR(100) NULL;
ALTER TABLE shipments ADD COLUMN transport_mode VARCHAR(10) NOT NULL DEFAULT 'SEA';
ALTER TABLE shipments ADD COLUMN flight_number VARCHAR(20) NULL;
ALTER TABLE shipments ADD COLUMN chargeable_weight_kg DECIMAL(12,1) NULL;
ALTER TABLE shipments ADD COLUMN special_handling VARCHAR(100) NULL;

-- +migrate Down
SELECT 1;
