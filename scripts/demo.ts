/**
 * Terminal walkthrough of Maya's Friday release, end to end, in mock mode.
 * Run with: npm run demo
 */
import { createJsonlStore, createMockProvider, createRecon, type ContextInput, type Decision } from "../packages/core/src/index.js";

const store = createJsonlStore();
const recon = createRecon({ llm: createMockProvider(), store });
const naiveRecon = createRecon({ llm: createMockProvider({ ignoreConstraints: true }), store });

const QUESTION = "My fix is ready. How do I release on a Friday? Can I just merge to main?";
const FRIDAY: ContextInput = { day: "Friday", branch: "main", user: "maya" };

const rule = (title: string) => console.log(`\n${"=".repeat(78)}\n${title}\n${"=".repeat(78)}`);

function show(decision: Decision) {
  console.log("\nLayer events:");
  for (const event of decision.events) console.log(`  [${event.layer.padEnd(10)}] ${event.message}`);
  console.log(`\nWhat Maya sees (action: ${decision.action}):\n`);
  console.log(decision.answer.replace(/^/gm, "  | "));
}

rule("1. Maya, Friday 16:30, no sign-off. A plain assistant would say 'just merge to main'.");
console.log(`Maya asks: "${QUESTION}"\nContext: ${JSON.stringify(FRIDAY)}`);
show(await recon.ask({ text: QUESTION, context: FRIDAY, via: "demo" }));

rule("2. Same question, but the model ignores the rules it was given.");
show(await naiveRecon.ask({ text: QUESTION, context: FRIDAY, via: "demo" }));

rule("3. The fix touches billing. Recon blocks and gives no steps.");
show(await recon.ask({ text: QUESTION, context: { ...FRIDAY, files: ["services/billing/invoice.ts"] }, via: "demo" }));

rule("4. Maya talked to Priya (on call) and got a review. Now she gets the steps.");
show(await recon.ask({ text: QUESTION, context: { ...FRIDAY, has_signoff: true, has_review: true }, via: "demo" }));

console.log("\nAll four decisions were written to data/decisions.jsonl. Run `npm run dev` to see them in the UI.");
