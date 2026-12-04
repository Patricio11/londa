"use server";

// The Integrations page (ROADMAP.md Phase 10): configure a service, test it with a real call that
// says what worked or failed, and switch it on or off. A key is encrypted as it is saved and is
// never shown again. Every change and every test goes to Londa's audit log, never the key.

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { integrations } from "@/db/schema";
import { type AiConfig, type AiProviderId, DEFAULT_MODEL } from "@/lib/ai/config";
import { probeAi } from "@/lib/ai/probe";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { sendEmail } from "@/lib/email/send";
import { canHere } from "@/lib/guard/roles";
import { DEFAULT_FROM, getIntegration, type IntegrationId } from "@/lib/integrations/store";
import { hintOf, openSecret, sealSecret, secretsKeySet } from "@/lib/secrets";
import { getSession, type Session } from "@/lib/session";

export interface CardState {
  ok?: boolean;
  error?: string;
  done?: string;
}

const NAME: Record<IntegrationId, string> = { ai: "AI", email: "Email" };
const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

async function owner(): Promise<{ session: Session } | { error: string }> {
  const session = await getSession();
  if (!session) return { error: "That could not be done. Sign in again." };
  if (session.demo || !canHere(session.member.roles, "platform.integrations", session.org.kind)) {
    await logRefused(session, "Only the platform owner, signed in, sets up integrations.");
    return { error: "Only the platform owner, signed in, sets up integrations." };
  }
  return { session };
}

const cardId = (raw: string): IntegrationId | null => (raw === "ai" || raw === "email" ? raw : null);

export async function saveIntegrationAction(_: CardState, form: FormData): Promise<CardState> {
  const who = await owner();
  if ("error" in who) return who;
  const id = cardId(text(form, "id"));
  if (!id) return { error: "That is not an integration Londa has." };
  const key = text(form, "key");
  const existing = await getIntegration(id);

  let provider: string;
  let settings: Record<string, string>;
  if (id === "ai") {
    const p = text(form, "provider");
    if (p !== "openai" && p !== "anthropic") return { error: "Choose OpenAI or Anthropic." };
    provider = p;
    const model = text(form, "model") || DEFAULT_MODEL[p as AiProviderId];
    if (!/^[\w.:-]{2,80}$/.test(model)) return { error: "That is not a model name." };
    settings = { model };
  } else {
    provider = "resend";
    const from = text(form, "from") || DEFAULT_FROM;
    if (!/^[^<>]*<?[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>?$/.test(from)) return { error: "Write the sender as an address, or as a name and an address: Londa <no-reply@londaza.com>." };
    settings = { from };
  }
  // A changed provider needs its own key: the old one is for the old service.
  const providerChanged = existing ? existing.provider !== provider : false;
  if (!key && (!existing?.secretCipher || providerChanged)) return { error: "Paste the key. It is needed once, then kept encrypted." };
  if (key && !secretsKeySet()) return { error: "LONDA_SECRETS_KEY is not set in the environment, so no key can be kept. Set it, then save again." };
  if (key.length > 500) return { error: "That key is too long to be a key." };

  const now = getClock().now();
  const values = {
    provider,
    settings,
    ...(key ? { secretCipher: sealSecret(key), secretHint: hintOf(key) } : {}),
    // A new key or provider has not been tested, and starts off.
    ...(key || providerChanged ? { on: false, lastTestAt: null, lastTestOk: null, lastTestMessage: null } : {}),
    updatedAt: now,
    updatedByLabel: who.session.member.displayName,
  };
  if (existing) await db.update(integrations).set(values).where(eq(integrations.id, id));
  else await db.insert(integrations).values({ id, ...values, on: false });

  await logAccess({
    orgId: who.session.org.id,
    actor: who.session.member,
    action: "integration.saved",
    subject: { type: "integration", id: NAME[id] },
    reason: key ? `Saved with a new key ending ${hintOf(key)}.` : "Saved. The key was kept as it was.",
    meta: { provider, ...settings },
  });
  revalidatePath("/platform/integrations");
  return { ok: true, done: key ? "Saved. Test it, then switch it on." : "Saved." };
}

export async function testIntegrationAction(_: CardState, form: FormData): Promise<CardState> {
  const who = await owner();
  if ("error" in who) return who;
  const id = cardId(text(form, "id"));
  if (!id) return { error: "That is not an integration Londa has." };
  const row = await getIntegration(id);
  if (!row?.secretCipher) return { error: "Save a key first." };
  let key: string;
  try {
    key = openSecret(row.secretCipher);
  } catch {
    return { error: "The saved key cannot be opened with this environment's LONDA_SECRETS_KEY. Paste it again." };
  }

  let ok: boolean;
  let message: string;
  if (id === "ai") {
    const provider: AiProviderId = row.provider === "anthropic" ? "anthropic" : "openai";
    const config: AiConfig = process.env.LONDA_AI_FAKE === "1"
      ? { provider: "fake", apiKey: "", model: "fake", source: "fake" }
      : { provider, apiKey: key, model: row.settings.model || DEFAULT_MODEL[provider], source: "integrations" };
    const probe = await probeAi(config);
    ok = probe.ok;
    message = probe.message;
  } else {
    const to = who.session.user!.email;
    const sent = await sendEmail(
      { to, purpose: "test", subject: "A test from Londa", body: "This is a test from the Integrations page. If you can read it, Londa can send email." },
      { apiKey: key, from: row.settings.from || DEFAULT_FROM },
    );
    ok = sent.status === "sent";
    message = sent.status === "sent" ? `Resend accepted a test message to ${to}. Check that it arrived.` : sent.status === "failed" ? sent.error : "Not sent.";
  }

  await db.update(integrations).set({ lastTestAt: getClock().now(), lastTestOk: ok, lastTestMessage: message }).where(eq(integrations.id, id));
  await logAccess({ orgId: who.session.org.id, actor: who.session.member, action: "integration.tested", subject: { type: "integration", id: NAME[id] }, reason: message, meta: { ok } });
  revalidatePath("/platform/integrations");
  return ok ? { ok: true, done: message } : { error: message };
}

export async function switchIntegrationAction(_: CardState, form: FormData): Promise<CardState> {
  const who = await owner();
  if ("error" in who) return who;
  const id = cardId(text(form, "id"));
  if (!id) return { error: "That is not an integration Londa has." };
  const on = form.get("on") === "on";
  const row = await getIntegration(id);
  if (!row?.secretCipher) return { error: "Save a key first." };
  if (on && row.lastTestOk !== true) return { error: "Test it first. It switches on once a test has worked." };
  await db.update(integrations).set({ on, updatedAt: getClock().now(), updatedByLabel: who.session.member.displayName }).where(eq(integrations.id, id));
  await logAccess({ orgId: who.session.org.id, actor: who.session.member, action: "integration.switched", subject: { type: "integration", id: NAME[id] }, reason: on ? "Switched on" : "Switched off" });
  revalidatePath("/platform/integrations");
  return { ok: true };
}
