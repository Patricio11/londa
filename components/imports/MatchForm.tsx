"use client";

import { usePathname, useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { checkAction, discardAction, type StepState } from "@/app/(app)/imports/actions";
import { Button } from "@/components/ui/Button";
import { HiddenField } from "@/components/ui/HiddenField";
import { Select } from "@/components/ui/Select";
import { formatDateTime, formatRands } from "@/lib/format";
import { FILE_KINDS, KIND_LABEL, NO_COLUMN, type FieldSpec, type FileKind, type Mapping } from "@/lib/import/kinds";
import type { FileProfile } from "@/lib/import/profile";
import {
  matchWord, MONEY_UNIT_LABEL, type MoneyUnit, readBool, readMoney, type Reading, readTime, SET_ASIDE, TIME_LAYOUT_LABEL,
  type TimeLayout, valueLabel, wordKey, wordListFor,
} from "@/lib/import/read";

function CheckButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={disabled || pending}>
      {pending ? "Checking the file" : "Check the file"}
    </Button>
  );
}

const LAYOUT_OPTIONS = (Object.keys(TIME_LAYOUT_LABEL) as TimeLayout[]).map((l) => ({ value: l, label: TIME_LAYOUT_LABEL[l] }));
const UNIT_OPTIONS = (["rands", "cents"] as MoneyUnit[]).map((u) => ({ value: u, label: MONEY_UNIT_LABEL[u] }));

