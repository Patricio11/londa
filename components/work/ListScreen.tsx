import { LinkButton } from "@/components/ui/Button";
import { KeepResults } from "@/components/results/KeepResults";
import { ProtectResults } from "@/components/results/ProtectResults";
import { Pager } from "@/components/ui/Pager";
import { Segmented } from "@/components/ui/Segmented";
import { BlockedState, EmptyState } from "@/components/ui/State";
import { FilterBar, type FilterSpec } from "@/components/work/FilterBar";
import { JudgeFlags } from "@/components/work/JudgeFlags";
import { WorkRows } from "@/components/work/WorkRows";
import { getClock } from "@/lib/clock";
import { GROUP_LABEL, groupOf, PRODUCT_GROUPS, PRODUCT_LABEL, PRODUCTS } from "@/lib/engine/products";
import { SIGNAL_NAME } from "@/lib/engine/rules";
import type { SignalId } from "@/lib/engine/types";
import { formatCount, formatDayWithYear, weekLabel } from "@/lib/format";
import { can } from "@/lib/guard/roles";
import { newestRunnableWeek } from "@/lib/run/run";
import { frozenWords } from "@/lib/run/frozen";
import { getSession } from "@/lib/session";
import { KEEP_LEVEL_LABEL, PROTECT_LEVEL_LABEL, PROTECT_STATUS_LABEL, type WorkList } from "@/lib/work/kinds";
import { rowPowers } from "@/lib/work/powers";
import { buildWeek, type RowView } from "@/lib/work/view";
import { dayFromIso, resolveWeek } from "@/lib/week";
import { askForRole, signedInWords } from "@/lib/role-words";

const PAGE_SIZE = 50;
export type ListQuery = { week?: string; level?: string; group?: string; product?: string; reason?: string; owner?: string; contacted?: string; status?: string; page?: string; tab?: string; window?: string; only?: string };

const COPY = {
  keep: {
    title: "Keep",
    path: "/keep",
    intro: "Players whose usual pattern has broken. Locked players are not on this list, and neither is anyone who was locked or at Concern in the last 90 days.",
    none: "No players to keep",
  },
  protect: {
    title: "Protect",
    path: "/protect",
    intro: "Players showing risk markers, by level, then the ones nobody has acted on. Nothing here goes to marketing.",
    none: "No players to protect",
  },
} as const;

