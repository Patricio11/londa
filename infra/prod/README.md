# Londa's box

How Londa is hosted: one VPS in South Africa, Docker Compose, Caddy in front. The same pattern as
the owner's other project (decided by the owner, 2026-12-05). **No box exists yet.** Everything
here was run on the development machine in Docker, with `localhost` for the domain; what that
proved and what it could not is at the end.

## What runs

| Service | What it is |
|---|---|
| `caddy` | The only thing reached from outside (80, 443). Takes and renews its own certificates, sends http to https, writes the caller's address itself. |
| `web` | The screens (`next start`), as the role `londa_app`. It is never given the owner's database password or the backup key. |
| `worker` | Background work: imports, the player model, the weekly lists, retention, exits. Also `londa_app`. |
| `postgres` | PostgreSQL 17, on the compose network only. |
| `migrate`, `tools` | Run on demand, with the owner's address: migrations, backups, the restore drill, the first platform owner. |

Uploads waiting to be committed and exit exports are in the `data` volume, shared by `web` and
`worker`. Backups are in `/opt/londa/backups`.

## First boot of a box

1. **Harden it**: a user of its own with ssh keys only (root and passwords refused), ufw open on
   22, 80 and 443 only, fail2ban, unattended security updates, chrony, 2 GB of swap, time zone
   Africa/Johannesburg, Docker installed, `/opt/londa` owned by that user.
2. **Point the domain** at the box (an A record for the name, and one for `www.`).
3. `bash first-boot.sh <domain>` for a box that will hold real operators, or
   `bash first-boot.sh <domain> demo` for a demo box of generated data. It writes `.env` with new
   secrets and installs the nightly backup (02:30). **Copy `.env` off the box at once**: without
   `LONDA_BACKUP_KEY` no backup opens, and without `LONDA_SECRETS_KEY` saved integration keys
   cannot be read.
4. From the developer's machine: `LONDA_HOST=user@address npm run release`.
5. The first platform owner:
   `docker compose run --rm tools node_modules/.bin/tsx scripts/platform-owner.ts <email>`.
   It prints the invitation link.

A demo box and a box for real operators are never the same box.

## Deploying

From the developer's machine, on a clean tree, after the unit tests and the whole browser suite
have passed on the commit:

```
LONDA_HOST=user@address npm run release
```

It sends the commit's source (`git archive`) and runs `release.sh` on the box: the image is built
there, the database backed up, the migrations run, the screens and the worker restarted,
`/api/health` proved through Caddy, and the new backups brought to this machine.

Going back: `ssh ... 'bash /opt/londa/release.sh <older sha>'` (the last five are kept).

## Backups

- **On the box:** `backup.sh` every night and before every migration. It is Londa's own sealed
  backup (`scripts/backup.ts`: AES-256-GCM with `LONDA_BACKUP_KEY`) with the record the restore
  drill checks. Kept `LONDA_BACKUP_DAYS` days (14 until the owner sets another figure).
- **Off the box:** every release ends by bringing the sealed files not yet here to
  `~/londa-deploy/backups` (the newest thirty are kept); `npm run backup:pull` does it at any time.
  **That machine must also be in South Africa**: a backup is an operator's data, sealed or not.
- **The key is on the box**, because sealing needs it. So whoever takes the whole box has the key,
  but they also have the database itself. A sealed file anywhere else is of no use without the key.
- **The restore drill on the box:**
  `docker compose run --rm tools node_modules/.bin/tsx scripts/restore-drill.ts`. It restores the
  newest backup into a database of its own, checks it, times it, and removes it.

## Looking at it

`docker compose ps`, `docker compose logs -f web worker`, `docker stats`.
`https://<domain>/api/health` answers `{"ok":true}` when the screens answer, the database answers,
and the product is connected as a role that cannot step around Row-Level Security.

## Proved on the development machine (2026-12-05)

With these files, `DOMAIN=localhost` and Caddy's own certificate:

- the image builds from the source alone, with no secret in it;
- migrations run and make only Londa's own side (`LONDA_SEED=platform`);
- `/api/health` answers through Caddy over https; http is sent to https; the content policy and
  the other headers arrive through Caddy unchanged;
- the screens run as an unprivileged user and hold neither the owner's database password nor the
  backup key; the worker takes work;
- a backup is sealed into the box's folder, and the restore drill restores and matches it;
- the first platform owner is invited and the link carries the box's address;
- the browser that prints PDFs starts inside the image and prints.

## Not proved, because there is no box

- `first-boot.sh`, `release.sh`, `deploy.sh` and `pull-backups.sh` have not been run: they assume
  `/opt/londa` and ssh. They follow the other project's, which are in use.
- A real certificate, the firewall, the nightly cron.
- The browser suite and the isolation test against the box.
- A demo box: generating and importing the sample inside the image has not been tried.
- **Encrypted disks.** A VPS's disk is the provider's. Either the provider confirms in writing that
  its storage is encrypted at rest, or the box's data is put on an encrypted volume, which then
  needs its passphrase typed after every restart. This is the owner's decision, with the provider.
