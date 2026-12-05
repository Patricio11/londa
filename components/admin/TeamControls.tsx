"use client";

import { changeRolesAction, inviteMemberAction, removeMemberAction, withdrawInviteAction } from "@/app/(app)/team/actions";
import { ActionDialog, ActionForm } from "@/components/admin/ActionDialog";
import { Checkbox } from "@/components/ui/Checkbox";
import { TextArea } from "@/components/ui/TextArea";
import { TextField } from "@/components/ui/TextField";
import { OPERATOR_ROLES, ROLE_LABEL, type Role } from "@/lib/guard/roles";

const ROLE_HINT: Record<Role, string> = {
  retention_lead: "Works the Keep list and builds promo lists. Sees that a player is locked, never why.",
  protection_officer: "Works Protect, reads why, releases locks and signs the evidence pack.",
  operator_admin: "Imports the files, manages the team and the settings.",
  viewer: "Reads the Desk, the evidence and the audit log. Changes nothing.",
  platform_admin: "",
  read_only: "",
};

function RoleChoices({ chosen = [] }: { chosen?: readonly Role[] }) {
  return (
    <fieldset className="flex flex-col">
      <legend className="pb-1 text-[12px] font-medium tracking-[0.04em] text-ink-3 uppercase">Roles</legend>
      {OPERATOR_ROLES.map((r) => (
        <Checkbox key={r} name="roles" value={r} defaultChecked={chosen.includes(r)} label={ROLE_LABEL[r]} hint={ROLE_HINT[r]} />
      ))}
    </fieldset>
  );
}

export function InviteButton() {
  return (
    <ActionDialog
      action={inviteMemberAction}
      button="Invite someone"
      buttonVariant="primary"
      title="Invite someone to the team"
      description="They get an email with a link that works once, for seven days. They choose their own name and password."
      save="Send the invitation"
      working="Inviting"
      testId="invite-member"
    >
      <TextField label="Email" name="email" type="email" required autoComplete="off" />
      <RoleChoices />
    </ActionDialog>
  );
}

export function ChangeRolesButton({ memberId, name, roles }: { memberId: string; name: string; roles: Role[] }) {
  return (
    <ActionDialog action={changeRolesAction} fields={{ memberId }} button="Change roles" title={`Change ${name}'s roles`} description="It takes effect on their next click. The change is written to the audit log." save="Save the roles" testId="change-roles">
      <RoleChoices chosen={roles} />
    </ActionDialog>
  );
}

export function RemoveButton({ memberId, name }: { memberId: string; name: string }) {
  return (
    <ActionDialog
      action={removeMemberAction}
      fields={{ memberId }}
      button="Remove"
      buttonVariant="secondary"
      title={`Remove ${name} from the team`}
      description="They can no longer sign in to this operator. Everything they did stays on record under their name."
      save="Remove"
      working="Removing"
      testId="remove-member"
    >
      <TextArea label="Note · optional" name="note" maxLength={500} hint="Why, for the audit log." />
    </ActionDialog>
  );
}

export function WithdrawInviteButton({ id }: { id: string }) {
  return <ActionForm action={withdrawInviteAction} fields={{ id }} label="Withdraw" working="Withdrawing" variant="secondary" testId="withdraw-invite" />;
}
