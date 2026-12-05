// Every email Londa writes goes through here and is written down in email_log. With the email
// service switched on (Resend, on the Integrations page) it is sent. With it off it is kept and
// not sent, and the log says so: nothing pretends to have gone out.

import { db } from "@/db/client";
import { emailLog } from "@/db/schema";
import { getClock } from "@/lib/clock";
import { emailConfig, type EmailConfig } from "@/lib/integrations/store";

export type EmailPurpose = "invite" | "reset" | "verify" | "test" | "connector" | "weekly" | "pack" | "billing";

export interface Email {
  to: string;
  subject: string;
  body: string;
  purpose: EmailPurpose;
}

export type Sent = { status: "kept" } | { status: "sent"; id: string } | { status: "failed"; error: string };

/** One message through Resend's API. The answer is read in words: what worked, or what failed. */
export async function sendWithResend(config: EmailConfig, email: Omit<Email, "purpose">): Promise<Sent> {
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({ from: config.from, to: [email.to], subject: email.subject, text: email.body }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!response.ok) return { status: "failed", error: `Resend answered ${response.status}${body.message ? `: ${body.message}` : ""}` };
    return { status: "sent", id: body.id ?? "" };
  } catch (e) {
    return { status: "failed", error: e instanceof Error && e.name === "TimeoutError" ? "Resend did not answer within 15 seconds." : "Resend could not be reached." };
  }
}

export async function sendEmail(email: Email, config?: EmailConfig | null): Promise<Sent> {
  const service = config === undefined ? await emailConfig() : config;
  const sent: Sent = service ? await sendWithResend(service, email) : { status: "kept" };
  await db.insert(emailLog).values({
    to: email.to.toLowerCase(),
    subject: email.subject,
    // Once the email has gone, the link in it is the recipient's alone: the log keeps the words, not the way in.
    body: sent.status === "sent" ? email.body.replace(/https?:\/\/\S+/g, "[the link, sent in the email and not kept here]") : email.body,
    purpose: email.purpose,
    status: sent.status,
    providerMessageId: sent.status === "sent" ? sent.id : null,
    error: sent.status === "failed" ? sent.error : null,
    createdAt: getClock().now(),
  });
  return sent;
}
