# LogisticsHQ — MySQL 8.0 Complete Database Inventory & Relational Audit

**Date**: 2026-10-31  
**Target Engine**: MySQL 8.0 / AWS RDS for MySQL compatible  
**Database Name**: `freel_mysql`  
**Charset**: `utf8mb4`  
**Collation**: `utf8mb4_unicode_ci`  

---

## 1. Executive Summary & Inventory Statistics

A complete audit of the LogisticsHQ relational database architecture was executed against a live MySQL 8.0 instance. All historical schema migrations, constraints, indexes, and table definitions were inspected and verified.

| Metric | Measured Value | Notes |
|---|---|---|
| **Total Embedded Migrations** | **141** | From `001_initial_schema.sql` to `131_carrier_webhook_events_booking_id.sql` |
| **Total Base Tables** | **203** | Verified in `information_schema.tables` |
| **Total Views** | **0** | Clean relational table architecture; no stored server-side views |
| **Total Indexes** | **1,296** | Includes primary keys, unique constraints, and composite tenant indexes |
| **Total Foreign Keys** | **117** | Enforcing relational integrity across organizations, users, and business entities |
| **Total Check Constraints** | **6** | Validating domain status enums (e.g., `chk_shipment_status`, `chk_exception_type`) |
| **Migration Tracking Table** | `schema_migrations` | Versioned tracking with timestamp `applied_at` |

---

## 2. Core Application Modules & Table Inventory

The 203 tables in LogisticsHQ are organized into modular domain boundaries:

### 2.1 Multi-Tenant Organization & Access Control (RBAC)
- **Tables**: `organizations`, `organization_subscriptions`, `users`, `roles`, `permissions`, `role_permissions`, `org_members`, `invitations`, `user_notification_preferences`, `org_notification_preferences`.
- **Tenant Scoping**: All operations scoped by `org_id`.
- **Canonical Permissions**: 40 distinct resource-action permissions seeded via RBAC service.

### 2.2 CRM, Customer & Lead Lifecycle
- **Tables**: `customers`, `contacts`, `customer_addresses`, `billing_customers`, `leads`, `lead_interactions`, `lead_tags`, `lead_email_drafts`, `customer_lead_links`, `customer_followup_records`, `customer_followup_tasks`, `customer_health_evaluations`, `customer_intelligence_events`, `customer_risk_events`, `customer_ownership_history`.
- **Features**: AI lead scoring, inbound email parser integration, customer credit limits, health scoring.

### 2.3 Carrier Integrations & Master Data
- **Tables**: `carriers`, `carrier_providers`, `carrier_integrations`, `carrier_sync_jobs`, `carrier_tracking_events`, `carrier_webhook_events`.
- **Supported Carrier SCACs**: MSC (`MSCU`), Maersk (`MAEU`), Hapag-Lloyd (`HLCU`), CMA CGM (`CMDU`), COSCO (`COSU`), ONE (`ONEU`), Evergreen (`EGLV`).
- **Security**: Carrier credentials stored with AES-256-GCM encryption in `encrypted_credentials`; decrypted keys never exposed to API or audit logs.

### 2.4 RFQ & Commercial Quoting Lifecycle
- **Tables**: `rfqs`, `rfq_items`, `rfq_quotes`, `rfq_documents`, `rfq_pricing_optimizations`, `rfq_pricing_versions`, `quotations`, `quotation_templates`, `quotation_template_charges`, `quotation_template_charge_items`, `quotation_charge_items`, `quotation_documents`, `quotation_approval_history`, `quotation_conversion_history`, `quotation_operational_handover_history`, `quotation_public_links`, `quotation_public_views`.
- **Commercial Lineage**: Seamless transition from Lead → RFQ → RFQ Quotes → Formal Quotation → Booking Conversion.

### 2.5 Carrier Bookings (including MSC DCSA v2.0 Architecture)
- **Tables**: `bookings`, `carrier_webhook_events`.
- **Key Columns in `bookings`**:
  - `carrier_booking_reference` (`VARCHAR(100)`): Carrier-issued confirmed reference (e.g. CBR).
  - `carrier_booking_request_reference` (`VARCHAR(100)`): UUID issued upon HTTP 202 Accepted.
  - `carrier_confirmation_reference` (`VARCHAR(100)`): Final booking confirmation identifier.
  - `carrier_booking_status` (`VARCHAR(50)`): DCSA normalized status (`RECEIVED`, `CONFIRMED`, `REJECTED`, `DECLINED`, `CANCELLED`).
  - `carrier_amendment_status` (`VARCHAR(50)`): Amendment status (`AMENDMENT_RECEIVED`, `AMENDMENT_CONFIRMED`, `AMENDMENT_DECLINED`, `AMENDMENT_UNKNOWN`).
  - `carrier_cancellation_status` (`VARCHAR(50)`): Cancellation status (`CANCELLATION_RECEIVED`, `CANCELLATION_CONFIRMED`, `CANCELLATION_DECLINED`, `CANCELLATION_UNKNOWN`).
  - `status` (`VARCHAR(50)`): Local LogisticsHQ lifecycle state (`DRAFT`, `SUBMITTING`, `SUBMISSION_UNKNOWN`, `PENDING_CARRIER`, `CONFIRMED`, `CANCELLED`).

