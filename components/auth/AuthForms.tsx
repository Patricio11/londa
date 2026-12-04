"use client";

import { sendWith } from "@/lib/send-form";
import Link from "next/link";
import { useActionState, useState } from "react";
import { acceptInviteAction, forgotPasswordAction, resetPasswordAction, signInAction, verifyCodeAction, type FormState } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/Button";
import { HiddenField } from "@/components/ui/HiddenField";
import { TextField } from "@/components/ui/TextField";

const START: FormState = {};

export function Problem({ error }: { error?: string }) {
  return error ? (
    <p role="alert" className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium">
      {error}
    </p>
  ) : null;
}

function Submit({ pending, children, working, testId }: { pending: boolean; children: string; working: string; testId?: string }) {
  return (
    <Button type="submit" variant="primary" disabled={pending} aria-busy={pending} data-testid={testId} className="self-start">
      {pending ? working : children}
    </Button>
  );
}

export function SignInForm() {
  const [state, action, pending] = useActionState(signInAction, START);
  return (
    <form onSubmit={sendWith(action)} className="flex flex-col gap-4" data-testid="sign-in-form">
      <TextField label="Email" name="email" type="email" autoComplete="username" required autoFocus />
      <TextField label="Password" name="password" type="password" autoComplete="current-password" required />
      <Problem error={state.error} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Submit pending={pending} working="Signing in" testId="sign-in">
          Sign in
        </Submit>
        <Link href="/forgot-password" className="text-[13px] text-blue underline underline-offset-2">
          Forgot your password?
        </Link>
      </div>
    </form>
  );
}

export function CodeForm({ backup }: { backup: boolean }) {
  const [state, action, pending] = useActionState(verifyCodeAction, START);
  return (
    <form onSubmit={sendWith(action)} className="flex flex-col gap-4" data-testid="code-form">
      <HiddenField name="kind" value={backup ? "backup" : "totp"} />
      {backup ? (
        <TextField label="Backup code" name="code" autoComplete="one-time-code" required autoFocus hint="One of the codes you kept when you set up the app. Each works once." />
      ) : (
        <TextField label="Code from your authenticator app" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7} required autoFocus />
      )}
      <Problem error={state.error} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Submit pending={pending} working="Checking" testId="verify-code">
          Continue
        </Submit>
        <Link href={backup ? "/sign-in/code" : "/sign-in/code?backup=1"} className="text-[13px] text-blue underline underline-offset-2">
          {backup ? "Use the app instead" : "Use a backup code instead"}
        </Link>
      </div>
    </form>
  );
}

export function ForgotForm() {
  const [state, action, pending] = useActionState(forgotPasswordAction, START);
  if (state.done) {
    return (
      <p role="status" className="text-ink-2" data-testid="reset-sent">
        {state.done}
      </p>
    );
  }
  return (
    <form onSubmit={sendWith(action)} className="flex flex-col gap-4">
      <TextField label="Email" name="email" type="email" autoComplete="username" required autoFocus />
      <Problem error={state.error} />
      <Submit pending={pending} working="Sending" testId="send-reset">
        Email me a link
      </Submit>
    </form>
  );
}

export function NewPasswordFields({ min }: { min: number }) {
  return (
    <>
      <TextField label="New password" name="password" type="password" autoComplete="new-password" minLength={min} required hint={`At least ${min} characters. A sentence you will remember works well.`} />
      <TextField label="The same password again" name="confirm" type="password" autoComplete="new-password" minLength={min} required />
    </>
  );
}

export function ResetForm({ token, min }: { token: string; min: number }) {
  const [state, action, pending] = useActionState(resetPasswordAction, START);
  return (
    <form onSubmit={sendWith(action)} className="flex flex-col gap-4">
      <HiddenField name="token" value={token} />
      <NewPasswordFields min={min} />
      <Problem error={state.error} />
      <Submit pending={pending} working="Saving" testId="save-password">
        Save the new password
      </Submit>
    </form>
  );
}

export function AcceptInviteForm({ token, email, min }: { token: string; email: string; min: number }) {
  const [state, action, pending] = useActionState(acceptInviteAction, START);
  const [name, setName] = useState("");
  return (
    <form onSubmit={sendWith(action)} className="flex flex-col gap-4" data-testid="accept-form">
      <HiddenField name="token" value={token} />
      <TextField label="Email" value={email} readOnly hint="The invitation was sent here. It is the address you will sign in with." />
      <TextField label="Your name" name="name" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} hint="As your colleagues know you. It appears on everything you do in Londa." />
      <NewPasswordFields min={min} />
      <Problem error={state.error} />
      <Submit pending={pending} working="Joining" testId="accept-invite">
        Join
      </Submit>
    </form>
  );
}

export function AcceptAsSignedInForm({ token, orgName }: { token: string; orgName: string }) {
  const [state, action, pending] = useActionState(acceptInviteAction, START);
  return (
    <form onSubmit={sendWith(action)} className="flex flex-col gap-4" data-testid="accept-form">
      <HiddenField name="token" value={token} />
      <HiddenField name="as" value="signed-in" />
      <Problem error={state.error} />
      <Submit pending={pending} working="Joining" testId="accept-invite">
        {`Join ${orgName}`}
      </Submit>
    </form>
  );
}
