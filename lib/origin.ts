import { headers } from "next/headers";

/** Where links in an email should point: BETTER_AUTH_URL when set, otherwise the address this request came to. */
export async function siteOrigin(): Promise<string> {
  const set = process.env.BETTER_AUTH_URL?.replace(/\/+$/, "");
  if (set) return set;
  // A link in an email carries a token. In a real installation it never points wherever the request says it came to.
  if (process.env.NODE_ENV === "production") throw new Error("BETTER_AUTH_URL is not set, so Londa does not know its own address to put in an email.");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}
