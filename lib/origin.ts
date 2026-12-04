import { headers } from "next/headers";

/** Where links in an email should point: BETTER_AUTH_URL when set, otherwise the address this request came to. */
export async function siteOrigin(): Promise<string> {
  const set = process.env.BETTER_AUTH_URL?.replace(/\/+$/, "");
  if (set) return set;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}
