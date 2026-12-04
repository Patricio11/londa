"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { previewRulesAction, saveRulesAction, type PreviewResult } from "@/app/(app)/rules/actions";
import { Button } from "@/components/ui/Button";
import { Stepper } from "@/components/ui/Stepper";
import { Switch } from "@/components/ui/Switch";
import { TextArea } from "@/components/ui/TextArea";
import { thresholdFor } from "@/lib/engine/reasons";
import { type RuleSet, SIGNAL_NAME } from "@/lib/engine/rules";
import { KEEP_SIGNALS, PROTECT_SIGNALS, type SignalId } from "@/lib/engine/types";
import { formatCount } from "@/lib/format";
import type { ListChange } from "@/lib/rules/preview";
import { applyChanges, changesBetween, differences, formatThreshold, isFixedOff, isProtectSignal, type RuleChanges, THRESHOLD, thresholdValue } from "@/lib/rules/spec";

const PANEL = "rounded-panel border border-rule bg-sheet";

type Ok = Extract<PreviewResult, { ok: true }>;

function ChangeLine({ label, change, testId }: { label: string; change: ListChange; testId: string }) {
  const same = change.joining === 0 && change.leaving === 0;
  return (
    <tr data-testid={testId}>
      <td data-lead className="font-medium">{label}</td>
      <td data-label="Now" className="num">{formatCount(change.before)}</td>
      <td data-label="With the change" className="num">{formatCount(change.after)}</td>
      <td data-label="Would join" className="num">{formatCount(change.joining)}</td>
      <td data-label="Would leave" className="num">{formatCount(change.leaving)}</td>
      <td data-label="In short" className="text-ink-2">{same ? "No change" : `${formatCount(change.joining)} in, ${formatCount(change.leaving)} out`}</td>
    </tr>
  );
}

