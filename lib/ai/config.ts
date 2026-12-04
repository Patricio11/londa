// Which model answers, and with which key. Nothing here reads the database: the saved card on
// the Integrations page is read by lib/integrations/store.ts, which falls back to this.

export type AiProviderId = "openai" | "anthropic";

export const DEFAULT_MODEL: Record<AiProviderId, string> = { openai: "gpt-4.1-mini", anthropic: "claude-opus-5-5" };

export interface AiConfig {
  provider: AiProviderId | "fake";
  apiKey: string;
  model: string;
  /** Where the key came from, for the Integrations card. */
  source: "integrations" | "environment" | "fake";
}

/** The keys in the environment, as before the Integrations page: OPENAI_API_KEY first. LONDA_AI_FAKE=1 is the tests' stand-in. */
export function envAiConfig(): AiConfig | null {
  if (process.env.LONDA_AI_FAKE === "1") return { provider: "fake", apiKey: "", model: "fake", source: "fake" };
  if (process.env.OPENAI_API_KEY) return { provider: "openai", apiKey: process.env.OPENAI_API_KEY, model: process.env.OPENAI_MODEL || DEFAULT_MODEL.openai, source: "environment" };
  if (process.env.ANTHROPIC_API_KEY) return { provider: "anthropic", apiKey: process.env.ANTHROPIC_API_KEY, model: DEFAULT_MODEL.anthropic, source: "environment" };
  return null;
}
