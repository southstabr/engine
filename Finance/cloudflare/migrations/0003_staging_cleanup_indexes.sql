-- Finance D1 schema version 003.
-- Support safe, idempotent cleanup of expired staging uploads.

CREATE INDEX IF NOT EXISTS idx_finance_staging_created_at
  ON finance_staging_uploads(created_at);

CREATE INDEX IF NOT EXISTS idx_finance_staging_lock_token
  ON finance_staging_uploads(lock_token);

INSERT INTO finance_schema_migrations(version,description)
VALUES('2026_12_28_003','Index staging timestamps and lock tokens for safe cleanup')
ON CONFLICT(version) DO NOTHING;
