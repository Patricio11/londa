#!/usr/bin/env bash
# The database, dumped and sealed as it is written (scripts/backup.ts, AES-256-GCM with
# LONDA_BACKUP_KEY), with the record the restore drill checks it against. Run by cron every night
# and by release.sh before each migration. Kept LONDA_BACKUP_DAYS days on the box; pull-backups.sh
# brings them off it.
set -euo pipefail
cd /opt/londa
mkdir -p backups
docker compose run --rm -T tools node_modules/.bin/tsx scripts/backup.ts
DAYS=$(grep -E '^LONDA_BACKUP_DAYS=' .env | cut -d= -f2-)
find backups -name 'londa-*' -mtime "+${DAYS:-14}" -delete
