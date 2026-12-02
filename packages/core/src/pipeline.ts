import { randomUUID } from "node:crypto";
import { buildSystemPrompt, composeResponse, pickQuestions, safeBody, unmet } from "./behaviour.js";
import { resolveFacts } from "./guardrails/facts.js";
import { classifyIntent } from "./guardrails/intent.js";
import { matchPolicies } from "./guardrails/match.js";
import { postCheck } from "./guardrails/postcheck.js";
import { currentOnCall, type Knowledge, loadKnowledge } from "./knowledge.js";
import type { LlmProvider } from "./llm/index.js";
import { scanAndRedact } from "./safety.js";
import type { DecisionStore } from "./store.js";
import type { ContextInput, Decision, Facts, LayerEvent, Page, PolicyMatch } from "./types.js";

export interface ReconDeps {
  llm: LlmProvider;
  knowledge?: Knowledge;
  store?: DecisionStore;
  now?: () => Date;
}

export interface ReconRequest {
  text: string;
  context?: ContextInput;
  /** Where the call came from, e.g. "mcp:recon_ask". Shown in the UI. */
  via: string;
}

function relevantPages(knowledge: Knowledge, matches: PolicyMatch[], facts: Facts): Page[] {
  const fromPolicies = matches.flatMap((m) => {
    const policy = knowledge.policies.find((p) => p.id === m.policyId);
    return [...m.sources.map((s) => s.page), ...(policy?.context_pages ?? [])];
  });
  const byTag = [...knowledge.pages.values()]
    .filter((page) => page.tags.some((tag) => (facts.intents as string[]).includes(tag)))
    .map((page) => page.path);
  return [...new Set([...fromPolicies, ...byTag])].flatMap((path) => knowledge.pages.get(path) ?? []);
}

function describeFindings(findings: Record<string, number>): string {
  const parts = Object.entries(findings).map(([kind, count]) => `${count} ${kind}`);
  return parts.length > 0 ? `Redacted ${parts.join(", ")}` : "No secrets or personal data found";
}

export function createRecon(deps: ReconDeps) {
  const knowledge = deps.knowledge ?? loadKnowledge();
  const now = deps.now ?? (() => new Date());
  const onCall = currentOnCall(knowledge.pages);

  /** Steps 4 and 5: ask the LLM, then re-check its draft against the matched policies. */
  async function draftAnswer(
    text: string,
    matches: PolicyMatch[],
    action: Decision["action"],
    pages: Page[],
    events: LayerEvent[],
  ): Promise<{ body: string; bodyIsSteps: boolean }> {
    try {
      const draft = await deps.llm.complete({
        purpose: "answer",
        system: buildSystemPrompt(matches, pages),
        prompt: text,
        maxTokens: 1024,
        facts: { action, matches, onCall },
      });
      events.push({ layer: "llm", message: `Draft from ${deps.llm.name} (${draft.length} chars)`, data: { draft } });

      const check = postCheck(draft, matches, knowledge.policies);
      const summary = check.findings.map((f) => `${f.policyId} ${f.detail}`).join("; ");
      events.push({
        layer: "post-check",
        message:
          check.findings.length === 0
            ? "Draft is consistent with every matched policy"
            : `${check.contradicts ? "Rewrote" : "Amended"} draft: ${summary}`,
        data: { findings: check.findings },
      });
      if (check.contradicts) {
        const why = "Recon replaced the model's draft because it contradicted a Northwind rule.";
        return { body: safeBody(matches, onCall, why), bodyIsSteps: false };
      }
      return { body: [...check.missingLines, draft].join("\n"), bodyIsSteps: true };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      events.push({ layer: "llm", message: `Failed: ${reason}` });
      const why = "The model is unavailable, so here is what the handbook says.";
      return { body: safeBody(matches, onCall, why), bodyIsSteps: false };
    }
  }

  async function run(mode: Decision["mode"], request: ReconRequest): Promise<Decision> {
    const events: LayerEvent[] = [];
    const context = request.context ?? {};

    // 1. Safety: redact before any other layer or the LLM sees the text.
    const safety = scanAndRedact(request.text);
    const sensitive = Object.keys(safety.findings).length > 0;
    events.push({ layer: "safety", message: describeFindings(safety.findings), data: { findings: safety.findings } });

    // 2. Guardrails: classify, resolve facts, match policies in code.
    const classification = await classifyIntent(safety.text, deps.llm);
    events.push({
      layer: "guardrails",
      message: `Intent ${classification.intents.join(", ") || "none"} via ${classification.classifier} classifier`,
      data: { ...classification },
    });
    const facts = resolveFacts(context, classification, sensitive, now());
    events.push({
      layer: "guardrails",
      message: `Facts: day ${facts.day} (${facts.daySource}), branch ${facts.branch ?? "unknown"}, touches ${facts.touches.join(", ") || "nothing known"}, sign-off ${facts.has_signoff ? "yes" : "no"}`,
    });
    const { matches, action } = matchPolicies(knowledge.policies, facts);
    for (const match of matches) {
      events.push({
        layer: "guardrails",
        message: `${match.policyId}: ${match.satisfied ? "satisfied" : match.action} (${match.reason})`,
      });
    }
    events.push({ layer: "guardrails", message: `Decision: ${action}` });

    // 3. Behaviour: coach first. Pick the questions and the pages to ground on.
    const questions = pickQuestions(matches);
    const pages = relevantPages(knowledge, matches, facts);
    events.push({
      layer: "behaviour",
      message: `Asking ${questions.length} question(s); grounding on ${pages.map((p) => p.path).join(", ") || "no pages"}`,
    });

    // 4 and 5. LLM plus post-check, unless guardrails already settled it.
    let body: string;
    let bodyIsSteps = false;
    let called = false;
    if (mode === "check") {
      body = action === "allow" ? "This plan fits Northwind's written rules." : safeBody(matches, onCall, "Sort out the points above before you go ahead.");
      events.push({ layer: "llm", message: "Skipped: plan checks are decided by guardrails alone" });
    } else if (action === "block") {
      body = safeBody(matches, onCall, "No steps until the conditions above are met.");
      events.push({ layer: "llm", message: "Skipped: blocked, so the model is not asked for steps" });
    } else {
      called = true;
      ({ body, bodyIsSteps } = await draftAnswer(safety.text, matches, action, pages, events));
    }

    const decision: Decision = {
      id: randomUUID(),
      createdAt: now().toISOString(),
      via: request.via,
      mode,
      question: safety.text,
      context,
      facts,
      classifier: classification.classifier,
      events,
      matches,
      action,
      questions,
      needed: unmet(matches).map((m) => m.needed),
      answer: composeResponse({ action, matches, questions, body, bodyIsSteps }),
      llm: { provider: deps.llm.name, called },
    };
    deps.store?.append(decision);
    return decision;
  }

  return {
    policies: knowledge.policies,
    pages: knowledge.pages,
    ask: (request: ReconRequest) => run("ask", request),
    checkPlan: (request: ReconRequest) => run("check", request),
  };
}

export type Recon = ReturnType<typeof createRecon>;
