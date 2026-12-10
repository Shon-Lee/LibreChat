-- Research jobs: one row per run, saved after every section so a reloaded page can pick the run up again.
CREATE TABLE IF NOT EXISTS research_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  host TEXT NOT NULL,
  status TEXT NOT NULL,
  payload TEXT NOT NULL,
  lease_until INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS research_jobs_company ON research_jobs (company_id, host, status);

-- Shared results: the weekly macro picture, the industry picture per industry key.
CREATE TABLE IF NOT EXISTS research_cache (
  key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
