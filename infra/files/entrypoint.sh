#!/bin/bash
# Start-up of the files box. Everything that must outlive the container is on /data: the box's own
# key (so Londa keeps recognising it), the accounts, their keys and what has been dropped.
set -euo pipefail

: "${LONDA_PUBLIC_KEY:?Set LONDA_PUBLIC_KEY to the public key shown on Londa\'s Integrations page, under Files box.}"
if ! [[ "$LONDA_PUBLIC_KEY" =~ ^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521))\ [A-Za-z0-9+/]{40,2000}={0,2}(\ .*)?$ ]]; then
  echo "LONDA_PUBLIC_KEY is not a public key." >&2
  exit 1
fi
KEY="$(echo "$LONDA_PUBLIC_KEY" | cut -d' ' -f1,2)"

mkdir -p /data/host /data/keys /data/drop /data/state
chown root:root /data /data/host /data/keys /data/drop /data/state
chmod 755 /data /data/keys /data/drop
chmod 700 /data/host /data/state

# The box's own key is made once and kept. Its fingerprint is what Londa pins.
[ -f /data/host/ssh_host_ed25519_key ] || ssh-keygen -q -t ed25519 -N '' -f /data/host/ssh_host_ed25519_key

getent group dropbox >/dev/null || groupadd -g 901 dropbox

# Londa holds one key. With it Londa collects from each operator's folder, as that folder's own
# account, and as root may run one command and nothing else.
printf '%s\n' "$KEY" > /data/state/londa.pub
printf 'command="/usr/local/bin/londa-dropbox",restrict %s\n' "$KEY" > /data/keys/root
chmod 644 /data/keys/root
rm -f /data/keys/londa

/usr/local/bin/londa-dropbox restore

echo "Londa files box. Its fingerprint, to paste on Londa's Integrations page:"
ssh-keygen -lf /data/host/ssh_host_ed25519_key.pub | awk '{ print $2 }'

exec /usr/sbin/sshd -D -e