/** The full list for the selected week: Keep or Protect. The same screen, with each list's own filters. */
export async function ListScreen({ list, query }: { list: WorkList; query: ListQuery }) {
  const session = await getSession();
  if (!session) return null;
  const copy = COPY[list];
  const roles = session.member.roles;
  if (!can(roles, list === "keep" ? "keep.read" : "protect.read")) {
    return (
      <BlockedState title={`${copy.title} is not part of your role`} action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        {signedInWords(session)} in a role that does not read this list. {askForRole(session)}
      </BlockedState>
    );
  }

  const now = getClock().now();
  const onResults = query.tab === "results";
  // Judging the flags (Phase 13) is for those who may read a Protect reason. Recording a verdict needs the list's work as well.
  const onJudge = list === "protect" && query.tab === "judge" && can(roles, "protect.reasons");
  const weekPart = query.week ? `week=${query.week}` : "";
  const tabs = (
    <Segmented
      label={`${copy.title} views`}
      testId="list-tabs"
      segments={[
        { label: "The list", href: weekPart ? `${copy.path}?${weekPart}` : copy.path, current: !onResults && !onJudge },
        ...(list === "protect" && can(roles, "protect.reasons") ? [{ label: "Judge the flags", href: `${copy.path}?tab=judge${weekPart ? `&${weekPart}` : ""}`, current: onJudge }] : []),
        { label: "Results", href: `${copy.path}?tab=results`, current: onResults },
      ]}
    />
  );
  if (onResults) {
    return (
      <>
        <div>{tabs}</div>
        {list === "keep" ? <KeepResults orgId={session.org.id} now={now} windowAsked={query.window} /> : <ProtectResults orgId={session.org.id} now={now} />}
      </>
    );
  }
  const week = resolveWeek(query.week, now);
  const label = weekLabel(week);
  const [view, newestWeek] = await Promise.all([buildWeek(session.org.id, roles, week, now), newestRunnableWeek(session.org.id)]);
  if (!view.run) {
    return (
      <>
        <div>{tabs}</div>
      <section className="rounded-panel border border-rule bg-sheet px-5 py-4" data-testid="list-no-run">
        <EmptyState action={newestWeek && newestWeek.id !== week.id ? <LinkButton href={`${copy.path}?week=${newestWeek.id}`}>Go to Week {newestWeek.week}</LinkButton> : undefined}>
          There is no {copy.title} list for {label.week}, {label.range}. A week&apos;s lists are built from the data up to the Sunday before
          it, and no import reaches that far.
        </EmptyState>
      </section>
      </>
    );
  }

  if (onJudge) {
    const judgeHref = (o: { only?: string; page?: number }) => {
      const p = new URLSearchParams({ tab: "judge" });
      if (query.week) p.set("week", query.week);
      if (o.only) p.set("only", o.only);
      if (o.page && o.page > 1) p.set("page", String(o.page));
      return `${copy.path}?${p.toString()}`;
    };
    return (
      <>
        <div>{tabs}</div>
        <JudgeFlags
          orgId={session.org.id}
          weekId={week.id}
          weekWords={`${label.week}, ${label.range}`}
          rows={view.protect}
          mayJudge={can(roles, "protect.work")}
          openPlayers={can(roles, "player.open")}
          only={query.only}
          page={Math.max(1, Math.floor(Number(query.page)) || 1)}
          hrefFor={judgeHref}
        />
      </>
    );
  }

  const all: RowView[] = list === "keep" ? view.keep : view.protect;
  const showReasons = list === "keep" || can(roles, "protect.reasons");

  const rows = all.filter((r) => {
    if (query.level && r.level !== query.level) return false;
    if (query.group && !r.products.some((p) => groupOf(p) === query.group)) return false;
    if (query.product && !r.products.includes(query.product)) return false;
    if (query.reason && showReasons && !r.reasons.some((x) => x.signalId === query.reason)) return false;
    if (query.owner === "none" ? r.owner !== null : query.owner ? r.owner?.id !== query.owner : false) return false;
    if (list === "keep" && query.contacted === "yes" && !r.contacted) return false;
    if (list === "keep" && query.contacted === "no" && (r.contacted || r.noConsent || r.comparison || r.notPromoted)) return false;
    if (list === "protect" && query.status && r.status !== query.status) return false;
    return true;
  });

  const levels = list === "keep" ? KEEP_LEVEL_LABEL : PROTECT_LEVEL_LABEL;
  const reasonIds = [...new Set(all.flatMap((r) => r.reasons.map((x) => x.signalId)))].sort();
  const owners = [...new Map(all.filter((r) => r.owner).map((r) => [r.owner!.id, r.owner!.name])).entries()];
  const filters: FilterSpec[] = [
    { name: "level", label: "Level", options: [{ value: "all", label: "Every level" }, ...Object.entries(levels).map(([value, text]) => ({ value, label: text }))] },
  ];
  // Every game (Phase 10A): what the players on this list play, by group and by product.
  const played = new Set(all.flatMap((r) => r.products));
  filters.push({
    name: "group",
    label: "Plays",
    options: [{ value: "all", label: "Any kind of game" }, ...PRODUCT_GROUPS.filter((g) => [...played].some((p) => groupOf(p) === g)).map((g) => ({ value: g, label: GROUP_LABEL[g] }))],
  });
  filters.push({
    name: "product",
    label: "Product",
    options: [{ value: "all", label: "Every product" }, ...PRODUCTS.filter((p) => played.has(p)).map((p) => ({ value: p, label: PRODUCT_LABEL[p] }))],
  });
  if (showReasons) {
    filters.push({ name: "reason", label: "Reason", options: [{ value: "all", label: "Every reason" }, ...reasonIds.map((id) => ({ value: id, label: SIGNAL_NAME[id as SignalId] ?? id }))] });
  }
  filters.push({
    name: "owner",
    label: "Owner",
    options: [{ value: "all", label: "Any owner" }, { value: "none", label: "No owner yet" }, ...owners.map(([value, text]) => ({ value, label: text }))],
  });
  if (list === "keep") {
    filters.push({ name: "contacted", label: "Contacted", options: [{ value: "all", label: "Contacted or not" }, { value: "no", label: "Not contacted yet" }, { value: "yes", label: "Contacted" }] });
  } else {
    filters.push({ name: "status", label: "Status", options: [{ value: "all", label: "Every status" }, ...Object.entries(PROTECT_STATUS_LABEL).map(([value, text]) => ({ value, label: text }))] });
  }

  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const shown = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const weekQuery = query.week && week.id === query.week ? `?week=${query.week}` : "";
  const hrefFor = (n: number) => {
    const p = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) if (value && key !== "page") p.set(key, value);
    if (n > 1) p.set("page", String(n));
    const text = p.toString();
    return text ? `${copy.path}?${text}` : copy.path;
  };
  const filtered = rows.length !== all.length;
  const powers = rowPowers(session, newestWeek?.id === week.id);

  return (
    <>
      <div>{tabs}</div>
      <p className="max-w-[720px] text-ink-2">
        {copy.intro} Lists for {label.week}, built from the data up to {formatDayWithYear(dayFromIso(view.run.asOf))}.
        {powers.current ? "" : " This is an earlier week: it can be read, and work is recorded on the newest week."}
        {frozenWords(view.run, now)}
      </p>
      {list === "keep" && view.comparison > 0 ? (
        <p className="max-w-[720px] text-[13px] text-ink-2" data-testid="comparison-note">
          <span className="font-mono text-ink">{formatCount(view.comparison)}</span> of these {view.comparison === 1 ? "players is" : "players are"} in this
          week&apos;s comparison group. They are shown greyed and are not contacted through Londa this week, so that the results have
          something fair to compare against.
        </p>
      ) : null}

      {all.length === 0 ? (
        <section className="rounded-panel border border-rule bg-sheet px-5 py-4" data-testid="list-empty">
          <EmptyState>
            {copy.none} for {label.week}.
          </EmptyState>
        </section>
      ) : (
        <>
          <FilterBar filters={filters} />
          <p className="text-[13px] text-ink-2" data-testid="list-count">
            {filtered ? (
              <>
                <span className="font-mono">{formatCount(rows.length)}</span> of <span className="font-mono">{formatCount(all.length)}</span> players match.
              </>
            ) : (
              <>
                <span className="font-mono">{formatCount(all.length)}</span> {all.length === 1 ? "player" : "players"}.
              </>
            )}
          </p>
          {shown.length === 0 ? (
            <section className="rounded-panel border border-rule bg-sheet px-5 py-4">
              <EmptyState action={<LinkButton href={`${copy.path}${weekQuery}`}>Clear the filters</LinkButton>}>No player on this list matches every filter.</EmptyState>
            </section>
          ) : (
            <section
              className={`overflow-hidden rounded-panel border border-rule bg-sheet border-t-[3px] ${list === "keep" ? "border-t-ochre" : "border-t-clay"}`}
              aria-label={`${copy.title} list`}
              data-testid={`list-${list}`}
            >
              <WorkRows rows={shown} weekId={week.id} weekQuery={weekQuery} powers={powers} label={`${copy.title} for ${label.week}`} />
            </section>
          )}
          {rows.length > PAGE_SIZE ? <Pager page={page} pageSize={PAGE_SIZE} total={rows.length} noun="players" nounOne="player" hrefFor={hrefFor} /> : null}
        </>
      )}
    </>
  );
}
