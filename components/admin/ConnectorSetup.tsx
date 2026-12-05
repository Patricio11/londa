"use client";

import { useState } from "react";
import {
  checkConnectorsNowAction, checkRhythmNowAction, createConnectorAction, makeBoxKeyAction, removeConnectorAction, saveBoxAction, setDropKeyAction, switchBoxAction, testBoxAction,
} from "@/app/(app)/platform/connector-actions";
import { ActionDialog, ActionForm } from "@/components/admin/ActionDialog";
import { KeyDialog, KeyFields } from "@/components/connectors/ConnectorControls";
import { HiddenField } from "@/components/ui/HiddenField";
import { Select } from "@/components/ui/Select";
import { TextArea } from "@/components/ui/TextArea";
import { TextField } from "@/components/ui/TextField";

export function CreateConnectorButton({ id, name, boxReady }: { id: string; name: string; boxReady: boolean }) {
  const [kind, setKind] = useState(boxReady ? "drop" : "pull");
  return (
    <KeyDialog
      action={createConnectorAction}
      fields={{ id }}
      button="Set up a connector"
      title={`A connector for ${name}`}
      description={`A standing way for ${name}'s files to reach Londa with nobody uploading them. You set it up. Its own admin switches it on and says when files are due.`}
      save="Set it up"
      testId="create-connector"
    >
      <Select
        label="How the files reach Londa"
        name="kind"
        value={kind}
        onValueChange={setKind}
        options={[
          { value: "drop", label: boxReady ? "A drop folder on Londa's files box" : "A drop folder (the files box is not set up yet)" },
          { value: "pull", label: "Londa fetches from the operator's own server" },
        ]}
        testId="connector-kind"
      />
      <TextField label="Name" name="name" required autoComplete="off" maxLength={60} defaultValue={kind === "drop" ? "Drop folder" : "Our server"} key={kind} hint="What the operator will know it by." />
      {kind === "drop" ? <KeyFields who="the operator" /> : <p className="text-[13px] text-ink-2">The operator&apos;s admin enters the server&apos;s details and tests them, on their own Connectors page.</p>}
      <TextArea label="Who asked, and which system it is for · required" name="note" maxLength={1000} hint="The operator reads this in its audit log." />
    </KeyDialog>
  );
}

export function SetDropKeyButton({ id, connector, name, has }: { id: string; connector: string; name: string; has: boolean }) {
  return (
    <KeyDialog
      action={setDropKeyAction}
      fields={{ id, connector }}
      button={has ? "Change the key" : "Set the key"}
      title={`The key for ${name}`}
      description="The drop folder takes one key. The moment a new one is set, any earlier one stops working."
      save="Set the key"
      testId="set-drop-key"
    >
      <KeyFields who="the operator" />
    </KeyDialog>
  );
}

export function RemoveConnectorButton({ id, connector, name, drop }: { id: string; connector: string; name: string; drop: boolean }) {
  return (
    <ActionDialog
      action={removeConnectorAction}
      fields={{ id, connector }}
      button="Remove"
      buttonVariant="quiet"
      title={`Remove the connector ${name}`}
      description={drop ? "The drop folder is removed from the files box with anything still waiting in it, and its key stops working. Everything it already brought in stays imported." : "Londa stops going to the operator's server and forgets how to sign in to it. Everything it already brought in stays imported."}
      save="Remove it"
      working="Removing"
      testId="remove-connector"
    >
      <TextArea label="Why · required" name="note" maxLength={1000} hint="The operator reads this in its audit log." />
    </ActionDialog>
  );
}

export function MakeBoxKeyButton() {
  return <ActionForm action={makeBoxKeyAction} label="Make Londa's key" working="Making" variant="primary" testId="make-box-key" />;
}

export function SaveBoxForm({ host, port, hostKey }: { host: string; port: string; hostKey: string }) {
  return (
    <ActionForm action={saveBoxAction} label="Save" working="Saving" variant="primary" testId="save-box">
      <div className="flex w-full flex-wrap gap-3">
        <TextField label="Address" name="host" defaultValue={host} autoComplete="off" placeholder="files.londaza.com" className="w-full max-w-[320px]" />
        <TextField label="Port" name="port" defaultValue={port} inputMode="numeric" autoComplete="off" className="w-[110px]" />
      </div>
      <TextField label="The box's fingerprint" name="hostKey" defaultValue={hostKey} autoComplete="off" spellCheck={false} className="w-full max-w-[520px] font-mono" hint="Printed by the files box when it starts: docker logs shows it. Londa refuses a box that shows another." />
    </ActionForm>
  );
}

export function TestBoxButton() {
  return <ActionForm action={testBoxAction} label="Test" working="Testing" testId="test-box" />;
}

export function SwitchBoxButton({ on }: { on: boolean }) {
  return (
    <ActionForm action={switchBoxAction} label={on ? "Switch off" : "Switch on"} working={on ? "Switching off" : "Switching on"} testId="switch-box">
      <HiddenField name="on" value={on ? "off" : "on"} />
    </ActionForm>
  );
}

export function CheckRhythmNowButton() {
  return <ActionForm action={checkRhythmNowAction} label="Run the weekly rhythm's check now" working="Checking" testId="check-rhythm" />;
}

export function CheckConnectorsNowButton() {
  return <ActionForm action={checkConnectorsNowAction} label="Check every connector now" working="Checking" testId="check-connectors" />;
}
