import type { Metadata } from "next";
import { UploadStep } from "@/components/imports/UploadStep";
import { LinkButton } from "@/components/ui/Button";
import { BlockedState } from "@/components/ui/State";
import { Steps } from "@/components/ui/Steps";
import { importerOrNull } from "@/lib/import/guard";
import { IMPORT_STEPS } from "@/lib/import/kinds";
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
      <UploadStep />
    </>
  );
}
