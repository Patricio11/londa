import type { Metadata } from "next";
import { DetailHead, DetailRow } from "@/components/ui/DetailRow";
import { Stamp } from "@/components/ui/Dialog";
import { Facts, FactsNote } from "@/components/ui/Facts";
import { AssistantSwitch } from "@/components/rules/AssistantSwitch";
import { JudgedSignals } from "@/components/rules/JudgedSignals";
import { RulesEditor } from "@/components/rules/RulesEditor";
import { LinkButton } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { BlockedState } from "@/components/ui/State";
import { sql } from "@/db/client";
import { getAiFiltersOn } from "@/db/queries/orgs";
import { aiConfig } from "@/lib/integrations/store";
import { SIGNAL_NAME } from "@/lib/engine/rules";
import { KEEP_SIGNALS } from "@/lib/engine/types";
import { loadLanguages } from "@/lib/messages/store";
import { AWAITING_REVIEW, HELPLINE } from "@/lib/messages/templates";
import { formatDateTime } from "@/lib/format";
import { Hold } from "@/components/ui/Hold";
import { can, holds } from "@/lib/guard/roles";
import { getCurrentRules, listRuleSets } from "@/lib/rules/store";
import type { RunStats } from "@/lib/run/run";
import { parseWeekId } from "@/lib/week";
import { getSession } from "@/lib/session";
import { askForRole, signedInWords } from "@/lib/role-words";

export const metadata: Metadata = { title: "Rules" };

const TABS = [
  { id: "signals", label: "Signals", href: "/rules" },
  { id: "judged", label: "Flags judged", href: "/rules?tab=judged" },
  { id: "messages", label: "Message drafts", href: "/rules?tab=messages" },
  { id: "assistant", label: "Assistant", href: "/rules?tab=assistant" },
] as const;

const PANEL = "rounded-panel border border-rule bg-sheet";

