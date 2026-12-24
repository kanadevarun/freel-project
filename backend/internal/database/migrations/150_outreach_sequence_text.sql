-- +migrate Up
-- The campaign builder saves each step's name, subject and body, but
-- outreach_sequences only had a `template` column, so adding any step
-- failed ("Unknown column 'name'"). Each ALTER is separate so a re-run
-- skips columns that already exist.
ALTER TABLE outreach_sequences ADD COLUMN name VARCHAR(255) NULL;
ALTER TABLE outreach_sequences ADD COLUMN subject VARCHAR(500) NULL;
ALTER TABLE outreach_sequences ADD COLUMN body LONGTEXT NULL;
UPDATE outreach_sequences SET body = template WHERE body IS NULL;

-- +migrate Down
ALTER TABLE outreach_sequences DROP COLUMN body;
ALTER TABLE outreach_sequences DROP COLUMN subject;
ALTER TABLE outreach_sequences DROP COLUMN name;
