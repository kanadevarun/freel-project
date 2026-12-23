# LogisticsHQ — Database Seed Catalog & Reference Dataset Reference

**Execution Tool**: `backend/cmd/seed` (`go run ./backend/cmd/seed -mode <mode>`)  
**Idempotency Guarantee**: 100% Safe to Re-run (Uses deterministic IDs and `ON DUPLICATE KEY UPDATE`)  

---

## 1. Seed Categories & Exact Record Inventory

| Category | Target Tables | Record Count | Data Type | Source / Authority |
|---|---|---|---|---|
| **RBAC Permissions** | `permissions` | 40 | Authoritative | Canonical 4-action matrix across 10 resource modules |
| **System Roles** | `roles` | 11 | Authoritative | Organizational roles (CEO, Admin, Sales, Pricing, Operations, Coordinator, Operator, Manager, Auditor) |
| **Carrier Registries** | `carriers` | 7 | Authoritative | SMDG official SCAC codes (MSCU, MAEU, HLCU, CMDU, COSU, ONEU, EGLV) |
| **Carrier Providers** | `carrier_providers` | 11 | Authoritative | Adapter keys, capabilities, and transport modes |
| **Carrier Integrations** | `carrier_integrations` | 5 | Authoritative / Config | Connection records in `DISCONNECTED` state (Zero fake secrets) |
| **Organizations** | `organizations` | 2 | Synthetic / Dev | Org 1 (`Freel Global Logistics`), Org 2 (`LogisticsHQ Dev Org`) |
| **Users** | `users`, `org_members` | 10 | Synthetic / Dev | Local development user profiles mapped to roles |
| **Customers & Accounts** | `customers` | 6 | Synthetic / Dev | Representative manufacturing, pharma, and export accounts |
| **RFQs & Items** | `rfqs`, `rfq_items` | 6 / 5 | Synthetic / Dev | Commercial inquiries across stages (WON, QUOTE_SENT, DRAFT, LOST) |
| **Bookings (Standard)** | `bookings` | 1 | Synthetic / Dev | Booking BK-2026-DEV-001 |
| **MSC DCSA Bookings** | `bookings` (IDs 201–212) | 12 | Synthetic / Dev | Complete 12-state MSC DCSA lifecycle validation matrix |
| **Shipments** | `shipments` | 5 | Synthetic / Dev | IN_TRANSIT, BOOKED, EXCEPTION shipments with container JSON |
| **Milestones & Exceptions**| `shipment_milestones`, `shipment_exceptions` | 4 / 3 | Synthetic / Dev | Terminal gate-in, loaded, customs holds, ETA weather delays |
| **Invoicing & Payments** | `customer_invoices` | 3 | Synthetic / Dev | Paid, Pending Approval (price variance), and Overdue invoices |
| **Carrier Webhooks** | `carrier_webhook_events` | 4 | Synthetic / Dev | Processed webhook event fixtures |
| **Audit & Activity** | `activities` | 4 | Synthetic / Dev | Audit timeline verification events |

---

## 2. Authoritative Reference Datasets

### 2.1 UN/LOCODE Locations
All locations referenced across RFQs, bookings, shipments, and rates utilize official UN/LOCODE standards:
- `INNSA`: Nhava Sheva (Jawaharlal Nehru Port), India
- `INBOM`: Mumbai (Chhatrapati Shivaji Maharaj Intl), India
- `DEHAM`: Hamburg Port, Germany
- `NLRTM`: Rotterdam Port, Netherlands
- `SGSIN`: Singapore Port, Singapore
- `USNYC`: Port of New York & New Jersey, United States
- `USLAX`: Port of Los Angeles, United States
- `FRA`: Frankfurt Airport, Germany

### 2.2 ISO 6346 Container Equipment Codes
- `20GP` / `22G1`: 20ft General Purpose Dry Container
- `40GP` / `42G1`: 40ft General Purpose Dry Container
- `40HC` / `45G1`: 40ft High Cube Dry Container
- `40RF` / `42R1`: 40ft Refrigerated (Reefer) Container

### 2.3 ISO 4217 Currency Codes
- `USD`: United States Dollar (Default system base currency)
- `EUR`: Euro
- `INR`: Indian Rupee
- `GBP`: British Pound

### 2.4 Incoterms 2020 Rules
- `FOB`: Free on Board (Origin port handoff)
- `CIF`: Cost, Insurance and Freight
- `CIP`: Carriage and Insurance Paid to
- `EXW`: Ex Works

---

## 3. MSC DCSA Booking Synthetic Scenario Catalog

The 12 synthetic booking fixtures are seeded with stable IDs from **201 to 212** under Organization 2 to test the complete MSC DCSA v2.0 lifecycle:

```text
ID 201: BK-MSC-DEV-001 ── State: REQUESTED (Initial intake request)
ID 202: BK-MSC-DEV-002 ── State: SUBMITTING (In-flight HTTP dispatch)
ID 203: BK-MSC-DEV-003 ── State: SUBMISSION_UNKNOWN (Network timeout, resubmission locked)
ID 204: BK-MSC-DEV-004 ── State: PENDING_CARRIER / AWAITING_CARRIER_INTAKE (HTTP 202 Accepted)
ID 205: BK-MSC-DEV-005 ── State: CONFIRMED (Request Ref + Confirmed Ref established)
ID 206: BK-MSC-DEV-006 ── State: CONFIRMED / AMENDMENT_RECEIVED (Amendment pending review)
ID 207: BK-MSC-DEV-007 ── State: CONFIRMED / AMENDMENT_CONFIRMED (Amendment accepted)
ID 208: BK-MSC-DEV-008 ── State: CONFIRMED / AMENDMENT_UNKNOWN (Amendment timeout lock)
ID 209: BK-MSC-DEV-009 ── State: CONFIRMED / CANCELLATION_RECEIVED (Cancellation received by MSC)
ID 210: BK-MSC-DEV-010 ── State: CANCELLED / CANCELLATION_CONFIRMED (Terminal cancellation)
ID 211: BK-MSC-DEV-011 ── State: CONFIRMED / CANCELLATION_DECLINED (Cancellation rejected by MSC)
ID 212: BK-MSC-DEV-012 ── State: CONFIRMED / CANCELLATION_UNKNOWN (Cancellation timeout lock)
```

---

## 4. How to Refresh or Reset Reference & Demo Datasets

### Safe Demo Reset (Non-Destructive):
Removes only demo business fixtures (bookings, shipments, invoices, leads) for Orgs 1 and 2, preserving all reference tables, schema definitions, and migration history:
```bash
go run ./backend/cmd/seed -mode reset
```

### Refresh Canonical Reference Data Only:
Re-runs RBAC permission synchronization and updates official carrier provider capabilities:
```bash
go run ./backend/cmd/seed -mode reference
```

### Full Re-Seeding:
Executes the full pipeline idempotently:
```bash
go run ./backend/cmd/seed -mode all
```
