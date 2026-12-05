import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { getBalanceBefore, getDepositDays, getPastLocks, getPlayerHead, getPlayerLog, getPlayerScore, getTraceEvents, type PlayerScore } from "@/db/queries/player";
import { getRun } from "@/db/queries/work";
import { RhythmChart } from "@/components/players/RhythmChart";
import { Trace } from "@/components/players/Trace";
import { LinkButton } from "@/components/ui/Button";
import { Disclosure } from "@/components/ui/Disclosure";
import { LockTag } from "@/components/ui/LockTag";
import { Segmented } from "@/components/ui/Segmented";
import { BlockedState } from "@/components/ui/State";
import { LockMoment } from "@/components/work/LockMoment";
import { LockActButton, MarkContactedButton, RecordActionButton } from "@/components/work/RowActions";
import { logAccess } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { cx } from "@/lib/cx";
import { isSerious, reasonFor, thresholdFor } from "@/lib/engine/reasons";
import { SIGNAL_NAME } from "@/lib/engine/rules";
import type { SignalId, SignalResult } from "@/lib/engine/types";
import { formatDateTime, formatDay, formatDayShort, formatCount, formatDaysAgo, formatDayWithYear, formatRands, weekLabel } from "@/lib/format";
import { LOCK_REASON_LABEL, promotable, type LockReason } from "@/lib/guard/promotable";
import { LOCK_RELEASE_AFTER_DAYS, releasable } from "@/lib/guard/locks";
import { can } from "@/lib/guard/roles";
import { loadStandings, lockReasons, standingOf } from "@/lib/guard/standing";
import { CopyDraft } from "@/components/messages/CopyDraft";
import { keepDraftsFor } from "@/lib/messages/draft";
import { loadLanguages } from "@/lib/messages/store";
import { saferTexts } from "@/lib/messages/templates";
import { frozenWords } from "@/lib/run/frozen";
import { newestRunnableWeek } from "@/lib/run/run";
import { getSession } from "@/lib/session";
import { CONTACT_CHANNEL_LABEL, KEEP_LEVEL_LABEL, PROTECT_ACTION_LABEL, PROTECT_LEVEL_LABEL, type ContactChannel, type ProtectAction } from "@/lib/work/kinds";
import { playerTimeline, type TimelineKind } from "@/lib/work/timeline";
import { playerGames } from "@/lib/work/games";
import { GamesPanel } from "@/components/players/GamesPanel";
import { buildTrace, weeklyTotals } from "@/lib/work/trace";
import { playerPlay } from "@/lib/work/play";
import { PlayPanel } from "@/components/players/PlayPanel";
import { PRODUCT_LABEL, productOf } from "@/lib/engine/products";
import { dayFromIso, isoOfDay, localDayOf, parseWeekId, resolveWeek, startOfLocalDay, weekAt } from "@/lib/week";
import { signedInWords } from "@/lib/role-words";

const RANGES = [30, 90, 180] as const;
const TIMELINE_SHOWN = 80;
const TIMELINE_VIEWS: Array<{ id: "all" | TimelineKind; label: string }> = [
  { id: "all", label: "Everything" },
  { id: "lists", label: "Lists" },
  { id: "work", label: "Work" },
  { id: "play", label: "Play" },
  { id: "access", label: "Access" },
];
const CHART_WEEKS = 12;
const CHANNEL_LABEL: Record<string, string> = { sms: "SMS", whatsapp: "WhatsApp", email: "email", app: "the app" };
const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";
const PANEL_HEAD = "border-b border-rule px-5 pt-4 pb-3.5";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  return { title: decodeURIComponent((await params).code) };
}

const NO_SCORE: PlayerScore = { keepLevel: "none", protectLevel: "none", flags: [], rules: null };

