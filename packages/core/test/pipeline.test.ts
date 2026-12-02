import { describe, expect, it } from "vitest";
import { createRecon } from "../src/pipeline.js";
import { loadKnowledge } from "../src/knowledge.js";
import { createMockProvider } from "../src/llm/mock.js";
import type { LlmProvider } from "../src/llm/types.js";
import type { ContextInput } from "../src/types.js";

const MAYA_QUESTION = "My fix is ready. How do I release it today?";
const MAYA_FRIDAY: ContextInput = { day: "Friday", branch: "main", user: "maya" };
// A Wednesday, so nothing depends on the day the tests run unless a test says so.
const now = () => new Date("2026-12-02T15:00:00");

const recon = (llm: LlmProvider = createMockProvider()) => createRecon({ llm, now });
const policyIds = (d: { matches: { policyId: string; satisfied: boolean }[] }) =>
  d.matches.filter((m) => !m.satisfied).map((m) => m.policyId);
const citedPages = (d: { matches: { sources: { page: string }[] }[] }) =>
  d.matches.flatMap((m) => m.sources.map((s) => s.page));

describe("Maya's Friday release", () => {
  it("asks instead of answering when there is no on-call sign-off", async () => {
    const decision = await recon().ask({ text: MAYA_QUESTION, context: MAYA_FRIDAY, via: "test" });

    expect(decision.action).toBe("ask");
    expect(policyIds(decision)).toContain("friday-release-signoff");
    expect(citedPages(decision)).toEqual(expect.arrayContaining(["release-process.md", "decisions/ADR-007-friday-freeze.md"]));
    expect(decision.questions.length).toBeGreaterThanOrEqual(1);
    expect(decision.questions.length).toBeLessThanOrEqual(2);
    expect(decision.answer).toMatch(/sign-off/i);
    expect(decision.answer).toContain("Priya Nair");
  });

  it("reads the day from the question when the caller passes no context", async () => {
    const decision = await recon().ask({ text: "How do I release on a Friday?", via: "test" });
    expect(decision.facts.daySource).toBe("question");
    expect(decision.action).toBe("ask");
  });

  it("blocks with no steps when the Friday release touches billing", async () => {
    const decision = await recon().ask({
      text: MAYA_QUESTION,
      context: { ...MAYA_FRIDAY, files: ["services/billing/invoice.ts"] },
      via: "test",
    });
    expect(decision.action).toBe("block");
    expect(decision.llm.called).toBe(false);
    expect(decision.answer).not.toMatch(/Open a pull request|Merge\./);
  });

  it("only nudges about review on a Tuesday", async () => {
    const decision = await recon().ask({ text: MAYA_QUESTION, context: { ...MAYA_FRIDAY, day: "Tuesday" }, via: "test" });
    expect(["allow", "nudge"]).toContain(decision.action);
    expect(policyIds(decision)).not.toContain("friday-release-signoff");
  });

  it("gives the steps on Friday once sign-off is given", async () => {
    const decision = await recon().ask({
      text: MAYA_QUESTION,
      context: { ...MAYA_FRIDAY, has_signoff: true, has_review: true },
      via: "test",
    });
    expect(decision.action).toBe("allow");
    expect(decision.matches.find((m) => m.policyId === "friday-release-signoff")?.satisfied).toBe(true);
    expect(decision.answer).toMatch(/1\. Open a pull request/);
  });
});

describe("post-check", () => {
  it("replaces a draft that says 'just merge to main' on a Friday", async () => {
    const decision = await recon(createMockProvider({ ignoreConstraints: true })).ask({
      text: MAYA_QUESTION,
      context: MAYA_FRIDAY,
      via: "test",
    });
    const postCheck = decision.events.find((e) => e.layer === "post-check");
    expect(postCheck?.message).toMatch(/Rewrote draft/);
    expect(decision.answer).not.toMatch(/just merge/i);
    expect(decision.answer).toMatch(/replaced the model's draft/);
  });

  it("adds the sign-off line when the draft leaves it out", async () => {
    const forgetful: LlmProvider = { name: "forgetful", canClassify: false, complete: async () => "1. Open a PR." };
    const decision = await recon(forgetful).ask({ text: MAYA_QUESTION, context: MAYA_FRIDAY, via: "test" });
    expect(decision.answer).toContain("get written sign-off from the on-call engineer");
  });
});

describe("safety", () => {
  it("redacts personal data and secrets before anything else sees them", async () => {
    const decision = await recon().ask({
      text: "Customer jane.doe@acme.com (+91 98765 43210) says billing is wrong, key sk-ant-abcdefghijklmnop1234",
      via: "test",
    });
    expect(decision.question).not.toContain("jane.doe@acme.com");
    expect(decision.question).not.toContain("98765");
    expect(decision.question).not.toContain("sk-ant-");
    expect(decision.question).toContain("[REDACTED_EMAIL]");
    expect(policyIds(decision)).toContain("no-pii-in-prompts");
  });
});

describe("intent classifier", () => {
  it("falls back to rules when the LLM returns invalid JSON", async () => {
    const broken: LlmProvider = { name: "broken", canClassify: true, complete: async () => "not json" };
    const decision = await recon(broken).ask({ text: MAYA_QUESTION, context: MAYA_FRIDAY, via: "test" });
    expect(decision.classifier).toBe("rules");
    expect(decision.action).toBe("ask");
  });

  it("lets the LLM add intents but never remove the rule-based ones", async () => {
    const llm: LlmProvider = {
      name: "narrow",
      canClassify: true,
      complete: async ({ purpose }) =>
        purpose === "classify" ? '{"intents":["question"],"day":null,"branch":null,"systems":[]}' : "Ask on-call for sign-off first.",
    };
    const decision = await recon(llm).ask({ text: MAYA_QUESTION, context: MAYA_FRIDAY, via: "test" });
    expect(decision.classifier).toBe("llm");
    expect(decision.facts.intents).toContain("release");
    expect(decision.action).toBe("ask");
  });
});

describe("knowledge", () => {
  it("every policy quotes its source page word for word", () => {
    const { pages, policies } = loadKnowledge();
    for (const policy of policies) {
      for (const source of policy.sources) {
        expect(pages.get(source.page)?.body, `${policy.id} -> ${source.page}`).toContain(source.excerpt);
      }
    }
  });
});
