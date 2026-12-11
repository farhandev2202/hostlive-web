-- Hostlive - skema MySQL 8 (adaptasi PRD bagian 4 dari SQLite)
-- Waktu: epoch milidetik BIGINT. Tanggal: CHAR(10) 'YYYY-MM-DD' (WIB). Jam slot: menit sejak 00:00.

CREATE DATABASE IF NOT EXISTS hostlive
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE hostlive;

CREATE TABLE IF NOT EXISTS hosts (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  username VARCHAR(64) NULL,
  password_hash VARCHAR(255) NOT NULL,
  email VARCHAR(160) NULL,
  name VARCHAR(60) NOT NULL,
  initials VARCHAR(4) NOT NULL,
  role ENUM('host','admin') NOT NULL DEFAULT 'host',
  active TINYINT(1) NOT NULL DEFAULT 1,
  archived TINYINT(1) NOT NULL DEFAULT 0,
  totp_secret VARCHAR(64) NULL, -- secret TOTP (base32), NULL bila 2FA nonaktif
  totp_enabled_at BIGINT NULL, -- NULL = belum aktif / masih pending
  totp_recovery_json TEXT NULL, -- array hash SHA-256 kode pemulihan
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  UNIQUE KEY uniq_hosts_username (username)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS studios (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  name VARCHAR(40) NOT NULL,
  sort_order INT NOT NULL DEFAULT 1,
  open_hour TINYINT NOT NULL DEFAULT 6,
  close_hour TINYINT NOT NULL DEFAULT 22,
  dates_24h_json JSON NULL,
  allowed_hosts_json JSON NULL,
  config_json JSON NULL,
  campaigns_json JSON NULL,
  archived TINYINT(1) NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uniq_studios_name (name),
  CONSTRAINT chk_studios_hours CHECK (open_hour >= 0 AND open_hour <= 23 AND close_hour >= 1 AND close_hour <= 24 AND open_hour < close_hour)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sessions (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  host_id VARCHAR(64) NOT NULL,
  owner_uid VARCHAR(64) NOT NULL,
  host_name VARCHAR(60) NOT NULL,
  host_initials VARCHAR(4) NOT NULL,
  studio_id VARCHAR(64) NOT NULL,
  studio_name VARCHAR(40) NOT NULL,
  date CHAR(10) NOT NULL,
  slot_start SMALLINT NOT NULL,
  slot_end SMALLINT NOT NULL,
  flexible_session TINYINT(1) NOT NULL DEFAULT 0,
  started_at BIGINT NOT NULL,
  ended_at BIGINT NULL,
  viewers BIGINT NULL,
  gmv BIGINT NULL,
  commission BIGINT NULL,
  closings BIGINT NULL,
  status ENUM('berjalan','menunggu_hasil','selesai') NOT NULL DEFAULT 'berjalan',
  verified TINYINT(1) NOT NULL DEFAULT 0,
  cover_of VARCHAR(64) NULL,
  covers_host_name VARCHAR(60) NULL,
  note VARCHAR(500) NULL,
  -- Kolom turunan untuk menegakkan aturan unik (MySQL tidak punya partial unique index).
  -- NULL tidak ikut unik, jadi baris backup/tertutup bebas.
  uniq_slot_key VARCHAR(160) GENERATED ALWAYS AS (
    CASE WHEN cover_of IS NULL THEN CONCAT(studio_id, '|', date, '|', slot_start) ELSE NULL END
  ) STORED,
  uniq_open_host VARCHAR(64) GENERATED ALWAYS AS (
    CASE WHEN status IN ('berjalan','menunggu_hasil') THEN host_id ELSE NULL END
  ) STORED,
  KEY idx_sessions_status (status),
  KEY idx_sessions_owner (owner_uid),
  KEY idx_sessions_started (started_at),
  KEY idx_sessions_owner_started (owner_uid, started_at DESC),
  KEY idx_sessions_status_started (status, started_at DESC),
  KEY idx_sessions_date (date),
  KEY idx_sessions_studio (studio_id),
  KEY idx_sessions_cover_of (cover_of),
  UNIQUE KEY uniq_sessions_slot (uniq_slot_key),
  UNIQUE KEY uniq_sessions_open_host (uniq_open_host),
  CONSTRAINT fk_sessions_host FOREIGN KEY (host_id) REFERENCES hosts(id) ON DELETE RESTRICT,
  CONSTRAINT fk_sessions_studio FOREIGN KEY (studio_id) REFERENCES studios(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS auth_sessions (
  token CHAR(64) NOT NULL PRIMARY KEY, -- SHA-256 dari token mentah
  host_id VARCHAR(64) NOT NULL,
  expires_at BIGINT NOT NULL,
  created_at BIGINT NOT NULL,
  last_seen_at BIGINT NOT NULL DEFAULT 0, -- idle timeout
  KEY idx_auth_host (host_id),
  KEY idx_auth_expires (expires_at),
  CONSTRAINT fk_auth_host FOREIGN KEY (host_id) REFERENCES hosts(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS login_challenges (
  id CHAR(48) NOT NULL PRIMARY KEY,
  host_id VARCHAR(64) NOT NULL,
  expires_at BIGINT NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  KEY idx_login_challenges_expires (expires_at),
  KEY idx_login_challenges_host (host_id),
  CONSTRAINT fk_login_challenge_host FOREIGN KEY (host_id) REFERENCES hosts(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  at BIGINT NOT NULL,
  actor_id VARCHAR(64) NOT NULL,
  actor_name VARCHAR(60) NOT NULL,
  action VARCHAR(40) NOT NULL,
  entity_type VARCHAR(20) NOT NULL,
  entity_id VARCHAR(128) NOT NULL,
  summary VARCHAR(300) NOT NULL,
  before_json JSON NULL,
  after_json JSON NULL,
  KEY idx_audit_at (at DESC, id DESC),
  KEY idx_audit_entity (entity_type, entity_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS host_targets (
  host_id VARCHAR(64) NOT NULL,
  month CHAR(7) NOT NULL,
  target_gmv BIGINT NOT NULL DEFAULT 0,
  target_sessions INT NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL,
  PRIMARY KEY (host_id, month),
  CONSTRAINT chk_targets_gmv CHECK (target_gmv >= 0 AND target_gmv <= 100000000000),
  CONSTRAINT chk_targets_sessions CHECK (target_sessions >= 0 AND target_sessions <= 1000),
  CONSTRAINT fk_targets_host FOREIGN KEY (host_id) REFERENCES hosts(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tiktok_orders (
  order_id VARCHAR(64) NOT NULL PRIMARY KEY,
  studio_id VARCHAR(64) NOT NULL,
  session_id VARCHAR(64) NULL,
  actual_session_id VARCHAR(64) NULL,
  actual_host_id VARCHAR(64) NULL,
  order_at BIGINT NOT NULL,
  order_date CHAR(10) NOT NULL,
  slot_start SMALLINT NOT NULL,
  store_name VARCHAR(120) NOT NULL DEFAULT '',
  product_name VARCHAR(255) NOT NULL,
  payment_status VARCHAR(64) NOT NULL,
  raw_gmv BIGINT NOT NULL DEFAULT 0,
  gmv BIGINT NOT NULL DEFAULT 0,
  commission BIGINT NOT NULL DEFAULT 0,
  commission_source ENUM('actual','estimated','none') NOT NULL DEFAULT 'none',
  qty INT NOT NULL DEFAULT 1,
  returned_qty INT NOT NULL DEFAULT 0,
  imported_at BIGINT NOT NULL,
  KEY idx_tiktok_studio_date (studio_id, order_date),
  KEY idx_tiktok_session (session_id),
  CONSTRAINT fk_tiktok_studio FOREIGN KEY (studio_id) REFERENCES studios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS order_adjustments (
  order_id VARCHAR(64) NOT NULL PRIMARY KEY,
  studio_id VARCHAR(64) NOT NULL,
  session_id VARCHAR(64) NULL,
  host_id VARCHAR(64) NULL,
  order_date CHAR(10) NOT NULL,
  order_month CHAR(7) NOT NULL,
  detected_month CHAR(7) NOT NULL,
  store_name VARCHAR(120) NOT NULL DEFAULT '',
  product_name VARCHAR(255) NOT NULL,
  prev_status VARCHAR(64) NOT NULL,
  new_status VARCHAR(64) NOT NULL,
  prev_gmv BIGINT NOT NULL DEFAULT 0,
  new_gmv BIGINT NOT NULL DEFAULT 0,
  gap_gmv BIGINT NOT NULL DEFAULT 0,
  prev_commission BIGINT NOT NULL DEFAULT 0,
  new_commission BIGINT NOT NULL DEFAULT 0,
  detected_at BIGINT NOT NULL,
  KEY idx_adj_host_order_month (host_id, order_month),
  KEY idx_adj_host_detected_month (host_id, detected_month)
) ENGINE=InnoDB;

-- Affiliate finance ledger and manual withdrawals
CREATE TABLE IF NOT EXISTS affiliate_finance_orders (
 line_key CHAR(64) PRIMARY KEY, order_id VARCHAR(64) NOT NULL, sku_id VARCHAR(64) NOT NULL,
 content_id VARCHAR(100) NOT NULL, source ENUM('live','video','showcase','other') NOT NULL,
 affiliate VARCHAR(160) NOT NULL, store_name VARCHAR(120) NOT NULL, product_name VARCHAR(255) NOT NULL,
 payment_status VARCHAR(64) NOT NULL, finance_status ENUM('paid','pending','tms','review') NOT NULL,
 order_date CHAR(10) NOT NULL, order_at BIGINT NOT NULL, settled_date CHAR(10) NULL, settled_at BIGINT NULL,
 estimate BIGINT NOT NULL, actual BIGINT NULL, raw_gmv BIGINT NOT NULL, imported_at BIGINT NOT NULL,
 qty INT NULL, returned_qty INT NULL,
 KEY idx_fin_order_date(order_date), KEY idx_fin_settled(settled_date), KEY idx_fin_order(order_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS affiliate_withdrawals (
 id CHAR(36) PRIMARY KEY, reference_no VARCHAR(120) NOT NULL UNIQUE, requested_date CHAR(10) NOT NULL,
 received_date CHAR(10) NULL, amount BIGINT NOT NULL, fee BIGINT NOT NULL, destination VARCHAR(120) NOT NULL,
 status ENUM('pending','received','failed') NOT NULL, note VARCHAR(500) NOT NULL,
 actor_id VARCHAR(64) NOT NULL, actor_name VARCHAR(60) NOT NULL, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL,
 KEY idx_fin_withdraw_date(requested_date), KEY idx_fin_received(received_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS affiliate_opening_balance (
 id TINYINT PRIMARY KEY, start_date CHAR(10) NOT NULL, amount BIGINT NOT NULL, updated_at BIGINT NOT NULL
) ENGINE=InnoDB;

-- Host Center
CREATE TABLE IF NOT EXISTS host_avatars (
 host_id VARCHAR(64) PRIMARY KEY, photo MEDIUMBLOB NOT NULL, updated_at BIGINT NOT NULL,
 CONSTRAINT fk_avatar_host FOREIGN KEY(host_id) REFERENCES hosts(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS host_schedules (
 id CHAR(36) PRIMARY KEY, host_id VARCHAR(64) NOT NULL, studio_id VARCHAR(64) NOT NULL,
 date CHAR(10) NOT NULL, slot_start SMALLINT NOT NULL, slot_end SMALLINT NOT NULL,
 note VARCHAR(300) NOT NULL DEFAULT '', created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL,
 KEY idx_schedule_date(date), KEY idx_schedule_host(host_id,date), KEY idx_schedule_studio(studio_id,date),
 CONSTRAINT fk_schedule_host FOREIGN KEY(host_id) REFERENCES hosts(id) ON DELETE CASCADE,
 CONSTRAINT fk_schedule_studio FOREIGN KEY(studio_id) REFERENCES studios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Supplier management
CREATE TABLE IF NOT EXISTS suppliers (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  address VARCHAR(500) NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  KEY idx_supplier_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS supplier_samples (
  id CHAR(36) PRIMARY KEY,
  supplier_id CHAR(36) NOT NULL,
  product VARCHAR(160) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_price INT UNSIGNED NULL,
  ownership ENUM('unknown','owned','rented') NOT NULL DEFAULT 'unknown',
  due_date CHAR(10) NULL,
  returned_date CHAR(10) NULL,
  rental_fee BIGINT NULL,
  terms VARCHAR(500) NOT NULL DEFAULT '',
  received_date CHAR(10) NOT NULL,
  note VARCHAR(500) NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  KEY idx_sample_supplier (supplier_id),
  KEY idx_sample_date (received_date),
  CONSTRAINT fk_sample_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE RESTRICT,
  CONSTRAINT chk_sample_quantity CHECK (quantity BETWEEN 1 AND 1000000),
  CONSTRAINT chk_sample_price CHECK (unit_price IS NULL OR unit_price BETWEEN 0 AND 1000000000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Monthly report finalization
CREATE TABLE IF NOT EXISTS month_report_status (
  month CHAR(7) PRIMARY KEY,
  status ENUM('draft','final') NOT NULL DEFAULT 'draft',
  note VARCHAR(500) NULL,
  finalized_by VARCHAR(160) NULL,
  finalized_at BIGINT NULL,
  updated_at BIGINT NOT NULL,
  snapshot_json JSON NULL
) ENGINE=InnoDB;

-- Operating expenses
CREATE TABLE IF NOT EXISTS expense_categories (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS operating_expenses (
  id CHAR(36) PRIMARY KEY,
  category_id CHAR(36) NOT NULL,
  expense_date CHAR(10) NOT NULL,
  description VARCHAR(300) NOT NULL,
  amount BIGINT NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  KEY idx_expense_date (expense_date),
  KEY idx_expense_category (category_id),
  CONSTRAINT fk_expense_category FOREIGN KEY (category_id) REFERENCES expense_categories(id) ON DELETE RESTRICT,
  CONSTRAINT chk_expense_amount CHECK (amount BETWEEN 1 AND 1000000000000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Host Telegram notifications
CREATE TABLE IF NOT EXISTS telegram_settings (
 id TINYINT PRIMARY KEY, settings_json JSON NOT NULL, token_enc TEXT NULL, bot_id VARCHAR(32) NULL, bot_username VARCHAR(64) NULL,
 update_offset BIGINT NOT NULL DEFAULT 0, heartbeat_at BIGINT NULL, worker_error VARCHAR(120) NULL, updated_at BIGINT NOT NULL
 ) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS telegram_links (
 host_id VARCHAR(64) PRIMARY KEY, bot_id VARCHAR(32) NOT NULL, chat_id VARCHAR(32) NOT NULL, link_id CHAR(36) NOT NULL,
 preferences_json JSON NOT NULL, linked_at BIGINT NOT NULL, UNIQUE KEY uniq_telegram_chat (bot_id,chat_id)
 ) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS telegram_pairings (
 host_id VARCHAR(64) PRIMARY KEY, bot_id VARCHAR(32) NOT NULL, code_hash CHAR(64) NOT NULL UNIQUE, expires_at BIGINT NOT NULL,
 expected_chat_id VARCHAR(32) NULL
 ) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS telegram_import_dates (
 report_date CHAR(10) PRIMARY KEY, updated_at BIGINT NOT NULL
 ) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS telegram_outbox (
 id CHAR(36) PRIMARY KEY, host_id VARCHAR(64) NOT NULL, link_id CHAR(36) NOT NULL, kind ENUM('stop','overtime','viewers','daily') NOT NULL,
 subject VARCHAR(64) NOT NULL, dedup_key CHAR(64) NOT NULL UNIQUE, fingerprint CHAR(64) NULL, body TEXT NOT NULL,
 status ENUM('pending','sent','failed','cancelled') NOT NULL DEFAULT 'pending', attempts INT NOT NULL DEFAULT 0,
 due_at BIGINT NOT NULL, created_at BIGINT NOT NULL, sent_at BIGINT NULL, last_error VARCHAR(120) NULL,
 KEY idx_telegram_due(status,due_at),KEY idx_telegram_host_subject(host_id,kind,subject,created_at)
 ) ENGINE=InnoDB;

-- Daily studio operation snapshots
CREATE TABLE IF NOT EXISTS studio_daily_modes (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, studio_id VARCHAR(64) NOT NULL, date CHAR(10) NOT NULL,
 effective_min SMALLINT UNSIGNED NOT NULL, revision_json JSON NOT NULL, actor_id VARCHAR(64) NOT NULL, created_at BIGINT NOT NULL,
 KEY idx_daily_mode_date(date,studio_id,effective_min,id),
 CONSTRAINT fk_daily_mode_studio FOREIGN KEY(studio_id) REFERENCES studios(id) ON DELETE CASCADE
 ) ENGINE=InnoDB;

-- Versioned studio work options
CREATE TABLE IF NOT EXISTS studio_work_rules (
 studio_id VARCHAR(64) NOT NULL, effective_date CHAR(10) NOT NULL, rules_json JSON NOT NULL,
 actor_id VARCHAR(64) NOT NULL, created_at BIGINT NOT NULL,
 PRIMARY KEY(studio_id,effective_date),
 CONSTRAINT fk_work_rules_studio FOREIGN KEY(studio_id) REFERENCES studios(id) ON DELETE CASCADE
 ) ENGINE=InnoDB;

-- Asset register and independently entered balance snapshots
CREATE TABLE IF NOT EXISTS fixed_assets (
 id CHAR(36) PRIMARY KEY, name VARCHAR(120) NOT NULL, category VARCHAR(32) NOT NULL, location VARCHAR(120) NOT NULL,
 supplier_sample_id CHAR(36) NULL UNIQUE,
 acquired_date CHAR(10) NOT NULL, quantity INT UNSIGNED NOT NULL, cost BIGINT NOT NULL, residual BIGINT NOT NULL,
 life_months SMALLINT UNSIGNED NOT NULL, disposed_date CHAR(10) NULL, note VARCHAR(500) NOT NULL,
 created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL,
 KEY idx_fixed_assets_date(acquired_date,disposed_date),
 CONSTRAINT chk_fixed_asset_cost CHECK(cost BETWEEN 1 AND 1000000000000 AND residual BETWEEN 0 AND cost AND quantity BETWEEN 1 AND 100000 AND life_months<=600),
 CONSTRAINT chk_fixed_asset_date CHECK(disposed_date IS NULL OR disposed_date>=acquired_date)
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS balance_sheet_snapshots (
 snapshot_date CHAR(10) PRIMARY KEY, balances_json JSON NOT NULL, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Additional cash movements and linked asset purchases
CREATE TABLE IF NOT EXISTS cashbook_entries (
 id CHAR(36) PRIMARY KEY, entry_date CHAR(10) NOT NULL, kind VARCHAR(32) NOT NULL,
 amount BIGINT NOT NULL, description VARCHAR(300) NOT NULL, asset_id CHAR(36) NULL UNIQUE,
 created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL,
 KEY idx_cashbook_date(entry_date),
 CONSTRAINT fk_cashbook_asset FOREIGN KEY(asset_id) REFERENCES fixed_assets(id) ON DELETE RESTRICT,
 CONSTRAINT chk_cashbook_amount CHECK(amount BETWEEN 1 AND 1000000000000)
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
