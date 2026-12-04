// Whose work a query is. The database keeps one operator's rows from another (Row-Level Security,
// migration 0015), and it does so by what is set here, for one transaction at a time.
//
// Two places hold a context:
//   - a scope opened on purpose (inOrg, atGate, asPlatform): scripts, background jobs, and the few
//     steps before anyone is known to be signed in;
//   - the request: lib/session.ts sets it once it has worked out who is asking, and every query the
//     request makes afterwards carries it. A screen cannot forget to.
//
// With neither, a query runs with nothing set, and the database gives it no operator's rows at all.

import { AsyncLocalStorage } from "node:async_hooks";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external.js";

export interface DbContext {
  /** The operator whose rows may be read and written. */
  orgId?: string;
  /** The platform owner's membership id. The database checks it is one before it counts. */
  platform?: string;
  /** Working out who is asking: the registry of operators, staff and invitations may be read, nothing written. */
  gate?: boolean;
}

// A query is only sent when it is awaited. Each scope awaits inside itself, so a query handed back
// without an await is still sent with the scope's context.
const scopes = new AsyncLocalStorage<DbContext>();
const requests = new WeakMap<object, DbContext>();
let wholeProcess: DbContext | undefined;

/** Run `fn` as work for one operator. */
export function inOrg<T>(orgId: string, fn: () => PromiseLike<T>): Promise<T> {
  return scopes.run({ orgId }, async () => await fn());
}

/** Run `fn` while working out who is asking. Read only, and only the registry. */
export function atGate<T>(fn: () => PromiseLike<T>): Promise<T> {
  return scopes.run({ gate: true }, async () => await fn());
}

/** Run `fn` as the platform owner. `memberId` is their membership on Londa's own side: the database checks it. */
export function asPlatform<T>(memberId: string, orgId: string | undefined, fn: () => PromiseLike<T>): Promise<T> {
  return scopes.run({ platform: memberId, orgId }, async () => await fn());
}

/** Set by lib/session.ts once the request's operator is known. Outside a request it does nothing. */
export function setRequestContext(ctx: DbContext): void {
  const request = workAsyncStorage.getStore();
  if (request) requests.set(request, ctx);
}

/** The context a query made now would carry. A scope opened on purpose wins over the request's. */
export function currentContext(): DbContext | undefined {
  const scope = scopes.getStore();
  if (scope) return scope;
  const request = workAsyncStorage.getStore();
  return request ? requests.get(request) : wholeProcess;
}

/**
 * For a script or a test that does one operator's work from top to bottom: every query the process
 * makes from here on is that operator's, unless a scope says otherwise. Never used in the product,
 * where many operators share a process: it refuses to run inside the server.
 */
export function workAs(orgId: string): void {
  if (process.env.NEXT_RUNTIME) throw new Error("workAs is for scripts and tests. In the product, the request carries its operator.");
  wholeProcess = { orgId };
}
