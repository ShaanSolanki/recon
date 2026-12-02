import Anthropic from "@anthropic-ai/sdk";
import type { LlmProvider, LlmRequest } from "./types.js";

const MODEL = "claude-sonnet-5-5";

export function createAnthropicProvider(apiKey = process.env.ANTHROPIC_API_KEY): LlmProvider {
  if (!apiKey) throw new Error("RECON_LLM=anthropic needs ANTHROPIC_API_KEY");
  const client = new Anthropic({ apiKey });
  return {
    name: "anthropic",
    canClassify: true,
    async complete(request: LlmRequest) {
      const response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: request.maxTokens,
        system: request.system,
        messages: [{ role: "user", content: request.prompt }],
        output_config: { effort: "low" },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      });
      if (response.stop_reason === "refusal") throw new Error("model declined the request");
      return response.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n");
    },
  };
}
