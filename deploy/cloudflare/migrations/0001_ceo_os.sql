-- CEO OS on Cloudflare D1 (SQLite). Every id is a 24-hex string from Web Crypto.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS secrets (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  industry TEXT NOT NULL,
  custom_industry TEXT,
  region TEXT NOT NULL DEFAULT '',
  headcount INTEGER NOT NULL DEFAULT 0,
  revenue_last_year REAL NOT NULL DEFAULT 0,
  cash_on_hand REAL NOT NULL DEFAULT 0,
  monthly_fixed_cost REAL NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  roles_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_companies_user ON companies (user_id, created_at);

CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  last_text TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_threads_scope ON threads (user_id, company_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL,
  thread_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  file_ids_json TEXT NOT NULL DEFAULT '[]',
  skill_mode TEXT,
  doc_id TEXT,
  doc_action TEXT,
  quick_replies_json TEXT,
  insight_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages (thread_id, seq);

CREATE TABLE IF NOT EXISTS docs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  version INTEGER NOT NULL,
  series_id TEXT NOT NULL,
  plan_id TEXT,
  week_of TEXT,
  content_json TEXT NOT NULL,
  search_text TEXT NOT NULL DEFAULT '',
  source_file_ids_json TEXT NOT NULL DEFAULT '[]',
  thread_id TEXT,
  change_note TEXT,
  mode TEXT NOT NULL,
  locked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_docs_scope ON docs (user_id, company_id, kind, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_docs_series ON docs (user_id, company_id, series_id, version);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  name TEXT NOT NULL,
  mime TEXT NOT NULL DEFAULT '',
  size INTEGER NOT NULL,
  kind TEXT NOT NULL,
  read_status TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  numbers_json TEXT NOT NULL DEFAULT '[]',
  note TEXT,
  storage_path TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_files_scope ON files (user_id, company_id, created_at DESC);

-- Single central company knowledge vault: every thread of a company reads the same chunks.
CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  source_tier TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  content_nfc TEXT NOT NULL,
  embedding_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chunks_company ON knowledge_chunks (company_id, file_id, chunk_index);
