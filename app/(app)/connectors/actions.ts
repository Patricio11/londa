"use server";

// Connectors, as an operator's admin runs them (Phase 14A): switch one on or off, say when files
// are due, give the details of the operator's own server, change the key, ask Londa for one.
// The platform owner sets a connector up (platform/connector-actions.ts). Every step here is
// written to the operator's audit log, and so is every refusal.

import { revalidatePath } from "next/cache";
import { logAccess, logRefused, type AuditAction } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { filesBox, NO_BOX, putAccount } from "@/lib/connectors/box";
import { makeKeyPair, privateKeyProblem, readPublicKey } from "@/lib/connectors/keys";
import { targetOf } from "@/lib/connectors/look";
import { addressFor, hostProblem } from "@/lib/connectors/net";
import { dueWords, isTime, LOOK_EVERY, lookWords, nextLook, readSchedule, type LookEvery, type Schedule } from "@/lib/connectors/schedule";
import { ConnectError, probeHostKey, withSftp } from "@/lib/connectors/sftp";
import { getConnector, isReady, savePullDetails, setDropKey, setSchedule, setSwitch, setTested, type Connector } from "@/lib/connectors/store";
import { can } from "@/lib/guard/roles";
import { FILE_KINDS } from "@/lib/import/kinds";
import { requestLook } from "@/lib/jobs/request";
import { askPlatform, REQUEST_KIND_LABEL } from "@/lib/platform/requests";
import { hintOf, sealSecret, secretsKeySet } from "@/lib/secrets";
import { getSession, type Session } from "@/lib/session";
import { refusedInSupport } from "@/lib/support/refuse";

export interface ConnectorState {
  ok?: boolean;
  error?: string;
  done?: string;
  /** The server's key as just read, for the admin to confirm. */
  hostKey?: string;
  /** A private key Londa has just made. Shown this once and kept nowhere. */
  privateKey?: string;
}

const FAILED = "That could not be done. Reload and try again.";
const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

async function admin(): Promise<{ session: Session } | { error: string }> {
  const session = await getSession();
  if (!session) return { error: FAILED };
  if (session.demo) {
    await logRefused(session, "The demo has no connectors: nothing reaches out from it.");
    return { error: "The demo has no connectors. They work for an operator signed in with an account." };
  }
  if (session.org.kind !== "operator" || !can(session.member.roles, "team_and_settings.manage")) {
    await logRefused(session, "Only an operator admin runs the connectors.");
    return { error: "Only an operator admin runs the connectors." };
  }
  return { session };
}

async function mine(form: FormData): Promise<{ session: Session; c: Connector } | { error: string }> {
  const who = await admin();
  if ("error" in who) return who;
  const c = await getConnector(who.session.org.id, text(form, "id"));
  return c ? { session: who.session, c } : { error: "That connector does not exist." };
}

async function record(session: Session, c: Connector, action: AuditAction, reason: string, meta: Record<string, unknown> = {}): Promise<void> {
  await logAccess({ orgId: session.org.id, actor: session.member, action, subject: { type: "connector", id: c.name }, reason, meta: { connector: c.id, ...meta } });
}

const done = (state: ConnectorState): ConnectorState => {
  revalidatePath("/connectors");
  return state;
};

/** On or off. On, Londa looks at once and then on the schedule. Off, nothing is fetched and nothing is expected. */
export async function switchConnectorAction(_: ConnectorState, form: FormData): Promise<ConnectorState> {
  const got = await mine(form);
  if ("error" in got) return got;
  const { session, c } = got;
  const on = text(form, "on") === "true";
  if (on && !isReady(c)) {
    const why = c.kind === "drop" ? "Londa has not finished setting up the drop folder yet." : "Save your server's details and test them first. It switches on once a test has worked.";
    await logRefused(session, `Switching on ${c.name} was refused: ${why}`, { type: "connector", id: c.name });
    return { error: why };
  }
  const now = getClock().now();
  await setSwitch(session.org.id, c.id, on, session.member.displayName, now, on ? now : null);
  await record(session, c, "connector.switched", on ? "Switched on" : "Switched off", { on });
  return done({ ok: true });
}