export function RulesEditor({
  rules,
  counts,
  countsWeek,
  protectionOfficer,
}: {
  /** The rule set the next run will use. */
  rules: RuleSet;
  /** Players each signal flagged in the newest week. Null when no week has been scored. */
  counts: Partial<Record<SignalId, number>> | null;
  countsWeek: number | null;
  protectionOfficer: boolean;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<RuleChanges>({ on: {}, value: {} });
  const [shown, setShown] = useState<{ key: string; result: Ok } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState<number | null>(null);
  const [pending, start] = useTransition();

  // The draft rule set, made the same way the server makes it.
  const applied = useMemo(() => applyChanges(rules, draft, { protectionOfficer }), [rules, draft, protectionOfficer]);
  const next = applied.ok ? applied.rules : rules;
  const words = differences(rules, next);
  const changes = changesBetween(rules, next);
  const key = JSON.stringify(changes);
  const preview = shown && shown.key === key ? shown.result : null;

  const edit = (change: (d: Required<RuleChanges>) => void) => {
    const copy: Required<RuleChanges> = { on: { ...draft.on }, value: { ...draft.value } };
    change(copy);
    setDraft(copy);
    setError(null);
    setSaved(null);
  };
  const discard = () => {
    setDraft({ on: {}, value: {} });
    setShown(null);
    setError(null);
    setNote("");
  };

  const runPreview = () =>
    start(async () => {
      const result = await previewRulesAction(changes);
      if (result.ok) {
        setShown({ key, result });
        setError(null);
      } else setError(result.error);
    });
  const save = () =>
    start(async () => {
      const result = await saveRulesAction(changes, note, rules.version);
      if (result.ok) {
        setSaved(result.version);
        setDraft({ on: {}, value: {} });
        setShown(null);
        setNote("");
        setError(null);
        router.refresh();
      } else setError(result.error);
    });

  const row = (id: SignalId) => {
    const t = THRESHOLD[id];
    const rule = next[id];
    const fixedOff = isFixedOff(rules, id);
    const locked = isProtectSignal(id) && !protectionOfficer;
    const value = thresholdValue(next, id);
    const savedValue = thresholdValue(rules, id);
    const count = counts?.[id] ?? 0;
    return (
      <li key={id} data-testid={`signal-${id}`} data-on={rule.on ? "true" : "false"} className="grid gap-x-6 gap-y-3 border-t border-rule px-4 py-4 first:border-t-0 desk:grid-cols-[minmax(0,1fr)_250px_84px] desk:items-center desk:px-5">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className={rule.on ? "font-semibold" : "font-semibold text-ink-2"}>{SIGNAL_NAME[id]}</span>
            <span className="font-mono text-[12px] text-ink-3">{id}</span>
            {"serious" in rule && rule.serious ? <span className="rounded-tag border border-rule-strong px-1.5 text-[12px] font-medium text-ink-2">Serious: one alone means Concern</span> : null}
          </p>
          <p className="max-w-[640px] text-[13px] text-ink-2" data-testid={`definition-${id}`}>
            {fixedOff ? (rule as { offBecause: string }).offBecause : thresholdFor(id, next)}
          </p>
          <p className="text-[13px] text-ink-2" data-testid={`count-${id}`}>
            {fixedOff || counts === null ? null : rules[id].on ? (
              <>
                <span className="font-mono text-ink">{formatCount(count)}</span> {count === 1 ? "player" : "players"} flagged in Week {countsWeek}
              </>
            ) : (
              "Off when the newest week was scored"
            )}
          </p>
        </div>
        {t && value !== null ? (
          <div className="flex flex-col items-start gap-1.5">
            <span className="text-[12px] font-medium tracking-[0.04em] text-ink-3 uppercase">{t.label}</span>
            <Stepper
              label={`${SIGNAL_NAME[id]}: ${t.label.toLowerCase()}`}
              value={value}
              min={t.min}
              max={t.max}
              step={t.step}
              format={(v) => formatThreshold(t, v)}
              onChange={(v) => edit((d) => { d.value[id] = v; })}
              disabled={locked || !rule.on}
              changed={value !== savedValue}
              testId={`threshold-${id}`}
            />
            <span className="text-[12px] text-ink-3">
              {formatThreshold(t, t.min)} to {formatThreshold(t, t.max)}
            </span>
          </div>
        ) : null}
        <div className={fixedOff ? "desk:col-span-2 desk:justify-self-end" : "desk:justify-self-end"}>
          {fixedOff ? (
            <span className="text-[13px] font-medium text-ink-2">Off, and cannot be switched on</span>
          ) : (
            <Switch label={SIGNAL_NAME[id]} checked={rule.on} onChange={(on) => edit((d) => { d.on[id] = on; })} disabled={locked} testId={`switch-${id}`} />
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {saved !== null ? (
        <p role="status" data-testid="rules-saved" className="rounded-panel border border-rule-strong bg-sheet-2 px-4 py-3 font-medium">
          Version {saved} is saved. The next import scores the weeks with it. The lists on screen now were built before the change.
        </p>
      ) : null}

      <section className={PANEL} aria-labelledby="keep-signals">
        <header className="flex flex-col gap-1 px-4 py-3 desk:px-5">
          <h2 id="keep-signals" className="text-[15px] font-semibold">Keep signals</h2>
          <p className="text-[13px] text-ink-2">One signal puts a player on Keep at Likely, two or more at Very likely.</p>
        </header>
        <ul className="border-t border-rule">{KEEP_SIGNALS.map(row)}</ul>
      </section>

      <section className={PANEL} aria-labelledby="protect-signals">
        <header className="flex flex-col gap-1 px-4 py-3 desk:px-5">
          <h2 id="protect-signals" className="text-[15px] font-semibold">Protect signals</h2>
          <p className="text-[13px] text-ink-2">
            One signal is Watch. Two, or one marked serious, is Concern, and Concern locks the player out of every promotion.
            {protectionOfficer ? "" : " Only a protection officer changes a Protect signal."}
          </p>
        </header>
        <ul className="border-t border-rule">{PROTECT_SIGNALS.map(row)}</ul>
      </section>

      {words.length > 0 || error ? (
        <section className={`${PANEL} ${preview ? "" : "sticky bottom-[calc(var(--tabbar-h)+12px)] z-10 shadow-float"} flex flex-col gap-4 px-4 py-4 desk:px-5`} aria-label="Your changes" data-testid="rule-changes">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 className="text-[15px] font-semibold">
                {words.length === 1 ? "1 change" : `${words.length} changes`}, not saved
              </h2>
              <ul className="text-[13px] text-ink-2" data-testid="change-words">
                {words.map((w) => (
                  <li key={w.words}>{w.words}</li>
                ))}
              </ul>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="quiet" onClick={discard} disabled={pending} data-testid="discard-changes">
                Discard
              </Button>
              {preview ? null : (
                <Button variant="primary" onClick={runPreview} disabled={pending || words.length === 0} data-testid="preview-rules">
                  {pending ? "Working it out" : "Preview the change"}
                </Button>
              )}
            </div>
          </div>
          {error ? (
            <p role="alert" data-testid="rules-error" className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium">
              {error}
            </p>
          ) : null}

          {preview ? (
            <div className="flex flex-col gap-4" data-testid="rule-preview">
              {preview.preview === null ? (
                <p className="text-ink-2">No week has been scored yet, so there are no lists to compare with. The change can still be saved.</p>
              ) : (
                <>
                  <p className="text-[13px] text-ink-2">
                    Week {preview.preview.week} scored again with the change, beside the lists as they stand (built with version{" "}
                    {preview.preview.builtWithVersion}). Nothing has been written.
                  </p>
                  <div className="overflow-hidden rounded-panel border border-rule">
                    <table className="ltable">
                      <thead>
                        <tr>
                          <th scope="col">List</th>
                          <th scope="col" className="num">Now</th>
                          <th scope="col" className="num">With the change</th>
                          <th scope="col" className="num">Would join</th>
                          <th scope="col" className="num">Would leave</th>
                          <th scope="col">In short</th>
                        </tr>
                      </thead>
                      <tbody>
                        <ChangeLine label="Keep" change={preview.preview.keep} testId="preview-keep" />
                        <ChangeLine label="Protect" change={preview.preview.protect} testId="preview-protect" />
                        <ChangeLine label="Locked at Concern or Act now" change={preview.preview.locked} testId="preview-locked" />
                      </tbody>
                    </table>
                  </div>
                  <p className="text-[13px] text-ink-2" data-testid="preview-signals">
                    {preview.preview.signals.length === 0
                      ? "No signal's count would move."
                      : preview.preview.signals.map((s) => `${SIGNAL_NAME[s.signalId]}: ${formatCount(s.before)} to ${formatCount(s.after)} players.`).join(" ")}
                  </p>
                </>
              )}
              <div className="flex flex-col gap-3 rail:flex-row rail:items-end">
                <TextArea
                  label="Why the rules are changing"
                  hint="Kept with the version and written to the audit log."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={500}
                  rows={2}
                  className="flex-1"
                />
                <Button variant="primary" onClick={save} disabled={pending || note.trim().length < 10} data-testid="save-rules" className="rail:mb-[22px]">
                  {pending ? "Saving" : `Save as version ${rules.version + 1}`}
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
