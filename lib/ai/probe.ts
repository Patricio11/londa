// The Integrations page's Test for a model: one real call that asks only whether the key and the
// model are good. It sends no question and no data, and spends no tokens.

import Anthropic from "@anthropic-ai/sdk";
import type { AiConfig } from "@/lib/ai/config";

export type Probe = { ok: true; message: string } | { ok: false; message: string };

export async function probeAi(config: AiConfig): Promise<Probe> {
  if (config.provider === "fake") return { ok: true, message: "The tests' stand-in answered. No model was called." };
  try {
    if (config.provider === "openai") {
      const response = await fetch(`https://api.openai.com/v1/models/${encodeURIComponent(config.model)}`, {
        headers: { authorization: `Bearer ${config.apiKey}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (response.ok) return { ok: true, message: `OpenAI accepted the key, and ${config.model} is there.` };
      if (response.status === 401) return { ok: false, message: "OpenAI refused the key." };
      if (response.status === 404) return { ok: false, message: `OpenAI accepted the key, but has no model called ${config.model}.` };
      return { ok: false, message: `OpenAI answered ${response.status}.` };
    }
    const client = new Anthropic({ apiKey: config.apiKey, timeout: 15_000, maxRetries: 0 });
    await client.models.retrieve(config.model);
    return { ok: true, message: `Anthropic accepted the key, and ${config.model} is there.` };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return { ok: false, message: "Anthropic refused the key." };
    if (e instanceof Anthropic.NotFoundError) return { ok: false, message: `Anthropic accepted the key, but has no model called ${config.model}.` };
    if (e instanceof Anthropic.APIError && e.status) return { ok: false, message: `Anthropic answered ${e.status}.` };
    return { ok: false, message: e instanceof Error && e.name === "TimeoutError" ? "No answer within 15 seconds." : "The service could not be reached." };
  }
}
