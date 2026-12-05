// SSH keys, as a connector needs them: reading a public key someone pasted, and making a pair.
// A private key Londa makes for an operator is shown once and never kept.

// The whole module, not a named part: ssh2 is CommonJS, and a script run outside the bundler finds only its default.
import ssh2 from "ssh2";
import { fingerprintOf } from "@/lib/connectors/sftp";

const { utils } = ssh2;

/** The kinds of key the files box takes (infra/files/londa-dropbox says the same). */
const TYPES = new Set(["ssh-ed25519", "ssh-rsa", "ecdsa-sha2-nistp256", "ecdsa-sha2-nistp384", "ecdsa-sha2-nistp521"]);

export interface PublicKey {
  type: string;
  /** The key itself, in base64, with no comment. */
  body: string;
  /** "ssh-ed25519 AAAA..." */
  line: string;
  fingerprint: string;
}

/** Reads a pasted public key. A private key, or anything else, is turned away in words. */
export function readPublicKey(text: string): PublicKey | { error: string } {
  const pasted = text.trim();
  if (!pasted) return { error: "Paste the public key." };
  if (/PRIVATE KEY/.test(pasted)) return { error: "That is a private key. Keep it where it is, and paste the public key that goes with it: one line starting ssh-ed25519 or ssh-rsa." };
  const [type, body] = pasted.split(/\s+/);
  if (!type || !body || !TYPES.has(type) || !/^[A-Za-z0-9+/]{40,2000}={0,2}$/.test(body)) {
    return { error: "That is not a public key. It is one line, starting ssh-ed25519, ssh-rsa or ecdsa-sha2." };
  }
  const parsed = utils.parseKey(`${type} ${body}`);
  if (parsed instanceof Error || Array.isArray(parsed) || parsed.type !== type) return { error: "That public key could not be read. Copy the whole line again." };
  return { type, body, line: `${type} ${body}`, fingerprint: fingerprintOf(parsed.getPublicSSH()) };
}

/** A new pair. The public half is one line; the private half is the text of a key file. */
export function makeKeyPair(comment: string): { publicKey: PublicKey; privateKey: string } {
  const pair = utils.generateKeyPairSync("ed25519", { comment: comment.replace(/[^\w.@-]+/g, "-").slice(0, 60) });
  const publicKey = readPublicKey(pair.public);
  if ("error" in publicKey) throw new Error("The new key could not be read back.");
  return { publicKey, privateKey: pair.private };
}

/** Whether a pasted private key is one Londa can sign in with. */
export function privateKeyProblem(text: string): string | null {
  const parsed = utils.parseKey(text.trim());
  if (parsed instanceof Error) return /encrypted|passphrase/i.test(parsed.message) ? "That private key is locked with a passphrase. Londa signs in with nobody there to type it, so use a key without one, made only for this." : "That is not a private key Londa can read. Paste the whole key file, from its BEGIN line to its END line.";
  const key = Array.isArray(parsed) ? parsed[0] : parsed;
  return key?.isPrivateKey() ? null : "That is a public key. Londa needs the private key to sign in to your server.";
}
