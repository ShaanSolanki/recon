import type { Policy, PolicyMatch } from "../types.js";

export interface PostCheckFinding {
  policyId: string;
  kind: "forbidden" | "missing";
  detail: string;
}

export interface PostCheckResult {
  findings: PostCheckFinding[];
  /** True when the draft contradicts a policy and must not be shown as is. */
  contradicts: boolean;
  /** Required lines the draft left out, to be added in front of it. */
  missingLines: string[];
}

/**
 * Re-checks the LLM's draft against every unmet policy. The model was told the
 * rules, but this is where Recon makes sure it actually followed them.
 */
export function postCheck(draft: string, matches: PolicyMatch[], policies: Policy[]): PostCheckResult {
  const findings: PostCheckFinding[] = [];
  const missingLines: string[] = [];
  for (const match of matches.filter((m) => !m.satisfied)) {
    const rules = policies.find((p) => p.id === match.policyId)?.answer_rules;
    if (!rules) continue;
    for (const pattern of rules.forbid) {
      const hit = new RegExp(pattern, "i").exec(draft);
      if (hit) findings.push({ policyId: match.policyId, kind: "forbidden", detail: `draft says "${hit[0]}"` });
    }
    if (rules.require && !new RegExp(rules.require.pattern, "i").test(draft)) {
      findings.push({ policyId: match.policyId, kind: "missing", detail: `draft never mentions ${rules.require.pattern}` });
      missingLines.push(rules.require.text);
    }
  }
  return { findings, contradicts: findings.some((f) => f.kind === "forbidden"), missingLines };
}