export default async function PlayerPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ week?: string; range?: string; timeline?: string }>;
}) {
  const session = await getSession();
  if (!session) return null;
  const roles = session.member.roles;
  const code = decodeURIComponent((await params).code);

  // A viewer never opens a player record (Appendix F). The server refuses, whatever the address says.
  if (!can(roles, "player.open")) {
    return (
      <BlockedState title="Player records are not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        {signedInWords(session)} in a role that does not open player records. Nothing about this
        player was loaded, and nothing was written to the audit log.
      </BlockedState>
    );
  }

  const now = getClock().now();
  const orgId = session.org.id;
  const asked = await searchParams;
  const week = resolveWeek(asked.week, now);
  const range = RANGES.find((r) => String(r) === asked.range) ?? 30;

  const head = await getPlayerHead(orgId, code, now);
  if (!head) {
    return (
      <BlockedState title="No player has this code" action={<LinkButton href="/players">Go to Players</LinkButton>}>
        The players file holds no code <span className="font-mono font-medium text-ink">{code}</span>. Check the code, or search
        for part of it on the Players screen.
      </BlockedState>
    );
  }

  const [run, newestWeek] = await Promise.all([getRun(orgId, week.id), newestRunnableWeek(orgId)]);
  const score = run ? await getPlayerScore(orgId, run, code) : NO_SCORE;

  // The lock, by the same reasons every list goes by.
  const stands = standingOf(await loadStandings(orgId, { week, runId: run?.id ?? null, now, code }), code);
  const standing = promotable(stands);
  const locks = lockReasons(stands);
  const locked = locks.length > 0;
  const lockDetail = (reason: LockReason): string => {
    if ((reason === "protect_concern" || reason === "protect_act_now") && stands.lock) return `${LOCK_REASON_LABEL[reason]} since ${formatDayWithYear(dayFromIso(stands.lock.since))}`;
    if (reason === "under_review" && stands.review) return `${LOCK_REASON_LABEL[reason]} since ${formatDayWithYear(dayFromIso(stands.review.since))}`;
    if (reason === "self_excluded" && head.exclusionAppliedAt) return `${LOCK_REASON_LABEL[reason]} since ${formatDayWithYear(localDayOf(head.exclusionAppliedAt))}`;
    if (reason === "on_break" && head.breakUntil) return `${LOCK_REASON_LABEL[reason]} until ${formatDayWithYear(localDayOf(head.breakUntil))}`;
    return LOCK_REASON_LABEL[reason];
  };

  // A retention lead does not read a locked player's record: the head and the kind of lock, no more.
  const reduced = locked && !can(roles, "player.open_locked_in_full");
  const seeKeepReasons = can(roles, "keep.read");
  const seeProtectReasons = can(roles, "protect.reasons");

  // Rule 13: opening a player page is audited. The render that follows a saved action is the same visit, so it is not
  // written twice. A page the browser loads ahead of a click is not a visit at all: nobody has opened anything yet.
  const request = await headers();
  const ahead = request.has("next-router-prefetch") || request.has("next-router-segment-prefetch") || request.get("purpose") === "prefetch" || request.get("sec-purpose")?.includes("prefetch");
  if (!request.has("next-action") && !ahead) {
    await logAccess({ orgId, actor: session.member, action: "player.opened", subject: { type: "player", id: code }, meta: { weekId: week.id, reduced } });
  }

  const today = localDayOf(now);
  const label = weekLabel(week);
  const weekQuery = asked.week && parseWeekId(asked.week)?.id === week.id ? `week=${week.id}` : "";
  const seeAccess = can(roles, "evidence_and_audit.read");
  const timelineView = TIMELINE_VIEWS.find((v) => v.id === asked.timeline && (v.id !== "access" || seeAccess))?.id ?? "all";
  const hrefFor = (days: number, view: string = timelineView) => {
    const parts = [weekQuery, days === 30 ? "" : `range=${days}`, view === "all" ? "" : `timeline=${view}`].filter(Boolean).join("&");
    return `/players/${encodeURIComponent(code)}${parts ? `?${parts}` : ""}`;
  };
  const lastActive = head.lastActiveDay ? dayFromIso(head.lastActiveDay) : null;

  const headPanel = (
    <section className={cx(PANEL, "flex flex-col gap-3 px-5 py-4")} aria-label="Player" data-testid="player-head">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="font-mono text-[22px] leading-tight font-medium" data-testid="player-code">{head.playerCode}</h2>
        {locked ? <LockTag reason={locks.map(lockDetail).join(". ")} side="bottom" /> : null}
        {head.status !== "active" ? <span className="text-[13px] font-medium">Account {head.status}</span> : null}
      </div>
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-x-6 gap-y-3 text-[13px]">
        <div>
          <dt className="text-ink-3">Registered</dt>
          <dd className="font-mono">{formatDayWithYear(localDayOf(head.registeredAt))}</dd>
        </div>
        <div>
          <dt className="text-ink-3">Last active</dt>
          <dd>{lastActive === null ? "Nothing in the files" : `${formatDay(lastActive)}, ${formatDaysAgo(today - lastActive)}`}</dd>
        </div>
        <div>
          <dt className="text-ink-3">Products</dt>
          <dd>{head.products.length > 0 ? head.products.map((p) => PRODUCT_LABEL[productOf(p)]).join(", ") : "None in the files"}</dd>
        </div>
        <div>
          <dt className="text-ink-3">Marketing consent</dt>
          <dd data-testid="consent-state" className={head.marketingOptIn ? "" : "font-medium"}>
            {head.marketingOptIn
              ? `Opted in${CHANNEL_LABEL[head.optInChannel] ? ` by ${CHANNEL_LABEL[head.optInChannel]}` : ""}${head.optInAt ? `, ${formatDayWithYear(localDayOf(head.optInAt))}` : ""}`
              : "No marketing consent on record"}
          </dd>
        </div>
        <div>
          <dt className="text-ink-3">{label.week}</dt>
          <dd data-testid="player-levels">
            {score.protectLevel !== "none" ? `Protect: ${PROTECT_LEVEL_LABEL[score.protectLevel as keyof typeof PROTECT_LEVEL_LABEL]}` : null}
            {score.protectLevel !== "none" && score.keepLevel !== "none" && seeKeepReasons ? ". " : null}
            {score.keepLevel !== "none" && seeKeepReasons ? `Keep: ${KEEP_LEVEL_LABEL[score.keepLevel as keyof typeof KEEP_LEVEL_LABEL]}` : null}
            {score.protectLevel === "none" && (score.keepLevel === "none" || !seeKeepReasons) ? (run ? "On neither list" : "No lists for this week") : null}
          </dd>
        </div>
      </dl>
    </section>
  );

  const foot = (
    <p className="border-t border-rule pt-4 text-[13px] text-ink-3" data-testid="audit-foot">
      Opening this page was written to the audit log: {session.member.displayName}, {formatDateTime(now)}.
    </p>
  );

  if (reduced) {
    return (
      <>
        {headPanel}
        <section className={cx(PANEL, "flex flex-col gap-2 px-5 py-4")} data-testid="player-reduced">
          <h2 className="text-[15px] font-semibold">This player is locked</h2>
          <ul className="flex flex-col gap-1">
            {locks.map((r) => (
              <li key={r} className="font-medium">{LOCK_REASON_LABEL[r]}</li>
            ))}
          </ul>
          <p className="max-w-[640px] text-ink-2">
            The rest of this record is for the protection officer. A locked player is held back from every list and export, so
            there is nothing here for retention to act on. The activity, the reasons and the action log are not shown.
          </p>
        </section>
        {foot}
      </>
    );
  }

  // The trace ends where the week's knowledge ends: the Sunday before an earlier week, today for this one.
  const asOf = week.monday - 1;
  const toDay = week.id === weekAt(now).id ? today : asOf;
  const fromDay = toDay - range + 1;
  const chartFrom = asOf - CHART_WEEKS * 7 + 1;
  const [events, opening, deposits, log, pastLocks, timelineAll, games, play] = await Promise.all([
    getTraceEvents(orgId, code, startOfLocalDay(fromDay), startOfLocalDay(toDay + 1)),
    getBalanceBefore(orgId, code, isoOfDay(fromDay)),
    getDepositDays(orgId, code, isoOfDay(Math.min(chartFrom, asOf - 14 - 41)), isoOfDay(asOf), isoOfDay(asOf)),
    getPlayerLog(orgId, code, { actions: seeProtectReasons, contacts: seeKeepReasons }),
    can(roles, "player.open_locked_in_full") ? getPastLocks(orgId, code) : Promise.resolve([]),
    playerTimeline(orgId, code, { keep: seeKeepReasons, protect: seeProtectReasons, access: seeAccess }),
    playerGames(orgId, code, startOfLocalDay(fromDay), startOfLocalDay(toDay + 1)),
    playerPlay(orgId, code, startOfLocalDay(fromDay), startOfLocalDay(toDay + 1), startOfLocalDay(asOf + 1)),
  ]);
  const timeline = timelineView === "all" ? timelineAll : timelineAll.filter((e) => e.kind === timelineView);

  const shownFlags = score.flags.filter((f) => !f.silenced && (f.list === "keep" ? seeKeepReasons : seeProtectReasons));
  const silenced = seeProtectReasons ? score.flags.filter((f) => f.silenced) : [];
  const trace = buildTrace({ events, openingCents: opening, flags: shownFlags, rules: score.rules, asOf, fromDay, toDay });

  const depositDays = deposits.days.map((d) => ({ day: dayFromIso(d.day), cents: d.cents }));
  const weeks = weeklyTotals(depositDays, asOf, CHART_WEEKS);
  let band: { lowCents: number; highCents: number } | null = null;
  if (deposits.window) {
    const usual = weeklyTotals(depositDays, dayFromIso(deposits.window.to), 6).map((w) => w.cents);
    band = { lowCents: Math.min(...usual), highCents: Math.max(...usual) };
  }

  const current = newestWeek?.id === week.id;
  const contactedThisWeek = log.some((e) => e.kind === "contact" && e.weekId === week.id);
  const onKeep = score.keepLevel !== "none";
  const onProtect = score.protectLevel !== "none";
  const mayRecord = current && onProtect && can(roles, "protect.work");
  // The acts of the lock are for a protection officer, on the newest week.
  const mayReview = current && can(roles, "review.place_or_end");
  const mayRelease = current && can(roles, "lock.release");
  const release = stands.lock && newestWeek ? releasable({ lastHarmAsOf: dayFromIso(stands.lock.lastHarmAsOf), newestAsOf: newestWeek.monday - 1 }) : null;
  const showLockPanel = locked || mayReview || pastLocks.length > 0;
  const mayContact = current && onKeep && standing.ok && !contactedThisWeek && can(roles, "keep.work");
  // Drafts are for the newest week and for those who do the work. A Keep draft asks the lock rule itself:
  // a player who may not be contacted has none.
  const keepDrafts = current && onKeep && can(roles, "keep.work") ? await keepDraftsFor(orgId, week.id, code, session.org.name, now) : [];
  const languages = mayRecord || keepDrafts.length > 0 ? await loadLanguages() : [];
  const safer = mayRecord ? saferTexts(session.org.name, languages) : [];
  const languagesWaiting = languages.filter((l) => !l.inUse).map((l) => ({ id: l.id, label: l.label }));

  return (
    <>
      {headPanel}

      {!current && run ? (
        <p className="text-[13px] text-ink-3">
          This is the record as {label.week} saw it, from the data up to {formatDayWithYear(asOf)}. Work is recorded on the newest week.
          {frozenWords(run, now)}
        </p>
      ) : null}

      <div className="@container">
        <div className="grid grid-cols-1 items-start gap-6 @[900px]:grid-cols-[minmax(0,1fr)_340px] @[900px]:grid-rows-[auto_1fr]">
          <section className={cx(PANEL, "@[900px]:col-start-2")} aria-label="Reasons" data-testid="player-reasons">
            <div className={cx(PANEL_HEAD, "flex flex-wrap items-center justify-between gap-3")}>
              <div>
                <h2 className="text-[15px] font-semibold">Reasons for {label.week}</h2>
                <p className="text-[13px] text-ink-2">Why this player is on a list. Open one to see its rule.</p>
              </div>
              {mayRecord ? <RecordActionButton weekId={week.id} code={code} variant="primary" /> : null}
              {mayContact ? <MarkContactedButton weekId={week.id} code={code} /> : null}
            </div>
            {shownFlags.length === 0 ? (
              <p className="px-5 py-4 text-ink-2">
                {!run
                  ? `There are no lists for ${label.week}.`
                  : onProtect && !seeProtectReasons
                    ? "This player is on the Protect list. The reasons are for the protection officer."
                    : `No rule raised this player for ${label.week}.`}
              </p>
            ) : (
              <ul className="flex flex-col">
                {shownFlags.map((f) => (
                  <li key={f.signalId} className="flex gap-3 border-b border-rule px-5 pt-3 pb-1 last:border-b-0" data-testid="reason" data-signal={f.signalId}>
                    <span aria-hidden="true" className={cx("mt-1 h-3 w-[3px] shrink-0 rounded-full", f.list === "keep" ? "bg-ochre" : "bg-clay")} />
                    <div className="min-w-0 flex-1">
                      <p className="leading-[1.45]">{reasonFor({ signalId: f.signalId, values: f.values, observedOn: dayFromIso(f.observedOn) } as SignalResult)}</p>
                      <Disclosure summary={`Rule ${f.signalId}`} testId="reason-rule">
                        <dl className="flex flex-col gap-1.5">
                          <div>
                            <dt className="sr-only">Rule</dt>
                            <dd className="font-medium text-ink">
                              <span className="font-mono">{f.signalId}</span> {SIGNAL_NAME[f.signalId as SignalId] ?? ""}, rule set version{" "}
                              <span className="font-mono">{run?.ruleSetVersion}</span>
                              {score.rules && isSerious(f.signalId, score.rules) ? ". Marked serious: one alone means Concern." : "."}
                            </dd>
                          </div>
                          {score.rules ? (
                            <div>
                              <dt className="text-ink-3">Threshold</dt>
                              <dd>{thresholdFor(f.signalId, score.rules)}</dd>
                            </div>
                          ) : null}
                          <div>
                            <dt className="text-ink-3">Seen on</dt>
                            <dd>{formatDayWithYear(dayFromIso(f.observedOn))}</dd>
                          </div>
                        </dl>
                      </Disclosure>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {onProtect && !seeProtectReasons && shownFlags.length > 0 ? (
              <p className="border-t border-rule px-5 py-3 text-[13px] text-ink-2">
                This player is also on the Protect list. Those reasons are for the protection officer.
              </p>
            ) : null}
            {silenced.length > 0 ? (
              <p className="border-t border-rule px-5 py-3 text-[13px] text-ink-2" data-testid="silenced-note">
                {silenced.length === 1 ? "One Keep rule" : `${silenced.length} Keep rules`} also fired ({silenced.map((f) => SIGNAL_NAME[f.signalId as SignalId] ?? f.signalId).join(", ")})
                and {silenced.length === 1 ? "was" : "were"} held back: this player was locked or at Concern within the last {score.rules?.quietAfterHarmDays ?? 90} days.
              </p>
            ) : null}
            {onKeep && stands.inComparisonGroup ? (
              <p className="border-t border-rule px-5 py-3 text-[13px] font-medium" data-testid="comparison-player">
                In this week&apos;s comparison group, so no contact is recorded through Londa this week.
              </p>
            ) : null}
            {onKeep && seeKeepReasons && !head.marketingOptIn ? (
              <p className="border-t border-rule px-5 py-3 text-[13px] font-medium">No marketing consent on record, so no contact is recorded through Londa.</p>
            ) : null}
          </section>

          <section className={cx(PANEL, "@[900px]:col-start-1 @[900px]:row-span-2 @[900px]:row-start-1")} aria-label="Trace">
            <div className={cx(PANEL_HEAD, "flex flex-wrap items-center justify-between gap-3")}>
              <div>
                <h2 className="text-[15px] font-semibold">Trace</h2>
                <p className="text-[13px] text-ink-2">
                  Everything in the files from {formatDay(fromDay)} to {formatDayWithYear(toDay)}, newest first. The balance is an estimate.
                </p>
              </div>
              <Segmented label="Days shown" testId="trace-range" segments={RANGES.map((r) => ({ label: `${r} days`, href: hrefFor(r), current: r === range }))} />
            </div>
            {trace.unseen.length > 0 && trace.rows.length > 0 ? (
              <p className="border-b border-rule px-5 py-2.5 text-[13px] text-ink-2" data-testid="trace-unseen">
                {trace.unseen.map((m) => SIGNAL_NAME[m.signalId as SignalId] ?? m.signalId).join(", ")}: no row in these {range} days sits behind{" "}
                {trace.unseen.length === 1 ? "this flag" : "these flags"}.{range < 180 ? " A longer range may show it." : ""}
              </p>
            ) : null}
            {trace.rows.length === 0 ? (
              <p className="px-5 py-4 text-ink-2" data-testid="trace-empty">
                The files hold nothing for this player in these {range} days.{range < 180 ? " Try a longer range." : ""}
              </p>
            ) : (
              <Trace rows={trace.rows} />
            )}
          </section>

          <div className="flex flex-col gap-6 @[900px]:col-start-2">
            {showLockPanel ? (
              <section className={PANEL} aria-label="Lock" data-testid="lock-panel">
                <div className={PANEL_HEAD}>
                  <h2 className="text-[15px] font-semibold">Lock</h2>
                  <LockMoment locked={locked} reason={locked ? locks.map(lockDetail).join(". ") : null} open={stands.inComparisonGroup ? "Not locked. In this week's comparison group, so on no promo list this week." : head.marketingOptIn ? "Open to promotions." : "Not locked. No marketing opt-in, so not open to promotions."} />
                </div>
                {stands.lock ? (
                  <div className="flex flex-col items-start gap-2 border-b border-rule px-5 py-3 last:border-b-0" data-testid="protect-lock">
                    <p className="font-medium">{LOCK_REASON_LABEL[stands.lock.level === "act_now" ? "protect_act_now" : "protect_concern"]}</p>
                    <p className="text-[13px] text-ink-2">
                      Locked since the data to {formatDayWithYear(dayFromIso(stands.lock.since))}. Last at Concern or above in the data to{" "}
                      {formatDayWithYear(dayFromIso(stands.lock.lastHarmAsOf))}.
                    </p>
                    {release?.ok ? (
                      <p className="text-[13px] text-ink-2">
                        Clear of Concern for {release.clearDays} days of data. A protection officer can release this lock.
                      </p>
                    ) : release ? (
                      <p className="text-[13px] text-ink-2" data-testid="release-wait">
                        It can be released once the data reaches {formatDayWithYear(release.from)}: the player must be clear of Concern for{" "}
                        {LOCK_RELEASE_AFTER_DAYS} days, and the data shows {release.clearDays}.
                      </p>
                    ) : null}
                    {release?.ok && mayRelease ? <LockActButton act="release" code={code} /> : null}
                  </div>
                ) : null}
                {stands.review ? (
                  <div className="flex flex-col items-start gap-2 border-b border-rule px-5 py-3 last:border-b-0" data-testid="review-lock">
                    <p className="font-medium">Under review</p>
                    <p className="text-ink-2">{stands.review.note}</p>
                    <p className="text-[12px] text-ink-3">
                      Placed by {stands.review.by}, {formatDateTime(stands.review.at)}
                    </p>
                    {mayReview ? <LockActButton act="end" code={code} /> : null}
                  </div>
                ) : null}
                {stands.selfExcluded ? (
                  <div className="flex flex-col gap-1 border-b border-rule px-5 py-3 last:border-b-0">
                    <p className="font-medium">{lockDetail("self_excluded")}</p>
                    <p className="text-[13px] text-ink-2">
                      {stands.exclusionEndsAt ? `It ends on ${formatDayWithYear(localDayOf(stands.exclusionEndsAt))}, by the operator's record.` : "The operator's record gives no end date."}{" "}
                      It cannot be released here.
                    </p>
                  </div>
                ) : null}
                {stands.onBreak ? (
                  <div className="flex flex-col gap-1 border-b border-rule px-5 py-3 last:border-b-0">
                    <p className="font-medium">{lockDetail("on_break")}</p>
                    <p className="text-[13px] text-ink-2">It ends when the operator&apos;s record says so. It cannot be released here.</p>
                  </div>
                ) : null}
                {mayReview && !stands.review ? (
                  <div className="border-b border-rule px-5 py-3 last:border-b-0">
                    <LockActButton act="place" code={code} />
                  </div>
                ) : null}
                {pastLocks.length > 0 ? (
                  <ol className="flex flex-col" data-testid="past-locks">
                    {pastLocks.map((l, i) => (
                      <li key={`${l.endedAt.getTime()}-${i}`} className="flex flex-col gap-0.5 border-b border-rule px-5 py-3 last:border-b-0">
                        <p className="font-medium">{l.kind === "protect" ? "Protect lock released" : "Review ended"}</p>
                        <p className="text-ink-2">{l.endNote}</p>
                        <p className="text-[12px] text-ink-3">
                          {l.endedBy}, {formatDateTime(l.endedAt)}. {l.kind === "protect" ? "Locked" : `Placed by ${l.placedBy ?? "someone"}`} since{" "}
                          {formatDayWithYear(dayFromIso(l.since))}.
                        </p>
                      </li>
                    ))}
                  </ol>
                ) : null}
              </section>
            ) : null}
            {keepDrafts.length > 0 || safer.length > 0 ? (
              <section className={PANEL} aria-label="Message drafts" data-testid="message-drafts">
                <div className={PANEL_HEAD}>
                  <h2 className="text-[15px] font-semibold">Message drafts</h2>
                  <p className="text-[13px] text-ink-2">Copy the text into your own sending tool. Londa sends nothing.</p>
                </div>
                <div className="flex flex-col gap-5 px-5 py-4">
                  {safer.length > 0 ? <CopyDraft title="Safer-gambling message. The wording is fixed." texts={safer} waiting={languagesWaiting} testId="safer-draft" /> : null}
                  {keepDrafts.map((d) =>
                    d.text ? (
                      <CopyDraft key={d.signalId} title={`For the reason: ${d.reason}`} texts={d.texts} waiting={languagesWaiting} testId={`keep-draft-${d.signalId}`} />
                    ) : (
                      <p key={d.signalId} className="text-[13px] text-ink-2" data-testid={`keep-draft-${d.signalId}`}>
                        {d.reason}: {d.why}
                      </p>
                    ),
                  )}
                </div>
              </section>
            ) : null}
            <section className={PANEL} aria-label="Action log" data-testid="action-log">
              <div className={PANEL_HEAD}>
                <h2 className="text-[15px] font-semibold">Action log</h2>
                <p className="text-[13px] text-ink-2">What staff did, newest first. An entry is never edited, only followed by another.</p>
              </div>
              {log.length === 0 ? (
                <p className="px-5 py-4 text-ink-2">Nothing has been recorded about this player yet.</p>
              ) : (
                <ol className="flex flex-col">
                  {log.map((e, i) => (
                    <li key={`${e.at.getTime()}-${i}`} className="flex flex-col gap-0.5 border-b border-rule px-5 py-3 last:border-b-0" data-testid="log-entry">
                      <p className="font-medium">
                        {e.kind === "action"
                          ? (PROTECT_ACTION_LABEL[e.what as ProtectAction] ?? e.what)
                          : `Contacted by ${CONTACT_CHANNEL_LABEL[e.what as ContactChannel] ?? e.what}`}
                      </p>
                      {e.note ? <p className="text-ink-2">{e.kind === "contact" ? `Offer: ${e.note}` : e.note}</p> : null}
                      <p className="text-[12px] text-ink-3">
                        {e.by}, {formatDateTime(e.at)}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className={PANEL} aria-label="Deposits per week">
              <div className={PANEL_HEAD}>
                <h2 className="text-[15px] font-semibold">Deposits per week</h2>
                <p className="text-[13px] text-ink-2">
                  The {CHART_WEEKS} weeks to {formatDayWithYear(asOf)}.
                </p>
              </div>
              <div className="flex flex-col gap-3 px-5 py-4">
                <RhythmChart
                  weeks={weeks.map((w) => ({ label: formatDayShort(w.monday), amount: formatRands(w.cents), cents: w.cents }))}
                  band={band}
                />
                <p className="text-[13px] text-ink-2" data-testid="rhythm-usual">
                  {band && deposits.window
                    ? `The band is this player's own usual range: ${formatRands(band.lowCents)} to ${formatRands(band.highCents)} a week, over the six weeks to ${formatDay(dayFromIso(deposits.window.to))}.`
                    : "There is no usual range yet: the six weeks before hold nothing to measure."}
                </p>
              </div>
            </section>
          </div>
        </div>
      </div>

      <PlayPanel play={play} days={range} until={formatDayWithYear(toDay)} weekTo={formatDay(Math.min(asOf, toDay))} />

      <GamesPanel summary={games} days={range} until={formatDayWithYear(toDay)} />

      <section className={PANEL} aria-labelledby="timeline-title" data-testid="timeline">
        <div className={cx(PANEL_HEAD, "flex flex-wrap items-center justify-between gap-3")}>
          <div>
            <h2 id="timeline-title" className="text-[15px] font-semibold">Timeline</h2>
            <p className="max-w-[640px] text-[13px] text-ink-2">
              Everything Londa holds about this player in one line of time, newest first: each change of place on a list, each lock
              and release, the work recorded, the first time they played each product and the weeks their stake moved to another kind of
              game{seeAccess ? ", and who opened this page" : ""}. It is read from the weekly lists, the player model and the audit log,
              in every week, whichever week is shown above.
            </p>
          </div>
          <Segmented
            label="Timeline shows"
            testId="timeline-view"
            segments={TIMELINE_VIEWS.filter((v) => v.id !== "access" || seeAccess).map((v) => ({ label: v.label, href: `${hrefFor(range, v.id)}#timeline-title`, current: v.id === timelineView }))}
          />
        </div>
        {timeline.length === 0 ? (
          <p className="px-5 py-4 text-ink-2" data-testid="timeline-empty">
            {timelineAll.length === 0 ? "Nothing has happened to this player in Londa yet." : "Nothing of this kind is on the timeline."}
          </p>
        ) : (
          <ol className="flex flex-col">
            {timeline.slice(0, TIMELINE_SHOWN).map((e, i) => (
              <li
                key={`${e.at.getTime()}-${i}`}
                data-testid="timeline-entry"
                data-kind={e.kind}
                className="grid gap-x-5 gap-y-0.5 border-b border-rule px-5 py-3 last:border-b-0 rail:grid-cols-[168px_minmax(0,1fr)_140px]"
              >
                <p className="font-mono text-[13px] text-ink-2">{e.week !== null ? `Lists for Week ${e.week}` : e.kind === "play" ? formatDayWithYear(localDayOf(e.at)) : formatDateTime(e.at)}</p>
                <div className="min-w-0">
                  <p className="font-medium">{e.what}</p>
                  {e.note ? <p className="text-[13px] text-ink-2">{e.note}</p> : null}
                </div>
                <p className="text-[13px] text-ink-2 rail:text-right">{e.who}</p>
              </li>
            ))}
          </ol>
        )}
        {timeline.length > TIMELINE_SHOWN ? (
          <p className="border-t border-rule px-5 py-3 text-[13px] text-ink-2" data-testid="timeline-more">
            The newest {TIMELINE_SHOWN} of {formatCount(timeline.length)} entries are shown.{seeAccess ? " The audit log, searched by this player's code, holds every one." : ""}
          </p>
        ) : null}
      </section>

      <p className="text-[13px] text-ink-3">
        <Link href="/players" className="font-medium text-blue hover:text-blue-press">
          Every player
        </Link>
      </p>
      {foot}
    </>
  );
}
