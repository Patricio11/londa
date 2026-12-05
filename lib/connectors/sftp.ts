// The one place Londa speaks SFTP. A connector reads a folder on another machine: Londa's own
// files box, or an operator's server. Every connection checks the server's key against the one
// recorded, so a machine standing in for the real one is given nothing and told nothing.

import { createHash } from "node:crypto";
import type { Readable } from "node:stream";
import { Client, type ConnectConfig, type SFTPWrapper } from "ssh2";

export interface SftpTarget {
  host: string;
  port: number;
  username: string;
  privateKey?: string;
  password?: string;
  /** The server's key as "SHA256:...". The connection is refused when the server shows another. */
  hostKey: string;
  /** The name people know the server by, when `host` is the address that name was turned into. */
  shownAs?: string;
}

export interface RemoteFile {
  name: string;
  size: number;
  modifiedAt: Date;
}

/** Why a server could not be read, in words for the screen. */
export class ConnectError extends Error {
  constructor(
    message: string,
    readonly kind: "unreachable" | "key_changed" | "sign_in" | "folder" | "other",
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 20_000;

/** A server's key the way OpenSSH writes it. */
export function fingerprintOf(key: Buffer): string {
  return `SHA256:${createHash("sha256").update(key).digest("base64").replace(/=+$/, "")}`;
}

function inWords(error: unknown, target: { host: string; port: number; shownAs?: string }, seen: string | null, expected: string | null): ConnectError {
  const e = error as { level?: string; code?: string; message?: string };
  const where = `${target.shownAs ?? target.host}, port ${target.port}`;
  if (expected && seen && seen !== expected) {
    return new ConnectError(`The server at ${where} showed a key that is not the one recorded (${seen}). Nothing was read. If the server was rebuilt, check its new fingerprint and record it.`, "key_changed");
  }
  if (e.level === "client-authentication") return new ConnectError(`The server at ${where} refused the sign-in. The user name, or the key or password, is not accepted there.`, "sign_in");
  if (e.code === "ENOTFOUND" || e.code === "EAI_AGAIN") return new ConnectError(`No server is known by the name ${target.shownAs ?? target.host}.`, "unreachable");
  // "Before handshake": something took the connection and dropped it without a word, as a forwarder does when the server behind it is down.
  if (e.code === "ECONNREFUSED" || e.code === "EHOSTUNREACH" || e.code === "ENETUNREACH" || e.code === "ETIMEDOUT" || e.code === "ECONNRESET" || e.level === "client-timeout" || e.level === "client-socket" || /before handshake/i.test(e.message ?? "")) {
    return new ConnectError(`The server at ${where} did not answer.`, "unreachable");
  }
  return new ConnectError(`The server at ${where} could not be read: ${e.message ?? "no reason given"}.`, "other");
}

function open(target: Omit<SftpTarget, "hostKey"> & { hostKey: string | null }, onKey?: (seen: string) => void): Promise<Client> {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    let seen: string | null = null;
    const config: ConnectConfig = {
      host: target.host,
      port: target.port,
      username: target.username,
      privateKey: target.privateKey,
      password: target.password,
      readyTimeout: TIMEOUT_MS,
      keepaliveInterval: 15_000,
      // Asked before anything is sent to the server: a server with the wrong key learns no user name, key or password.
      hostVerifier: (key: Buffer) => {
        seen = fingerprintOf(key);
        onKey?.(seen);
        return target.hostKey !== null && seen === target.hostKey;
      },
    };
    conn.once("ready", () => resolve(conn));
    conn.once("error", (error) => {
      conn.end();
      reject(inWords(error, target, seen, target.hostKey));
    });
    try {
      conn.connect(config);
    } catch (error) {
      // A private key that cannot be read is found here, before any connection.
      reject(new ConnectError(`The private key could not be read: ${(error as Error).message}.`, "sign_in"));
    }
  });
}

/** The key a server shows, without signing in. For a person to compare with what the server's keeper says it is. */
export async function probeHostKey(host: string, port: number, shownAs?: string): Promise<string> {
  let seen: string | null = null;
  try {
    const conn = await open({ host, port, username: "londa", hostKey: null, shownAs }, (k) => (seen = k));
    conn.end();
  } catch (error) {
    if (seen) return seen;
    throw error;
  }
  throw new ConnectError(`The server at ${shownAs ?? host}, port ${port} showed no key.`, "other");
}

export interface Sftp {
  /** The plain files in a folder. Folders inside it, links and anything else are left alone. */
  list(folder: string): Promise<RemoteFile[]>;
  size(path: string): Promise<number | null>;
  read(path: string): Readable;
  remove(path: string): Promise<void>;
}

function wrap(sftp: SFTPWrapper): Sftp {
  return {
    list: (folder) =>
      new Promise((resolve, reject) => {
        sftp.readdir(folder, (error, entries) => {
          if (error) return reject(new ConnectError(`The folder ${folder} could not be read on the server. It may not exist, or this account may not be let into it.`, "folder"));
          resolve(
            entries
              .filter((e) => e.attrs.isFile())
              .map((e) => ({ name: e.filename, size: e.attrs.size, modifiedAt: new Date(e.attrs.mtime * 1000) })),
          );
        });
      }),
    size: (path) => new Promise((resolve) => sftp.stat(path, (error, stats) => resolve(error ? null : stats.size))),
    read: (path) => sftp.createReadStream(path, { highWaterMark: 256 * 1024 }),
    remove: (path) => new Promise((resolve, reject) => sftp.unlink(path, (error) => (error ? reject(new ConnectError(`${path} could not be removed from the server after it was read.`, "other")) : resolve()))),
  };
}

/** Opens a connection, does the work, and closes it whatever happened. */
export async function withSftp<T>(target: SftpTarget, work: (sftp: Sftp) => Promise<T>): Promise<T> {
  const conn = await open(target);
  try {
    const sftp = await new Promise<SFTPWrapper>((resolve, reject) => conn.sftp((error, s) => (error ? reject(inWords(error, target, null, null)) : resolve(s))));
    return await work(wrap(sftp));
  } finally {
    conn.end();
  }
}

/** Runs one command on a server that lets this key run exactly one (the files box's account keeper). */
export async function runCommand(target: SftpTarget, command: string): Promise<{ code: number; out: string }> {
  const conn = await open(target);
  try {
    return await new Promise((resolve, reject) => {
      conn.exec(command, (error, stream) => {
        if (error) return reject(inWords(error, target, null, null));
        let out = "";
        stream.on("data", (chunk: Buffer) => (out += chunk.toString("utf8")));
        stream.stderr.on("data", (chunk: Buffer) => (out += chunk.toString("utf8")));
        stream.on("close", (code: number | null) => resolve({ code: code ?? 1, out: out.trim().slice(0, 2000) }));
      });
    });
  } finally {
    conn.end();
  }
}
