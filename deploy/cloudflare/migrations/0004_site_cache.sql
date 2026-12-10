-- Finished website readings, one row per host, reused for 7 days so repeat visits spend no model time.
CREATE TABLE IF NOT EXISTS site_cache (
  host TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
