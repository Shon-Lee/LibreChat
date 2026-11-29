#!/usr/bin/env bash
set -euo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"
[[ $EUID == 0 ]] || { echo 'Run as root.' >&2; exit 1; }
env_file=/etc/ceo-os/mongo-backup.env
[[ -f $env_file && ! -L $env_file && $(stat -c '%u:%a' "$env_file") == 0:600 ]] || {
  echo 'Backup env must be a root-owned regular file with mode 600.' >&2; exit 1;
}
set +x
source "$env_file"
: "${MONGO_BACKUP_URI:?Set MONGO_BACKUP_URI in the backup env}"
[[ $MONGO_BACKUP_URI == mongodb://* && $MONGO_BACKUP_URI != *'"'* && $MONGO_BACKUP_URI != *$'\n'* ]] || exit 1
umask 077
backup_dir="$STACK_HOME/backups"
install -d -m 700 "$backup_dir"
exec 9>"$backup_dir/.backup.lock"
flock -n 9 || { echo 'A backup is already running.' >&2; exit 1; }
archive="$backup_dir/LibreChat-$(date -u +%Y%m%dT%H%M%S)-$$.archive.gz"
partial="$archive.partial"
trap 'rm -f -- "$partial"' EXIT
# Credentials travel over stdin to a private temporary config, never through argv.
# Mongo tool diagnostics stay private because a failed URI can contain credentials.
if ! printf 'uri: "%s"\n' "$MONGO_BACKUP_URI" | compose exec -T mongo sh -eu -c '
  umask 077
  cfg=$(mktemp)
  trap '\''rm -f "$cfg"'\'' EXIT
  cat > "$cfg"
  mongodump --config="$cfg" --db=LibreChat --archive --gzip
' > "$partial" 2>"$backup_dir/last-error.log"; then
  echo 'Backup failed; root can inspect backups/last-error.log privately.' >&2
  exit 1
fi
[[ -s $partial ]]
gzip -t "$partial"
mv -- "$partial" "$archive"
# Retain the newest 14 successful archives; failed partial files never count.
mapfile -t archives < <(find "$backup_dir" -maxdepth 1 -type f -name 'LibreChat-*.archive.gz' -printf '%f\n' | sort -r)
for ((i=14; i<${#archives[@]}; i++)); do
  rm -f -- "$backup_dir/${archives[$i]}"
done
printf 'Backup complete: %s\n' "$(basename "$archive")"
