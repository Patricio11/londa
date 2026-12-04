// The services Londa calls, as the platform owner set them on the Integrations page. One row per
// card. A key is opened only here, at the moment of a call, and never sent to a screen.

import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { integrations } from "@/db/schema";
import { type AiConfig, type AiProviderId, DEFAULT_MODEL, envAiConfig } from "@/lib/ai/config";
import { openSecret } from "@/lib/secrets";

export type IntegrationId = "ai" | "email";
export const DEFAULT_FROM = "Londa <no-reply@londaza.com>";

export type IntegrationRow = typeof integrations.$inferSelect;

export async function getIntegration(id: IntegrationId): Promise<IntegrationRow | null> {
  const [row] = await db.select().from(integrations).where(eq(integrations.id, id)).limit(1);
  return row ?? null;
}

function opened(row: IntegrationRow): string | null {
  if (!row.secretCipher) return null;
  try {
    return openSecret(row.secretCipher);
  } catch {
    return null;
  }
}

/**
 * Which model answers. A saved, switched-on card wins. With none, the keys in the environment
 * still work, as they did before the Integrations page (OPENAI_API_KEY first). Null: no model.
 */
export async function aiConfig(): Promise<AiConfig | null> {
  if (process.env.LONDA_AI_FAKE === "1") return envAiConfig();
  const row = await getIntegration("ai");
  if (row) {
    if (!row.on) return null;
    const key = opened(row);
    const provider: AiProviderId = row.provider === "anthropic" ? "anthropic" : "openai";
    if (key) return { provider, apiKey: key, model: row.settings.model || DEFAULT_MODEL[provider], source: "integrations" };
    return null;
  }
  return envAiConfig();
}

export interface EmailConfig {
  apiKey: string;
  from: string;
}

/** The email service, when one is saved and switched on. Null: email is kept, not sent. */
export async function emailConfig(): Promise<EmailConfig | null> {
  const row = await getIntegration("email");
  if (!row?.on) return null;
  const key = opened(row);
  return key ? { apiKey: key, from: row.settings.from || DEFAULT_FROM } : null;
}
