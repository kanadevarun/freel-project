-- +migrate Up
CREATE TABLE IF NOT EXISTS comm_rfq_associations (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    thread_id BIGINT NOT NULL,
    message_id BIGINT NULL,
    rfq_id BIGINT NOT NULL,
    associated_by_user_id BIGINT NOT NULL,
    association_type VARCHAR(50) NOT NULL DEFAULT 'MANUAL_LINK', -- 'AUTOMATIC_MATCH', 'MANUAL_LINK', 'REFERENCE_MATCH'
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_comm_rfq_thread (thread_id, rfq_id),
    INDEX idx_comm_rfq_assoc (org_id, rfq_id),
    CONSTRAINT fk_comm_rfq_thread FOREIGN KEY (thread_id) REFERENCES comm_threads(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- +migrate Down
DROP TABLE IF EXISTS comm_rfq_associations;

