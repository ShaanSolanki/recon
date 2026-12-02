/**
 * Safety layer (deliberately thin). It finds obvious secrets and personal data,
 * replaces them with placeholders before anything else sees the text, and
 * reports what kinds it found. The original values are never stored.
 */

interface Detector {
  kind: string;
  pattern: RegExp;
}

// Order matters: specific secrets first, so a key is not half-matched as a phone number.
const DETECTORS: Detector[] = [
  { kind: "api_key", pattern: /\b(?:sk-(?:ant-)?[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{30,}|xox[abprs]-[A-Za-z0-9-]{10,})\b/g },
  { kind: "credential", pattern: /\b(?:api[_-]?key|token|password|secret)\s*[:=]\s*\S+/gi },
  { kind: "email", pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  { kind: "card_number", pattern: /\b(?:\d[ -]?){15}\d\b/g },
  { kind: "phone", pattern: /(?<![\w+])\+?\d(?:[\s-]?\d){9,12}(?!\w)/g },
];

export interface SafetyResult {
  text: string;
  findings: Record<string, number>;
}

export function scanAndRedact(input: string): SafetyResult {
  const findings: Record<string, number> = {};
  let text = input;
  for (const { kind, pattern } of DETECTORS) {
    text = text.replace(pattern, () => {
      findings[kind] = (findings[kind] ?? 0) + 1;
      return `[REDACTED_${kind.toUpperCase()}]`;
    });
  }
  return { text, findings };
}
