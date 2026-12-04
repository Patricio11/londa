"use server";

import { logAccess } from "@/lib/audit/logAccess";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getImport, updateImport } from "@/db/queries/imports";
import { abandonImport, ImportError, runCheck, runCommit } from "@/lib/import/flow";
import { importerOrNull } from "@/lib/import/guard";
import { FIELDS, isFileKind, NO_COLUMN, type Mapping } from "@/lib/import/kinds";

export interface StepState {
  error: string | null;
}

const NOT_ALLOWED: StepState = { error: "Importing files is not part of your role." };

/** Steps 2 and 3: take the chosen columns and check the file. */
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
  try {
    await runCheck(who, id, kind, mapping);
  } catch (error) {
    if (error instanceof ImportError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/imports/${id}`);
  return { error: null };
}

/** Step 4: commit. One transaction. */
export async function commitAction(_previous: StepState, form: FormData): Promise<StepState> {
  const who = await importerOrNull();
  if (!who) return NOT_ALLOWED;
  const id = String(form.get("id") ?? "");
  try {
    await runCommit(who, id);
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
  await updateImport(who.orgId, id, { status: "uploaded", checkResult: null });
  await logAccess({ orgId: who.orgId, actor: who.member, action: "import.reopened", subject: { type: "import", id }, reason: `${record.kind} file ${record.fileName}`, meta: { fileName: record.fileName } });
  revalidatePath(`/imports/${id}`);
}

export async function discardAction(form: FormData): Promise<void> {
  const who = await importerOrNull();
  if (!who) return;
  await abandonImport(who, String(form.get("id") ?? ""));
  revalidatePath("/imports");
  redirect("/imports");
}
