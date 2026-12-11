import type { Metadata } from "next";
import { ChangeRolesButton, InviteButton, RemoveButton, WithdrawInviteButton } from "@/components/admin/TeamControls";
import { LinkButton } from "@/components/ui/Button";
import { DetailHead, DetailRow } from "@/components/ui/DetailRow";
import { Stamp } from "@/components/ui/Dialog";
import { Facts, FactsNote } from "@/components/ui/Facts";
import { BlockedState } from "@/components/ui/State";
import { formatCount, formatDateTime } from "@/lib/format";
import { Hold } from "@/components/ui/Hold";
import { holds, needsTwoFactor, ROLE_HINT, ROLE_LABEL } from "@/lib/guard/roles";
import { openInvitations, staffOf } from "@/lib/platform/operators";
import { askForRole, signedInWords } from "@/lib/role-words";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Team" };

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";
const HEAD = "border-b border-rule px-5 pt-4 pb-3.5";

export default async function TeamPage() {
  const session = await getSession();
  if (!session) return null;
  if (!holds(session.member.roles, "team_and_settings.manage")) {
    return (
      <BlockedState title="Team is not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        {signedInWords(session)} in a role that does not manage the team. {askForRole(session)}
      </BlockedState>
    );
  }
  const [everyone, sent] = await Promise.all([staffOf(session.org.id), openInvitations(session.org.id)]);
  // The demo is open to anyone without signing in. It shows the sample staff, and never a real person's address.
  const staff = session.demo ? everyone.filter((m) => !m.userId) : everyone;
  const invites = session.demo ? [] : sent;
  // Who is on the team is the operator's own decision: Londa support reads this page and changes nothing on it.
  const manage = !session.demo && !session.support;

  return (
    <Hold on={Boolean(session.readOnly)}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <p className="max-w-[720px] text-ink-2">
          Who works at {session.org.name} in Londa, and in which roles. Someone joins only by invitation. A protection officer and an operator admin
          sign in with an authenticator app as well as a password. Every change here is written to the audit log.
        </p>
        {manage ? <InviteButton /> : null}
      </div>
      {session.support ? (
        <p className="max-w-[720px] text-[13px] text-ink-2" data-testid="team-support-note">
          You are here on support access. Who is on {session.org.name}&apos;s team is for its own admins to decide. To invite its first admin or reset
          a lost sign-in, use the operator&apos;s record on Londa&apos;s side.
        </p>
      ) : null}
      {session.demo ? (
        <p className="max-w-[720px] text-[13px] text-ink-2" data-testid="team-demo-note">
          This is the demo: the sample staff have no sign-in, and nobody can be invited from here. Sign in with an account to invite, change roles or
          remove someone.
        </p>
      ) : null}

      <section className={PANEL} aria-label="Staff">
        <div className={HEAD}>
          <h2 className="text-[15px] font-semibold">Staff</h2>
          <p className="text-[13px] text-ink-2">
            <span className="font-mono text-ink">{formatCount(staff.length)}</span> {staff.length === 1 ? "person" : "people"}.
          </p>
        </div>
        <table className="ltable" data-testid="staff-table">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Signs in as</th>
              <th scope="col">Roles</th>
              <th scope="col">Authenticator app</th>
              <th scope="col">Joined</th>
              {manage ? (
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              ) : null}
              <DetailHead />
            </tr>
          </thead>
          <tbody>
            {staff.map((m) => (
              <DetailRow
                key={m.id}
                data-member={m.displayName}
                kind="Team member"
                stamp={m.id === session.member.id ? <Stamp>You</Stamp> : undefined}
                title={m.displayName}
                description={m.id === session.member.id ? "This is you." : `On ${session.org.name}'s team.`}
                opens={`Details of ${m.displayName}`}
                detail={
                  <>
                    <Facts
                      rows={[
                        ["Signs in as", m.email ?? "No sign-in: a sample member"],
                        [
                          "Roles",
                          <ul key="r" className="flex flex-col gap-2">
                            {m.roles.map((r) => (
                              <li key={r}>
                                <span className="font-medium">{ROLE_LABEL[r]}</span>
                                {ROLE_HINT[r] ? <span className="block text-[13px] text-ink-2">{ROLE_HINT[r]}</span> : null}
                              </li>
                            ))}
                          </ul>,
                        ],
                        [
                          "Authenticator app",
                          !m.userId ? "Not applicable" : m.twoFactor ? "On" : needsTwoFactor(m.roles) ? "Asked for at next sign-in" : "Not set up",
                        ],
                        [
                          "Joined",
                          <span key="j" className="font-mono text-[13px]">
                            {formatDateTime(m.createdAt)}
                          </span>,
                        ],
                      ]}
                    />
                    <FactsNote>
                      {manage
                        ? "Change the roles or remove this person with the buttons on their row. Each is written to the audit log with your name."
                        : "An operator admin changes roles and removes people. Each change is written to the audit log."}
                    </FactsNote>
                  </>
                }
              >
                <td data-lead className="font-medium">
                  {m.displayName}
                  {m.id === session.member.id ? <span className="ml-2 text-[12px] font-normal text-ink-3">You</span> : null}
                </td>
                <td data-label="Signs in as">{m.email ?? <span className="text-ink-3">No sign-in: a sample member</span>}</td>
                <td data-label="Roles" data-testid="member-roles">
                  {m.roles.map((r) => ROLE_LABEL[r]).join(", ")}
                </td>
                <td data-label="Authenticator app">
                  {!m.userId ? (
                    <span className="text-ink-3">Not applicable</span>
                  ) : m.twoFactor ? (
                    "On"
                  ) : needsTwoFactor(m.roles) ? (
                    <span className="font-medium">Asked for at next sign-in</span>
                  ) : (
                    "Not set up"
                  )}
                </td>
                <td data-label="Joined" className="font-mono text-[13px]">
                  {formatDateTime(m.createdAt)}
                </td>
                {manage ? (
                  <td data-label="">
                    <div className="flex flex-wrap gap-2">
                      <ChangeRolesButton memberId={m.id} name={m.displayName} roles={m.roles} />
                      {m.id !== session.member.id ? <RemoveButton memberId={m.id} name={m.displayName} /> : null}
                    </div>
                  </td>
                ) : null}
              </DetailRow>
            ))}
          </tbody>
        </table>
      </section>

      <section className={PANEL} aria-label="Invitations">
        <div className={HEAD}>
          <h2 className="text-[15px] font-semibold">Invitations not yet accepted</h2>
          <p className="text-[13px] text-ink-2">Each works once, for seven days. A newer invitation to the same address replaces the older one.</p>
        </div>
        {invites.length === 0 ? (
          <p className="px-5 py-4 text-ink-2" data-testid="no-invites">
            No invitation is waiting.
          </p>
        ) : (
          <table className="ltable" data-testid="invites-table">
            <thead>
              <tr>
                <th scope="col">Email</th>
                <th scope="col">Roles</th>
                <th scope="col">Sent by</th>
                <th scope="col">Works until</th>
                {manage ? (
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {invites.map((i) => (
                <tr key={i.id} data-invite={i.email}>
                  <td data-lead>{i.email}</td>
                  <td data-label="Roles">{i.roles.map((r) => ROLE_LABEL[r]).join(", ")}</td>
                  <td data-label="Sent by">
                    {i.invitedBy}, <span className="font-mono text-[13px]">{formatDateTime(i.createdAt)}</span>
                  </td>
                  <td data-label="Works until" className="font-mono text-[13px]">
                    {formatDateTime(i.expiresAt)}
                  </td>
                  {manage ? (
                    <td data-label="">
                      <WithdrawInviteButton id={i.id} />
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </Hold>
  );
}
