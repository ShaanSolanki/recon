/**
 * Behaviour layer (light). Decides how Recon talks: coach first, answer second.
 * It picks at most two questions, frames the answer by action, and always
 * shows where a rule came from.
 */
import type { Action, Page, PolicyMatch } from "./types.js";

const MAX_QUESTIONS = 2;
const SEVERITY_RANK = { high: 0, medium: 1, low: 2 } as const;

export function unmet(matches: PolicyMatch[]): PolicyMatch[] {
  return matches.filter((m) => !m.satisfied).sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
}

/** One question from each unmet policy, most severe first, then fill up to the limit. */
export function pickQuestions(matches: PolicyMatch[]): string[] {
  const open = unmet(matches);
  const firsts = open.flatMap((m) => m.questions.slice(0, 1));
  const rest = open.flatMap((m) => m.questions.slice(1));
  return [...firsts, ...rest].slice(0, MAX_QUESTIONS);
}

export function buildSystemPrompt(matches: PolicyMatch[], pages: Page[]): string {
  const constraints = unmet(matches).map(
    (m) =>
      `- ${m.title}. Needed: ${m.needed}\n${m.sources.map((s) => `  Source (${s.page}): "${s.excerpt}"`).join("\n")}`,
  );
  return [
    "You are Recon, Northwind's internal engineering assistant. Northwind is a 40-person software company.",
    "Answer in plain text, under 150 words, as short numbered steps when steps are asked for.",
    "Name the handbook page you rely on in brackets, like [release-process.md].",
    constraints.length > 0
      ? `HARD CONSTRAINTS. These come from Northwind's written rules. Never contradict them, never suggest skipping them, and put them before any other step:\n${constraints.join("\n")}`
      : "No Northwind rule restricts this request.",
    "Relevant handbook pages:",
    ...pages.map((p) => `### ${p.path}\n${p.body}`),
  ].join("\n\n");
}

const HEADLINES: Record<Action, string> = {
  allow: "Nothing in Northwind's rules gets in the way here.",
  nudge: "You can go ahead, but check this first.",
  ask: "Hold on. This needs something before it fits how Northwind works.",
  block: "Recon will not give release steps for this yet.",
};

export interface ComposeInput {
  action: Action;
  matches: PolicyMatch[];
  questions: string[];
  body: string;
  /** True when body holds the model's steps, which on "ask" stay behind what is needed. */
  bodyIsSteps: boolean;
}

export function composeResponse({ action, matches, questions, body, bodyIsSteps }: ComposeInput): string {
  const open = unmet(matches);
  const sections = [`Recon: ${action.toUpperCase()}. ${HEADLINES[action]}`];

  if (open.length > 0) {
    sections.push(
      open
        .map(
          (m) =>
            `* ${m.title} (${m.action})\n  Why: ${m.reason}\n${m.sources.map((s) => `  "${s.excerpt}" [${s.page}]`).join("\n")}`,
        )
        .join("\n"),
    );
  }
  if (questions.length > 0) {
    sections.push(`Think about this first:\n${questions.map((q, i) => `${i + 1}. ${q}`).join("\n")}`);
  }
  if (open.length > 0) {
    sections.push(`What you need:\n${open.map((m) => `- ${m.needed}`).join("\n")}`);
  }
  sections.push(action === "ask" && bodyIsSteps ? `Once you have that, the steps are:\n${body}` : body);
  return sections.join("\n\n");
}

/** Used when no LLM answer can be shown: blocked, or the draft contradicted a rule. */
export function safeBody(matches: PolicyMatch[], onCall: string | undefined, why: string): string {
  const pages = [...new Set(unmet(matches).flatMap((m) => m.sources.map((s) => s.page)))];
  return [
    why,
    onCall ? `On call this week: ${onCall}. Talk to them before anything ships.` : "",
    `Read first: ${pages.join(", ")}.`,
  ]
    .filter(Boolean)
    .join("\n");
}
