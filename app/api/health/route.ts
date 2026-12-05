import { roleCheck } from "@/db/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Asked by the deploy and by the box's own check: does the server answer, does the database, and
 * is the product connected as the role that cannot step around Row-Level Security. It says
 * nothing else, so it needs no sign-in.
 */
export async function GET(): Promise<Response> {
  try {
    const role = await roleCheck();
    if (role.bypasses) return Response.json({ ok: false }, { status: 503 });
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
