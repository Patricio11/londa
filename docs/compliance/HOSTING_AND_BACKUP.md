# Hosting, backups and restore

Nothing here is hosted yet. Londa has run only on a development machine. This page says what the
hosting must provide before a real operator's data goes in, and how backups and the restore drill
work today.

## 1. What the hosting must provide (not done: needs the owner)

**Decided by the owner, 2026-12-05:** a VPS in South Africa, run the way the owner's other project
is: one box, Docker Compose, Caddy in front. The files and the runbook are in `infra/prod/`
(`infra/prod/README.md`), proved on the development machine in Docker. No box exists yet, so every
box below is still to be checked on the real one, and written down here when it is:

- [ ] **A South African region** for the server, the database, the disk uploads wait on, and the
      backups. No copy of an operator's data leaves the country, backups included.
- [ ] **Encrypted disks** for the database and for the staging and export folders (`.londa/`).
- [ ] **https only**, with the certificate renewed automatically. The `Strict-Transport-Security`
      header is already sent.
- [ ] **A database where the product is not the owner.** `DATABASE_URL` (owner: migrations only)
      and `DATABASE_APP_URL` (`londa_app`: the product). The server refuses to start as a role that
      can bypass Row-Level Security.
- [ ] **The isolation test run there** (`tests/e2e/isolation.spec.ts`). A managed database has no
      superuser, which Phase 11 could only imitate.
- [ ] **Secrets in the host's secret store**, never in the repository or the image:
      `BETTER_AUTH_SECRET`, `LONDA_SECRETS_KEY`, `LONDA_BACKUP_KEY`, both database addresses, and
      the keys of any integration set by environment.
- [ ] **`BETTER_AUTH_URL`** set to the public address. Without it a production server refuses to
      write a link into an email.
- [ ] **`LONDA_PROXY_HOPS`** set to the number of proxies in front of the server, so the sign-in
      hold counts the real network address.
- [ ] **A scheduled backup** (`npm run backup`), at least daily, kept for a period the owner sets,
      with the sealed files copied to a second place in the same country.
- [ ] **`LONDA_BACKUP_KEY` kept in a second place** that is not the server. A backup cannot be
      opened without it, by anyone.
- [ ] **The restore drill run there** and timed (`npm run restore:drill`), then repeated on a
      schedule the owner sets.
- [ ] **The demo on its own installation**, apart from real operators.

### The files box (added 2026-12-05, Phase 14A)

Operators' systems send their exports to a **second VPS**, the files box, and Londa collects from
it (`infra/files/README.md`). It is apart from the main box so that the only machine the outside
world may write files to holds no database and no secret. It needs:

- [ ] **A South African region**, like the main box. A file waiting there is an operator's data.
- [ ] **An encrypted disk.** Files are there for minutes, between being sent and being collected.
- [ ] **A firewall open on the files port (2222) and the box's own ssh, and nothing else.**
- [ ] **Its fingerprint recorded in Londa** (Platform, Integrations, Files box), and the test there
      run and passed before it is switched on.
- [ ] **No backup of the dropped files**: they are in transit, and a copy would be one more place
      an operator's data sits. The box's own key and accounts are on its volume.

A connector that fetches from an operator's own server makes an outgoing connection from the main
box. `LONDA_CONNECTOR_PRIVATE` must stay unset there, so no operator can point Londa at its own
private network.

## 2. Backups as built

`npm run backup` dumps the whole database (`pg_dump`, custom format) and seals it as it is
written, so an unsealed copy never touches a disk: AES-256-GCM with `LONDA_BACKUP_KEY`
(`lib/backup/seal.ts`). Beside the sealed file it writes a small record of what the database held:
every table's row count, the newest audit seal of each operator, how many tables stood behind a
forced policy, and the file's SHA-256. The record holds counts and seals, never a row.

A sealed file that was changed, cut short, or opened with another key fails at the end of the
stream. `tests/unit/security.test.ts` proves each case.

What a backup does not hold: files waiting in `.londa/staging` (an upload not yet committed can be
uploaded again) and exit exports in `.londa/exports` (handed over, then removed).

## 3. The restore drill

`npm run restore:drill` restores the newest sealed backup into a database of its own
(`londa_restore_drill`), never over the real one, and checks it:

1. the sealed file is the one its record describes (SHA-256);
2. it opens with the key and passes its own seal;
3. every table came back with every row;
4. each operator's audit log ends on the same seal, and every seal in every log is worked out
   again from the entry's own fields and still follows from the one before;
5. every table that stood behind a forced policy still does, and every migration is there.

Then it removes the drill database. It exits with an error and says what differs if anything does.

### Drill of 2026-12-05 (development machine, Postgres 17 in Docker)

The full sample operator: 5 000 players, 26 weeks.

| Step | Result |
|---|---|
| Backup, sealed | 746 088 rows in 48 tables, 14.6 MB, **3.2 s** |
| Restore into a new database | **5.8 s** |
| Checks (rows, seals, policies) | 0.2 s |
| Whole drill | **6.2 s** |
| Outcome | The restore matches the backup. |

This is the drill the phase asks for, done and timed, on the only place Londa runs. It says the
procedure works and the backup is whole. It does not say how long a restore takes on the real
host with a real operator's volume: that drill is in the list above.

## 4. Restoring for real

1. Stop the server and the worker.
2. Create an empty database. Make sure the role `londa_app` exists in the cluster.
3. Open and restore: the drill script shows the exact pipe (`open(key)` into `pg_restore`).
4. `npm run db:migrate`, which also gives `londa_app` its password again.
5. For every operator that left after the backup was made, run its exit again: the backup still
   holds its data, and its certificate says this would be done.
6. For every retention deletion after the backup was made, look for rows past the period again
   (Settings, "Count again now") and delete them again.
7. Record the restore in the breach register if it followed a breach, and in Londa's audit log.
