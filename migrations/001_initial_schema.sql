-- ScholarTrack Initial Schema (SQLite, portable SQL conventions)

CREATE TABLE IF NOT EXISTS users (
  user_id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  study_level TEXT NOT NULL,
  discipline TEXT NOT NULL,
  region TEXT NOT NULL,
  theme_preference TEXT NOT NULL DEFAULT 'light',
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sources (
  source_id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  base_url TEXT NOT NULL,
  adapter_key TEXT NOT NULL UNIQUE,
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('approved', 'pending', 'rejected')),
  enabled INTEGER NOT NULL DEFAULT 1,
  robots_status TEXT DEFAULT 'not_checked',
  terms_reviewed_at TEXT,
  last_run_at TEXT,
  last_run_status TEXT
);

CREATE TABLE IF NOT EXISTS notices (
  notice_id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id INTEGER NOT NULL REFERENCES sources(source_id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  notice_type TEXT NOT NULL DEFAULT 'scholarship',
  title TEXT NOT NULL,
  provider TEXT NOT NULL,
  education_level TEXT NOT NULL DEFAULT 'All',
  discipline TEXT NOT NULL DEFAULT 'All',
  region TEXT NOT NULL DEFAULT 'All India',
  benefit_text TEXT NOT NULL DEFAULT 'See official notice for benefit details.',
  eligibility_excerpt TEXT NOT NULL DEFAULT 'See official notice for eligibility.',
  source_snippet TEXT DEFAULT '',
  due_at TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  captured_at TEXT NOT NULL,
  verified_at TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  notice_status TEXT NOT NULL DEFAULT 'date_not_announced'
    CHECK (notice_status IN ('confirmed', 'date_not_announced', 'date_changed', 'conflicting', 'withdrawn', 'closed')),
  UNIQUE(source_id, url)
);

CREATE INDEX IF NOT EXISTS idx_notices_due_at ON notices(due_at);
CREATE INDEX IF NOT EXISTS idx_notices_status ON notices(notice_status);
CREATE INDEX IF NOT EXISTS idx_notices_source ON notices(source_id);

CREATE TABLE IF NOT EXISTS notice_changes (
  change_id INTEGER PRIMARY KEY AUTOINCREMENT,
  notice_id INTEGER NOT NULL REFERENCES notices(notice_id) ON DELETE CASCADE,
  previous_deadline TEXT,
  updated_deadline TEXT,
  changed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS alerts (
  alert_id INTEGER PRIMARY KEY AUTOINCREMENT,
  notice_id INTEGER NOT NULL REFERENCES notices(notice_id) ON DELETE CASCADE,
  alert_type TEXT NOT NULL,
  revision_key TEXT NOT NULL UNIQUE,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL,
  delivery_status TEXT NOT NULL DEFAULT 'in_app_only'
);

CREATE TABLE IF NOT EXISTS user_alert_reads (
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  alert_id INTEGER NOT NULL REFERENCES alerts(alert_id) ON DELETE CASCADE,
  read_at TEXT NOT NULL,
  PRIMARY KEY (user_id, alert_id)
);

CREATE TABLE IF NOT EXISTS scrape_logs (
  log_id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id INTEGER NOT NULL REFERENCES sources(source_id) ON DELETE CASCADE,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL,
  message TEXT,
  notices_found INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS saved_notices (
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  notice_id INTEGER NOT NULL REFERENCES notices(notice_id) ON DELETE CASCADE,
  saved_at TEXT NOT NULL,
  PRIMARY KEY (user_id, notice_id)
);
