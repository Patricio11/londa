import type { Metadata } from "next";
import { DetailHead, DetailRow } from "@/components/ui/DetailRow";
import { Stamp } from "@/components/ui/Dialog";
import { Facts, FactsNote } from "@/components/ui/Facts";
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
              <DetailHead />
            </tr>
          </thead>
          <tbody>
            {staff.map((m) => (
              <DetailRow
                key={m.id}
                data-member={m.displayName}
                kind="Platform owner"
                title={m.displayName}
                description={m.email ?? undefined}
                stamp={m.id === session.member.id ? <Stamp>You</Stamp> : undefined}
                opens={`Details of ${m.displayName}`}
                detail={
                  <>
                    <Facts
                      rows={[
                        ["Signs in as", m.email],
                        ["Authenticator app", m.twoFactor ? "On" : <span key="t" className="font-medium">Asked for at next sign-in</span>],
                        ["Platform owner since", <span key="s" className="font-mono text-[13px]">{formatDateTime(m.createdAt)}</span>],
                      ]}
                    />
                    <FactsNote>
                      A platform owner runs Londa itself: operators, pilots, billing and breaches. By role they read no operator&rsquo;s player records. Support
                      access is the only way in, and every visit is written to that operator&rsquo;s audit log.
                    </FactsNote>
                  </>
                }
              >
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
              </DetailRow>
            ))}
            {invites.map((i) => (
              <DetailRow
                key={i.id}
                data-invite={i.email}
                kind="Invitation"
                title={i.email}
                description="Invited to be a platform owner. Not joined yet."
                stamp={<Stamp>Waiting</Stamp>}
                opens={`Details of the invitation to ${i.email}`}
                detail={
                  <>
                    <Facts
                      rows={[
                        ["Sent to", i.email],
                        ["Works until", <span key="u" className="font-mono text-[13px]">{formatDateTime(i.expiresAt)}</span>],
                      ]}
                    />
                    <FactsNote>The link works once. Withdraw it from this row if it went to the wrong person.</FactsNote>
                  </>
                }
              >
                <td data-lead className="text-ink-2">Invited</td>
                <td data-label="Signs in as">{i.email}</td>
                <td data-label="Authenticator app" className="text-ink-3">Not joined yet</td>
                <td data-label="Since" className="text-[13px] text-ink-3">Works until {formatDateTime(i.expiresAt)}</td>
                <td data-label=""><WithdrawPlatformInviteButton id={i.id} email={i.email} /></td>
              </DetailRow>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
