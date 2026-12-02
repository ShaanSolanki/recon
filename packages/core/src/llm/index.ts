import { createAnthropicProvider } from "./anthropic.js";
import { createClaudeCliProvider } from "./claude-cli.js";
import { createMockProvider } from "./mock.js";
import type { LlmProvider } from "./types.js";

export type { AnswerFacts, LlmProvider, LlmRequest } from "./types.js";
export { createMockProvider } from "./mock.js";

/** Picks the provider from RECON_LLM. Defaults to the mock so reviewers need no keys. */
export function createLlmFromEnv(env: NodeJS.ProcessEnv = process.env): LlmProvider {
  switch (env.RECON_LLM ?? "mock") {
    case "mock":
      return createMockProvider();
    case "claude-cli":
      return createClaudeCliProvider(env.RECON_CLAUDE_BIN);
    case "anthropic":
      return createAnthropicProvider(env.ANTHROPIC_API_KEY);
    default:
      throw new Error(`Unknown RECON_LLM "${env.RECON_LLM}". Use mock, claude-cli or anthropic.`);
  }
}
