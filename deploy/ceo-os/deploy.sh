#!/usr/bin/env bash
set -euo pipefail
host=${1:?Usage: deploy.sh USER@HOST SSH_KEY TAG}
key=${2:?Usage: deploy.sh USER@HOST SSH_KEY TAG}
tag=${3:?Usage: deploy.sh USER@HOST SSH_KEY TAG}
[[ $(uname -s) == Linux ]] || { echo 'Run from WSL Ubuntu.' >&2; exit 1; }
[[ $host =~ ^[A-Za-z0-9_][A-Za-z0-9_.@-]*$ && $tag =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ && $tag != latest && -f $key ]] || {
  echo 'Invalid host, key or immutable tag.' >&2; exit 1;
}
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
artifact="$here/artifacts/ceo-os-$tag.tar.gz"
[[ -f $artifact && -f $artifact.sha256 ]] || { echo 'Build the selected artifact first.' >&2; exit 1; }
(cd "$here/artifacts" && sha256sum --check --status "ceo-os-$tag.tar.gz.sha256")
# Pre-provisioned host keys and passwordless scoped sudo/root access are required.
ssh_opts=(-i "$key" -o BatchMode=yes -o StrictHostKeyChecking=yes)
remote="/srv/ceo-os/releases/$tag"
ssh "${ssh_opts[@]}" -- "$host" "test ! -e '$remote' && mkdir -m 700 '$remote'"
scp "${ssh_opts[@]}" -- "$artifact" "$artifact.sha256" "$host:$remote/"
ssh "${ssh_opts[@]}" -- "$host" "sudo -n bash -s -- '$tag'" <<'REMOTE'
set -euo pipefail
tag=$1
cd "/srv/ceo-os/releases/$tag"
sha256sum --check --status "ceo-os-$tag.tar.gz.sha256"
tar --no-same-owner --no-same-permissions -xzf "ceo-os-$tag.tar.gz"
# Build context has prebuilt files only; no frontend/TypeScript toolchain is installed.
docker build --memory=1400m --tag "ceo-os-api:$tag" .
bash "deploy/ceo-os/activate.sh" "$tag"
REMOTE
