-- Personal / external-AI API keys for the CEO OS Streamable HTTP MCP gateway (/api/mcp, /mcp).
-- Raw keys are never stored: only a display prefix and SHA-256 hex digest live in D1.
CREATE TABLE IF NOT EXISTS mcp_api_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL DEFAULT 'read',
  mask_pii INTEGER NOT NULL DEFAULT 1,
  last_used_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mcp_keys_user ON mcp_api_keys (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mcp_keys_hash ON mcp_api_keys (key_hash);
