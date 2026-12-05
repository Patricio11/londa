"use client";

import { editOperatorAction, invitePlatformOwnerAction, liftHoldAction, removePlatformOwnerAction, resetPlatformSignInAction, signOutEverywhereAction, startSupportAction, withdrawPlatformInviteAction } from "@/app/(app)/platform/console-actions";
import { ActionDialog } from "@/components/admin/ActionDialog";
import { Select } from "@/components/ui/Select";
import { TextArea } from "@/components/ui/TextArea";
import { TextField } from "@/components/ui/TextField";

export function SupportButton({ id, name, minutes }: { id: string; name: string; minutes: number }) {
  return (
    <ActionDialog
      action={startSupportAction}
      fields={{ id }}
      button="Open support access"
      title={`Work inside ${name}`}
      description={`For ${minutes} minutes you work in ${name} as its admin, under the name "Londa support". Everything you do is written in its audit log, and its admins see that you came in and why. You cannot change its team, delete its rows, ask requests for it, or export its player lists.`}
      save="Go in"
      working="Opening"
      testId="open-support"
    >
      <TextArea label="Why, and who asked · required" name="note" maxLength={1000} hint="The operator reads this in its audit log and on its Settings." />
    </ActionDialog>
  );
}

export function EditOperatorButton({ op, provinces }: { op: { id: string; name: string; province: string | null; licensingBoard: string | null; licenceNumber: string | null }; provinces: readonly string[] }) {
  return (
    <ActionDialog
      action={editOperatorAction}
      fields={{ id: op.id }}
      button="Correct the details"
      title="Correct the operator's details"
      description="For a name or a licence written down wrong. The change is written to Londa's audit log and the operator's. If the licence number or the board changes, record a new licence check afterwards."
      save="Save the correction"
      testId="edit-operator"
    >
      <TextField label="Name, as on the licence" name="name" required autoComplete="off" defaultValue={op.name} />
      <Select label="Province" name="province" options={provinces.map((p) => ({ value: p, label: p }))} defaultValue={op.province ?? undefined} placeholder="Choose the province" testId="edit-province" />
      <TextField label="Licensing board" name="board" required autoComplete="off" defaultValue={op.licensingBoard ?? ""} />
      <TextField label="Licence number" name="licence" required autoComplete="off" defaultValue={op.licenceNumber ?? ""} />
      <TextArea label="What was wrong, and how you know · required" name="note" maxLength={1000} />
    </ActionDialog>
  );
}

export function InvitePlatformOwnerButton() {
  return (
    <ActionDialog
      action={invitePlatformOwnerAction}
      button="Invite a platform owner"
      buttonVariant="primary"
      title="Invite a platform owner"
      description="They will be able to do everything you can: add and suspend operators, open support access, hold the keys of the services Londa calls. They must set up the authenticator app before they get in."
      save="Send the invitation"
      working="Inviting"
      testId="invite-platform-owner"
    >
      <TextField label="Email" name="email" type="email" required autoComplete="off" />
      <TextArea label="Who this is, and why · required" name="note" maxLength={1000} />
    </ActionDialog>
  );
}

export function WithdrawPlatformInviteButton({ id, email }: { id: string; email: string }) {
  return (
    <ActionDialog action={withdrawPlatformInviteAction} fields={{ id }} button="Withdraw" buttonVariant="quiet" title={`Withdraw the invitation to ${email}`} description="The link stops working at once." save="Withdraw it" testId="withdraw-platform-invite">
      <p className="text-ink-2">Nothing else changes.</p>
    </ActionDialog>
  );
}

export function RemovePlatformOwnerButton({ memberId, name }: { memberId: string; name: string }) {
  return (
    <ActionDialog
      action={removePlatformOwnerAction}
      fields={{ memberId }}
      button="Remove"
      title={`Remove ${name} from Londa's side`}
      description="They stop being a platform owner and are signed out everywhere. Everything they did stays on record under their name."
      save="Remove them"
      working="Removing"
      testId="remove-platform-owner"
    >
      <TextArea label="Why · required" name="note" maxLength={1000} />
    </ActionDialog>
  );
}

export function LiftHoldButton({ userId, name }: { userId: string; name: string }) {
  return (
    <ActionDialog
      action={liftHoldAction}
      fields={{ userId }}
      button="Lift the hold"
      title={`Lift the hold on ${name}'s sign-in`}
      description="Wrong passwords have held this sign-in. Lifting lets them try again now. The wrong tries stay on record."
      save="Lift it"
      testId="lift-hold"
    >
      <TextArea label="How you know it is them asking · required" name="note" maxLength={1000} />
    </ActionDialog>
  );
}

export function SignOutEverywhereButton({ userId, name }: { userId: string; name: string }) {
  return (
    <ActionDialog
      action={signOutEverywhereAction}
      fields={{ userId }}
      button="Sign out everywhere"
      buttonVariant="quiet"
      title={`Sign ${name} out everywhere`}
      description="Every session they have, on every device, ends now. Their password and their authenticator app stay. For a lost or shared computer."
      save="Sign them out"
      testId="sign-out-everywhere"
    >
      <TextArea label="Why · required" name="note" maxLength={1000} />
    </ActionDialog>
  );
}

export function ResetPlatformSignInButton({ userId, name }: { userId: string; name: string }) {
  return (
    <ActionDialog
      action={resetPlatformSignInAction}
      fields={{ userId }}
      button="Reset sign-in"
      title={`Reset ${name}'s sign-in`}
      description="For someone who lost their phone and their backup codes. Their authenticator app is removed and every session signed out. They set the app up again at their next sign-in. Their password stays."
      save="Reset the sign-in"
      working="Resetting"
      testId="reset-platform-sign-in"
    >
      <TextArea label="How you know it is them asking · required" name="note" maxLength={1000} />
    </ActionDialog>
  );
}
