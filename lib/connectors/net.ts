// Where a pull connector may reach. An operator's admin types the server's name, and Londa then
// connects to it from its own machine. So the name must lead outside: never to Londa's own
// machine, its private network or its host's metadata service. The address is worked out once and
// the connection is made to that address, so the name cannot answer differently the second time.

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { ConnectError } from "@/lib/connectors/sftp";

function v4Private(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number) as [number, number];
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

/** True for an address that is this machine, a private network, link-local, or not a host at all. */
export function isPrivateAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return v4Private(ip);
  if (kind !== 6) return true;
  const lower = ip.toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
  if (mapped) return v4Private(mapped[1]!);
  return lower === "::" || lower === "::1" || /^f[cd]/.test(lower) || /^fe[89ab]/.test(lower) || /^ff/.test(lower) || lower.startsWith("64:ff9b:") || lower.startsWith("2001:db8:");
}

/** A server name as a person may type it: a host name or an address, nothing else. */
export function hostProblem(host: string): string | null {
  if (!host) return "Write the server's name or address.";
  if (host.length > 253 || !(isIP(host) || /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(host) || (privateAllowed() && /^[a-z0-9-]{1,63}$/i.test(host)))) {
    return "That is not a server name. Write it like sftp.example.co.za, with no sftp:// in front and no folder after it.";
  }
  return null;
}

/**
 * Only on a developer's machine and in the tests, where the server stood up to pull from is local.
 * The hosting files (infra/prod) never hand this to the product, so it cannot be set there by accident.
 */
function privateAllowed(): boolean {
  return process.env.LONDA_CONNECTOR_PRIVATE === "allow";
}

/** The one address to connect to for this name. Refused when any of its addresses is private. */
export async function addressFor(host: string): Promise<string> {
  let found: Array<{ address: string }>;
  try {
    found = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  } catch {
    throw new ConnectError(`No server is known by the name ${host}.`, "unreachable");
  }
  if (found.length === 0) throw new ConnectError(`No server is known by the name ${host}.`, "unreachable");
  if (!privateAllowed() && found.some((a) => isPrivateAddress(a.address))) {
    throw new ConnectError(`${host} is an address inside a private network. Londa only fetches from a server it can reach over the internet.`, "unreachable");
  }
  return found[0]!.address;
}
