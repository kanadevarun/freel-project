-- +migrate Up
-- Audit entries were saved with the name "User" because the name lookup read a
-- column that doesn't exist. Fill in the real names where the person is known.
UPDATE audit_logs a JOIN users u ON u.id = a.user_id SET a.actor_name = TRIM(CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, ''))) WHERE a.actor_name = 'User' AND a.actor_type = 'USER' AND TRIM(CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, ''))) <> '';

-- +migrate Down
SELECT 1;
