import type { Metadata } from "next";
import { InvitePlatformOwnerButton, RemovePlatformOwnerButton, ResetPlatformSignInButton, WithdrawPlatformInviteButton } from "@/components/admin/ConsoleControls";
import { formatDateTime } from "@/lib/format";
import { openInvitations, staffOf } from "@/lib/platform/operators";
import { platformPage } from "@/lib/platform/page-guard";

export const metadata: Metadata = { title: "Londa's team" };

export default async function PlatformTeamPage() {
  const page = await platformPage("platform.operators", "Londa's own team");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const { session } = page;
  const [staff, invites] = await Promise.all([staffOf(session.org.id), openInvitations(session.org.id)]);
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <p className="max-w-[720px] text-ink-2">
          The people who run Londa itself. Each platform owner can do everything on this side, so keep the list short. Nobody
          removes themself or resets their own sign-in: another platform owner does it. With only one of you, a lost phone and lost
          backup codes can only be put right at the database, so a second platform owner is worth having.
        </p>
        <InvitePlatformOwnerButton />
      </div>
      <section className="overflow-hidden rounded-panel border border-rule bg-sheet" aria-label="Platform owners">
        <table className="ltable" data-testid="platform-team">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Signs in as</th>
              <th scope="col">Authenticator app</th>
              <th scope="col">Since</th>
              <th scope="col"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {staff.map((m) => (
              <tr key={m.id} data-member={m.displayName}>
                <td data-lead className="font-medium">
                  {m.displayName}
                  {m.id === session.member.id ? <span className="ml-2 text-[12px] font-normal text-ink-3">You</span> : null}
                </td>
                <td data-label="Signs in as">{m.email}</td>
                <td data-label="Authenticator app">{m.twoFactor ? "On" : <span className="font-medium">Asked for at next sign-in</span>}</td>
                <td data-label="Since" className="font-mono text-[13px]">{formatDateTime(m.createdAt)}</td>
                <td data-label="">
                  {m.id === session.member.id || !m.userId ? null : (
                    <span className="flex flex-wrap gap-2">
                      {m.twoFactor ? <ResetPlatformSignInButton userId={m.userId} name={m.displayName} /> : null}
                      <RemovePlatformOwnerButton memberId={m.id} name={m.displayName} />
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {invites.map((i) => (
              <tr key={i.id} data-invite={i.email}>
                <td data-lead className="text-ink-2">Invited</td>
                <td data-label="Signs in as">{i.email}</td>
                <td data-label="Authenticator app" className="text-ink-3">Not joined yet</td>
                <td data-label="Since" className="text-[13px] text-ink-3">Works until {formatDateTime(i.expiresAt)}</td>
                <td data-label=""><WithdrawPlatformInviteButton id={i.id} email={i.email} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