### 2.6 Shipment Management, Tracking & Exception Resolution
- **Tables**: `shipments`, `shipment_milestones`, `shipment_exceptions`, `shipment_documents`, `shipment_document_discrepancies`, `shipment_tracking_positions`, `shipment_tracking_alerts`, `shipment_tracking_refresh_runs`, `shipment_processed_events`, `shipment_financial_charges`, `shipment_finance_discrepancies`, `shipment_finance_profitability`.
- **Constraint Enforcement**: `chk_shipment_status` enforces valid lifecycle stages (`BOOKING_PENDING`, `BOOKED`, `DEPARTED`, `IN_TRANSIT`, `ARRIVED`, `DELIVERED`, `EXCEPTION`).

### 2.7 Rates & Service Contracts Repository
- **Tables**: `rates`, `rate_entries`, `rate_contracts`, `rate_charge_items`, `rate_lifecycle_events`, `rate_review_queue`, `contracts`, `contract_documents`, `contract_terms`, `contract_versions`, `contract_amendments`, `contract_parties`, `contract_obligations`, `contract_compliance_requirements`, `contract_compliance_events`.

### 2.8 Invoicing, Billing & Approvals
- **Tables**: `customer_invoices`, `customer_invoice_items`, `customer_invoice_documents`, `customer_invoice_payments`, `invoices`, `shipment_invoices`, `approval_requests`, `approval_decisions`.

### 2.9 AI Workforce, Autonomous Agents & Operations Copilot
- **Tables**: `workforce_agents`, `workforce_tasks`, `workforce_messages`, `workforce_handoffs`, `workforce_contexts`, `autonomous_plans`, `autonomous_plan_steps`, `autonomous_plan_audit_history`, `autonomous_operational_memory`, `autonomy_policies`, `ai_checkpoints`, `ai_checkpoint_writes`, `ai_event_store`, `ai_execution_traces`, `ai_prompt_templates`, `ai_recommendations`, `copilot_sessions`, `copilot_messages`, `copilot_action_history`.

### 2.10 Universal Audit Trail & Activity Logging
- **Tables**: `audit_logs`, `activities`, `ai_governance_policy_audit_log`, `ai_memory_audit_events`, `prediction_audit_history`.

---

## 3. Relational Lineage & Integrity Model

```mermaid
erDiagram
    organizations ||--o{ users : "members"
    organizations ||--o{ customers : "owns"
    organizations ||--o{ carrier_integrations : "configures"
    organizations ||--o{ rfqs : "manages"
    customers ||--o{ contacts : "has"
    customers ||--o{ rfqs : "issues"
    rfqs ||--o{ rfq_items : "contains"
    rfqs ||--o{ rfq_quotes : "receives"
    rfqs ||--o{ quotations : "generates"
    quotations ||--o{ bookings : "converts_to"
    bookings ||--o{ shipments : "hands_off_to"
    shipments ||--o{ shipment_milestones : "tracks"
    shipments ||--o{ shipment_exceptions : "flags"
    shipments ||--o{ customer_invoices : "bills"
    carrier_integrations ||--o{ carrier_webhook_events : "ingests"
```

---

## 4. Migration Risks & AWS RDS Compatibility Analysis

1. **MySQL 8.0 DDL Compatibility**:
   - Earlier migrations contained MariaDB-specific syntax (`ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`).
   - The Go migration engine automatically normalizes these for standard MySQL 8.0 GA compatibility.
2. **Foreign Key Integrity During Migrations**:
   - Seed fixtures inside migrations (e.g., migration 118 inserting a shipment referencing carrier `MAEU`) require foreign key checks to be disabled temporarily during migration execution (`SET FOREIGN_KEY_CHECKS = 0;`), which is handled safely by the runner.
3. **Multi-Tenant Isolation**:
   - Every core business table includes `org_id` with composite indexes (`idx_..._org_...`). Queries must always include `WHERE org_id = ?` to prevent cross-tenant data leaks.
4. **Reserved Words & Collation**:
   - All text columns use `utf8mb4` with `utf8mb4_unicode_ci` collation, fully matching AWS RDS MySQL defaults.
