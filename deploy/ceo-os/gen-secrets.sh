#!/usr/bin/env bash
set -euo pipefail
# Print only to an administrator's private terminal or a mode-600 file.
for name in JWT_SECRET JWT_REFRESH_SECRET CREDS_KEY MONGO_ROOT_PASSWORD MONGO_APP_PASSWORD MONGO_BACKUP_PASSWORD; do
  printf '%s=%s\n' "$name" "$(openssl rand -hex 32)"
done
printf 'CREDS_IV=%s\n' "$(openssl rand -hex 16)"
