// Keys entered on the Integrations page are kept only encrypted: AES-256-GCM, with a key held in
// the environment (LONDA_SECRETS_KEY, 32 bytes in base64) and never in the database. A changed
// cipher text, or the wrong key, fails to open rather than giving back something wrong.

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = "v1";

function key(): Buffer {
  const raw = process.env.LONDA_SECRETS_KEY;
  if (!raw) throw new Error("LONDA_SECRETS_KEY is not set, so a key cannot be saved.");
  const k = Buffer.from(raw, "base64");
  if (k.length !== 32) throw new Error("LONDA_SECRETS_KEY must be 32 bytes, written in base64.");
  return k;
}

export function secretsKeySet(): boolean {
  try {
    key();
    return true;
  } catch {
    return false;
  }
}

/** "v1.<iv>.<tag>.<cipher text>", each part in base64url. */
export function sealSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function openSecret(sealed: string): string {
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== VERSION || !iv || !tag || body === undefined) throw new Error("This saved key is not in a form Londa can read.");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}

/** The last four characters, so the owner can tell which key is saved without seeing it. */
export function hintOf(secret: string): string {
  return secret.trim().slice(-4);
}
