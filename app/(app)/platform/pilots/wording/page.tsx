import type { Metadata } from "next";
import { WordingForm, type WordingField } from "@/components/admin/PilotControls";
import { PilotTabs } from "@/components/pilot/PilotTabs";
import { Segmented } from "@/components/ui/Segmented";
import { getClock } from "@/lib/clock";
import { SIGNAL_NAME } from "@/lib/engine/rules";
import { loadLanguages } from "@/lib/messages/store";
import { AWAITING_REVIEW, HELPLINE, tokensAllowed, WORDING_KEYS, wordingTroubles } from "@/lib/messages/templates";
import { platformPage } from "@/lib/platform/page-guard";
import { isoOfDay, localDayOf } from "@/lib/week";

export const metadata: Metadata = { title: "Message wording" };

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";

export default async function WordingPage({ searchParams }: { searchParams: Promise<{ language?: string }> }) {
  const page = await platformPage("platform.operators", "Message wording");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const languages = await loadLanguages();
  const english = languages.find((l) => l.id === "en")!;
  const others = languages.filter((l) => l.id !== "en");
  const asked = (await searchParams).language;
  const language = others.find((l) => l.id === asked) ?? others[0]!;
  const troubles = wordingTroubles(language.wording);
  const fields: WordingField[] = WORDING_KEYS.map((key) => ({
    key,
    label: key === "safer" ? "The safer-gambling message" : `${key} ${SIGNAL_NAME[key]}`,
    english: english.wording[key] ?? "",
    tokens: tokensAllowed(key).map((t) => `{${t}}`).join(", "),
    value: language.wording[key] ?? "",
    trouble: troubles[key] ?? null,
  }));
  const written = WORDING_KEYS.filter((k) => language.wording[k]).length;
  return (
    <>
      <div className="flex flex-col gap-4">
        <PilotTabs current="wording" />
        <p className="max-w-[720px] text-ink-2">
          The message drafts staff copy into their own sending tool, in languages other than English. Type in the wording a translator
          gives you, have a first-language speaker review it, and name them. Until a language has all eight texts and a named reviewer it
          cannot be used anywhere. English is shipped with Londa and is not changed here.
        </p>
      </div>
      <section className={PANEL} aria-label="Languages">
        <ul data-testid="wording-languages">
          {languages.map((l) => (
            <li key={l.id} data-language={l.id} data-usable={l.inUse ? "true" : "false"} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-rule px-5 py-3 last:border-b-0">
              <span className="font-medium">{l.label}</span>
              <span className={l.inUse ? "text-ink-2" : "font-medium"}>
                {l.id === "en"
                  ? "In use. Shipped with Londa."
                  : l.inUse
                    ? `In use. Reviewed by ${l.reviewer}${l.reviewedOn ? ` on ${l.reviewedOn}` : ""}.`
                    : `${AWAITING_REVIEW}. ${WORDING_KEYS.filter((k) => l.wording[k]).length} of ${WORDING_KEYS.length} texts written.`}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <div>
        <Segmented label="Language to write" testId="wording-language" segments={others.map((l) => ({ label: l.label, href: `/platform/pilots/wording?language=${l.id}`, current: l.id === language.id }))} />
      </div>
      <section className={`${PANEL} flex flex-col gap-4 px-5 py-4`} aria-label={`${language.label} wording`} data-testid="wording-panel" data-language={language.id}>
        <div>
          <h2 className="text-[15px] font-semibold">{language.label}</h2>
          <p className="max-w-[720px] text-[13px] text-ink-2">
            {written} of {WORDING_KEYS.length} texts written. Each must say who it is from, written as {"{operator}"}, and carry the helpline number,{" "}
            <span className="font-mono text-ink">{HELPLINE.number}</span>. A Keep draft must also carry 18+ and the word STOP. The parts in braces are
            filled from the player&apos;s own reason: keep them as they are, wherever they fall in the sentence.
          </p>
        </div>
        <WordingForm
          key={language.id}
          languageId={language.id}
          label={language.label}
          fields={fields}
          reviewer={language.reviewer ?? ""}
          reviewedOn={language.reviewedOn ?? ""}
          inUse={language.inUse}
          today={isoOfDay(localDayOf(getClock().now()))}
        />
      </section>
    </>
  );
}
