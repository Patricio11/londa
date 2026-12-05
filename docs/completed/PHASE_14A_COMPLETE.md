# Phase 14A: connectors, files that arrive by themselves

Built 2026-12-05. The first part of Phase 14, taken early because it changes what the hosting
needs (a second box). The owner's decision, the same day: "we can do both: SFTP drop on a
files-only VPS and Londa pulls", with the three proposals agreed: start with the drop folder, a
file goes in by itself only when nothing about it is new, and the platform owner sets a connector
up while the operator's admin switches it on.

Until now every file reached Londa because a person uploaded it. A **connector** brings an
operator's files in on a schedule, through the same check as an upload.

## 1. Two kinds

- **A drop folder.** The operator's system sends files over SFTP to Londa's **files box**, a
  machine of its own (`infra/files/`). Londa looks in each folder every five minutes and removes
  what it has read.
- **A fetch.** Londa signs in to the operator's own SFTP server, with a key or a password, every
  15 minutes, every hour or once a day, reads the CSV files it has not read before, and leaves
  them where they are.

Both end in the same place: `receiveUpload`, the check, the commit and the scoring that an upload
goes through, under the name "Connector: (its name)".

## 2. The files box (`infra/files/`)

One container holding only OpenSSH, on a VPS apart from the one that runs Londa.

- Keys only. No passwords, no shell, no forwarding.
- Each operator has an account of its own (`d-` and twelve characters), shut into its own folder.
  It cannot see that another account exists.
- Londa holds one key. With it Londa collects from each folder as that folder's own account, and
  as root may run one command, the account keeper, which reads what it is asked as words.
- Londa pins the box's fingerprint and refuses a box that shows another.
- The platform owner sets it up on **Integrations**, like the other services: make Londa's key,
  write where the box is and its fingerprint, test, switch on. The private key is kept sealed
  (`LONDA_SECRETS_KEY`) and never shown.

The runbook is `infra/files/README.md`.

## 3. Who does what

- **The platform owner** sets a connector up, on the operator's page: a drop folder (Londa makes
  the account on the files box, and either takes the public key the operator's IT sent or makes a
  pair and shows the private half once) or a fetch (an empty one, for the operator to fill in).
  They can give a drop folder a new key and remove a connector, with a reason. Removal takes the
  folder off the files box and leaves everything that was imported.
- **The operator's admin** asks for one on **Connectors** (a new rail item under Setup); it goes
  to Requests like every other thing only the platform owner grants. Once it exists they switch
  it on and off, set the schedule, change the drop key, and for a fetch write the server's
  details and test them.
- **The database holds the line**, not the screen: an operator can never insert or delete a
  connector, or change which operator, kind or drop account it has (`londa_connector_guard`).
- **Support access** may run a connector, and may not ask for one.

## 4. What goes in by itself, and what waits

A file is written with nobody looking only when **nothing about it is new**: its columns are ones
a person matched before, and it holds no word Londa has not been told the meaning of. Otherwise
it is **held for a person**, who finishes it on the Imports screen; the next file like it then
goes straight through.

- The first files of a new connector are therefore always held.
- A file with rows that cannot be read is held, unless the operator's admin chose "write the
  rest, set those rows aside and tell me".
- The same safeguards as an upload: a file with a personal column is refused, a workbook named
  `.csv` is refused, the very same file is not imported twice, 500 MB is the limit.
- Files are written in the order they depend on each other (players first), and the weeks are
  scored once for all of them together.
- A name ending `.part` (or `.tmp`, or starting with a dot) is left alone, and a file is taken
  only when its size has stopped changing.
- At most 30 files a look; the rest wait for the next.

## 5. When files do not come, and when a server does not answer

- The operator's admin says when files are due: which days, by what time, which kinds. When a
  due time passes with any missing, every operator admin is written to **once**, the connector
  says so on its screen, the platform owner's Overview counts it, and the audit log has it. When
  the files arrive it is unsaid.
- A look that fails (the server down, the sign-in refused, a key that changed) is said once, by
  email and on the screen, retried every 15 minutes, and "can be read again" is recorded when it
  recovers. A server that shows a different key is never read.

## 6. Safety of the fetch

An operator's admin types a server's name and Londa connects to it. So:

- The name must lead outside. This machine, private networks and a host's metadata address are
  refused, by the address the name resolves to, and the connection is made to that address.
- The server's key is read, shown, and must be confirmed by a person before the details save.
  Reading it is audited, answered or not.
- The password or private key is sealed as it is saved and never shown or exported. A private
  key locked with a passphrase is turned away in words.
- An operator's exit leaves the secrets out of its export and removes its drop folders from the
  files box before its data is deleted.

## 7. In the audit log

Set up, removed, key changed, server details saved, key read, tested, switched, schedule
changed, asked to look, each file read, each file held, could not be read, can be read again,
files missing, and the platform owner running the check by hand. Each import, check and commit a
connector makes is under "Connector: (name)", so the log tells a file a person uploaded from one
that arrived.

## 8. Proof

- `tests/e2e/connectors.spec.ts`, nine tests on the production build against a real files box and
  a real SFTP server, both in Docker: the box set up through the screens; a drop folder with a key
  shown once; an account that sees only its own folder; the first files held and finished by a
  person; the next files in by themselves, in order, scored once; the safeguards; missing files
  said once and unsaid; a fetch asked for, granted, saved, tested and run, then failing and
  recovering; support access and removal.
- `tests/unit/connectors.test.ts`: the schedule, due times in South African time, which addresses
  are refused, keys, unfinished names, and when a checked file is held.
- `tests/unit/audit.test.ts` covers the new actions. `tests/e2e/isolation.spec.ts` knows the two
  new tables.
- Screenshots in `screenshots/phase-14a/`, light, dark and at 360 px.

## 9. Choices made here (confirmed by the owner, 2026-12-05)

1. **A drop folder is looked at every 5 minutes**; a fetch every 15 minutes, hour or day.
2. **A failed look is retried every 15 minutes**, and said once, not at every retry.
3. **30 files a look.**
4. **A file's kind is read from its name** (`bets-2026-12-01.csv`), as on the upload screen.
5. **Files on an operator's own server are never removed or renamed by Londa.** It remembers
   what it has read by name, size and date.
6. **Nothing dropped is backed up on the files box.** It is there for minutes.

## 10. Not proven, and not built

- **The files box on real hosting.** No box exists. Everything ran in Docker on this machine.
- **A fetch signing in with a key.** The test's fetch uses a password. The key path is the same
  code that signs in to the files box, and saving and refusing keys is unit-tested, but no test
  fetches from an operator's server with one.
- **An operator's exit with a drop folder.** The code removes the folder first and refuses when
  the box cannot be reached; no test runs an exit with a connector.
- **The worker's own minute tick.** The tests switch it off and press "Check now" on Background
  work, which runs the same function.
- **Files of real size over a real network.** The test files are small and local.
- **Not built:** an object-store bucket as a drop location, and fetching from a platform's API.
  Both are in the roadmap. FTP without encryption is not offered and will not be.
- The rest of Phase 14 (the Monday email, the monthly pack on a schedule, the lock asked from
  outside, the seal kept outside) is not started.
