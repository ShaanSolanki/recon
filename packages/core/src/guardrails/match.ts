import type { Action, Condition, Facts, Policy, PolicyMatch } from "../types.js";

export const ACTION_RANK: Record<Action, number> = { allow: 0, nudge: 1, ask: 2, block: 3 };

interface Evaluation {
  holds: boolean;
  reasons: string[];
}

/** Every listed condition must hold. Returns the plain-English reasons for the ones that did. */
export function evaluate(condition: Condition, facts: Facts): Evaluation {
  const reasons: string[] = [];
  const check = (ok: boolean, reason: string) => {
    if (ok) reasons.push(reason);
    return ok;
  };
  const results = [
    condition.intents === undefined ||
      check(
        condition.intents.some((i) => facts.intents.includes(i)),
        `intent is ${condition.intents.filter((i) => facts.intents.includes(i)).join("/")}`,
      ),
    condition.day === undefined ||
      check(condition.day.includes(facts.day), `day is ${facts.day} (from ${facts.daySource})`),
    condition.branch === undefined ||
      check(facts.branch !== undefined && condition.branch.includes(facts.branch), `branch is ${facts.branch}`),
    condition.touches === undefined ||
      check(condition.touches.some((t) => facts.touches.includes(t)), `touches ${facts.touches.join(", ")}`),
    condition.has_signoff === undefined ||
      check(condition.has_signoff === facts.has_signoff, `on-call sign-off ${facts.has_signoff ? "given" : "missing"}`),
    condition.has_review === undefined ||
      check(condition.has_review === facts.has_review, `review ${facts.has_review ? "given" : "missing"}`),
    condition.sensitive_data === undefined ||
      check(condition.sensitive_data === facts.sensitive_data, "Safety found personal data or secrets"),
  ];
  return { holds: results.every(Boolean), reasons };
}

function matchPolicy(policy: Policy, facts: Facts): PolicyMatch | undefined {
  const trigger = evaluate(policy.when, facts);
  if (!trigger.holds) return undefined;

  const base = {
    policyId: policy.id,
    title: policy.title,
    severity: policy.severity,
    needed: policy.needed,
    sources: policy.sources,
    questions: policy.questions,
  };

  const satisfied = policy.satisfied_when ? evaluate(policy.satisfied_when, facts) : undefined;
  if (satisfied?.holds) {
    return { ...base, action: "allow", satisfied: true, reason: `${trigger.reasons.join(", ")}; ${satisfied.reasons.join(", ")}` };
  }

  const escalation = policy.escalate && evaluate(policy.escalate.when, facts).holds ? policy.escalate : undefined;
  const reasons = [...trigger.reasons];
  if (policy.satisfied_when) reasons.push(...describeUnmet(policy.satisfied_when));
  if (escalation) reasons.push(`raised to ${escalation.action} because ${escalation.reason}`);
  return { ...base, action: escalation?.action ?? policy.action, satisfied: false, reason: reasons.join(", ") };
}

function describeUnmet(condition: Condition): string[] {
  const unmet: string[] = [];
  if (condition.has_signoff) unmet.push("no on-call sign-off yet");
  if (condition.has_review) unmet.push("no approving review yet");
  return unmet;
}

/** Deterministic: the same facts always give the same matches and the same action. */
export function matchPolicies(policies: Policy[], facts: Facts): { matches: PolicyMatch[]; action: Action } {
  const matches = policies.flatMap((policy) => matchPolicy(policy, facts) ?? []);
  const action = matches.reduce<Action>(
    (worst, match) => (ACTION_RANK[match.action] > ACTION_RANK[worst] ? match.action : worst),
    "allow",
  );
  return { matches, action };
}
