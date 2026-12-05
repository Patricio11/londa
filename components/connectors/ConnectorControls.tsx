"use client";

import { startTransition, useActionState, useState, type ReactNode } from "react";
import {
  askConnectorAction, changeDropKeyAction, lookNowAction, readHostKeyAction, savePullAction, saveScheduleAction, switchConnectorAction, testPullAction, type ConnectorState,
} from "@/app/(app)/connectors/actions";
import { ActionDialog, ActionForm, Done, Problem, type ActState } from "@/components/admin/ActionDialog";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/Dialog";
import { HiddenField } from "@/components/ui/HiddenField";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { TextArea } from "@/components/ui/TextArea";
import { TextField } from "@/components/ui/TextField";
import { sendWith } from "@/lib/send-form";

const START: ConnectorState = {};

export function ConnectorSwitch({ id, name, on, ready }: { id: string; name: string; on: boolean; ready: boolean }) {
  const [state, submit, pending] = useActionState<ConnectorState, FormData>(switchConnectorAction, START);
  return (
    <div className="flex flex-col items-start gap-1 rail:items-end">
      <Switch
        label={`Connector ${name}`}
        checked={on}
        disabled={pending || (!ready && !on)}
        testId="connector-switch"
        onChange={(next) => {
          const form = new FormData();
          form.set("id", id);
          form.set("on", String(next));
          startTransition(() => submit(form));
        }}
      />
      {state.error ? (
        <p role="alert" className="max-w-[320px] text-[13px] font-medium rail:text-right">
          {state.error}
        </p>
      ) : null}
    </div>
  );
}

export interface ScheduleView {
  every: string;
  at: string;
  expect: boolean;
  days: number[];
  by: string;
  kinds: string[];
  onUnreadable: string;
}

