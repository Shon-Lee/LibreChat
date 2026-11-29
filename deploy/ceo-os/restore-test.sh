#!/usr/bin/env bash
set -euo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"
[[ $EUID == 0 ]] || { echo 'Run as root.' >&2; exit 1; }
umask 077
mapfile -t archives < <(find "$STACK_HOME/backups" -maxdepth 1 -type f -name 'LibreChat-*.archive.gz' -printf '%f\n' | sort -r)
[[ ${#archives[@]} -gt 0 ]] || { echo 'No successful backup exists.' >&2; exit 1; }
archive="$STACK_HOME/backups/${archives[0]}"
gzip -t "$archive"
scratch="ceo-os-restore-$(date -u +%Y%m%d%H%M%S)-$$"
scratch_env=$(mktemp)
cleanup() {
  docker rm -fv "$scratch" >/dev/null 2>&1 || true
  rm -f -- "$scratch_env"
}
trap cleanup EXIT
set +x
printf 'MONGO_INITDB_ROOT_USERNAME=restore_root\nMONGO_INITDB_ROOT_PASSWORD=%s\n' "$(openssl rand -hex 32)" > "$scratch_env"
# No production mounts, credentials, network or database; an ephemeral loopback port.
docker run -d --rm --name "$scratch" --memory=700m --cpus=1 \
  --publish 127.0.0.1::27017 --env-file "$scratch_env" \
  mongo:8.0.20 mongod --auth --bind_ip_all --wiredTigerCacheSizeGB 0.25 >/dev/null
ready=false
for attempt in {1..90}; do
  if docker exec "$scratch" mongosh --quiet --eval '
    const a=db.getSiblingDB("admin");
    if(!a.auth(process.env.MONGO_INITDB_ROOT_USERNAME,process.env.MONGO_INITDB_ROOT_PASSWORD))quit(1);
    quit(a.runCommand({ping:1}).ok===1?0:1);
  ' >/dev/null 2>&1; then ready=true; break; fi
  sleep 2
done
[[ $ready == true ]] || { echo 'Scratch Mongo failed readiness.' >&2; exit 1; }
if ! docker exec -i "$scratch" sh -eu -c '
  umask 077
  cfg=$(mktemp)
  trap '\''rm -f "$cfg"'\'' EXIT
  printf "uri: mongodb://%s:%s@127.0.0.1:27017/?authSource=admin\n" "$MONGO_INITDB_ROOT_USERNAME" "$MONGO_INITDB_ROOT_PASSWORD" > "$cfg"
  mongorestore --config="$cfg" --archive --gzip --stopOnError \
    --nsInclude="LibreChat.*" --nsFrom="LibreChat.*" --nsTo="ceo_os_restore_test.*"
' < "$archive" >/dev/null 2>"$STACK_HOME/backups/restore-last-error.log"; then
  echo 'Restore failed; root can inspect backups/restore-last-error.log privately.' >&2
  exit 1
fi
docker exec "$scratch" mongosh --quiet --eval '
  const a=db.getSiblingDB("admin");
  if(!a.auth(process.env.MONGO_INITDB_ROOT_USERNAME,process.env.MONGO_INITDB_ROOT_PASSWORD))quit(1);
  const d=db.getSiblingDB("ceo_os_restore_test");
  const collections=d.getCollectionNames();
  print("Restored collection count: " + collections.length);
  if(collections.length===0)quit(1);
'
printf 'Tested archive: %s\nScratch endpoint: ' "$(basename "$archive")"
docker port "$scratch" 27017/tcp
echo 'Scratch container and its anonymous data volumes will now be removed.'