/** Step 2. Each Londa field is matched to one of the file's own columns, and each column is read in its own shape. */
export function MatchForm({
  id,
  kind,
  fields,
  headers,
  mapping,
  reading,
  profile,
  zone,
}: {
  id: string;
  kind: FileKind | null;
  fields: readonly FieldSpec[];
  headers: readonly string[];
  mapping: Mapping;
  reading: Reading;
  profile: FileProfile | null;
  zone: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, action] = useActionState<StepState, FormData>(checkAction, { error: null });
  const columnOptions = [{ value: NO_COLUMN, label: "Not in this file" }, ...headers.map((h) => ({ value: h, label: h }))];

  const [columns, setColumns] = useState<Mapping>(mapping);
  // A field's layout and unit follow its column: a newly chosen column starts from what its own values look like.
  const [layouts, setLayouts] = useState<Record<string, string>>({ ...reading.time, ...reading.money });
  const opened = reading.values ?? {};
  const [words, setWords] = useState<Record<string, Record<string, string>>>(opened);

  const choose = (field: FieldSpec, column: string) => {
    const col = column === NO_COLUMN ? null : column;
    setColumns((c) => ({ ...c, [field.name]: col }));
    const seen = col ? profile?.columns[col] : undefined;
    if (field.type === "time") setLayouts((l) => ({ ...l, [field.name]: seen?.time?.layout ?? "iso" }));
    if (field.type === "cents") setLayouts((l) => ({ ...l, [field.name]: seen?.money?.unit ?? "cents" }));
  };

  const readAs = kind ? fields.filter((f) => (f.type === "time" || f.type === "cents") && columns[f.name]) : [];
  const wordFields = kind
    ? fields
        .filter((f) => (f.type === "enum" || f.type === "bool") && columns[f.name])
        .map((field) => ({ field, list: wordsOf(field, columns[field.name]!, profile, reading) }))
        // Words unanswered when the page opened come first, and stay put once answered.
        .map(({ field, list }) => ({ field, list: [...list].sort((a, b) => Number(!!choiceFor(kind, field, a, opened).value) - Number(!!choiceFor(kind, field, b, opened).value)) }))
        .filter((w) => w.list.length > 0)
    : [];
  const unanswered = kind
    ? wordFields.reduce((n, { field, list }) => n + list.filter((raw) => !choiceFor(kind, field, raw, words).value).length, 0)
    : 0;

  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-5 rounded-panel border border-rule bg-sheet p-5">
        <HiddenField name="id" value={id} />
        <Select
          label="What this file holds"
          name="kind"
          testId="kind-select"
          className="max-w-[320px]"
          options={FILE_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
          value={kind ?? undefined}
          placeholder="Choose the kind of file"
          // Changing the kind asks the server to match the columns again for that kind.
          onValueChange={(next) => router.replace(`${pathname}?kind=${next}`)}
        />

        {kind ? (
          <div key={kind} className="grid grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-x-5 gap-y-4 border-t border-rule pt-5">
            {fields.map((field) => (
              <Select
                key={field.name}
                label={field.required ? `${field.label} · required` : field.label}
                name={`map.${field.name}`}
                options={columnOptions}
                value={columns[field.name] ?? NO_COLUMN}
                onValueChange={(next) => choose(field, next)}
              />
            ))}
          </div>
        ) : (
          <p className="text-ink-2">Londa could not tell what this file holds from its name or its columns. Choose the kind to match its columns.</p>
        )}

        {readAs.length > 0 ? (
          <section className="flex flex-col gap-3 border-t border-rule pt-5" data-testid="read-as" aria-labelledby={`${id}-read-as`}>
            <div>
              <h2 id={`${id}-read-as`} className="text-[15px] font-semibold">
                How the values read
              </h2>
              <p className="text-ink-2">
                Londa read each column&apos;s first rows and chose how its values are written. A time with no offset is taken as {zone} time.
              </p>
            </div>
            <ul className="flex flex-col">
              {readAs.map((field) => {
                const column = columns[field.name]!;
                const seen = profile?.columns[column];
                const isTime = field.type === "time";
                const chosen = layouts[field.name] ?? (isTime ? "iso" : "cents");
                const unsure = isTime ? seen?.time?.ambiguous : seen?.money?.ambiguous;
                return (
                  <li key={field.name} data-testid="read-field" data-field={field.name} className="grid gap-3 border-b border-rule py-3 last:border-b-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:items-end">
                    <Select
                      label={`${field.label} · column ${column}`}
                      name={`fmt.${field.name}`}
                      testId={`fmt-${field.name}`}
                      options={isTime ? LAYOUT_OPTIONS : UNIT_OPTIONS}
                      value={chosen}
                      onValueChange={(next) => setLayouts((l) => ({ ...l, [field.name]: next }))}
                    />
                    <div className="flex min-w-0 flex-col gap-1 text-[14px]" data-testid="read-example">
                      {(seen?.examples ?? []).length > 0 ? (
                        seen!.examples.map((raw) => {
                          const shown = isTime ? readTime(raw, chosen as TimeLayout, zone) : readMoney(raw, chosen as MoneyUnit);
                          return (
                            <p key={raw} className="min-w-0 break-words">
                              <span className="font-mono text-[13px]">{raw}</span>{" "}
                              {shown === null ? (
                                <span className="font-medium">does not read this way</span>
                              ) : (
                                <span className="text-ink-2">reads as {shown instanceof Date ? formatDateTime(shown) : formatRands(shown, { cents: true })}</span>
                              )}
                            </p>
                          );
                        })
                      ) : (
                        <p className="text-ink-2">Londa kept no examples from this column. The check reads every row this way.</p>
                      )}
                      {unsure ? (
                        <p className="text-ink-2" data-testid="read-unsure">
                          {isTime
                            ? "No day above 12 was seen, so day first and month first both fit. South African exports write the day first."
                            : "Whole numbers only, so rand and cents both fit. Look at the examples."}
                        </p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {kind && wordFields.length > 0 ? (
          <section className="flex flex-col gap-3 border-t border-rule pt-5" data-testid="file-words" aria-labelledby={`${id}-words`}>
            <div>
              <h2 id={`${id}-words`} className="text-[15px] font-semibold">
                Your file&apos;s words
              </h2>
              <p className="text-ink-2" data-testid="words-unanswered" data-count={unanswered}>
                {unanswered === 0
                  ? "Londa matched every word to one of its own values. Change any that are wrong. The answers are kept for next week's file."
                  : `${unanswered} ${unanswered === 1 ? "word needs" : "words need"} a choice. A row with a word left unmatched is set aside with its reason. The answers are kept for next week's file.`}
              </p>
            </div>
            {wordFields.map(({ field, list }) => {
              const options = [
                ...(field.type === "bool" ? ["true", "false"] : (field.values ?? [])).map((v) => ({ value: v, label: valueLabel(field.name, v) })),
                { value: SET_ASIDE, label: "Set the row aside" },
              ];
              return (
                <fieldset key={field.name} className="flex flex-col gap-2" data-testid="word-field" data-field={field.name}>
                  <legend className="mb-1 text-[14px] font-semibold">
                    {field.label} <span className="font-normal text-ink-2">· column {columns[field.name]}</span>
                  </legend>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-x-5 gap-y-3">
                    {list.map((raw, i) => {
                      const choice = choiceFor(kind, field, raw, words);
                      return (
                        <div key={raw} className="flex min-w-0 flex-col gap-1.5" data-testid="file-word" data-word={raw} data-matched={choice.value ? "yes" : "no"}>
                          <HiddenField name={`raw.${field.name}.${i}`} value={raw} />
                          {/* The file's own word, in its own case. */}
                          <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-[14px]" aria-hidden="true">
                            <span className="font-mono text-[13px] break-all">{raw}</span>
                            {choice.value ? null : <span className="font-semibold">Not matched yet</span>}
                          </p>
                          <Select
                            labelHidden
                            label={`“${raw}” means`}
                            name={`word.${field.name}.${i}`}
                            options={options}
                            value={choice.value}
                            placeholder="Choose what it means"
                            onValueChange={(next) =>
                              setWords((w) => ({ ...w, [field.name]: { ...w[field.name], [wordKey(raw)]: next === SET_ASIDE ? "" : next } }))
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}
          </section>
        ) : null}

        {state.error ? (
          <p role="alert" className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium">
            {state.error}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-3">
          <CheckButton disabled={!kind} />
        </div>
      </form>
      <form action={discardAction}>
        <HiddenField name="id" value={id} />
        <Button type="submit" variant="quiet">
          Discard this file
        </Button>
      </form>
    </div>
  );
}

/**
 * The words of a column worth asking about: those that are not already written as Londa writes
 * them, plus any a check found that nothing matched.
 */
function wordsOf(field: FieldSpec, column: string, profile: FileProfile | null, reading: Reading): string[] {
  const own = new Set(field.type === "bool" ? ["true", "false"] : (field.values ?? []));
  const found = [...(profile?.columns[column]?.distinct ?? []), ...(reading.unknown ?? []).filter((u) => u.field === field.name).map((u) => u.value)];
  const out: string[] = [];
  const keys = new Set<string>();
  for (const raw of found) {
    const key = wordKey(raw);
    if (key === "" || own.has(raw) || keys.has(key)) continue;
    keys.add(key);
    out.push(raw);
  }
  return out;
}

/** The value a word is read as: the admin's answer, else what Londa matched it to. "" means set aside. */
function choiceFor(kind: FileKind, field: FieldSpec, raw: string, words: Record<string, Record<string, string>>): { value: string } {
  const answered = words[field.name]?.[wordKey(raw)];
  if (answered === "") return { value: SET_ASIDE };
  if (answered) return { value: answered };
  if (field.type === "bool") {
    const b = readBool(raw);
    return { value: b === null ? "" : String(b) };
  }
  return { value: matchWord(raw, field.values ?? [], wordListFor(kind, field.name)) ?? "" };
}
