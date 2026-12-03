"use client";

import { usePathname, useRouter } from "next/navigation";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { checkAction, discardAction, type StepState } from "@/app/(app)/imports/actions";
import { Button } from "@/components/ui/Button";
import { HiddenField } from "@/components/ui/HiddenField";
import { Select } from "@/components/ui/Select";
import { FILE_KINDS, KIND_LABEL, NO_COLUMN, type FieldSpec, type FileKind, type Mapping } from "@/lib/import/kinds";

function CheckButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={disabled || pending}>
      {pending ? "Checking the file" : "Check the file"}
    </Button>
  );
}

/** Step 2. Each Londa field is matched to one of the file's own columns. */
export function MatchForm({
  id,
  kind,
  fields,
  headers,
  mapping,
}: {
  id: string;
  kind: FileKind | null;
  fields: readonly FieldSpec[];
  headers: readonly string[];
  mapping: Mapping;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, action] = useActionState<StepState, FormData>(checkAction, { error: null });
  const columnOptions = [{ value: NO_COLUMN, label: "Not in this file" }, ...headers.map((h) => ({ value: h, label: h }))];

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
                defaultValue={mapping[field.name] ?? NO_COLUMN}
              />
            ))}
          </div>
        ) : (
          <p className="text-ink-2">Londa could not tell what this file holds from its name or its columns. Choose the kind to match its columns.</p>
        )}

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
