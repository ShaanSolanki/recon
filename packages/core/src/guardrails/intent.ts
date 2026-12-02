import { z } from "zod";
import type { LlmProvider } from "../llm/index.js";
import { type Day, DaySchema, type Intent, IntentSchema, INTENTS } from "../types.js";

export interface Classification {
  intents: Intent[];
  day?: Day;
  branch?: string;
  systems: string[];
  classifier: "llm" | "rules";
  /** Set when the LLM classifier was tried and could not be used. */
  fallbackReason?: string;
}

const INTENT_RULES: Record<Intent, RegExp> = {
  release: /\b(releas\w*|ship\w*|deploy\w*|go(ing)? live|production|prod)\b/i,
  merge: /\b(merg\w*|pull request|pr|push(ing)? to (main|master))\b/i,
  change: /\b(fix\w*|chang\w*|patch\w*|updat\w*|refactor\w*|migrat\w*)\b/i,
  rollback: /\b(roll ?back|revert\w*)\b/i,
  incident: /\b(outage|incident|broken|paged|down)\b/i,
  question: /\?|\b(how|what|why|can i|should i)\b/i,
};

const SYSTEM_RULES: Record<string, RegExp> = {
  billing: /\b(billing|invoic\w*|payments?|stripe|charges?)\b/i,
  auth: /\b(auth\w*|login|sso|password reset)\b/i,
};

/** Deterministic classifier. Always runs, so Recon works offline and the LLM can only add tags. */
export function classifyWithRules(text: string): Omit<Classification, "classifier"> {
  const intents = INTENTS.filter((intent) => INTENT_RULES[intent].test(text));
  const dayWord = /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.exec(text)?.[1];
  const branch = /\b(main|master)\b/i.exec(text)?.[1]?.toLowerCase();
  const systems = Object.keys(SYSTEM_RULES).filter((system) => SYSTEM_RULES[system]?.test(text));
  return {
    intents,
    day: dayWord ? DaySchema.parse(dayWord) : undefined,
    branch: branch === "master" ? "main" : branch,
    systems,
  };
}

const LlmClassificationSchema = z.object({
  intents: z.array(IntentSchema),
  day: DaySchema.nullable(),
  branch: z.string().nullable(),
  systems: z.array(z.string()),
});

const CLASSIFY_SYSTEM = `You label developer questions for an internal tool. Reply with one JSON object and nothing else:
{"intents": string[], "day": string|null, "branch": string|null, "systems": string[]}
- intents: any of ${INTENTS.join(", ")}
- day: weekday the action is planned for, if the text says one
- branch: git branch named or implied (merging to main counts as "main")
- systems: lowercase system names touched, e.g. "billing", "auth"`;

function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object in reply");
  return JSON.parse(text.slice(start, end + 1));
}

const union = <T>(a: T[], b: T[]): T[] => [...new Set([...a, ...b])];

export async function classifyIntent(text: string, llm: LlmProvider): Promise<Classification> {
  const rules = classifyWithRules(text);
  if (!llm.canClassify) {
    return { ...rules, classifier: "rules", fallbackReason: `${llm.name} provider has no classifier` };
  }
  try {
    const reply = await llm.complete({ purpose: "classify", system: CLASSIFY_SYSTEM, prompt: text, maxTokens: 256 });
    const parsed = LlmClassificationSchema.parse(extractJson(reply));
    return {
      intents: union(rules.intents, parsed.intents),
      day: rules.day ?? parsed.day ?? undefined,
      branch: rules.branch ?? parsed.branch ?? undefined,
      systems: union(rules.systems, parsed.systems.map((s) => s.toLowerCase())),
      classifier: "llm",
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { ...rules, classifier: "rules", fallbackReason: `LLM classifier failed: ${reason}` };
  }
}
