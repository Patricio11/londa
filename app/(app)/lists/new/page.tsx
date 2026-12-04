import type { Metadata } from "next";
import { getRun } from "@/db/queries/work";
import { AskFilters } from "@/components/lists/AskFilters";
import { SaveForm } from "@/components/lists/SaveForm";
import { getAiFiltersOn } from "@/db/queries/orgs";
import { aiConfig } from "@/lib/integrations/store";
import { LinkButton } from "@/components/ui/Button";
import { Disclosure } from "@/components/ui/Disclosure";
import { BlockedState, EmptyState } from "@/components/ui/State";
import { FilterBar, type FilterSpec } from "@/components/work/FilterBar";
import { getClock } from "@/lib/clock";
import { formatCount, formatDayWithYear } from "@/lib/format";
import { LOCK_REASON_LABEL } from "@/lib/guard/promotable";
import { can } from "@/lib/guard/roles";
import { getPromo } from "@/lib/guard/promo-store";
import { buildList, heldLines, LEVEL_LABEL, LIST_LEVELS, listProductsFor, LIST_SOURCES, parseFilters, PRODUCT_LABEL, sentenceFor, SOURCE_LABEL } from "@/lib/lists/build";
import { newestRunnableWeek } from "@/lib/run/run";
import { getSession } from "@/lib/session";
import { dayFromIso } from "@/lib/week";
import { askForRole, signedInWords } from "@/lib/role-words";
import { logRefused } from "@/lib/audit/logAccess";

export const metadata: Metadata = { title: "New promo list" };

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";
const HEAD = "border-b border-rule px-5 pt-4 pb-3.5";
const SHOWN = 120;

