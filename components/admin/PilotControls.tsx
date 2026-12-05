"use client";

import {
  agreeKeptAction, countPilotAction, keepTemplateAction, recordAgreementAction, recordDecisionAction, removeTemplateAction, saveAnswersAction, saveWordingAction,
} from "@/app/(app)/platform/pilot-actions";
import { ActionDialog, ActionForm } from "@/components/admin/ActionDialog";
import { Checkbox } from "@/components/ui/Checkbox";
import { Select } from "@/components/ui/Select";
import { TextArea } from "@/components/ui/TextArea";
import { TextField } from "@/components/ui/TextField";

export function AgreementButton({ id, name, today, held }: { id: string; name: string; today: string; held?: { signedOn: string; signedBy: string; forLonda: string; keptAt: string } }) {
  return (
    <ActionDialog
      action={recordAgreementAction}
      fields={{ id }}
      button={held ? "Change" : "Record the signed agreement"}
      buttonVariant={held ? "secondary" : "primary"}
      title={`The data processing agreement with ${name}`}
      description="Record that it is signed, by whom, and where the signed copy is kept. Londa does not hold the document itself."
      save="Record it"
      testId="record-agreement"
    >
      <TextField label="Signed on" name="signedOn" type="date" required max={today} defaultValue={held?.signedOn ?? ""} />
      <TextField label={`Signed for ${name} by`} name="signedBy" required autoComplete="off" maxLength={120} defaultValue={held?.signedBy ?? ""} hint="A name and what they are there, such as: T Mokoena, director." />
      <TextField label="Signed for Londa by" name="forLonda" required autoComplete="off" maxLength={120} defaultValue={held?.forLonda ?? ""} />
      <TextField label="Where the signed copy is kept" name="keptAt" required autoComplete="off" maxLength={300} defaultValue={held?.keptAt ?? ""} hint="A folder, a filing reference, or the signing service it went through." />
    </ActionDialog>
  );
}

export function KeptButton({ id, name, days, choices, agreed }: { id: string; name: string; days: number; choices: readonly number[]; agreed: boolean }) {
  return (
    <ActionDialog
      action={agreeKeptAction}
      fields={{ id }}
      button={agreed ? "Change" : "Record what was agreed"}
      title={`What "kept" means for ${name}`}
      description="A player on the Keep list counts as kept when they place a bet within this many days of the week's Monday. Changing it changes how every week's result is counted, past weeks included, so agree it before the results are read, not after."
      save="Record it"
      testId="agree-kept"
    >
      <Select label="A bet within" name="days" options={choices.map((d) => ({ value: String(d), label: `${d} days` }))} defaultValue={String(days)} testId="kept-days-choice" />
      <TextArea label="Who agreed it, and when" name="note" required maxLength={500} hint={`For example: agreed with their retention lead on a call, 8 December.`} />
    </ActionDialog>
  );
}

export function AnswersForm({ id, boardAsks, hoursSaved, wouldPay }: { id: string; boardAsks: string; hoursSaved: string; wouldPay: string }) {
  return (
    <ActionForm action={saveAnswersAction} fields={{ id }} label="Save the answers" working="Saving" variant="primary" testId="save-answers">
      <div className="flex w-full max-w-[760px] flex-col gap-4">
        <TextArea label="What their board would want in the pack that is missing" name="boardAsks" maxLength={2000} rows={3} defaultValue={boardAsks} hint="Asked after the first two monthly packs. In their words." />
        <TextArea label="Hours it saved" name="hoursSaved" maxLength={2000} rows={2} defaultValue={hoursSaved} hint="Their own estimate, and what it replaced: a spreadsheet, a weekly export, a manual check." />
        <TextArea label="What they would pay" name="wouldPay" maxLength={2000} rows={2} defaultValue={wouldPay} hint="A figure a month if they gave one, and what they compared it with." />
      </div>
    </ActionForm>
  );
}

