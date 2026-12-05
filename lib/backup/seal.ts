// A backup never touches a disk unencrypted. The dump is sealed as it is written: AES-256-GCM, with
// a key held in the environment (LONDA_BACKUP_KEY, 32 bytes in base64) and nowhere else. A sealed
// file that was changed, cut short, or opened with the wrong key fails at the end of the stream,
// so a restore from it is refused and never half believed.
//
// The file: 8 bytes "LONDABK1", 12 bytes of nonce, the cipher text, 16 bytes of tag.

import { createCipheriv, createDecipheriv, randomBytes, type DecipherGCM } from "node:crypto";
import { Transform } from "node:stream";

const MAGIC = Buffer.from("LONDABK1");

export function backupKey(): Buffer {
  const raw = process.env.LONDA_BACKUP_KEY;
  if (!raw) throw new Error("LONDA_BACKUP_KEY is not set, so a backup cannot be sealed or opened.");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("LONDA_BACKUP_KEY must be 32 bytes, written in base64.");
  return key;
}

/** Plain bytes in, the sealed file out. */
export function seal(key: Buffer): Transform {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  let started = false;
  return new Transform({
    transform(chunk: Buffer, _enc, done) {
      if (!started) {
        started = true;
        this.push(MAGIC);
        this.push(iv);
      }
      done(null, cipher.update(chunk));
    },
    flush(done) {
      if (!started) {
        this.push(MAGIC);
        this.push(iv);
      }
      this.push(cipher.final());
      done(null, cipher.getAuthTag());
    },
  });
}

/** The sealed file in, plain bytes out. Fails at the end if the file is not exactly what was sealed. */
export function open(key: Buffer): Transform {
  let head = Buffer.alloc(0);
  let decipher: DecipherGCM | null = null;
  // The last 16 bytes are the tag, and which bytes are last is known only at the end.
  let held = Buffer.alloc(0);
  return new Transform({
    transform(chunk: Buffer, _enc, done) {
      let body = chunk;
      if (!decipher) {
        head = Buffer.concat([head, chunk]);
        if (head.length < 20) return done();
        if (!head.subarray(0, 8).equals(MAGIC)) return done(new Error("This is not a Londa backup."));
        decipher = createDecipheriv("aes-256-gcm", key, head.subarray(8, 20));
        body = head.subarray(20);
      }
      held = Buffer.concat([held, body]);
      if (held.length <= 16) return done();
      const out = decipher.update(held.subarray(0, held.length - 16));
      held = held.subarray(held.length - 16);
      done(null, out);
    },
    flush(done) {
      if (!decipher || held.length !== 16) return done(new Error("This backup is cut short."));
      try {
        decipher.setAuthTag(held);
        done(null, decipher.final());
      } catch {
        done(new Error("This backup was changed after it was made, or the key is not the one it was sealed with."));
      }
    },
  });
}
