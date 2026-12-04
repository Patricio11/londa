"use client";

import { sendWith } from "@/lib/send-form";
import { useActionState } from "react";
import { encode } from "uqr";
import { confirmTwoFactorAction, startTwoFactorAction, type FormState, type SetupState } from "@/app/(auth)/actions";
import { Problem } from "@/components/auth/AuthForms";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";

/** The code to scan. Always black on white, with a quiet margin, whatever the theme: that is what a phone camera reads. */
function QrCode({ text }: { text: string }) {
  const { data, size } = encode(text, { border: 4 }); // Four cells of white all round, as the QR standard asks.
  const cells: string[] = [];
  data.forEach((row, y) => row.forEach((on, x) => (on ? cells.push(`M${x} ${y}h1v1h-1z`) : null)));
  return (
    <svg role="img" aria-label="A code to scan with your authenticator app" viewBox={`0 0 ${size} ${size}`} width={200} height={200} className="rounded-panel border border-rule-strong" shapeRendering="crispEdges" data-testid="totp-qr">
      <rect width={size} height={size} fill="#ffffff" />
      <path d={cells.join("")} fill="#000000" />
    </svg>
  );
}

const SETUP_START: SetupState = {};
const CONFIRM_START: FormState = {};

export function TwoFactorSetup({ required }: { required: boolean }) {
  const [setup, start, starting] = useActionState(startTwoFactorAction, SETUP_START);
  const [confirm, check, checking] = useActionState(confirmTwoFactorAction, CONFIRM_START);

  if (!setup.uri) {
    return (
      <form onSubmit={sendWith(start)} className="flex flex-col gap-4" data-testid="two-factor-start">
        <p className="text-ink-2">
          {required
            ? "Your role reads why players are held back, signs evidence or manages staff, so signing in asks for a code from an app on your phone as well as your password."
            : "Signing in can ask for a code from an app on your phone as well as your password."}{" "}
          Any authenticator app works: Google Authenticator, Microsoft Authenticator, 1Password and others.
        </p>
        <TextField label="Your password" name="password" type="password" autoComplete="current-password" required autoFocus hint="Asked again before anything about signing in changes." />
        <Problem error={setup.error} />
        <Button type="submit" variant="primary" disabled={starting} aria-busy={starting} data-testid="two-factor-begin" className="self-start">
          {starting ? "Setting up" : "Set up the app"}
        </Button>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <h2 className="text-[15px] font-semibold">1. Scan this with the app</h2>
        <QrCode text={setup.uri} />
        <p className="text-[13px] text-ink-2">
          Cannot scan? Type this key into the app instead:{" "}
          <code className="font-mono text-[13px] break-all text-ink" data-testid="totp-secret">
            {setup.secret}
          </code>
        </p>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-[15px] font-semibold">2. Keep these backup codes</h2>
        <p className="text-[13px] text-ink-2">
          If you lose your phone, each of these lets you sign in once. Print them or keep them somewhere safe. They are shown only now.
        </p>
        <ul className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-panel border border-rule bg-sheet p-4 font-mono text-[14px]" data-testid="backup-codes">
          {setup.backupCodes?.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </section>
      <form onSubmit={sendWith(check)} className="flex flex-col gap-4" data-testid="two-factor-confirm">
        <h2 className="text-[15px] font-semibold">3. Write the code the app shows now</h2>
        <TextField label="Six-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required />
        <Problem error={confirm.error} />
        <Button type="submit" variant="primary" disabled={checking} aria-busy={checking} data-testid="two-factor-finish" className="self-start">
          {checking ? "Checking" : "Switch it on"}
        </Button>
      </form>
    </div>
  );
}
