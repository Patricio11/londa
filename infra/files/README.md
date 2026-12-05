# Londa's files box

Where operators' systems drop their exports. A second VPS in South Africa, apart from the box that
runs Londa: it has one door (SFTP, keys only), holds no database, and is never given a secret.
**No box exists yet.** Everything here was run on the development machine in Docker; what that
proved and what it could not is at the end.

## What it is

One container (`Dockerfile`: Debian and OpenSSH, nothing else) and one volume, `/data`:

| On `/data` | What it is |
|---|---|
| `host/` | The box's own key, made at first start and kept. Its fingerprint is what Londa pins. |
| `keys/<account>` | Who may sign in as each account. Root's files: an account cannot add a key for itself. |
| `drop/<account>/incoming/` | What an operator's system has sent and Londa has not yet collected. |
| `state/` | The accounts, so a rebuilt container makes them again. |

**Who may sign in, and what they can do:**

- **An operator's system**, as its own account (`d-` and twelve characters), with its own key.
  File transfer only, shut into its own folder. It cannot see that another account exists.
- **Londa**, with the one key shown on its Integrations page, two ways. As an operator's account,
  to collect that operator's files. As root, to run exactly one command, `londa-dropbox`, which
  makes and removes accounts and reads what it is asked as words, never as a command line.
- **Nobody else.** No passwords, no shell for any account, no forwarding.

A file is on this box only between being sent and being collected: Londa looks every five minutes
and removes each file once it has read it, whatever became of it.

## First boot of a box

1. **Harden it** as the main box is (`infra/prod/README.md`): a user of its own with ssh keys only,
   fail2ban, unattended security updates, chrony, Docker. The firewall is open on 22 (the box's own
   ssh, for whoever looks after it) and on the files port, 2222, and nothing else.
2. **Point a name at it**, for example `files.` and the domain. Operators are given this name.
3. On Londa: Platform, Integrations, **Files box**, "Make Londa's key". Copy the public key shown.
4. On the box, in a folder holding this directory's files:
   ```
   cp env.example .env        # paste the public key into LONDA_PUBLIC_KEY
   docker compose -p londafiles up -d --build
   docker compose -p londafiles logs files | grep SHA256
   ```
   The last line is the box's fingerprint.
5. On Londa: write the box's name, port 2222 and that fingerprint, Save, **Test**, then switch it
   on. The test signs in and asks the box how many folders it holds.

## A drop folder for an operator

Made in Londa, not here: the platform owner opens the operator, Connectors, "Set up a connector".
Londa creates the account on this box and either takes the public key the operator's IT sent or
makes a pair and shows the private half once. The operator's admin then switches the connector on
and sets when files are due. Removing the connector in Londa removes the account, its key and
anything still waiting in its folder.

## Looking after it

- **Logs:** `docker compose -p londafiles logs -f files`. Every sign-in and every file sent is a line
  (sshd at `LogLevel VERBOSE`). A key that was refused is there too.
- **Updates:** `docker compose -p londafiles build --pull && docker compose -p londafiles up -d`.
  The accounts and their keys come back from `/data/state`; Londa keeps recognising the box because
  its key is on the volume.
- **Changing Londa's key:** make a new one on the Integrations page, put the new public key in
  `.env`, `docker compose -p londafiles up -d`. Every account's key file is rewritten at start.
- **Backups:** none are needed for the files, which are in transit. If the volume is lost, start
  the box again, record its new fingerprint in Londa, and give each drop folder its key again from
  the operator's page (each operator keeps its own private key, so the same public key can be
  pasted back). Until then Londa refuses the box, because it shows a key Londa does not know.
- **If the box is rebuilt on another address:** the fingerprint stays (it is on the volume); only
  the name's record changes.

## What was proved, and what was not

Proved on the development machine, in Docker, by `tests/e2e/connectors.spec.ts`:

- Londa's key is taken; a wrong fingerprint, a wrong key and a password are refused.
- An account sees its own folder and nothing else, and cannot write outside `incoming`.
- Root over ssh runs only `londa-dropbox`, whatever is asked.
- Removing a connector removes the account and its folder.

Not proved, because no box exists yet:

- The box on real hosting: its firewall, its name, and Londa reaching it across the internet.
- A rebuilt container on a real box making its accounts again (run by hand in Docker only).
- How it stands up to the scanning any open ssh port receives. `MaxAuthTries 3`, `MaxStartups`
  and keys only are the answer in the settings; fail2ban on the host is the second.
