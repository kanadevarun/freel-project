-- Migration 130: Carrier Cancellation Status
-- Extends bookings table to support independent carrier cancellation states without modifying existing models.

-- +migrate Up
ALTER TABLE bookings
    ADD COLUMN carrier_cancellation_status VARCHAR(50) NULL AFTER carrier_amendment_status;

-- +migrate Down
ALTER TABLE bookings
    DROP COLUMN carrier_cancellation_status;
