# LogisticsHQ — AWS RDS for MySQL Readiness & Production Architecture Plan

**Target Database**: Amazon RDS for MySQL 8.0  
**Compatibility Level**: 100% Code-Portable (No Application Modifications Required)  

---

## 1. Engine & Configuration Portability

LogisticsHQ has been specifically designed to ensure seamless portability from local Docker MySQL 8.0 to AWS RDS for MySQL without changing any Go code or application dependencies:

### 1.1 Connection Parameter Mapping
The application connects strictly via environment variables loaded dynamically in `internal/config/config.go`:

| Variable | Local Development | AWS RDS Deployment |
|---|---|---|
| `DB_HOST` | `127.0.0.1` | `logisticshq-prod.c3xxxxxx.ap-south-1.rds.amazonaws.com` |
| `DB_PORT` | `3306` | `3306` |
| `DB_NAME` | `freel_mysql` | `freel_mysql` |
| `DB_USER` | `freel_user` | `freel_app_user` (provisioned with app-only grants) |
| `DB_PASSWORD` | `freel_password` | Managed via AWS Secrets Manager |
| `DB_URL` | Standard MySQL DSN | `app_user:pass@tcp(rds-endpoint:3306)/freel_mysql?parseTime=true&loc=UTC&tls=preferred` |

### 1.2 Driver & SQL Standard Compliance
- Uses standard `github.com/go-sql-driver/mysql` and `github.com/jmoiron/sqlx`.
- Strict standard SQL compliant; no MySQL root dependencies, no custom binary plugins, no MariaDB-specific quirks.
- All timestamps stored in UTC (`loc=UTC`), with automatic datetime conversion via `parseTime=true`.

---

## 2. Recommended AWS RDS Infrastructure Architecture

```mermaid
graph TD
    subgraph VPC["AWS Virtual Private Cloud (VPC)"]
        subgraph PublicSubnets["Public Subnets"]
            ALB["Application Load Balancer (ALB)"]
        end
        subgraph PrivateAppSubnets["Private App Subnets"]
            Backend1["Go Backend Task 1 (ECS / Fargate)"]
            Backend2["Go Backend Task 2 (ECS / Fargate)"]
        end
        subgraph PrivateDBSubnets["Private Isolated DB Subnets"]
            RDSPrimary["Amazon RDS MySQL 8.0 (Primary)"]
            RDSStandby["Amazon RDS Multi-AZ Standby"]
        end
    end

    ALB --> Backend1
    ALB --> Backend2
    Backend1 -->|Port 3306 (TLS)| RDSPrimary
    Backend2 -->|Port 3306 (TLS)| RDSPrimary
    RDSPrimary -.->|Synchronous Replication| RDSStandby
```

### 2.1 Subnet & Network Isolation
- **Subnet Group**: Deploy RDS into an isolated DB Subnet Group across at least two Availability Zones (e.g. `ap-south-1a`, `ap-south-1b`).
- **No Public Access**: Set `PubliclyAccessible = false`.
- **Security Group Ingress**: Permit inbound traffic on port 3306 **only** from the backend ECS/EKS Security Group. Reject all other inbound IP ranges (`0.0.0.0/0` strictly prohibited).

### 2.2 Recommended Instance Sizing
- **Development / Staging**: `db.t4g.medium` (2 vCPU, 4 GiB RAM, ARM Graviton2).
- **Production Baseline**: `db.m6g.large` (2 vCPU, 8 GiB RAM, Multi-AZ).
- **Storage**: 100 GiB GP3 SSD (3,000 IOPS baseline, 125 MB/s throughput, Storage Autoscaling enabled up to 1,000 GiB).

---

## 3. Database Parameter Group Tuning

Create a custom DB Parameter Group (e.g. `logisticshq-mysql80-params`):

```ini
character_set_server = utf8mb4
collation_server = utf8mb4_unicode_ci
character_set_client = utf8mb4
character_set_connection = utf8mb4
character_set_results = utf8mb4
sql_mode = STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION
innodb_file_per_table = 1
innodb_print_all_deadlocks = 1
log_output = FILE
slow_query_log = 1
long_query_time = 1.0
```

---

## 4. Security & Credentials Strategy

1. **Authentication**:
   - Primary application user `freel_app_user` created with `GRANT SELECT, INSERT, UPDATE, DELETE ON freel_mysql.*`.
   - Normal application connections never have DDL (`DROP`, `ALTER`, `CREATE`) privileges.
2. **AWS Secrets Manager**:
   - Store credentials in Secrets Manager with auto-rotation:
     `{"username": "freel_app_user", "password": "...", "engine": "mysql", "host": "...", "port": 3306, "dbname": "freel_mysql"}`.
   - ECS Task definition retrieves secrets directly into container environment variables.
3. **Encryption at Rest**:
   - Enable AWS KMS customer-managed key (CMK) encryption for database storage, automated backups, and read replicas.
4. **Encryption in Transit (TLS)**:
   - Require TLS for all connections: `ALTER USER 'freel_app_user'@'%' REQUIRE SSL;`.
   - Application DSN configured with `tls=preferred` or `tls=custom` verifying Amazon Root CA.

---

## 5. Migration Execution Strategy in CI/CD

To execute migrations safely in production without downtime:

1. **Pre-Deployment Migration Task**:
   - Before deploying a new backend ECS task definition, CI/CD runs a one-off ECS Task using the migration runner container (`go run ./backend/cmd/migrate up`).
   - The migration user used for this task possesses temporary DDL privileges (`ALTER`, `CREATE`, `INDEX`).
2. **Backward-Compatible DDL Policy**:
   - Migrations must strictly follow expand/contract patterns (e.g. add new nullable column first, deploy application code, populate data, then enforce not-null if necessary).
3. **Idempotency Guarantee**:
   - The migration runner checks `schema_migrations` and applies only unapplied versions. If already up to date, it exits immediately with code 0.

---

## 6. Backup, Recovery & High Availability Plan

| Strategy | Configuration | RPO / RTO |
|---|---|---|
| **Multi-AZ Replication** | Synchronous standby replica in secondary AZ | RPO: 0, RTO: < 60 seconds automatic failover |
| **Automated Backups** | Continuous transaction logs + daily snapshot | Retention: 35 days |
| **Point-in-Time Recovery (PITR)** | Restorable to any second within retention window | RPO: ~5 minutes |
| **Manual Snapshots** | Triggered automatically prior to major deployments | Pre-release safety checkpoint |

---

## 7. Monitoring & Alarms (CloudWatch)

Configure CloudWatch alarms to notify the operations team via SNS:

- **CPU Utilization**: Alarm if `CPUUtilization > 80%` for 10 minutes.
- **Free Storage Space**: Alarm if `FreeStorageSpace < 15 GiB`.
- **Database Connections**: Alarm if `DatabaseConnections > 200` (80% of max pool).
- **Read / Write Latency**: Alarm if `ReadLatency > 20ms` or `WriteLatency > 30ms`.
