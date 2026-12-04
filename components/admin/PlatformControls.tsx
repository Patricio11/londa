"use client";

import { createOperatorAction, inviteAdminAction, recordLicenceCheckAction, reinstateAction, resetSignInAction, suspendAction } from "@/app/(app)/platform/actions";
import { ActionDialog } from "@/components/admin/ActionDialog";
import { Select } from "@/components/ui/Select";
import { TextArea } from "@/components/ui/TextArea";
import { TextField } from "@/components/ui/TextField";

export function CreateOperatorButton({ provinces }: { provinces: readonly string[] }) {
  return (
    <ActionDialog
      action={createOperatorAction}
      button="Add an operator"
      buttonVariant="primary"
      title="Add an operator"
      description="A licensed South African bookmaker. It waits for your licence check before anyone there can use Londa."
      save="Add the operator"
      working="Adding"
      testId="add-operator"
    >
      <TextField label="Name, as on the licence" name="name" required autoComplete="off" />
      <Select label="Province" name="province" options={provinces.map((p) => ({ value: p, label: p }))} placeholder="Choose the province" testId="province-select" />
      <TextField label="Licensing board" name="board" required autoComplete="off" hint="As written on the licence." />
      <TextField label="Licence number" name="licence" required autoComplete="off" hint="No licence, no account." />
      <TextField label="First operator admin · email" name="adminEmail" type="email" autoComplete="off" hint="Invited now. They can join, and wait for the licence check like everyone else." />
      <p className="text-[13px] text-ink-2">Country: South Africa. Other countries are not built yet.</p>
    </ActionDialog>
  );
}

export function LicenceCheckButton({ id, again }: { id: string; again: boolean }) {
  return (
    <ActionDialog
      action={recordLicenceCheckAction}
      fields={{ id }}
      button={again ? "Record a new licence check" : "Record the licence check"}
      buttonVariant={again ? "secondary" : "primary"}
      title="Record the licence check"
      description="What you checked, and where. Written to Londa's audit log and to the operator's. Once it is recorded the operator can use Londa."
      save="Record it"
      testId="record-licence-check"
    >
      <TextArea label="How it was checked · required" name="note" maxLength={1000} hint="For example: found on the board's public register under this number, valid until a date." />
    </ActionDialog>
  );
}

export function SuspendButton({ id, suspended }: { id: string; suspended: boolean }) {
  return suspended ? (
    <ActionDialog action={reinstateAction} fields={{ id }} button="Reinstate" title="Reinstate the operator" description="Its staff can sign in to it again." save="Reinstate" testId="reinstate-operator">
      <TextArea label="Why · required" name="note" maxLength={1000} hint="The operator reads this in its audit log." />
    </ActionDialog>
  ) : (
    <ActionDialog
      action={suspendAction}
      fields={{ id }}
      button="Suspend"
      title="Suspend the operator"
      description="Nobody there can use Londa until it is reinstated. Nothing is deleted: every record stays as it is."
      save="Suspend"
      working="Suspending"
      testId="suspend-operator"
    >
      <TextArea label="Why · required" name="note" maxLength={1000} hint="The operator reads this in its audit log." />
    </ActionDialog>
  );
}

export function InviteAdminButton({ id }: { id: string }) {
  return (
    <ActionDialog action={inviteAdminAction} fields={{ id }} button="Invite an operator admin" title="Invite an operator admin" description="They manage the operator's team from then on." save="Send the invitation" working="Inviting" testId="invite-admin">
      <TextField label="Email" name="email" type="email" required autoComplete="off" />
    </ActionDialog>
  );
}

export function ResetSignInButton({ id, memberId, name }: { id: string; memberId: string; name: string }) {
  return (
    <ActionDialog
      action={resetSignInAction}
      fields={{ id, memberId }}
      button="Reset sign-in"
      buttonVariant="secondary"
      title={`Reset ${name}'s sign-in`}
      description="For someone who lost their phone and their backup codes. Their authenticator app is removed and every session signed out. They set the app up again at their next sign-in. Their password stays."
      save="Reset the sign-in"
      working="Resetting"
      testId="reset-sign-in"
    >
      <TextArea label="How you know it is them asking · required" name="note" maxLength={1000} hint="The operator reads this in its audit log." />
    </ActionDialog>
  );
}
