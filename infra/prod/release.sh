#!/usr/bin/env bash
# On the box: puts a release in place (deploy.sh sends the commit's source first, then calls this).
#   /opt/londa/build/<sha>     the commit's source (git archive)
# Builds the image, backs the database up, migrates, restarts the screens and the worker, proves
# /api/health through the front door, and keeps the last five releases to go back to.
set -euo pipefail
SHA="${1:?usage: release.sh <sha>}"
cd /opt/londa
SRC="build/${SHA}"
[ -f "$SRC/infra/prod/Dockerfile" ] || { echo "release: ${SHA} has not been sent whole" >&2; exit 1; }

echo "release ${SHA}: building the image"
docker build -q -t "londa:${SHA}" -f "$SRC/infra/prod/Dockerfile" "$SRC"

# The box's own files, from the commit (a new name, then a rename: a running script is never written over).
mkdir -p caddy backups
for f in compose.yml backup.sh release.sh; do cp "$SRC/infra/prod/$f" ".$f.new" && mv ".$f.new" "$f"; done
cp "$SRC/infra/prod/Caddyfile" caddy/.Caddyfile.new && mv caddy/.Caddyfile.new caddy/Caddyfile
chmod +x backup.sh release.sh
sed -i "s|^LONDA_IMAGE=.*|LONDA_IMAGE=londa:${SHA}|" .env

docker compose up -d --wait postgres
# Nothing to back up before the first release has made the tables.
if [ -f .release_current ]; then ./backup.sh || echo "release: WARNING: the backup before migrating failed"; fi
echo "release ${SHA}: migrating"
docker compose run --rm -T migrate

docker compose up -d --wait --remove-orphans web worker caddy
docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1 || true
echo "${SHA}" > .release_current

# Proved through the front door, as a browser would ask.
DOMAIN=$(grep -E '^DOMAIN=' .env | cut -d= -f2-)
for i in $(seq 1 20); do
  if curl -fsS ${LONDA_CURL:-} --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/api/health" >/dev/null 2>&1; then
    echo "release ${SHA}: live, /api/health answers"; break
  fi
  [ "$i" = 20 ] && echo "release ${SHA}: WARNING: /api/health did not answer through Caddy (no certificate yet?)"
  sleep 3
done

ls -1t build | tail -n +6 | while read -r old; do rm -rf "build/${old}"; docker image rm "londa:${old}" >/dev/null 2>&1 || true; done
docker image prune -f >/dev/null
docker compose ps --format 'table {{.Service}}\t{{.Status}}'