/** How often Londa goes to a server, when files are due, and what happens to rows it cannot read. */
export async function saveScheduleAction(_: ConnectorState, form: FormData): Promise<ConnectorState> {
  const got = await mine(form);
  if ("error" in got) return got;
  const { session, c } = got;
  const every = text(form, "every") as LookEvery;
  const at = text(form, "at");
  const by = text(form, "by");
  const days = form.getAll("day").map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  const kinds = FILE_KINDS.filter((k) => form.getAll("kind").includes(k));
  const expect = text(form, "expect") === "on";
  if (c.kind === "pull" && !LOOK_EVERY.includes(every)) return { error: "Choose how often Londa goes to your server." };
  if (c.kind === "pull" && every === "daily" && !isTime(at)) return { error: "Write the time of day as hours and minutes, like 02:00." };
  if (expect) {
    if (days.length === 0) return { error: "Choose at least one day the files are due on." };
    if (!isTime(by)) return { error: "Write the time files are due by as hours and minutes, like 06:00." };
    if (kinds.length === 0) return { error: "Choose at least one kind of file that is due." };
  }
  const schedule: Schedule = readSchedule({
    every: c.kind === "pull" ? every : c.schedule.every,
    at: c.kind === "pull" && every === "daily" ? at : c.schedule.at,
    due: expect ? { days, by, kinds } : null,
    onUnreadable: text(form, "unreadable") === "commit" ? "commit" : "hold",
  });
  const now = getClock().now();
  await setSchedule(session.org.id, c.id, schedule, nextLook(c.kind, schedule, now), now);
  await record(session, c, "connector.schedule_changed", `${lookWords(c.kind, schedule)} ${dueWords(schedule.due)} Rows that cannot be read: ${schedule.onUnreadable === "hold" ? "the file is held for a person" : "the rest of the file is written"}.`, { before: c.schedule, after: schedule });
  return done({ ok: true, done: "Saved." });
}

/** Reads the key a server shows, without signing in, for the admin to compare with what their own people say it is. */
export async function readHostKeyAction(_: ConnectorState, form: FormData): Promise<ConnectorState> {
  const got = await mine(form);
  if ("error" in got) return got;
  const host = text(form, "host").toLowerCase();
  const port = Number(text(form, "port") || 22);
  const bad = hostProblem(host);
  if (bad) return { error: bad };
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { error: "The port is a number between 1 and 65535. SFTP is usually 22." };
  // Londa reaches out to a server because a person asked it to: that is on record, whether or not the server answered.
  try {
    const hostKey = await probeHostKey(await addressFor(host), port, host);
    await record(got.session, got.c, "connector.key_read", `The server at ${host}, port ${port} showed the key ${hostKey}`, { ok: true });
    return { ok: true, hostKey };
  } catch (error) {
    if (!(error instanceof ConnectError)) throw error;
    await record(got.session, got.c, "connector.key_read", error.message, { ok: false });
    return { error: error.message };
  }
}

/** The operator's own server: where it is, who Londa signs in as, and with what. The secret is sealed as it is saved. */
export async function savePullAction(_: ConnectorState, form: FormData): Promise<ConnectorState> {
  const got = await mine(form);
  if ("error" in got) return got;
  const { session, c } = got;
  if (c.kind !== "pull") return { error: "This connector is a drop folder. It has no server to save." };
  const host = text(form, "host").toLowerCase();
  const port = Number(text(form, "port") || 22);
  const username = text(form, "username");
  const folder = text(form, "folder") || "/";
  const auth = text(form, "auth") === "key" ? "key" : "password";
  // A private key keeps its line breaks. A password keeps everything but the line break a paste may end with.
  const secret = auth === "key" ? String(form.get("secret") ?? "").trim() : String(form.get("secret") ?? "").replace(/[\r\n]+$/, "");
  const hostKey = text(form, "hostKey");
  const bad = hostProblem(host);
  if (bad) return { error: bad };
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { error: "The port is a number between 1 and 65535. SFTP is usually 22." };
  if (!/^[\w.@-]{1,64}$/.test(username)) return { error: "Write the user name Londa signs in to your server as." };
  if (!folder.startsWith("/") || folder.length > 300 || /[\0\r\n]/.test(folder) || folder.split("/").includes("..")) return { error: "Write the folder from the top, like /exports/londa." };
  if (!/^SHA256:[A-Za-z0-9+/]{43}$/.test(hostKey)) return { error: "Read the server's key and confirm it is your server's before saving." };
  if (text(form, "confirmed") !== "on") return { error: "Tick the box to say the key shown is your server's. Londa refuses any server that shows another." };
  const changedAuth = c.auth !== auth;
  if (!secret && (!c.hasSecret || changedAuth)) return { error: auth === "key" ? "Paste the private key Londa signs in with." : "Write the password Londa signs in with." };
  if (secret && auth === "key") {
    const problem = privateKeyProblem(secret);
    if (problem) return { error: problem };
  }
  if (secret.length > 20_000) return { error: "That is too long to be a key or a password." };
  if (secret && !secretsKeySet()) return { error: "Londa cannot keep a secret in this environment yet. Tell the platform owner: LONDA_SECRETS_KEY is not set." };
  await savePullDetails(session.org.id, c.id, {
    host, port, username, folder, auth, hostKey,
    secretCipher: secret ? sealSecret(secret) : null,
    secretHint: secret ? (auth === "key" ? "a private key" : `a password ending ${hintOf(secret)}`) : null,
  });
  await record(session, c, "connector.details_saved", `${username} at ${host}, port ${port}, folder ${folder}. ${secret ? `A new ${auth === "key" ? "private key" : "password"} was saved.` : "The saved secret was kept."} It was switched off until a test works.`, { host, port, username, folder, auth, hostKey });
  return done({ ok: true, done: "Saved. Test it, then switch it on." });
}

