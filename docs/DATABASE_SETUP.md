# LogisticsHQ — MySQL 8.0 Database Setup & Operations Guide

This guide describes the complete workflow to initialize, migrate, seed, back up, and test the MySQL 8.0 database for LogisticsHQ both in local development and preparing for AWS RDS for MySQL.

---

## 1. Prerequisites

- **Docker Desktop** installed and running on your local machine.
- **Go 1.25.x** installed.
- **Node.js 18+ & npm** (for frontend).
- **MySQL Client tools** (`mysql`, `mysqldump` optional if using container commands).

---

## 2. Infrastructure Setup (Docker Compose)

LogisticsHQ establishes **MySQL 8.0** via Docker Compose (`docker-compose.yml`):

- **Image**: `mysql:8.0`
- **Host Port**: `3306`
- **Storage Volume**: Named volume `freel_mysql_data` (data persists across restarts).
- **Authentication**: `mysql_native_password`
- **Charset & Collation**: `utf8mb4` / `utf8mb4_unicode_ci`
- **SQL Mode**: `STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION`
- **Application User**: `freel_user` (restricted permissions to `freel_mysql` only; never root)

### Start MySQL:
```bash
make db-up
# Or directly:
docker compose up -d db
```

Wait until container health reports `healthy`:
```bash
docker ps --filter "name=freel-mysql"
```

---

## 3. Environment Variables Configuration

Copy `.env.example` to `.env` in repository root and in `backend/.env`:
```bash
cp .env.example .env
cp .env.example backend/.env
```

Ensure standard MySQL credentials match your local container settings:
```ini
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=freel_mysql
DB_USER=freel_user
DB_PASSWORD=freel_password
DB_ROOT_PASSWORD=freel_root_password
DB_URL="freel_user:freel_password@tcp(127.0.0.1:3306)/freel_mysql?parseTime=true&loc=UTC&multiStatements=true"

# Connection Pooling
DB_MAX_OPEN_CONNS=25
DB_MAX_IDLE_CONNS=25
DB_CONN_MAX_LIFETIME=5m
```

---

## 4. Database Schema Migrations

LogisticsHQ uses an embedded Go SQL migration runner (`backend/cmd/migrate`):
All 141 migrations (`001_` through `131_`) are tracked idempotently in table `schema_migrations`.

### Apply All Migrations:
```bash
make db-migrate
# Or directly:
go run ./backend/cmd/migrate up
```

### Check Migration Status:
```bash
make db-status
# Or directly:
go run ./backend/cmd/migrate status
```

### Verify Migration Integrity:
```bash
make db-verify
# Or directly:
go run ./backend/cmd/migrate verify
```

---

## 5. Data Seeding

Database seeding is managed by `backend/cmd/seed`:

### Complete Seeding (Reference + Users + Business Fixtures):
```bash
make db-seed
# Or directly:
go run ./backend/cmd/seed -mode all
```

### Seed Categories:
1. **Reference / Master Data Only**:
   ```bash
   go run ./backend/cmd/seed -mode reference
   ```
   Populates canonical RBAC permissions (40 records), system roles, and carrier registries (MSC, Maersk, Hapag-Lloyd, CMA CGM, COSCO, ONE, Evergreen).

2. **Users & Organizations Only**:
   ```bash
   go run ./backend/cmd/seed -mode users
   ```
   Creates default Organizations (Org 1: Freel Global Logistics, Org 2: LogisticsHQ Dev Org) and development users.

3. **Business Workflow Fixtures Only**:
   ```bash
   go run ./backend/cmd/seed -mode fixtures
   ```
   Populates customers, contacts, RFQs, quotations, baseline shipments, and the **12 MSC DCSA synthetic booking scenarios** (IDs 201–212).

4. **Reset Demo Fixtures (Safe & Non-Destructive)**:
   ```bash
   make db-reset-demo
   # Or directly:
   go run ./backend/cmd/seed -mode reset
   ```
   Safely deletes disposable demo business records (for orgs 1 & 2) while keeping reference data and the 203 database tables intact.

---

## 6. Development Accounts & RBAC Matrix

| Role | Email | Password | Org ID | Description |
|---|---|---|---|---|
| **CEO / Super Admin** | `ceo@freel-demo.local` | `FreelDemo@123` | 1 | Full administrative and executive access |
| **Sales Representative** | `sales@freel-demo.local` | `FreelDemo@123` | 1 | Lead intake, CRM, customer outreach |
| **Pricing Specialist** | `pricing@freel-demo.local` | `FreelDemo@123` | 1 | RFQ pricing, carrier contract margin optimization |
| **Operations Manager** | `operations@freel-demo.local` | `FreelDemo@123` | 1 | Booking execution, dispatch, carrier handover |
| **Customer Contact** | `customer@tata-exports.local` | `FreelDemo@123` | 1 | Client portal access (Tata Exports Ltd) |
| **Super Admin (Dev)** | `kanadevarun123@gmail.com` | `FreelDemo@123` | 2 | Primary developer admin workspace |
| **Logistics Coordinator**| `coordinator@freel-demo.local`| `FreelDemo@123` | 2 | Shipment tracking, exceptions, document review |
| **Logistics Operator** | `operator@freel-demo.local` | `FreelDemo@123` | 2 | Daily operational booking management |
| **Manager** | `manager@freel-demo.local` | `FreelDemo@123` | 2 | Branch operations and billing approvals |
| **Read-Only Auditor** | `readonly@freel-demo.local` | `FreelDemo@123` | 2 | Read-only inspection and compliance |

---

## 7. Starting the Application

### Start Go Backend:
```bash
cd backend
go run ./cmd/server
```
Backend binds to `http://localhost:8080`. Health endpoint: `http://localhost:8080/health`.

### Start Vite Frontend:
```bash
cd frontend
npm run dev
```
Frontend binds to `http://localhost:5173`.

---

## 8. Backup and Restore Procedures

### Create Local Backup:
```bash
make db-backup
# Or using mysqldump:
docker exec freel-mysql mysqldump --no-tablespaces -u freel_user -pfreel_password freel_mysql > backups/backup_$(date +%Y%m%d).sql
```

### Restore Backup:
```bash
docker exec -i freel-mysql mysql -u freel_user -pfreel_password freel_mysql < backups/backup_YYYYMMDD.sql
```

> [!CAUTION]
> Always verify backup files by restoring into a separate disposable database (e.g. `freel_mysql_restore_test`) prior to overwriting an active development instance.

---

## 9. Running Tests Against Real MySQL

```bash
# Backend integration tests:
make test-backend

# Frontend bookings tests:
make test-frontend
```

---

## 10. Troubleshooting

### 1. `dial tcp 127.0.0.1:3306: connect: connection refused`
MySQL is not running. Execute `make db-up` and verify with `docker ps`.

### 2. `Error: Access denied; you need the PROCESS privilege when trying to dump tablespaces`
Always use `--no-tablespaces` flag with `mysqldump` when backing up as an application user without global server administrative privileges.

### 3. Check Constraint Violations (Error 3819)
The database enforces strict check constraints (e.g. `chk_shipment_status`, `chk_exception_type`). Statuses must adhere strictly to valid enum definitions in domain models.