export function DecisionButton({ id, name, today, held }: { id: string; name: string; today: string; held?: { decision: string; on: string; note: string } }) {
  return (
    <ActionDialog
      action={recordDecisionAction}
      fields={{ id }}
      button={held ? "Change" : "Record their yes or no"}
      title={`${name}: yes or no to paying`}
      description="What they said at the end of the pilot. Recording it changes nothing by itself: terms are agreed, or the pilot is left to end, on the operator's own page."
      save="Record it"
      testId="record-decision"
    >
      <Select label="They said" name="decision" options={[{ value: "yes", label: "Yes, they will pay" }, { value: "no", label: "No" }]} defaultValue={held?.decision} placeholder="Choose" testId="decision" />
      <TextField label="On" name="on" type="date" required max={today} defaultValue={held?.on ?? today} />
      <TextArea label="Who said it, and what they said with it" name="note" required maxLength={1000} defaultValue={held?.note ?? ""} />
    </ActionDialog>
  );
}

export function CountButton({ id }: { id: string }) {
  return <ActionForm action={countPilotAction} fields={{ id }} label="Count again now" working="Counting" testId="count-pilot" />;
}

export function KeepTemplateButton({ id, kind, kindLabel, platform, kept }: { id: string; kind: string; kindLabel: string; platform: string; kept: boolean }) {
  return (
    <ActionDialog
      action={keepTemplateAction}
      fields={{ id, kind }}
      button={kept ? "Keep again" : "Keep as a template"}
      title={`Keep the ${kindLabel.toLowerCase()} mapping for ${platform}`}
      description={`The next operator who names ${platform} starts its first ${kindLabel.toLowerCase()} file with these columns already matched, and still confirms each one. A template holds column names and how values are written. It holds no row of any file.${kept ? " The template kept before is replaced." : ""}`}
      save="Keep it"
      testId={`keep-template-${kind}`}
    >
      <TextField label="Note · optional" name="note" autoComplete="off" maxLength={300} hint="Such as the version of the platform, or the name of the export." />
    </ActionDialog>
  );
}

export function RemoveTemplateButton({ id, what }: { id: string; what: string }) {
  return (
    <ActionDialog
      action={removeTemplateAction}
      fields={{ id }}
      button="Remove"
      buttonVariant="quiet"
      title={`Remove the template for ${what}`}
      description="A new operator on this platform then starts with no head start. Operators already matched keep their own mapping."
      save="Remove it"
      working="Removing"
      testId="remove-template"
    >
      <p className="text-ink-2">It can be kept again from any operator whose files come from this platform.</p>
    </ActionDialog>
  );
}

export interface WordingField {
  key: string;
  label: string;
  english: string;
  tokens: string;
  value: string;
  trouble: string | null;
}

export function WordingForm({ languageId, label, fields, reviewer, reviewedOn, inUse, today }: { languageId: string; label: string; fields: readonly WordingField[]; reviewer: string; reviewedOn: string; inUse: boolean; today: string }) {
  return (
    <ActionForm action={saveWordingAction} fields={{ languageId }} label={`Save ${label}`} working="Saving" variant="primary" testId={`save-wording-${languageId}`}>
      <div className="flex w-full max-w-[820px] flex-col gap-5">
        {fields.map((f) => (
          <div key={f.key} className="flex flex-col gap-1.5" data-wording={f.key}>
            <TextArea label={f.label} name={f.key} rows={3} maxLength={600} defaultValue={f.value} lang={languageId} hint={`May carry: ${f.tokens}`} />
            <p className="text-[13px] text-ink-2">
              <span className="font-medium text-ink">English:</span> {f.english}
            </p>
            {f.trouble && f.value ? (
              <p className="text-[13px] font-medium" data-testid="wording-trouble">
                {f.trouble}
              </p>
            ) : null}
          </div>
        ))}
        <fieldset className="flex flex-col gap-4 border-t border-rule pt-4">
          <legend className="sr-only">Review</legend>
          <div className="grid gap-4 rail:grid-cols-2">
            <TextField label="Reviewed by" name="reviewer" autoComplete="off" maxLength={120} defaultValue={reviewer} hint={`A first-language speaker of ${label}, by name. They are shown to staff as the reviewer.`} />
            <TextField label="Reviewed on" name="reviewedOn" type="date" max={today} defaultValue={reviewedOn} />
          </div>
          <Checkbox name="inUse" defaultChecked={inUse} label={`${label} is in use`} hint="Staff at every operator can copy drafts in it. It needs all eight texts and a named reviewer." />
        </fieldset>
      </div>
    </ActionForm>
  );
}
