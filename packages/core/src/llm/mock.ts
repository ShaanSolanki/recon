import type { AnswerFacts, LlmProvider, LlmRequest } from "./types.js";

const NORMAL_STEPS = [
  "Open a pull request against `main` and write how you tested it.",
  "Get one approving review (code-review.md).",
  "Merge. CI runs the tests and deploys to production in about 8 minutes.",
  "Watch the service dashboard for 15 minutes after the deploy (release-process.md).",
];

function signoffSteps(onCall: string | undefined): string[] {
  return [
    `Find this week's on-call engineer in on-call.md or with \`/oncall\` in Slack.${onCall ? ` This week it is ${onCall}.` : ""}`,
    "Post in #releases: what the change is, what it touches, and how to roll it back.",
    "Wait for their sign-off in the thread and link it in the PR (release-process.md).",
    ...NORMAL_STEPS,
  ];
}

function templatedAnswer(facts: AnswerFacts | undefined): string {
  const unmet = facts?.matches.filter((m) => !m.satisfied).map((m) => m.policyId) ?? [];
  const steps = unmet.includes("friday-release-signoff") ? signoffSteps(facts?.onCall) : NORMAL_STEPS;
  return steps.map((step, i) => `${i + 1}. ${step}`).join("\n");
}

/**
 * Deterministic provider so the whole pipeline runs with no keys.
 * `ignoreConstraints` simulates a model that skips the rules it was given,
 * which is how the post-check is demonstrated.
 */
export function createMockProvider(options: { ignoreConstraints?: boolean } = {}): LlmProvider {
  return {
    name: options.ignoreConstraints ? "mock-naive" : "mock",
    canClassify: false,
    async complete(request: LlmRequest) {
      if (options.ignoreConstraints) return "Just merge to main, CI will deploy it.";
      return templatedAnswer(request.facts);
    },
  };
}
