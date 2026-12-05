import type { Metadata } from "next";
import { RemoveTemplateButton } from "@/components/admin/PilotControls";
import { PilotTabs } from "@/components/pilot/PilotTabs";
import { formatDateTime } from "@/lib/format";
import { isFileKind, KIND_LABEL } from "@/lib/import/kinds";
import { listTemplates } from "@/lib/import/templates";
import { platformPage } from "@/lib/platform/page-guard";

export const metadata: Metadata = { title: "Mapping templates" };

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";

export default async function TemplatesPage() {
  const page = await platformPage("platform.operators", "Mapping templates");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const templates = await listTemplates();
  return (
    <>
      <div className="flex flex-col gap-4">
        <PilotTabs current="templates" />
        <p className="max-w-[720px] text-ink-2">
          The columns of one operator&apos;s files, kept by the platform they were exported from. An operator whose admin names the same
          platform starts its first file of each kind with those columns already matched, and still confirms each one. A template is kept
          from an operator&apos;s pilot page. It holds column names and how values are written, and no row of any file.
        </p>
      </div>
      <section className={PANEL} aria-label="Templates">
        {templates.length === 0 ? (
          <p className="px-5 py-4 text-ink-2" data-testid="templates-empty">None kept yet. Keep one from the pilot page of an operator whose files are matched and whose platform is named.</p>
        ) : (
          <ul data-testid="templates">
            {templates.map((t) => {
              const kind = isFileKind(t.kind) ? KIND_LABEL[t.kind] : t.kind;
              const columns = Object.entries(t.mapping).filter(([, header]) => header);
              return (
                <li key={t.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-rule px-5 py-3 last:border-b-0" data-template={`${t.platformName} ${t.kind}`}>
                  <div className="min-w-0">
                    <p>
                      <span className="font-medium">{t.platformName}</span>
                      <span className="ml-2 text-ink-2">{kind}</span>
                    </p>
                    <p className="text-[13px] text-ink-2">
                      Kept {formatDateTime(t.keptAt)} by {t.keptBy}.{t.note ? ` ${t.note}` : ""}
                    </p>
                    <p className="mt-1 text-[13px] text-ink-2">
                      {columns.length} columns:{" "}
                      <span className="font-mono text-[12px] break-words text-ink">{columns.map(([field, header]) => `${header} is ${field}`).join(", ")}</span>
                    </p>
                  </div>
                  <RemoveTemplateButton id={t.id} what={`${t.platformName}, ${kind.toLowerCase()}`} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
