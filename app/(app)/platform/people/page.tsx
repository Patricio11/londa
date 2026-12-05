import type { Metadata } from "next";
import { LiftHoldButton, ResetPlatformSignInButton, SignOutEverywhereButton } from "@/components/admin/ConsoleControls";
import { Button } from "@/components/ui/Button";
import { SearchField } from "@/components/ui/SearchField";
import { LIMITS } from "@/lib/auth/hold";
import { getClock, systemClock } from "@/lib/clock";
import { formatCount, formatDateTime } from "@/lib/format";
import { isRole, ROLE_LABEL } from "@/lib/guard/roles";
import { listPeople } from "@/lib/platform/figures";
import { platformPage } from "@/lib/platform/page-guard";

export const metadata: Metadata = { title: "People" };

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const page = await platformPage("platform.operators", "People");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const q = ((await searchParams).q ?? "").slice(0, 100);
  // Sessions and holds run on real time, whatever a demo's pinned clock says.
  const people = await listPeople(process.env.LONDA_FIXED_NOW ? getClock().now() : systemClock.now(), q);
  const me = page.session.user?.id;
  const max = LIMITS.password.perEmail.max;
  return (
    <>
      <p className="max-w-[720px] text-ink-2">
        Everyone who signs in to Londa, at every operator and on Londa&apos;s own side. Staff, never players. For when someone
        cannot get in: lift a hold, sign them out of a lost computer, or reset a lost authenticator app.
      </p>
      <form action="/platform/people" role="search" className="flex min-w-0 items-center gap-2 rail:max-w-[420px]">
        <SearchField name="q" label="Search by name or email" placeholder="Name or email" defaultValue={q} className="flex-1" />
        <Button type="submit">Search</Button>
      </form>
      <p className="text-[13px] text-ink-2" data-testid="people-count">
        <span className="font-mono text-ink">{formatCount(people.length)}</span> {people.length === 1 ? "person" : "people"}
        {q ? ` matching "${q}"` : ""}.
      </p>
      <section className="overflow-hidden rounded-panel border border-rule bg-sheet" aria-label="People">
        {people.length === 0 ? (
          <p className="px-5 py-3.5 text-ink-2">{q ? "Nobody signs in with a name or an email like that." : "Nobody has a sign-in yet."}</p>
        ) : (
          <table className="ltable" data-testid="people-table">
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col">Staff at</th>
                <th scope="col">Authenticator app</th>
                <th scope="col">Signed in</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => {
                const held = p.wrongTries >= max;
                const platformOnly = p.at.some((a) => a.kind === "platform");
                return (
                  <tr key={p.userId} data-person={p.email}>
                    <td data-lead>
                      <span className="font-medium">{p.name}</span>
                      <span className="block text-[13px] text-ink-2">{p.email}</span>
                    </td>
                    <td data-label="Staff at">
                      {p.at.length === 0 ? (
                        <span className="text-ink-3">Nowhere now</span>
                      ) : (
                        p.at.map((a) => (
                          <span key={a.orgId} className="block">
                            {a.orgName}
                            <span className="ml-1.5 text-[13px] text-ink-2">{a.roles.filter(isRole).map((r) => ROLE_LABEL[r]).join(", ")}</span>
                          </span>
                        ))
                      )}
                    </td>
                    <td data-label="Authenticator app">{p.twoFactor ? "On" : <span className="text-ink-2">Not set up</span>}</td>
                    <td data-label="Signed in">
                      {p.sessions > 0 ? `${formatCount(p.sessions)} ${p.sessions === 1 ? "session" : "sessions"}` : <span className="text-ink-2">Not now</span>}
                      <span className="block font-mono text-[12px] text-ink-3">{p.lastSeen ? `Last seen ${formatDateTime(p.lastSeen)}` : ""}</span>
                      {held ? <span className="block font-medium" data-testid="held">Held: {p.wrongTries} wrong passwords</span> : null}
                    </td>
                    <td data-label="">
                      <span className="flex flex-wrap gap-2">
                        {held ? <LiftHoldButton userId={p.userId} name={p.name} /> : null}
                        {p.userId !== me && p.sessions > 0 ? <SignOutEverywhereButton userId={p.userId} name={p.name} /> : null}
                        {p.userId !== me && platformOnly && p.twoFactor ? <ResetPlatformSignInButton userId={p.userId} name={p.name} /> : null}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