export default async function NewListPage({ searchParams }: { searchParams: Promise<{ source?: string; product?: string; level?: string }> }) {
  const session = await getSession();
  if (!session) return null;
  if (!can(session.member.roles, "lists.build_and_export")) {
    return (
      <BlockedState title="Promo lists is not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        {signedInWords(session)} in a role that does not build promo lists. {askForRole(session)}
      </BlockedState>
    );
  }

  const now = getClock().now();
  const orgId = session.org.id;
  const week = await newestRunnableWeek(orgId);
  const run = week ? await getRun(orgId, week.id) : null;
  if (!week || !run) {
    return (
      <section className={`${PANEL} px-5 py-4`} data-testid="lists-no-run">
        <EmptyState>
          A promo list is built from a week&apos;s lists, and no week has been scored yet. Once this week&apos;s files are imported, the
          builder appears here.
        </EmptyState>
      </section>
    );
  }

  const promo = await getPromo(orgId);
  const filters = parseFilters(await searchParams, promo);
  // A promo list for a product this operator does not promote is refused and written to the audit log (Phase 10A.6).
  if (filters.refusedProduct) await logRefused(session, `A promo list for ${filters.refusedProduct.product} was refused. ${filters.refusedProduct.why}`, undefined, { refused: "promo_product", product: filters.refusedProduct.id });
  // Plain-language filters show only when a model is set up and an operator admin has switched them on.
  const ask = (await aiConfig()) !== null && (await getAiFiltersOn(orgId));
  const built = await buildList(orgId, filters, week, run, now);
  const lines = heldLines(built.heldCounts);

  const specs: FilterSpec[] = [
    { name: "source", label: "Who", options: LIST_SOURCES.map((s) => ({ value: s, label: SOURCE_LABEL[s] })) },
    { name: "product", label: "Product", options: listProductsFor(promo).map((p) => ({ value: p, label: PRODUCT_LABEL[p] })) },
  ];
  if (filters.source === "keep") specs.push({ name: "level", label: "Keep level", options: LIST_LEVELS.map((l) => ({ value: l, label: LEVEL_LABEL[l] })) });

  return (
    <>
      <p className="max-w-[720px] text-ink-2">
        Choose who the list is for. Londa then takes out everyone who may not be promoted to, and says who and why. Built on
        Week {week.week}, from the data up to {formatDayWithYear(dayFromIso(run.asOf))}.
      </p>

      {filters.refusedProduct ? (
        <p role="alert" className="max-w-[720px] rounded-panel border border-rule-strong border-l-[3px] border-l-lock bg-sheet px-4 py-3" data-testid="product-refused">
          <span className="font-semibold">No promo list for {filters.refusedProduct.product}.</span> {filters.refusedProduct.why} The list below is for
          any product this operator promotes, and leaves out every player who plays nothing promoted.
        </p>
      ) : null}

      {ask ? <AskFilters weekNumber={week.week} products={listProductsFor(promo)} /> : null}

      <div className="@container">
        <div className="grid grid-cols-1 items-start gap-6 @[980px]:grid-cols-[260px_300px_minmax(0,1fr)]">
          <section className={PANEL} aria-label="Filters">
            <div className={HEAD}>
              <h2 className="text-[15px] font-semibold">Filters</h2>
            </div>
            <div className="flex flex-col gap-4 px-5 py-4 [&>div]:!grid-cols-1">
              <FilterBar filters={specs} />
              <p className="text-[13px] text-ink-2" data-testid="list-sentence">{sentenceFor(filters, week.week)}</p>
            </div>
          </section>

          {/* The held-back panel. It is always here: there is no control that closes it. */}
          <section className={`${PANEL} border-t-[3px] border-t-lock`} aria-label="Held back" data-testid="held-back">
            <div className={HEAD}>
              <div className="flex items-baseline gap-2.5">
                <h2 className="text-[15px] font-semibold">Held back</h2>
                <span className="font-mono text-[13px] text-ink-2" data-testid="held-total">{formatCount(built.held.length)}</span>
              </div>
              <p className="text-[13px] text-ink-2">Players the filters matched who are not on the list, and why.</p>
            </div>
            {lines.length === 0 ? (
              <p className="px-5 py-4 text-ink-2">Nobody the filters matched is held back.</p>
            ) : (
              <>
                <ul className="flex flex-col">
                  {lines.map((l) => (
                    <li key={l.reason} className="flex items-baseline justify-between gap-4 border-b border-rule px-5 py-2.5" data-testid="held-line" data-reason={l.reason}>
                      <span>{LOCK_REASON_LABEL[l.reason]}</span>
                      <span className="font-mono font-medium">{formatCount(l.count)}</span>
                    </li>
                  ))}
                </ul>
                <div className="px-5 py-2">
                  <Disclosure summary="See who" testId="held-who">
                    <ul className="flex flex-col gap-1.5 pt-1">
                      {built.held.slice(0, SHOWN).map((h) => (
                        <li key={h.code} className="flex flex-wrap items-baseline gap-x-3" data-testid="held-player" data-code={h.code}>
                          <span className="font-mono font-medium text-ink">{h.code}</span>
                          <span>{h.reasons.map((r) => LOCK_REASON_LABEL[r]).join(". ")}</span>
                        </li>
                      ))}
                    </ul>
                    {built.held.length > SHOWN ? <p className="pt-2">And {formatCount(built.held.length - SHOWN)} more.</p> : null}
                  </Disclosure>
                </div>
                <p className="border-t border-rule px-5 py-2.5 text-[12px] text-ink-3">A player held back for two reasons is counted under both.</p>
              </>
            )}
          </section>

          <section className={PANEL} aria-label="On the list" data-testid="list-preview">
            <div className={HEAD}>
              <div className="flex items-baseline gap-2.5">
                <h2 className="text-[15px] font-semibold">On the list</h2>
                <span className="font-mono text-[13px] text-ink-2" data-testid="list-included">{formatCount(built.included.length)}</span>
              </div>
              <p className="text-[13px] text-ink-2">
                {formatCount(built.matched)} matched the filters. {formatCount(built.held.length)} held back.
              </p>
            </div>
            {built.included.length === 0 ? (
              <p className="px-5 py-4 text-ink-2">Nobody is left on this list. Change the filters to build one that can be saved.</p>
            ) : (
              <>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-x-4 gap-y-1.5 px-5 py-4 font-mono text-[13px]">
                  {built.included.slice(0, SHOWN).map((code) => (
                    <li key={code} data-testid="list-code">{code}</li>
                  ))}
                </ul>
                {built.included.length > SHOWN ? (
                  <p className="border-t border-rule px-5 py-2.5 text-[13px] text-ink-2">And {formatCount(built.included.length - SHOWN)} more. The saved list holds all of them.</p>
                ) : null}
                <div className="border-t border-rule px-5 py-4">
                  <SaveForm filters={filters} count={built.included.length} />
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
