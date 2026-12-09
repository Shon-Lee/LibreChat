-- Per-IP, per-hour counter for anonymous visitors created by the public demo.
CREATE TABLE IF NOT EXISTS anon_rate (
  bucket TEXT PRIMARY KEY,
  hour INTEGER NOT NULL,
  n INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_anon_rate_hour ON anon_rate (hour);
