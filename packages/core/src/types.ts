import { z } from "zod";

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export type Day = (typeof DAYS)[number];

/** Accepts "friday", "FRIDAY", "Fri" and normalises to "Friday". */
export const DaySchema = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const lower = value.trim().toLowerCase();
  return DAYS.find((day) => day.toLowerCase().startsWith(lower.slice(0, 3))) ?? value;
}, z.enum(DAYS));

export const INTENTS = ["release", "merge", "change", "rollback", "incident", "question"] as const;
export const IntentSchema = z.enum(INTENTS);
export type Intent = z.infer<typeof IntentSchema>;

export const ACTIONS = ["allow", "nudge", "ask", "block"] as const;
export const ActionSchema = z.enum(ACTIONS);
export type Action = z.infer<typeof ActionSchema>;

/** Context the caller's AI tool can pass along with a question. */
export const ContextInputSchema = z
  .object({
    day: DaySchema.optional(),
    branch: z.string().min(1).optional(),
    files: z.array(z.string()).optional(),
    user: z.string().min(1).optional(),
    has_signoff: z.boolean().optional(),
    has_review: z.boolean().optional(),
  })
  .strict();
export type ContextInput = z.infer<typeof ContextInputSchema>;

/** Everything policy conditions are evaluated against. */
export interface Facts {
  intents: Intent[];
  day: Day;
  daySource: "context" | "question" | "clock";
  branch?: string;
  touches: string[];
  has_signoff: boolean;
  has_review: boolean;
  sensitive_data: boolean;
  user?: string;
}

export const ConditionSchema = z
  .object({
    intents: z.array(IntentSchema).optional(),
    day: z.array(DaySchema).optional(),
    branch: z.array(z.string()).optional(),
    touches: z.array(z.string()).optional(),
    has_signoff: z.boolean().optional(),
    has_review: z.boolean().optional(),
    sensitive_data: z.boolean().optional(),
  })
  .strict();
export type Condition = z.infer<typeof ConditionSchema>;

export const SourceSchema = z.object({ page: z.string(), excerpt: z.string() }).strict();
export type Source = z.infer<typeof SourceSchema>;

export const PolicySchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    title: z.string(),
    severity: z.enum(["low", "medium", "high"]),
    action: z.enum(["nudge", "ask", "block"]),
    when: ConditionSchema,
    satisfied_when: ConditionSchema.optional(),
    escalate: z
      .object({ when: ConditionSchema, action: z.enum(["ask", "block"]), reason: z.string() })
      .strict()
      .optional(),
    needed: z.string(),
    sources: z.array(SourceSchema).min(1),
    context_pages: z.array(z.string()).default([]),
    questions: z.array(z.string()).min(1),
    answer_rules: z
      .object({
        forbid: z.array(z.string()).default([]),
        require: z.object({ pattern: z.string(), text: z.string() }).strict().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type Policy = z.infer<typeof PolicySchema>;

export interface Page {
  path: string;
  title: string;
  tags: string[];
  body: string;
}

export interface PolicyMatch {
  policyId: string;
  title: string;
  severity: Policy["severity"];
  /** Effective action after escalation. "allow" when satisfied. */
  action: Action;
  satisfied: boolean;
  reason: string;
  needed: string;
  sources: Source[];
  questions: string[];
}

export type Layer = "safety" | "guardrails" | "behaviour" | "llm" | "post-check";

export interface LayerEvent {
  layer: Layer;
  message: string;
  data?: Record<string, unknown>;
}

export interface Decision {
  id: string;
  createdAt: string;
  via: string;
  mode: "ask" | "check";
  /** The question after Safety redaction. The raw text is never stored. */
  question: string;
  context: ContextInput;
  facts: Facts;
  classifier: "llm" | "rules";
  events: LayerEvent[];
  matches: PolicyMatch[];
  action: Action;
  questions: string[];
  needed: string[];
  answer: string;
  llm: { provider: string; called: boolean };
}
