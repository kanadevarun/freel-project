-- +migrate Up
-- A database built from up_mysql.sql gets the old audit_logs table, so
-- 081_universal_audit_logs.sql (CREATE TABLE IF NOT EXISTS) never added the
-- columns the app writes. Every audit entry then failed to save on a fresh
-- database. Add them here; on databases that already have them, each
-- "duplicate column/key" error is skipped by the migration runner.
ALTER TABLE audit_logs MODIFY COLUMN resource_id VARCHAR(255) NOT NULL;
ALTER TABLE audit_logs MODIFY COLUMN action VARCHAR(255) NOT NULL;
ALTER TABLE audit_logs ADD COLUMN actor_type VARCHAR(50) NOT NULL DEFAULT 'USER';
ALTER TABLE audit_logs ADD COLUMN actor_name VARCHAR(255) NULL;
ALTER TABLE audit_logs ADD COLUMN actor_role VARCHAR(100) NULL;
ALTER TABLE audit_logs ADD COLUMN module VARCHAR(100) NOT NULL DEFAULT 'GENERAL';
ALTER TABLE audit_logs ADD COLUMN resource_name VARCHAR(255) NULL;
ALTER TABLE audit_logs ADD COLUMN description TEXT NULL;
ALTER TABLE audit_logs ADD COLUMN result VARCHAR(50) NOT NULL DEFAULT 'SUCCESS';
ALTER TABLE audit_logs ADD COLUMN error_message TEXT NULL;
ALTER TABLE audit_logs ADD COLUMN before_data JSON NULL;
ALTER TABLE audit_logs ADD COLUMN after_data JSON NULL;
ALTER TABLE audit_logs ADD COLUMN changes JSON NULL;
ALTER TABLE audit_logs ADD COLUMN metadata JSON NULL;
ALTER TABLE audit_logs ADD COLUMN ip_address VARCHAR(100) NULL;
ALTER TABLE audit_logs ADD COLUMN user_agent VARCHAR(500) NULL;
ALTER TABLE audit_logs ADD INDEX idx_audit_logs_org_created (org_id, created_at);
ALTER TABLE audit_logs ADD INDEX idx_audit_logs_org_module (org_id, module);
ALTER TABLE audit_logs ADD INDEX idx_audit_logs_org_resource (org_id, resource_type, resource_id);

-- +migrate Down
SELECT 1;
