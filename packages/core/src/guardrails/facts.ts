import { type ContextInput, DAYS, type Facts } from "../types.js";
import type { Classification } from "./intent.js";

/** Systems a change touches, read from file paths like services/billing/invoice.ts. */
function systemsFromFiles(files: string[]): string[] {
  const known = ["billing", "auth"];
  return known.filter((system) => files.some((file) => file.toLowerCase().includes(system)));
}

/**
 * Merges what the caller told us with what the question says.
 * Precedence: explicit context, then the question text, then the clock.
 */
export function resolveFacts(
  context: ContextInput,
  classification: Classification,
  sensitiveData: boolean,
  now: Date,
): Facts {
  const clockDay = DAYS[(now.getDay() + 6) % 7]!;
  const day = context.day ?? classification.day ?? clockDay;
  const daySource = context.day ? "context" : classification.day ? "question" : "clock";
  return {
    intents: classification.intents,
    day,
    daySource,
    branch: context.branch ?? classification.branch,
    touches: [...new Set([...classification.systems, ...systemsFromFiles(context.files ?? [])])],
    has_signoff: context.has_signoff ?? false,
    has_review: context.has_review ?? false,
    sensitive_data: sensitiveData,
    user: context.user,
  };
}
