-- SOUTHSTABR Finance D1 initial schema.
-- Personal financial records remain outside Neon and are scoped to the authenticated HUB user.

CREATE TABLE IF NOT EXISTS finance_schema_migrations (
  version TEXT PRIMARY KEY NOT NULL,
  description TEXT NOT NULL,
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS finance_profiles (
  user_id TEXT NOT NULL,
  currency TEXT NOT NULL CHECK(currency IN ('BRL','CAD','USD')),
  profile_id TEXT NOT NULL,
  profile_ciphertext TEXT NOT NULL,
  profile_iv TEXT NOT NULL,
  schema_version INTEGER NOT NULL DEFAULT 1,
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
  lock_token TEXT,
  lock_expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(user_id,currency),
  UNIQUE(user_id,profile_id)
);

CREATE TABLE IF NOT EXISTS finance_records (
  user_id TEXT NOT NULL,
  currency TEXT NOT NULL CHECK(currency IN ('BRL','CAD','USD')),
  collection TEXT NOT NULL CHECK(collection IN (
    'accounts','incomeItems','expenses','transfers','paymentPlans','clients','clientVisits',
    'incomeSources','budgets','bills','subscriptions','goals','reserves','debts','purchasePlans',
    'assets','quotes','products','shoppingLists','priceObservations','shoppingHistory',
    'financialWorkspace','profileMembers'
  )),
  record_id TEXT NOT NULL,
  record_order INTEGER NOT NULL DEFAULT 0 CHECK(record_order >= 0),
  payload_ciphertext TEXT NOT NULL,
  payload_iv TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(user_id,currency,collection,record_id),
  FOREIGN KEY(user_id,currency) REFERENCES finance_profiles(user_id,currency) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_finance_records_user_currency ON finance_records(user_id,currency);
CREATE INDEX IF NOT EXISTS idx_finance_records_collection ON finance_records(user_id,currency,collection);

CREATE TABLE IF NOT EXISTS finance_backups (
  backup_id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  currency TEXT NOT NULL CHECK(currency IN ('BRL','CAD','USD')),
  backup_type TEXT NOT NULL CHECK(backup_type IN ('automatic','manual','pre_write','import')),
  schema_version INTEGER NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0 CHECK(record_count >= 0),
  payload_ciphertext TEXT NOT NULL,
  payload_iv TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  byte_size INTEGER NOT NULL DEFAULT 0 CHECK(byte_size >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY(user_id,currency) REFERENCES finance_profiles(user_id,currency) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_finance_backups_user_created ON finance_backups(user_id,currency,created_at DESC);

CREATE TABLE IF NOT EXISTS finance_audit_log (
  event_id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  currency TEXT NOT NULL CHECK(currency IN ('BRL','CAD','USD')),
  event_type TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_finance_audit_user_created ON finance_audit_log(user_id,currency,created_at DESC);

CREATE TABLE IF NOT EXISTS finance_sync_operations (
  user_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  currency TEXT NOT NULL CHECK(currency IN ('BRL','CAD','USD')),
  operation_type TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(user_id,operation_id)
);

CREATE TABLE IF NOT EXISTS finance_staging_uploads (
  upload_id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  currency TEXT NOT NULL,
  expected_revision INTEGER NOT NULL,
  lock_token TEXT NOT NULL,
  record_count INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS finance_record_staging (
  upload_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  currency TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_id TEXT NOT NULL,
  record_order INTEGER NOT NULL DEFAULT 0 CHECK(record_order >= 0),
  payload_ciphertext TEXT NOT NULL,
  payload_iv TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(upload_id,collection,record_id),
  FOREIGN KEY(upload_id) REFERENCES finance_staging_uploads(upload_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_finance_staging_upload ON finance_record_staging(upload_id);

INSERT INTO finance_schema_migrations(version,description)
VALUES('2026_12_28_001','Initial Finance D1 schema with per-user encrypted profiles, records, backups, audit and idempotent staging uploads')
ON CONFLICT(version) DO NOTHING;
