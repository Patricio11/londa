#!/usr/bin/env bash
# Once, on a box hardened as infra/prod/README.md says, as the box's own user: writes
# /opt/londa/.env with new secrets and installs the nightly backup. Refuses to run twice (the
# secrets would change, and with them every saved integration key and every backup's key).
#   first-boot.sh <domain> [demo]     "demo" makes a box of generated data, with the ribbon
set -euo pipefail
cd /opt/londa
if [ -f .env ]; then echo "first-boot: /opt/londa/.env exists: nothing done" >&2; exit 1; fi
DOMAIN="${1:?usage: first-boot.sh <domain> [demo]}"
KIND="${2:-real}"

b64() { head -c "$1" /dev/urandom | base64 -w0; }
word() { head -c 32 /dev/urandom | base64 -w0 | tr -d '/+=' | cut -c1-32; }
if [ "$KIND" = "demo" ]; then SAMPLE=1; SEED=; else SAMPLE=; SEED=platform; fi

( umask 077 && cat > .env ) <<ENV
DOMAIN=${DOMAIN}
LONDA_IMAGE=londa:none
BOX_UID=$(id -u)
BOX_GID=$(id -g)
POSTGRES_PASSWORD=$(word)
APP_DB_PASSWORD=$(word)
BETTER_AUTH_SECRET=$(b64 32)
LONDA_SECRETS_KEY=$(b64 32)
LONDA_BACKUP_KEY=$(b64 32)
LONDA_BACKUP_DAYS=14
SAMPLE_DATA=${SAMPLE}
LONDA_SEED=${SEED}
LONDA_FIXED_NOW=
LONDA_CONTACT_EMAIL=
OPENAI_API_KEY=
OPENAI_MODEL=
ENV
chmod 600 .env
mkdir -p backups caddy build

# The nightly backup, at 02:30 South African time.
( { crontab -l 2>/dev/null || true; } | { grep -v 'londa/backup.sh' || true; } ; echo "30 2 * * * /opt/londa/backup.sh >> /opt/londa/backups/backup.log 2>&1" ) | crontab -

echo "first-boot: /opt/londa/.env written for ${DOMAIN} (${KIND}). Copy it off the box now."
