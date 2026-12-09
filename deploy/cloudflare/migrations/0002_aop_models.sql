-- Annual plan (AOP) model, import batches and the chat-first intake session, one row per company.
-- JSON columns stay well under D1's 2 MB per-value limit: the intake session and sheet lines are capped upstream.
CREATE TABLE IF NOT EXISTS aop_models (
  user_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  company_json TEXT NOT NULL,
  batches_json TEXT NOT NULL DEFAULT '[]',
  intake_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, company_id)
);
