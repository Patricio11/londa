import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth/server";

// Only the links Londa's emails carry come here: the reset link (Better Auth checks the token and
// sends the person on to /reset-password) and email verification. Everything else, signing in
// included, goes through Londa's own forms (app/(auth)/actions.ts), where the sign-in limits and the
// audit log are. Left open, this door would let someone guess passwords past both.
const OPEN: readonly RegExp[] = [/^\/api\/auth\/reset-password\/[^/]+$/, /^\/api\/auth\/verify-email$/];

const handler = toNextJsHandler(auth);
const closed = () => new Response("Not Found", { status: 404 });

export async function GET(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname;
  return OPEN.some((p) => p.test(path)) ? handler.GET(request) : closed();
}

export async function POST(): Promise<Response> {
  return closed();
}
