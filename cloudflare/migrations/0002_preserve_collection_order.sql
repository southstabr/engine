-- Finance D1 schema version 002.
-- Preserve record ordering and timestamp incomplete staging uploads.

ALTER TABLE finance_records
  ADD COLUMN record_order INTEGER NOT NULL DEFAULT 0 CHECK(record_order >= 0);

ALTER TABLE finance_record_staging
  ADD COLUMN record_order INTEGER NOT NULL DEFAULT 0 CHECK(record_order >= 0);

ALTER TABLE finance_staging_uploads
  ADD COLUMN created_at TEXT NOT NULL DEFAULT '1970-01-01T00:00:00.000Z';

UPDATE finance_staging_uploads
SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE created_at = '1970-01-01T00:00:00.000Z';

CREATE INDEX IF NOT EXISTS idx_finance_records_collection_order
  ON finance_records(user_id,currency,collection,record_order);

CREATE INDEX IF NOT EXISTS idx_finance_staging_collection_order
  ON finance_record_staging(upload_id,collection,record_order);

CREATE INDEX IF NOT EXISTS idx_finance_staging_owner
  ON finance_staging_uploads(user_id,currency,created_at);

INSERT INTO finance_schema_migrations(version,description)
VALUES('2026_12_28_002','Preserve original Finance collection order across D1 round trips')
ON CONFLICT(version) DO NOTHING;
