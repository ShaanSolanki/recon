import type { Action, PolicyMatch } from "../types.js";

/**
 * Structured version of what the prompt says. Real models read `system` and
 * `prompt`; the mock provider builds its templated answer from this instead.
 */
export interface AnswerFacts {
  action: Action;
  matches: PolicyMatch[];
  onCall?: string;
}

export interface LlmRequest {
  purpose: "classify" | "answer";
  system: string;
  prompt: string;
  maxTokens: number;
  facts?: AnswerFacts;
}

export interface LlmProvider {
  readonly name: string;
  /** False for the mock: it cannot classify free text, so the rules classifier is used. */
  readonly canClassify: boolean;
  complete(request: LlmRequest): Promise<string>;
}
