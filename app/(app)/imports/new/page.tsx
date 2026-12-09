import type { Metadata } from "next";
import { UploadStep } from "@/components/imports/UploadStep";
import { LinkButton } from "@/components/ui/Button";
import { BlockedState } from "@/components/ui/State";
import { Steps } from "@/components/ui/Steps";
import { importerOrNull } from "@/lib/import/guard";
import { isHostedDemo } from "@/lib/env";
import { FILE_KINDS, HOSTED_DEMO_NO_FILES, IMPORT_STEPS, KIND_LABEL, KIND_PURPOSE } from "@/lib/import/kinds";
import { askForRole } from "@/lib/role-words";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Import files" };

export default async function NewImportPage() {
  const who = await importerOrNull();
  if (!who) {
    return (
      <BlockedState title="Imports is not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        Only an operator admin imports files. {askForRole(await getSession(), "one")}
      </BlockedState>
    );
  }
  return (
    <>
      <Steps steps={IMPORT_STEPS} current={0} />
      {isHostedDemo() ? (
        <p role="note" className="rounded-panel border border-rule bg-sheet px-5 py-4 text-ink-2" data-testid="hosted-demo-no-files">
          {HOSTED_DEMO_NO_FILES}
        </p>
      ) : (
        <UploadStep />
      )}
      <section className="overflow-hidden rounded-panel border border-rule bg-sheet" aria-labelledby="files-title" data-testid="file-guide">
        <div className="border-b border-rule px-5 pt-4 pb-3.5">
          <h2 id="files-title" className="text-[15px] font-semibold">What each file switches on</h2>
          <p className="max-w-[720px] text-[13px] text-ink-2">
            Only the players file is needed. Each other file switches on the signals that read it, and a signal with no file to
            read is listed as not used, in the run and in the evidence pack.
          </p>
        </div>
        <dl className="grid grid-cols-1 rail:grid-cols-[180px_minmax(0,1fr)]">
          {FILE_KINDS.map((k) => (
            <div key={k} className="contents" data-testid="file-kind" data-kind={k}>
              <dt className="px-5 pt-3 font-medium rail:border-b rail:border-rule rail:py-3">
                {KIND_LABEL[k]}
                <span className="ml-2 text-[12px] font-normal text-ink-3">{KIND_PURPOSE[k].needed ? "Needed" : "Optional"}</span>
              </dt>
              <dd className="border-b border-rule px-5 pt-1 pb-3 text-[14px] text-ink-2 rail:py-3">{KIND_PURPOSE[k].text}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
