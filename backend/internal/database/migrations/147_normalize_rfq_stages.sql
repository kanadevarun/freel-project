-- ==============================================================================
-- 147_normalize_rfq_stages.sql
-- RFQ stages are stored as STAGE_* codes (see internal/rfq/spec: StageWon =
-- "STAGE_WON"). Older seed data and imports wrote short names such as "WON",
-- "QUOTE_SENT" or "DRAFT", which the app and the dashboard did not recognise,
-- so those RFQs showed as "Created" and were missing from the Won/Lost tabs.
-- This rewrites the short names to the canonical codes. Safe to run twice.
-- Target Engine: MySQL 8.0 / AWS RDS MySQL
-- ==============================================================================

-- +migrate Up
UPDATE rfqs SET stage = 'STAGE_RFQ_CREATED'      WHERE stage IN ('DRAFT', 'RFQ_CREATED', 'NEW', 'SUBMITTED') OR stage = '' OR stage IS NULL;
UPDATE rfqs SET stage = 'STAGE_PRICING_ASSIGNED' WHERE stage IN ('PRICING_ASSIGNED', 'IN_REVIEW');
UPDATE rfqs SET stage = 'STAGE_QUOTE_GENERATED'  WHERE stage IN ('QUOTE_GENERATED', 'QUOTED');
UPDATE rfqs SET stage = 'STAGE_QUOTE_SENT'       WHERE stage = 'QUOTE_SENT';
UPDATE rfqs SET stage = 'STAGE_NEGOTIATION'      WHERE stage = 'NEGOTIATION';
UPDATE rfqs SET stage = 'STAGE_WON'              WHERE stage = 'WON';
UPDATE rfqs SET stage = 'STAGE_LOST'             WHERE stage IN ('LOST', 'CLOSED');
UPDATE rfqs SET stage = 'STAGE_SHIPMENT_CREATED' WHERE stage = 'SHIPMENT_CREATED';

-- +migrate Down
-- Nothing to undo: the canonical codes are what the application expects.
SELECT 1;
