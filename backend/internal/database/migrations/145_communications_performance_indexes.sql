-- ==============================================================================
-- 145_communications_performance_indexes.sql
-- LogisticsHQ Communications Workspace: High-Performance Composite Indexes (Task 17)
-- Target Engine: MySQL 8.0 GA / MariaDB / AWS RDS MySQL
-- ==============================================================================

-- +migrate Up
-- 1. High-speed tenant-and-mailbox composite index on threads for inbox and folder listing
CREATE INDEX idx_comm_threads_org_account_lastmsg ON comm_threads (org_id, account_id, last_message_at DESC);

-- 2. Index covering folder message membership for thread joins and EXISTS queries
CREATE INDEX idx_comm_messages_folder_thread ON comm_messages (folder_id, thread_id);

-- 3. Composite index on messages covering thread details and chronological sorting
CREATE INDEX idx_comm_messages_org_thread_rcvd ON comm_messages (org_id, thread_id, received_at ASC);

-- 4. Scoped attachment lookup index
CREATE INDEX idx_comm_attachments_org_msg ON comm_attachments (org_id, message_id);

-- 5. Operational telemetry and analytics history index
CREATE INDEX idx_comm_ai_insights_org_created ON comm_ai_insights (org_id, created_at DESC);

-- 6. Outbound operations audit and status history index
CREATE INDEX idx_comm_outbound_org_status ON comm_outbound_operations (org_id, account_id, status, created_at DESC);

-- +migrate Down
DROP INDEX idx_comm_outbound_org_status ON comm_outbound_operations;
DROP INDEX idx_comm_ai_insights_org_created ON comm_ai_insights;
DROP INDEX idx_comm_attachments_org_msg ON comm_attachments;
DROP INDEX idx_comm_messages_org_thread_rcvd ON comm_messages;
DROP INDEX idx_comm_messages_folder_thread ON comm_messages;
DROP INDEX idx_comm_threads_org_account_lastmsg ON comm_threads;

