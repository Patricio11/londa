// Londa's files box (infra/files): the machine where operators' systems drop their exports. It is
// set up on the Integrations page like the other services Londa calls: where it is, the key it
// must show, and Londa's own key pair, of which the private half is kept only encrypted.
//
// Londa signs in to it two ways with the one key. As an operator's own drop account it collects
// that operator's files, and sees no other folder. As root it may run exactly one command, the
// account keeper, and nothing else (the box enforces that, not this file).

import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { integrations } from "@/db/schema";
import { ConnectError, runCommand, type SftpTarget } from "@/lib/connectors/sftp";
import { openSecret } from "@/lib/secrets";

export const FILES_BOX = "files";
export type BoxRow = typeof integrations.$inferSelect;

export async function getBoxRow(): Promise<BoxRow | null> {
  const [row] = await db.select().from(integrations).where(eq(integrations.id, FILES_BOX)).limit(1);
  return row ?? null;
}

export interface Box {
  host: string;
  port: number;
  hostKey: string;
  privateKey: string;
}

/** The box as saved, whether or not it is switched on. Null until where it is and what key it shows are both saved. */
export function boxOf(row: BoxRow | null): Box | null {
  if (!row?.secretCipher || !row.settings.host || !row.settings.hostKey) return null;
  try {
    return { host: row.settings.host, port: Number(row.settings.port) || 2222, hostKey: row.settings.hostKey, privateKey: openSecret(row.secretCipher) };
  } catch {
    return null;
  }
}

/** The files box, when it is set up and switched on. Null: drop connectors wait. */
export async function filesBox(): Promise<Box | null> {
  const row = await getBoxRow();
  return row?.on ? boxOf(row) : null;
}

export const NO_BOX = "Londa's files box is not set up yet, so a drop folder cannot be made. The platform owner sets it up under Integrations.";

/** Londa collecting one operator's files: signed in as that operator's own drop account, which sees its folder and no other. */
export const readerOn = (box: Box, account: string): SftpTarget => ({ host: box.host, port: box.port, username: account, privateKey: box.privateKey, hostKey: box.hostKey });
const keeperOn = (box: Box): SftpTarget => ({ host: box.host, port: box.port, username: "root", privateKey: box.privateKey, hostKey: box.hostKey });

/** Where an account's files wait, as the account itself sees it. */
export const DROP_FOLDER = "/incoming";

async function keeper(box: Box, words: string): Promise<string> {
  const answer = await runCommand(keeperOn(box), words);
  if (answer.code !== 0 || !answer.out.startsWith("ok")) throw new ConnectError(`The files box did not do it: ${answer.out || "it gave no reason"}.`, "other");
  return answer.out;
}

/** That the box answers and takes Londa's key, in its own words. */
export const boxStatus = (box: Box): Promise<string> => keeper(box, "status");

/** Makes the account if it is new, and sets the one key it signs in with. */
export async function putAccount(box: Box, account: string, key: { type: string; body: string }): Promise<void> {
  if (!/^d-[a-z0-9]{6,24}$/.test(account)) throw new Error("Not a drop account name.");
  await keeper(box, `put ${account} ${key.type} ${key.body}`);
}

/** Removes the account, its key, and anything still waiting in its folder. */
export async function removeAccount(box: Box, account: string): Promise<void> {
  if (!/^d-[a-z0-9]{6,24}$/.test(account)) throw new Error("Not a drop account name.");
  await keeper(box, `remove ${account}`);
}
