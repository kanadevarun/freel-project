-- Migration 143: Communications Email Settings & Mailbox Processing Controls (Task 11)
-- Extends org_email_settings to persist granular AI RFQ detection, entity extraction, confidence thresholds,
-- and approval automation settings. Also adds processing_enabled to comm_accounts.

-- 1. Extend org_email_settings with AI RFQ and automation preferences
ALTER TABLE org_email_settings
    ADD COLUMN rfq_detection_enabled BOOLEAN NOT NULL DEFAULT TRUE AFTER smart_filtering,
    ADD COLUMN extract_routes BOOLEAN NOT NULL DEFAULT TRUE AFTER rfq_detection_enabled,
    ADD COLUMN extract_equipment BOOLEAN NOT NULL DEFAULT TRUE AFTER extract_routes,
    ADD COLUMN extract_weights BOOLEAN NOT NULL DEFAULT TRUE AFTER extract_equipment,
    ADD COLUMN extract_volumes BOOLEAN NOT NULL DEFAULT TRUE AFTER extract_weights,
    ADD COLUMN extract_incoterms BOOLEAN NOT NULL DEFAULT TRUE AFTER extract_volumes,
    ADD COLUMN extract_ready_dates BOOLEAN NOT NULL DEFAULT TRUE AFTER extract_incoterms,
    ADD COLUMN extract_attachments BOOLEAN NOT NULL DEFAULT TRUE AFTER extract_ready_dates,
    ADD COLUMN confidence_threshold DECIMAL(3,2) NOT NULL DEFAULT 0.80 AFTER extract_attachments,
    ADD COLUMN require_manual_review BOOLEAN NOT NULL DEFAULT TRUE AFTER confidence_threshold,
    ADD COLUMN flag_missing_fields BOOLEAN NOT NULL DEFAULT TRUE AFTER require_manual_review,
    ADD COLUMN flag_ambiguous_fields BOOLEAN NOT NULL DEFAULT TRUE AFTER flag_missing_fields,
    ADD COLUMN clarification_drafts_enabled BOOLEAN NOT NULL DEFAULT TRUE AFTER flag_ambiguous_fields,
    ADD COLUMN failure_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE AFTER clarification_drafts_enabled;

-- 2. Add processing_enabled to comm_accounts for granular mailbox pause/resume control
ALTER TABLE comm_accounts
    ADD COLUMN processing_enabled BOOLEAN NOT NULL DEFAULT TRUE AFTER is_primary;

