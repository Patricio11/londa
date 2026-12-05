"use server";

// Connectors, as the platform owner sets them up (Phase 14A): Londa's files box, a connector for
// an operator, the key its drop folder takes, and its removal. Only the platform owner, signed in
// on Londa's own side. What is done for an operator is written to its audit log as well as Londa's.

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { integrations } from "@/db/schema";
import { logAccess } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { boxOf, boxStatus, FILES_BOX, filesBox, getBoxRow, NO_BOX, putAccount, removeAccount } from "@/lib/connectors/box";
import { makeKeyPair, readPublicKey } from "@/lib/connectors/keys";
import { ConnectError } from "@/lib/connectors/sftp";
import { createConnector, getConnector, markRemoved, setDropKey } from "@/lib/connectors/store";
import { connectorsTick } from "@/lib/connectors/tick";
import { getOperator } from "@/lib/platform/operators";
import { logBoth, platformOwner } from "@/lib/platform/owner";
import { sealSecret, secretsKeySet } from "@/lib/secrets";
import { rhythmTick } from "@/lib/rhythm/tick";

export interface SetUpState {
  ok?: boolean;
  error?: string;
  done?: string;
  /** A private key Londa has just made for an operator. Shown this once and kept nowhere. */
  privateKey?: string;
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const BOX_NAME = { type: "integration", id: "Files box" };

/** Londa's own key pair for the files box, made once. The public half goes on the box; the private half is sealed here. */
export async function makeBoxKeyAction(): Promise<SetUpState> {
  const who = await platformOwner("platform.integrations");
  if ("error" in who) return who;
  if (!secretsKeySet()) return { error: "LONDA_SECRETS_KEY is not set in the environment, so no key can be kept. Set it, then try again." };
  const row = await getBoxRow();
  if (row?.secretCipher) return { error: "Londa already has its key for the files box. Making another would lock Londa out of a box that holds the first." };
  const pair = makeKeyPair("londa");
  const now = getClock().now();
  const values = { provider: "londa-files", settings: { ...(row?.settings ?? {}), publicKey: pair.publicKey.line }, secretCipher: sealSecret(pair.privateKey), secretHint: pair.publicKey.fingerprint, on: false, updatedAt: now, updatedByLabel: who.session.member.displayName };
  if (row) await db.update(integrations).set(values).where(eq(integrations.id, FILES_BOX));
  else await db.insert(integrations).values({ id: FILES_BOX, ...values });
  await logAccess({ orgId: who.session.org.id, actor: who.session.member, action: "integration.saved", subject: BOX_NAME, reason: `Made Londa's key for the files box: ${pair.publicKey.fingerprint}.`, meta: { fingerprint: pair.publicKey.fingerprint } });
  revalidatePath("/platform/integrations");
  return { ok: true, done: "Made. Put the public key below on the files box when you start it." };
}

/** Where the files box is, and the key it must show. Saved details have not been tested, so it goes off. */
export async function saveBoxAction(_: SetUpState, form: FormData): Promise<SetUpState> {
  const who = await platformOwner("platform.integrations");
  if ("error" in who) return who;
  const row = await getBoxRow();
  if (!row?.secretCipher) return { error: "Make Londa's key first." };
  const host = text(form, "host").toLowerCase();
  const port = Number(text(form, "port") || 2222);
  const hostKey = text(form, "hostKey");
  // The files box is Londa's own machine, so it may be on Londa's private network. Only its form is checked.
  if (!host || host.length > 253 || !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(host)) return { error: "Write the box's name or address, with nothing in front and no port after it." };
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { error: "The port is a number between 1 and 65535. The files box listens on 2222." };
  if (!/^SHA256:[A-Za-z0-9+/]{43}$/.test(hostKey)) return { error: "Paste the fingerprint the files box printed when it started. It begins SHA256: and is 50 characters long." };
  await db
    .update(integrations)
    .set({ settings: { ...row.settings, host, port: String(port), hostKey }, on: false, lastTestAt: null, lastTestOk: null, lastTestMessage: null, updatedAt: getClock().now(), updatedByLabel: who.session.member.displayName })
    .where(eq(integrations.id, FILES_BOX));
  await logAccess({ orgId: who.session.org.id, actor: who.session.member, action: "integration.saved", subject: BOX_NAME, reason: `The files box is at ${host}, port ${port}, and must show the key ${hostKey}.`, meta: { host, port, hostKey } });
  revalidatePath("/platform/integrations");
  return { ok: true, done: "Saved. Test it, then switch it on." };
}

/** Signs in to the files box and asks its account keeper to answer. */
export async function testBoxAction(): Promise<SetUpState> {
  const who = await platformOwner("platform.integrations");
  if ("error" in who) return who;
  const box = boxOf(await getBoxRow());
  if (!box) return { error: "Save where the files box is first." };
  let ok = false;
  let message: string;
  try {
    const said = await boxStatus(box);
    const accounts = /accounts=(\d+)/.exec(said)?.[1] ?? "0";
    ok = true;
    message = `The files box answered, showed the right key and took Londa's. It holds ${accounts === "1" ? "1 drop folder" : `${accounts} drop folders`}.`;
  } catch (error) {
    if (!(error instanceof ConnectError)) throw error;
    message = error.message;
  }
  await db.update(integrations).set({ lastTestAt: getClock().now(), lastTestOk: ok, lastTestMessage: message }).where(eq(integrations.id, FILES_BOX));
  await logAccess({ orgId: who.session.org.id, actor: who.session.member, action: "integration.tested", subject: BOX_NAME, reason: message, meta: { ok } });
  revalidatePath("/platform/integrations");
  return ok ? { ok: true, done: message } : { error: message };
}

export async function switchBoxAction(_: SetUpState, form: FormData): Promise<SetUpState> {
  const who = await platformOwner("platform.integrations");
  if ("error" in who) return who;
  const on = text(form, "on") === "on";
  const row = await getBoxRow();
  if (!boxOf(row)) return { error: "Save where the files box is first." };
  if (on && row?.lastTestOk !== true) return { error: "Test it first. It switches on once a test has worked." };
  await db.update(integrations).set({ on, updatedAt: getClock().now(), updatedByLabel: who.session.member.displayName }).where(eq(integrations.id, FILES_BOX));
  await logAccess({ orgId: who.session.org.id, actor: who.session.member, action: "integration.switched", subject: BOX_NAME, reason: on ? "Switched on" : "Switched off. No drop folder is looked in until it is on again." });
  revalidatePath("/platform/integrations");
  return { ok: true };
}

/** The key a drop folder takes: pasted, or made here and shown once. Null when neither was given. */
function keyFrom(form: FormData, account: string): { key: { type: string; body: string; line: string; fingerprint: string }; privateKey?: string } | { error: string } | null {
  if (text(form, "make") === "on") {
    const made = makeKeyPair(`londa-drop-${account}`);
    return { key: made.publicKey, privateKey: made.privateKey };
  }
  const pasted = text(form, "publicKey");
  if (!pasted) return null;
  const key = readPublicKey(pasted);
  return "error" in key ? key : { key };
}

/** Sets a connector up for an operator. A drop folder is made on the files box at once when its key is given. */
export async function createConnectorAction(_: SetUpState, form: FormData): Promise<SetUpState> {
  const who = await platformOwner("platform.operators");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  if (op.status === "closed") return { error: "That operator has left." };
  if (op.isSample) return { error: "The sample operator has no connectors: its files are generated, not sent." };
  const kind = text(form, "kind");
  const name = text(form, "name");
  const note = text(form, "note");
  if (kind !== "drop" && kind !== "pull") return { error: "Choose how the files reach Londa." };
  if (name.length < 2 || name.length > 60) return { error: "Give the connector a short name the operator will know it by." };
  if (note.length < 10) return { error: "Say who asked for it and which system it is for. The operator reads this." };
  if (kind === "drop" && !(await filesBox())) return { error: NO_BOX };
  const now = getClock().now();
  const c = await createConnector({ orgId: op.id, kind, name, by: who.session.member.displayName, now });
  await logBoth(who.session, op.id, "connector.created", `${kind === "drop" ? "A drop folder on Londa's files box" : "Londa fetching from the operator's own server"}, named ${name}. ${note}`, { type: "connector", id: name }, { connector: c.id, kind });
  const out = kind === "drop" ? await giveKey(who.session, op.id, c.id, form) : {};
  revalidatePath(`/platform/operators/${op.id}`);
  if ("error" in out) return { error: `The connector was made, but its key was not set: ${out.error}` };
  return { ok: true, ...out };
}

async function giveKey(session: Parameters<typeof logBoth>[0], orgId: string, id: string, form: FormData): Promise<SetUpState> {
  const c = await getConnector(orgId, id);
  if (!c || c.kind !== "drop" || !c.dropAccount) return { error: "That connector has no drop folder." };
  const got = keyFrom(form, c.dropAccount);
  if (!got) return { done: "Made. It needs a key before the operator can use it." };
  if ("error" in got) return got;
  const box = await filesBox();
  if (!box) return { error: NO_BOX };
  try {
    await putAccount(box, c.dropAccount, got.key);
  } catch (error) {
    if (error instanceof ConnectError) return { error: error.message };
    throw error;
  }
  await setDropKey(orgId, c.id, got.key.line, getClock().now());
  await logBoth(session, orgId, "connector.key_changed", `The drop folder of ${c.name} now takes the key ${got.key.fingerprint}. ${got.privateKey ? "Londa made the pair and showed the private key once." : "The operator's public key was pasted."} Any earlier key stopped working.`, { type: "connector", id: c.name }, { connector: c.id, fingerprint: got.key.fingerprint, madeByLonda: Boolean(got.privateKey) });
  return { ok: true, done: got.privateKey ? "Done. The private key is below, this once. Pass it to the operator safely." : "Done. The operator's key works from now.", privateKey: got.privateKey };
}

/** Sets or replaces the key of an operator's drop folder. */
export async function setDropKeyAction(_: SetUpState, form: FormData): Promise<SetUpState> {
  const who = await platformOwner("platform.operators");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  if (text(form, "make") !== "on" && !text(form, "publicKey")) return { error: "Paste the operator's public key, or have Londa make a pair." };
  const out = await giveKey(who.session, op.id, text(form, "connector"), form);
  revalidatePath(`/platform/operators/${op.id}`);
  return out;
}

/** Removes a connector. A drop folder goes from the files box with whatever was still waiting in it. What it brought in stays. */
export async function removeConnectorAction(_: SetUpState, form: FormData): Promise<SetUpState> {
  const who = await platformOwner("platform.operators");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  const c = await getConnector(op.id, text(form, "connector"));
  if (!c) return { error: "That connector does not exist." };
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say why it is being removed. The operator reads this." };
  if (c.kind === "drop" && c.dropAccount && c.provisionedAt) {
    const box = boxOf(await getBoxRow());
    if (!box) return { error: "The files box is not set up, so the drop folder cannot be removed from it. Nothing was changed." };
    try {
      await removeAccount(box, c.dropAccount);
    } catch (error) {
      if (error instanceof ConnectError) return { error: `Nothing was changed. ${error.message}` };
      throw error;
    }
  }
  await markRemoved(op.id, c.id, who.session.member.displayName, getClock().now());
  await logBoth(who.session, op.id, "connector.removed", `Removed the connector ${c.name}. ${note}`, { type: "connector", id: c.name }, { connector: c.id, kind: c.kind });
  revalidatePath(`/platform/operators/${op.id}`);
  return { ok: true };
}

/** Runs the weekly rhythm's clockwork now, for every operator: the day's audit seal, the month's pack, Monday's email. */
export async function checkRhythmNowAction(): Promise<SetUpState> {
  const who = await platformOwner("platform.operators");
  if ("error" in who) return who;
  const done = await rhythmTick();
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  const words = `${n(done.anchors, "day's seal was", "days' seals were")} written down, ${n(done.packs, "pack was", "packs were")} generated, ${n(done.emails, "Monday email was", "Monday emails were")} written.`;
  await logAccess({ orgId: who.session.org.id, actor: who.session.member, action: "rhythm.checked_all", subject: { type: "rhythm", id: "every operator" }, reason: `Ran the weekly rhythm's check by hand: ${words}`, meta: { ...done } });
  revalidatePath("/platform/work");
  revalidatePath("/platform/overview");
  return { ok: true, done: words };
}

/** Runs the connectors' clockwork now, for every operator, without waiting for the minute. */
export async function checkConnectorsNowAction(): Promise<SetUpState> {
  const who = await platformOwner("platform.operators");
  if ("error" in who) return who;
  const ticked = await connectorsTick();
  await logAccess({ orgId: who.session.org.id, actor: who.session.member, action: "connector.checked_all", subject: { type: "connectors", id: "every operator" }, reason: `Ran the connectors' check by hand: ${ticked.looks} due a look, ${ticked.missing} with files newly missing.`, meta: { ...ticked } });
  revalidatePath("/platform/work");
  revalidatePath("/platform/overview");
  return { ok: true, done: `${ticked.looks === 1 ? "1 connector was" : `${ticked.looks} connectors were`} due a look. ${ticked.missing === 0 ? "No new due time has passed with files missing." : ticked.missing === 1 ? "1 connector has files missing that were due." : `${ticked.missing} connectors have files missing that were due.`}` };
}
