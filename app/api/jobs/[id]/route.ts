import { getJob } from "@/lib/jobs/store";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";

/** How far a piece of background work has got. Asked by the progress line while the work runs. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const session = await getSession();
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const job = await getJob(session.org.id, (await params).id);
  if (!job) return Response.json({ error: "That work does not exist." }, { status: 404 });
  return Response.json(
    { status: job.status, step: job.step, done: job.done, total: job.total, error: job.error },
    { headers: { "cache-control": "no-store" } },
  );
}
