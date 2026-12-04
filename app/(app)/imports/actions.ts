"use server";

import { logAccess } from "@/lib/audit/logAccess";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getImport, updateImport } from "@/db/queries/imports";
import { abandonImport, ImportError } from "@/lib/import/flow";
import { requestCheck, requestCommit } from "@/lib/jobs/request";
import { openJobFor } from "@/lib/jobs/store";
import { importerOrNull } from "@/lib/import/guard";
import { FIELDS, isFileKind, NO_COLUMN, type Mapping } from "@/lib/import/kinds";
import { type MoneyUnit, type Reading, SET_ASIDE, type TimeLayout } from "@/lib/import/read";

export interface StepState {
  error: string | null;
}

const NOT_ALLOWED: StepState = { error: "Importing files is not part of your role." };

/** Steps 2 and 3: take the chosen columns, then read the file in the background. The page shows how far it has got. */
export async function checkAction(_previous: StepState, form: FormData): Promise<StepState> {
  const who = await importerOrNull();
  if (!who) return NOT_ALLOWED;
  const id = String(form.get("id") ?? "");
  const kind = form.get("kind");
  if (!isFileKind(kind)) return { error: "Choose what kind of file this is." };

  const mapping: Mapping = {};
  for (const field of FIELDS[kind]) {
    const chosen = String(form.get(`map.${field.name}`) ?? "");
    mapping[field.name] = chosen === "" || chosen === NO_COLUMN ? null : chosen;
  }
  // How each value reads (Phase 10A.7). The flow keeps only what this kind of file has.
  const reading: Reading = { time: {}, money: {}, values: {} };
  for (const field of FIELDS[kind]) {
    const layout = String(form.get(`fmt.${field.name}`) ?? "");
    if (layout && field.type === "time") reading.time![field.name] = layout as TimeLayout;
    if (layout && field.type === "cents") reading.money![field.name] = layout as MoneyUnit;
    if (field.type !== "enum" && field.type !== "bool") continue;
    const words: Record<string, string> = {};
    for (let i = 0; form.has(`raw.${field.name}.${i}`); i += 1) {
      const raw = String(form.get(`raw.${field.name}.${i}`));
      const value = String(form.get(`word.${field.name}.${i}`) ?? "");
      if (value === SET_ASIDE) words[raw] = "";
      else if (value) words[raw] = value;
    }
    reading.values![field.name] = words;
  }
  try {
    await requestCheck(who, id, kind, mapping, reading);
  } catch (error) {
    if (error instanceof ImportError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/imports/${id}`);
  return { error: null };
}

/** Step 4: commit, in the background. The rows are written in one transaction, then the lists are brought up to date. */
export async function commitAction(_previous: StepState, form: FormData): Promise<StepState> {
  const who = await importerOrNull();
  if (!who) return NOT_ALLOWED;
  const id = String(form.get("id") ?? "");
  try {
    await requestCommit(who, id);
  } catch (error) {
    if (error instanceof ImportError) return { error: error.message };
    throw error;
  }
  revalidatePath("/", "layout");
  return { error: null };
}

/** Back from the check to the columns. Nothing has been written, so nothing is undone. */
export async function reopenAction(form: FormData): Promise<void> {
  const who = await importerOrNull();
  if (!who) return;
  const id = String(form.get("id") ?? "");
  const record = await getImport(who.orgId, id);
  if (record?.status !== "checked") return;
  // Not while the file is being written.
  if (await openJobFor(who.orgId, id)) return;
  // Words the check could not match come back to the Match step, so the admin can say what each is.
  const before = ((record.reading ?? {}) as { unknown?: Array<{ field: string; value: string }> }).unknown ?? [];
  const found = (record.checkResult as { unknownValues?: Array<{ field: string; value: string }> } | null)?.unknownValues ?? [];
  const unknown = [...before, ...found.filter((f) => !before.some((b) => b.field === f.field && b.value === f.value))];
  const reading = unknown.length > 0 ? { ...(record.reading ?? {}), unknown } : record.reading;
  await updateImport(who.orgId, id, { status: "uploaded", checkResult: null, reading });
  await logAccess({ orgId: who.orgId, actor: who.member, action: "import.reopened", subject: { type: "import", id }, reason: `${record.kind} file ${record.fileName}`, meta: { fileName: record.fileName } });
  revalidatePath(`/imports/${id}`);
}

export async function discardAction(form: FormData): Promise<void> {
  const who = await importerOrNull();
  if (!who) return;
  // Not while the file is being read or written: the work is left to finish.
  if (await openJobFor(who.orgId, String(form.get("id") ?? ""))) return;
  await abandonImport(who, String(form.get("id") ?? ""));
  revalidatePath("/imports");
  redirect("/imports");
}