/** Signs in to the operator's server with the saved details and lists the folder. Nothing is read or imported. */
export async function testPullAction(_: ConnectorState, form: FormData): Promise<ConnectorState> {
  const got = await mine(form);
  if ("error" in got) return got;
  const { session, c } = got;
  if (c.kind !== "pull" || !c.hasSecret) return { error: "Save your server's details first." };
  let ok = false;
  let message: string;
  try {
    const { target, folder } = await targetOf(c);
    const files = await withSftp(target, (sftp) => sftp.list(folder));
    ok = true;
    message = `Londa signed in to ${c.host} and saw ${files.length === 1 ? "1 file" : `${files.length} files`} in ${folder}.`;
  } catch (error) {
    if (!(error instanceof ConnectError)) throw error;
    message = error.message;
  }
  await setTested(session.org.id, c.id, ok ? getClock().now() : null);
  await record(session, c, "connector.tested", message, { ok });
  return done(ok ? { ok: true, done: message } : { error: message });
}

/** Looks now, whatever the schedule says. The work runs in the background and the page shows how it goes. */
export async function lookNowAction(_: ConnectorState, form: FormData): Promise<ConnectorState> {
  const got = await mine(form);
  if ("error" in got) return got;
  const { session, c } = got;
  if (!isReady(c) || !c.on) return { error: "Switch the connector on first." };
  await requestLook({ orgId: session.org.id, member: session.member }, c.id, true);
  await record(session, c, "connector.look_asked", "Asked to look now");
  return done({ ok: true });
}

/** A new key for the drop folder: one the operator pasted, or one Londa makes and shows once. The old key stops working. */
export async function changeDropKeyAction(_: ConnectorState, form: FormData): Promise<ConnectorState> {
  const got = await mine(form);
  if ("error" in got) return got;
  const { session, c } = got;
  if (c.kind !== "drop" || !c.dropAccount) return { error: "This connector has no drop folder." };
  const made = text(form, "make") === "on" ? makeKeyPair(`londa-drop-${c.dropAccount}`) : null;
  const key = made ? made.publicKey : readPublicKey(text(form, "publicKey"));
  if ("error" in key) return key;
  const box = await filesBox();
  if (!box) return { error: NO_BOX };
  try {
    await putAccount(box, c.dropAccount, key);
  } catch (error) {
    if (error instanceof ConnectError) return { error: `The key was not changed. ${error.message}` };
    throw error;
  }
  await setDropKey(session.org.id, c.id, key.line, getClock().now());
  await record(session, c, "connector.key_changed", `The drop folder now takes the key ${key.fingerprint}. ${made ? "Londa made the pair and showed the private key once." : "The public key was pasted."} Any earlier key stopped working.`, { fingerprint: key.fingerprint, madeByLonda: Boolean(made) });
  return done({ ok: true, done: made ? "Done. The private key is below, this once." : "Done. The new key works from now.", privateKey: made?.privateKey });
}

/** Asks the platform owner to set a connector up. */
export async function askConnectorAction(_: ConnectorState, form: FormData): Promise<ConnectorState> {
  const who = await admin();
  if ("error" in who) return who;
  const { session } = who;
  const support = await refusedInSupport(session, "ask the platform owner for anything");
  if (support) return { error: support };
  const kind = text(form, "kind");
  const note = text(form, "note");
  if (kind !== "drop" && kind !== "pull") return { error: "Choose how the files should reach Londa." };
  if (note.length < 10) return { error: "Write a note of at least 10 characters: which system sends the files, and who looks after it." };
  if (note.length > 1000) return { error: "Keep the note under 1,000 characters." };
  const asked = await askPlatform({ orgId: session.org.id, kind: "connector", subject: kind, note, member: session.member, now: getClock().now() });
  if (!asked.ok) return { error: asked.error };
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "request.made", subject: { type: "connector", id: kind === "drop" ? "A drop folder" : "Londa fetching from the operator's server" },
    reason: note, meta: { requestId: asked.request.id, kind: "connector", what: REQUEST_KIND_LABEL.connector },
  });
  revalidatePath("/", "layout");
  return { ok: true, done: "Asked. The platform owner decides, and you will see the connector here once it is set up." };
}
