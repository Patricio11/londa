// Runs once when the server starts. Two things: the product must not be connected as a role that
// can step around Row-Level Security, and the worker that does the background work is started.

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { roleCheck } = await import("@/db/client");
  const role = await roleCheck();
  if (role.bypasses) {
    throw new Error(`Londa is connected as ${role.role}, which can bypass Row-Level Security. Connect as londa_app (DATABASE_APP_URL).`);
  }
  // LONDA_WORKER=off leaves the work to a separate worker process (npm run worker).
  if (process.env.LONDA_WORKER === "off") return;
  // The hosted demo has no process that stays up to take work (lib/jobs/request.ts runs it instead).
  const { isHostedDemo } = await import("@/lib/env");
  if (isHostedDemo()) return;
  const { startWorker } = await import("@/lib/jobs/worker");
  await startWorker();
}
