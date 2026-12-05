# Security review, internal (2026-12-05)

This is **not** the outside review the ROADMAP asks for before the pilot. It is a review done
inside the project, by a reviewer that read the code fresh and was told to change nothing: every
server action (15 files), every route handler (8), and the session, roles, Row-Level Security,
sign-in, import, export, pack, assistant, email, secrets and jobs code. It found no high-severity
problem and no way for one operator to read or write another's records. It found nine smaller ones.

An outside review, by people who did not build Londa and who test the running service, is still
owed. What this review could not test is listed at the end, for them.

## Findings

| # | Severity | Finding | State |
|---|---|---|---|
| 1 | Medium | The demo (no sign-in) showed real staff addresses at the sample operator: on Team, and in audit entries about sign-ins and invitations. | **Closed.** The demo's Team page shows only sample staff and no invitations; its audit page and export leave out entries about sign-ins, staff and invitations. |
| 2 | Medium | The demo could spend Londa's money: switch the assistant on and ask a paid model without limit; start a PDF print per request; upload 500 MB files without limit. | **Partly closed.** The demo is refused the assistant unless it is the tests' stand-in. Uploads are limited for every operator, the demo included (60 files in 10 minutes). **Accepted for now:** PDF printing by the demo is not limited (see accepted risks). |
| 3 | Medium | The email log kept working invitation and reset links in plain text, in a table any part of the product could read. | **Closed.** Once an email is sent, the log keeps its words with the link taken out. The table is behind a forced policy: any part of the product may add to it, only the platform owner (checked by the database) reads it. **Remaining:** while no email service is switched on, a kept email still holds its link, because the platform owner copies it from there. That ends when Resend is set up. |
| 4a | Medium | The per-network sign-in hold trusted the first address in `X-Forwarded-For`, which the sender writes. | **Closed.** The address is counted from the end of the list, one proxy by default (`LONDA_PROXY_HOPS`). Hosting must set this to the number of proxies in front. |
| 4b | Low | Anyone who knows an address can keep its owner out: five wrong passwords hold it for fifteen minutes, again and again. | **Accepted risk**, see below. |
| 5 | Low | The code step accepted "trust this device" from a crafted form though no screen offers it, and such sign-ins were not audited. | **Closed.** It is never passed on. |
| 6 | Low | "Refused" entries could be written to an operator's audit log without limit: one for every try during a hold, and one for any address named in a forged cookie. | **Closed.** A hold writes one entry. The cookie is signed, and an address the server did not write is not believed. |
| 7 | Low | With `BETTER_AUTH_URL` unset, links in emails were built from the request's own Host header. | **Closed.** A production server without `BETTER_AUTH_URL` refuses to build a link. |
| 8 | Low | The promo list CSV wrote player codes without the escaping every other export uses (a code starting with `=` would run as a formula). | **Closed.** |
| 9 | Low | The forgotten-password form answered more slowly for an address with an account. | **Closed.** The email is written after the answer has gone back. |

Found while building this phase, and closed:

- An operator could change any column of its own line in the registry at the database (status,
  licence, what it was granted). A trigger now allows it three things only: its assistant switch,
  which granted products it promotes, and how far its raw rows are pruned, forwards only.
- An upload refused part way through left an unhandled error in the server. A refused file is now
  read to its end and dropped.
- A file was a CSV by its name alone. It is now a CSV by what is in it.

## Accepted risks (for the owner to confirm or change)

1. **A known address can be locked out by someone else** (4b). The hold is what stops password
   guessing. Loosening it (holding the pair of address and network instead of the address) makes
   guessing from many networks easier. Staff with the authenticator app are protected from a guessed
   password either way. Recommended: keep as is for the pilot, and let the outside review weigh it.
   Since Phase 12A the platform owner can lift such a hold from People, with a reason, on the record.
2. **The demo can start PDF prints without limit** (2). Each starts a browser on the server. The
   demo is meant to run on its own installation, apart from real operators, where the cost is a
   slow demo. If the demo ever shares a server with real operators this must be limited first.
3. **`style-src 'unsafe-inline'`** in the content policy. Charts and the signed pack set styles on
   their own elements, which a one-time number cannot cover. Scripts are strict: only this
   request's number, nothing inline, nothing from another site.
4. **Three tables outside Row-Level Security** hold private things and are guarded by role checks
   in code: `integrations` (keys, sealed with AES-256-GCM), and the sign-in tables. Email and the
   assistant read `integrations` on an operator's request, so it cannot simply be closed to them.
5. **An operator's total staged bytes are not capped**, only how fast files arrive. Staged files are
   removed when an import is committed, refused or discarded.
6. **Backups still hold a departed operator's data** until they pass out of the backup period. The
   certificate of deletion says so.

## What reading the code could not test (for the outside review)

- Whether the hosting proxy overwrites or appends `X-Forwarded-For` and `X-Forwarded-Host`.
- Better Auth at run time: cookie flags (`Secure`, `SameSite`) over https, its origin check on
  server-side calls.
- Next's own origin check on server actions, as deployed.
- The request-context carrier (`db/context.ts`, `db/client.ts`) under real concurrent load, and the
  privileges on the `pgboss` schema.
- Anything that needs the running service attacked: session fixation, timing, resource exhaustion,
  the TLS configuration, the host itself.
- Not read line by line: `lib/work/*`, `lib/lists/build.ts`, `lib/pack/figures.ts`, `lib/run/*`,
  `lib/model/*` and most page bodies. They were searched for raw SQL, stored HTML, outbound requests
  and file access, and nothing beyond the findings above was found.
