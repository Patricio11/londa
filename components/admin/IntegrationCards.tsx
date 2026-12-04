"use client";

import { saveIntegrationAction, switchIntegrationAction, testIntegrationAction } from "@/app/(app)/platform/integrations/actions";
import { ActionForm } from "@/components/admin/ActionDialog";
import { HiddenField } from "@/components/ui/HiddenField";
import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";

export function SaveAiForm({ provider, model, hasKey }: { provider: string; model: string; hasKey: boolean }) {
  return (
    <ActionForm action={saveIntegrationAction} fields={{ id: "ai" }} label="Save" working="Saving" variant="primary" testId="save-ai">
      <Select label="Provider" name="provider" defaultValue={provider} options={[{ value: "openai", label: "OpenAI" }, { value: "anthropic", label: "Anthropic (Claude)" }]} testId="ai-provider" className="w-full max-w-[320px]" />
      <TextField label="Model" name="model" defaultValue={model} autoComplete="off" className="w-full max-w-[320px]" hint="Left empty: gpt-4.1-mini for OpenAI, claude-opus-5-5 for Anthropic." />
      <TextField label={hasKey ? "New key · optional" : "Key"} name="key" type="password" autoComplete="off" className="w-full max-w-[420px]" hint={hasKey ? "Leave empty to keep the saved key. A key from another provider must be pasted." : "Kept encrypted. Never shown again."} />
    </ActionForm>
  );
}

export function SaveEmailForm({ from, hasKey }: { from: string; hasKey: boolean }) {
  return (
    <ActionForm action={saveIntegrationAction} fields={{ id: "email" }} label="Save" working="Saving" variant="primary" testId="save-email">
      <TextField label="Sender" name="from" defaultValue={from} autoComplete="off" className="w-full max-w-[420px]" hint="The domain must be verified in Resend first." />
      <TextField label={hasKey ? "New key · optional" : "Resend key"} name="key" type="password" autoComplete="off" className="w-full max-w-[420px]" hint={hasKey ? "Leave empty to keep the saved key." : "Kept encrypted. Never shown again."} />
    </ActionForm>
  );
}

export function TestButton({ id, label }: { id: "ai" | "email"; label: string }) {
  return <ActionForm action={testIntegrationAction} fields={{ id }} label={label} working="Testing" testId={`test-${id}`} />;
}

export function SwitchButton({ id, on }: { id: "ai" | "email"; on: boolean }) {
  return (
    <ActionForm action={switchIntegrationAction} fields={{ id }} label={on ? "Switch off" : "Switch on"} working={on ? "Switching off" : "Switching on"} testId={`switch-${id}`}>
      <HiddenField name="on" value={on ? "off" : "on"} />
    </ActionForm>
  );
}