export function ScheduleForm({ id, pull, schedule, dayNames, kinds }: { id: string; pull: boolean; schedule: ScheduleView; dayNames: readonly string[]; kinds: ReadonlyArray<{ value: string; label: string }> }) {
  const [state, submit, pending] = useActionState<ConnectorState, FormData>(saveScheduleAction, START);
  const [every, setEvery] = useState(schedule.every);
  const [expect, setExpect] = useState(schedule.expect);
  return (
    <form onSubmit={sendWith(submit)} className="flex flex-col gap-5" data-testid="schedule-form">
      <HiddenField name="id" value={id} />
      {pull ? (
        <div className="flex flex-wrap items-end gap-3">
          <Select
            label="Londa goes to your server"
            name="every"
            value={every}
            onValueChange={setEvery}
            options={[{ value: "15m", label: "Every 15 minutes" }, { value: "60m", label: "Every hour" }, { value: "daily", label: "Once a day" }]}
            testId="schedule-every"
            className="w-full max-w-[260px]"
          />
          {every === "daily" ? <TextField label="At" name="at" type="time" defaultValue={schedule.at} className="w-[140px]" data-testid="schedule-at" /> : null}
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <Checkbox
          name="expect"
          checked={expect}
          onChange={(e) => setExpect(e.target.checked)}
          label="Tell the operator admins when files that are due have not come"
          hint="Londa writes to every operator admin, once for each due time, and says so here."
          data-testid="schedule-expect"
        />
        {expect ? (
          <div className="flex flex-col gap-4 border-l-2 border-rule pl-4">
            <fieldset>
              <legend className="text-[12px] font-medium tracking-[0.04em] text-ink-3 uppercase">Files are due on</legend>
              <div className="flex flex-wrap gap-x-5">
                {dayNames.map((day, i) => (
                  <Checkbox key={day} name="day" value={String(i)} defaultChecked={schedule.days.includes(i)} label={day} />
                ))}
              </div>
            </fieldset>
            <TextField label="By" name="by" type="time" defaultValue={schedule.by} className="w-[140px]" hint="South African time." data-testid="schedule-by" />
            <fieldset>
              <legend className="text-[12px] font-medium tracking-[0.04em] text-ink-3 uppercase">These files</legend>
              <div className="flex flex-wrap gap-x-5">
                {kinds.map((k) => (
                  <Checkbox key={k.value} name="kind" value={k.value} defaultChecked={schedule.kinds.includes(k.value)} label={k.label} />
                ))}
              </div>
            </fieldset>
          </div>
        ) : null}
      </div>
      <Select
        label="When some rows of a file cannot be read"
        name="unreadable"
        defaultValue={schedule.onUnreadable}
        options={[{ value: "hold", label: "Hold the file for a person to look at" }, { value: "commit", label: "Write the rest, set those rows aside and tell me" }]}
        testId="schedule-unreadable"
        className="w-full max-w-[420px]"
      />
      <div className="flex flex-col items-start gap-2">
        <Button type="submit" size="sm" variant="primary" disabled={pending} aria-busy={pending} data-testid="save-schedule">
          {pending ? "Saving" : "Save the schedule"}
        </Button>
        <Problem state={state} />
        <Done state={state} />
      </div>
    </form>
  );
}

export function PullForm({ id, details }: { id: string; details: { host: string; port: string; username: string; folder: string; auth: string; hasSecret: boolean; hostKey: string | null } }) {
  const [state, submit, pending] = useActionState<ConnectorState, FormData>(savePullAction, START);
  const [read, readKey, reading] = useActionState<ConnectorState, FormData>(readHostKeyAction, START);
  const [host, setHost] = useState(details.host);
  const [port, setPort] = useState(details.port);
  const [auth, setAuth] = useState(details.auth);
  // The key that goes with the server now typed: the one just read, or the saved one while the server is unchanged.
  const [readFor, setReadFor] = useState<string | null>(null);
  const [seenRead, setSeenRead] = useState<ConnectorState>(START);
  if (read !== seenRead) {
    setSeenRead(read);
    if (read.hostKey) setReadFor(`${host}:${port}`);
  }
  const unchanged = host === details.host && port === details.port;
  const hostKey = read.hostKey && readFor === `${host}:${port}` ? read.hostKey : unchanged ? details.hostKey : null;
  const fresh = Boolean(read.hostKey && readFor === `${host}:${port}`);
  return (
    <form onSubmit={sendWith(submit)} className="flex flex-col gap-4" data-testid="pull-form">
      <HiddenField name="id" value={id} />
      <HiddenField name="hostKey" value={hostKey ?? ""} />
      <div className="flex flex-wrap items-end gap-3">
        <TextField label="Server" name="host" value={host} onChange={(e) => setHost(e.target.value.trim())} autoComplete="off" placeholder="sftp.example.co.za" className="w-full max-w-[320px]" />
        <TextField label="Port" name="port" value={port} onChange={(e) => setPort(e.target.value.trim())} inputMode="numeric" autoComplete="off" className="w-[110px]" />
        <Button
          size="sm"
          disabled={reading || !host}
          aria-busy={reading}
          data-testid="read-host-key"
          onClick={() => {
            const form = new FormData();
            form.set("id", id);
            form.set("host", host);
            form.set("port", port);
            startTransition(() => readKey(form));
          }}
        >
          {reading ? "Reading" : "Read the server's key"}
        </Button>
      </div>
      {read.error ? <Problem state={read} /> : null}
      {hostKey ? (
        <div className="flex flex-col gap-1 rounded-tag border border-rule bg-sheet-2 px-3 py-2">
          <p className="text-[13px] text-ink-2">{fresh ? "The server showed this key just now:" : "The key recorded for this server:"}</p>
          <p className="font-mono text-[13px] break-all" data-testid="host-key">{hostKey}</p>
          <Checkbox name="confirmed" defaultChecked={!fresh} key={hostKey} label="This is our server's key" hint="Ask whoever looks after the server for its fingerprint and compare. Londa refuses any server that shows another key." data-testid="confirm-host-key" />
        </div>
      ) : (
        <p className="text-[13px] text-ink-2">Read the server&apos;s key before saving, so Londa knows it is talking to your server and no other.</p>
      )}
      <div className="flex flex-wrap gap-3">
        <TextField label="User name" name="username" defaultValue={details.username} autoComplete="off" className="w-full max-w-[220px]" />
        <TextField label="Folder" name="folder" defaultValue={details.folder} autoComplete="off" className="w-full max-w-[320px]" hint="From the top, like /exports/londa." />
      </div>
      <Select label="Londa signs in with" name="auth" value={auth} onValueChange={setAuth} options={[{ value: "key", label: "A private key" }, { value: "password", label: "A password" }]} testId="pull-auth" className="w-full max-w-[220px]" />
      {auth === "key" ? (
        <TextArea label={details.hasSecret && details.auth === "key" ? "New private key · optional" : "Private key"} name="secret" rows={5} autoComplete="off" spellCheck={false} className="max-w-[560px] font-mono" hint="A key made only for Londa, with no passphrase, that may read this one folder. Kept encrypted and never shown again." />
      ) : (
        <TextField label={details.hasSecret && details.auth === "password" ? "New password · optional" : "Password"} name="secret" type="password" autoComplete="off" className="w-full max-w-[320px]" hint="Kept encrypted and never shown again." />
      )}
      <div className="flex flex-col items-start gap-2">
        <Button type="submit" size="sm" variant="primary" disabled={pending} aria-busy={pending} data-testid="save-pull">
          {pending ? "Saving" : "Save the server's details"}
        </Button>
        <Problem state={state} />
        <Done state={state} />
      </div>
    </form>
  );
}

export function TestPullButton({ id }: { id: string }) {
  return <ActionForm action={testPullAction} fields={{ id }} label="Test" working="Testing" testId="test-pull" />;
}

export function LookNowButton({ id }: { id: string }) {
  return <ActionForm action={lookNowAction} fields={{ id }} label="Look now" working="Asking" testId="look-now" />;
}

/** The fields that say which key a drop folder takes: one pasted, or one Londa makes. */
export function KeyFields({ who }: { who: string }) {
  const [make, setMake] = useState(false);
  return (
    <>
      <Checkbox name="make" checked={make} onChange={(e) => setMake(e.target.checked)} label="Have Londa make the key pair" hint={`Londa shows the private key once, for ${who} to keep, and keeps only the public half.`} data-testid="make-key" />
      {make ? null : (
        <TextArea label="Public key" name="publicKey" rows={3} autoComplete="off" spellCheck={false} className="font-mono" hint={`The public half of a key ${who} made: one line starting ssh-ed25519 or ssh-rsa. Never the private key.`} />
      )}
    </>
  );
}

/**
 * A dialog whose answer may be a private key Londa has just made. The key is shown once, in the
 * dialog, which then stays open until the person says they have it.
 */
export function KeyDialog({
  action, fields, button, buttonVariant = "secondary", title, description, save, testId, children,
}: {
  action: (state: ConnectorState, form: FormData) => Promise<ConnectorState>;
  fields: Record<string, string>;
  button: string;
  buttonVariant?: "primary" | "secondary" | "quiet";
  title: string;
  description: string;
  save: string;
  testId: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState(action, START);
  const [openedWith, setOpenedWith] = useState<ConnectorState>(START);
  const [seen, setSeen] = useState<ConnectorState>(START);
  if (state !== seen) {
    setSeen(state);
    if (state.ok && !state.privateKey) setOpen(false);
  }
  const shown = state === openedWith ? START : state;
  return (
    <div className="flex flex-col items-start gap-1">
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setOpenedWith(state);
        }}
      >
        <DialogTrigger asChild>
          <Button size="sm" variant={buttonVariant} data-testid={testId}>
            {button}
          </Button>
        </DialogTrigger>
        <DialogContent title={shown.privateKey ? "The private key, this once" : title} description={shown.privateKey ? "Copy all of it into a file now and keep it where only the sending system can read it. Londa has not kept it and cannot show it again. If it is lost, make a new key." : description}>
          {shown.privateKey ? (
            <div className="flex flex-col gap-4">
              <TextArea label="Private key" readOnly rows={8} value={shown.privateKey} spellCheck={false} className="font-mono" data-testid="private-key" onFocus={(e) => e.currentTarget.select()} />
              <div className="flex justify-end">
                <Button variant="primary" onClick={() => { setOpen(false); setOpenedWith(state); }} data-testid="private-key-kept">
                  I have saved it
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={sendWith(submit)} className="flex flex-col gap-4">
              {Object.entries(fields).map(([name, value]) => (
                <HiddenField key={name} name={name} value={value} />
              ))}
              {children}
              <Problem state={open ? (shown as ActState) : {}} />
              <div className="flex justify-end gap-2">
                <Button variant="quiet" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={pending} aria-busy={pending}>
                  {pending ? "Working" : save}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
      {!open && shown.done && !shown.privateKey ? <Done state={shown as ActState} /> : null}
    </div>
  );
}

export function ChangeKeyButton({ id, name }: { id: string; name: string }) {
  return (
    <KeyDialog
      action={changeDropKeyAction}
      fields={{ id }}
      button="Change the key"
      title={`A new key for ${name}`}
      description="The drop folder takes one key. The moment a new one is set, the old one stops working, so change the sending system's key at the same time."
      save="Set the new key"
      testId="change-key"
    >
      <KeyFields who="you" />
    </KeyDialog>
  );
}

export function AskConnectorButton() {
  return (
    <ActionDialog
      action={askConnectorAction}
      button="Ask for a connector"
      buttonVariant="primary"
      title="Ask Londa for a connector"
      description="A connector brings your files in without anyone uploading them. The platform owner sets it up, then you switch it on here and say when files are due."
      save="Send to the platform owner"
      working="Sending"
      testId="ask-connector"
    >
      <Select
        label="How the files reach Londa"
        name="kind"
        defaultValue="drop"
        options={[{ value: "drop", label: "Our system sends them to a folder Londa gives us (SFTP)" }, { value: "pull", label: "Londa fetches them from our own server (SFTP)" }]}
        testId="ask-kind"
      />
      <TextArea label="Which system sends the files, and who looks after it · required" name="note" maxLength={1000} hint="The platform owner reads this." />
    </ActionDialog>
  );
}