export default async function RulesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const session = await getSession();
  if (!session) return null;
  const roles = session.member.roles;
  if (!holds(roles, "rules.change")) {
    return (
      <BlockedState title="Rules is not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        {signedInWords(session)} in a role that does not include Rules. {askForRole(session)}
      </BlockedState>
    );
  }
  const asked = (await searchParams).tab;
  const tab = TABS.find((t) => t.id === asked) ?? TABS[0];
  const orgId = session.org.id;
  const tabs = <Segmented label="Rules views" testId="rules-tabs" segments={TABS.map((t) => ({ label: t.label, href: t.href, current: t.id === tab.id }))} />;

  if (tab.id === "judged") {
    return (
      <>
        <div>{tabs}</div>
        <JudgedSignals orgId={orgId} version={(await getCurrentRules(orgId)).version} />
      </>
    );
  }

  if (tab.id === "messages") {
    const languages = await loadLanguages();
    const inUse = languages.filter((l) => l.inUse);
    return (
      <>
        <div className="flex flex-col gap-3">
          <div>{tabs}</div>
          <p className="max-w-[720px] text-ink-2">
            The wording staff can copy from a player&apos;s page into their own sending tool. Londa sends nothing. A draft is offered
            only for a player who may be contacted. The parts in braces are filled from the player&apos;s own reason.
          </p>
        </div>
        <section className={PANEL} aria-labelledby="languages">
          <h2 id="languages" className="px-4 py-3 text-[15px] font-semibold desk:px-5">Languages</h2>
          <ul className="border-t border-rule" data-testid="languages">
            {languages.map((l) => (
              <li key={l.id} data-language={l.id} data-usable={l.inUse ? "true" : "false"} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-t border-rule px-4 py-3 first:border-t-0 desk:px-5">
                <span className="font-medium">{l.label}</span>
                <span className={l.inUse ? "text-ink-2" : "font-medium"}>
                  {l.id === "en"
                    ? "In use. " + l.reviewer + "."
                    : l.inUse
                      ? `In use. Reviewed by ${l.reviewer}${l.reviewedOn ? ` on ${l.reviewedOn}` : ""}.`
                      : AWAITING_REVIEW + ". No wording, and it cannot be used."}
                </span>
              </li>
            ))}
          </ul>
        </section>
        {inUse.map((l) => (
          <section key={l.id} className={PANEL} aria-labelledby={`keep-drafts-${l.id}`}>
            <header className="flex flex-col gap-1 px-4 py-3 desk:px-5">
              <h2 id={`keep-drafts-${l.id}`} className="text-[15px] font-semibold">Keep drafts, {l.label}</h2>
              <p className="text-[13px] text-ink-2">One for each Keep reason. Each carries how to opt out, the age line and the helpline.</p>
            </header>
            <ul className="border-t border-rule" data-testid={l.id === "en" ? "keep-templates" : `keep-templates-${l.id}`} lang={l.id}>
              {KEEP_SIGNALS.map((id) => (
                <li key={id} data-signal={id} className="flex flex-col gap-1 border-t border-rule px-4 py-3 first:border-t-0 desk:px-5">
                  <p className="flex items-baseline gap-2" lang="en">
                    <span className="font-semibold">{SIGNAL_NAME[id]}</span>
                    <span className="font-mono text-[12px] text-ink-3">{id}</span>
                  </p>
                  <p className="max-w-[760px] text-ink-2">{l.wording[id]}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <section className={PANEL} aria-labelledby="safer-draft">
          <header className="flex flex-col gap-1 px-4 py-3 desk:px-5">
            <h2 id="safer-draft" className="text-[15px] font-semibold">Protect: the safer-gambling message</h2>
            <p className="text-[13px] text-ink-2">
              The only message for a player on Protect. The wording is fixed, carries no offer, and gives the {HELPLINE.name} helpline,{" "}
              <span className="font-mono text-ink">{HELPLINE.number}</span>. There is no draft for any Protect reason.
            </p>
          </header>
          {inUse.map((l) => (
            <div key={l.id} className="border-t border-rule px-4 py-3 desk:px-5">
              {inUse.length > 1 ? <p className="text-[13px] font-medium">{l.label}</p> : null}
              <p className="max-w-[760px]" data-testid={l.id === "en" ? "safer-template" : `safer-template-${l.id}`} lang={l.id}>{l.wording.safer}</p>
            </div>
          ))}
        </section>
      </>
    );
  }

  if (tab.id === "assistant") {
    const [on, configured] = [await getAiFiltersOn(orgId), (await aiConfig()) !== null];
    const admin = can(roles, "team_and_settings.manage");
    return (
      <>
        <div className="flex flex-col gap-3">
          <div>{tabs}</div>
          <p className="max-w-[720px] text-ink-2">
            Plain-language filters let someone building a promo list describe it in words. An assistant turns the words into the
            builder&apos;s own three filters, which are shown and can be changed before anything is built. Londa is whole without it.
          </p>
        </div>
        <section className={`${PANEL} flex flex-col gap-4 px-4 py-4 desk:px-5`} data-testid="assistant-panel" data-on={on && configured ? "true" : "false"}>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-[15px] font-semibold">Plain-language filters</h2>
              <p className="text-[13px] text-ink-2" data-testid="assistant-state">
                {!configured
                  ? "No model is set up for the assistant, so it is off and cannot be switched on. The platform owner sets one up on Integrations."
                  : on
                    ? "On. The promo list builder shows a box to describe the list."
                    : "Off. The promo list builder has its three filters and nothing else."}
              </p>
            </div>
            <AssistantSwitch on={on && configured} disabled={!admin || !configured} />
          </div>
          {admin ? null : <p className="text-[13px] font-medium">Only an operator admin switches this on or off.</p>}
          <ul className="flex max-w-[720px] list-disc flex-col gap-1 pl-5 text-[13px] text-ink-2">
            <li>What is sent: the words typed, and the names of the filter choices. Nothing else.</li>
            <li>What is never sent: a player, a player code, a count, or any row of any file.</li>
            <li>What comes back can only be one of the builder&apos;s fixed choices. Anything else is thrown away.</li>
            <li>The lock is asked afterwards, as for any list. The assistant cannot put a held-back player on a list.</li>
          </ul>
        </section>
      </>
    );
  }

  const [rules, versions, [run]] = await Promise.all([
    getCurrentRules(orgId),
    listRuleSets(orgId),
    sql<Array<{ week_id: string; rule_set_version: number; stats: RunStats }>>`
      select week_id, rule_set_version, stats from runs where org_id = ${orgId} order by as_of desc limit 1`,
  ]);
  const week = run ? parseWeekId(run.week_id) : null;

  return (
    <Hold on={Boolean(session.readOnly)}>
      <div className="flex flex-col gap-3">
        <div>{tabs}</div>
        <p className="max-w-[720px] text-ink-2">
          Every signal, what trips it, and how many players it flagged in the newest week. A signal can be switched off, and one
          threshold of each can be moved inside a fixed range. A change is previewed first, then saved as a new version. The next
          import scores with it. A week frozen before the change keeps the version it was built with.
        </p>
        <p className="text-[13px] text-ink-2" data-testid="rules-version">
          The rules are at <span className="font-medium text-ink">version {rules.version}</span>.
          {run && week ? ` Week ${week.week}, the newest, was built with version ${run.rule_set_version}.` : " No week has been scored yet."}
        </p>
      </div>

      <RulesEditor
        rules={rules}
        counts={run ? run.stats.flaggedBySignal : null}
        countsWeek={week?.week ?? null}
        protectionOfficer={roles.includes("protection_officer")}
      />

      <section className="overflow-hidden rounded-panel border border-rule bg-sheet" aria-labelledby="rule-versions">
        <h2 id="rule-versions" className="px-4 py-3 text-[15px] font-semibold desk:px-5">Versions</h2>
        {versions.length === 0 ? (
          <p className="border-t border-rule px-4 py-3 text-ink-2 desk:px-5">Version 1 is the defaults shipped with Londa. It is stored the first time a week is scored.</p>
        ) : (
          <table className="ltable" data-testid="rule-versions">
            <thead>
              <tr>
                <th scope="col">Version</th>
                <th scope="col">Made</th>
                <th scope="col">By</th>
                <th scope="col">Why</th>
                <DetailHead />
              </tr>
            </thead>
            <tbody>
              {versions.map((v) => (
                <DetailRow
                  key={v.version}
                  data-version={v.version}
                  kind="Version of the rules"
                  title={`Version ${v.version}`}
                  description={`Made by ${v.createdBy ?? "Londa"} on ${formatDateTime(v.createdAt)}.`}
                  stamp={v.version === versions[0]?.version ? <Stamp tone="lock">In use</Stamp> : <Stamp>Replaced</Stamp>}
                  opens={`Details of version ${v.version} of the rules`}
                  detail={
                    <>
                      <Facts
                        rows={[
                          ["Made", <span key="m" className="font-mono text-[13px]">{formatDateTime(v.createdAt)}</span>],
                          ["By", v.createdBy ?? "Londa"],
                          ["Why", v.note],
                        ]}
                      />
                      <FactsNote>
                        A version is never changed once made. Every flag keeps the number of the version that raised it, so a flag can always be held against
                        the rules as they stood that week.
                      </FactsNote>
                    </>
                  }
                >
                  <td data-lead className="font-medium">Version {v.version}</td>
                  <td data-label="Made" className="font-mono text-[13px] whitespace-nowrap">{formatDateTime(v.createdAt)}</td>
                  <td data-label="By">{v.createdBy ?? "Londa"}</td>
                  <td data-label="Why" className="max-w-[520px] text-ink-2">{v.note}</td>
                </DetailRow>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </Hold>
  );
}
