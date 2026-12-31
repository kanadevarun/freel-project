-- +migrate Up
-- Email labels and Trash, kept in LogisticsHQ (not written back to Gmail or Outlook).
-- Labels belong to one mailbox, like Gmail labels; a thread can carry several.
-- Trash is a flag: a trashed thread leaves every folder except Trash and can be restored.
ALTER TABLE comm_threads ADD COLUMN is_trashed BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS comm_labels (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    account_id BIGINT NOT NULL,
    name VARCHAR(30) NOT NULL,
    color CHAR(7) NOT NULL DEFAULT '#2563eb',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_comm_label_name (account_id, name),
    KEY idx_comm_label_org (org_id),
    CONSTRAINT fk_comm_label_account FOREIGN KEY (account_id) REFERENCES comm_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS comm_thread_labels (
    thread_id BIGINT NOT NULL,
    label_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    PRIMARY KEY (thread_id, label_id),
    KEY idx_comm_thread_label_label (label_id),
    CONSTRAINT fk_comm_thread_label_thread FOREIGN KEY (thread_id) REFERENCES comm_threads(id) ON DELETE CASCADE,
    CONSTRAINT fk_comm_thread_label_label FOREIGN KEY (label_id) REFERENCES comm_labels(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- +migrate Down
DROP TABLE IF EXISTS comm_thread_labels;
DROP TABLE IF EXISTS comm_labels;
ALTER TABLE comm_threads DROP COLUMN is_trashed;
