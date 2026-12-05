#!/usr/bin/env bash
# From the developer's machine: brings the box's sealed backups that are not here yet, with their
# records, so that the database outlives the box. Run by `npm run backup:pull` and at the end of
# every `npm run release`. A sealed file is of no use without LONDA_BACKUP_KEY. The newest thirty
# are kept here.
#   LONDA_BACKUPS   where they are kept (default: ~/londa-deploy/backups)
set -euo pipefail
HOST="${LONDA_HOST:?set LONDA_HOST to user@address of the box}"
KEY="${LONDA_KEY:-$HOME/.ssh/londa_ed25519}"
HERE="${LONDA_BACKUPS:-$HOME/londa-deploy/backups}"
SSH=(ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes "$HOST")
mkdir -p "$HERE"

brought=0
for name in $("${SSH[@]}" "cd /opt/londa/backups && ls -1 londa-*.dump.sealed londa-*.json 2>/dev/null" || true); do
  [[ "$name" =~ ^londa-[0-9TZ-]+\.(dump\.sealed|json)$ ]] || continue
  [ -s "$HERE/$name" ] && continue
  "${SSH[@]}" "cat /opt/londa/backups/$name" > "$HERE/$name.partial"
  mv "$HERE/$name.partial" "$HERE/$name"
  brought=$((brought + 1))
done
# The newest thirty stay: newest by the name, which is when the backup was made.
ls -1 "$HERE"/londa-*.dump.sealed 2>/dev/null | sort -r | tail -n +31 | while read -r old; do rm -f "$old" "${old%.dump.sealed}.json"; done
newest=$(ls -1 "$HERE"/londa-*.dump.sealed 2>/dev/null | sort -r | head -1 || true)
echo "backups: ${brought} files brought from the box; the newest here is ${newest:-none} (in $HERE)"
