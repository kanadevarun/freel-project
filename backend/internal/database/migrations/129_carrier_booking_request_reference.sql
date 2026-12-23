-- Migration 129: Carrier Booking Request Reference & Amendment Status
-- Extends bookings table to support asynchronous DCSA booking request references
-- and independent carrier amendment states without modifying existing models.

-- +migrate Up
ALTER TABLE bookings
    ADD COLUMN carrier_booking_request_reference VARCHAR(100) NULL AFTER carrier_booking_reference,
    ADD COLUMN carrier_amendment_status VARCHAR(50) NULL AFTER carrier_booking_status;

-- +migrate Down
ALTER TABLE bookings
    DROP COLUMN carrier_amendment_status,
    DROP COLUMN carrier_booking_request_reference;
