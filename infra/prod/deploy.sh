#!/usr/bin/env bash
# From the developer's machine (Git Bash on Windows is enough): puts the commit checked out on the box.
#   npm run release
# What goes is a commit, never a tree: the working tree must be clean. The image is built on the
# box from `git archive` of the commit. The whole suite has passed on this commit before anything
# reaches an operator: this script does not run it (half an hour), it asks.
#   LONDA_HOST   user@address of the box (required)      LONDA_KEY   the ssh key (default ~/.ssh/londa_ed25519)
set -euo pipefail
HOST="${LONDA_HOST:?set LONDA_HOST to user@address of the box}"
KEY="${LONDA_KEY:-$HOME/.ssh/londa_ed25519}"
SSH=(ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes "$HOST")
cd "$(git rev-parse --show-toplevel)"

[ -z "$(git status --porcelain)" ] || { echo "deploy: the working tree is not clean: commit first" >&2; exit 1; }
SHA=$(git rev-parse --short=12 HEAD)
echo "deploy: ${SHA} ($(git log -1 --format=%s | cut -c1-90))"
if [ "${LONDA_GATED:-}" != "$SHA" ]; then
  read -r -p "Have the unit tests and the whole browser suite passed on ${SHA}? [y/N] " said
  [ "$said" = "y" ] || { echo "deploy: run them first" >&2; exit 1; }
fi

"${SSH[@]}" "mkdir -p /opt/londa/build/${SHA}"
echo "deploy: sending the source"
git archive HEAD | "${SSH[@]}" "tar -x -C /opt/londa/build/${SHA}"
"${SSH[@]}" "bash /opt/londa/build/${SHA}/infra/prod/release.sh ${SHA}"
# The backup the release made before migrating, and any night's not here yet: brought off the box.
bash infra/prod/pull-backups.sh || echo "deploy: WARNING: the backups could not be brought here (npm run backup:pull)"
