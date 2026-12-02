#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ContextInputSchema, createJsonlStore, createLlmFromEnv, createRecon, type Decision } from "@recon/core";
import { z } from "zod";

const recon = createRecon({ llm: createLlmFromEnv(), store: createJsonlStore() });
const server = new McpServer({ name: "recon", version: "0.1.0" });

const contextField = ContextInputSchema.optional().describe(
  "What you know about the situation. day defaults to today. Set has_signoff/has_review only if the user confirmed them.",
);

/** Text for the user's AI tool, plus the structured decision for tools that read it. */
function toToolResult(decision: Decision) {
  const summary = {
    decision_id: decision.id,
    action: decision.action,
    policies: decision.matches.map((m) => ({ id: m.policyId, action: m.action, satisfied: m.satisfied, reason: m.reason })),
    questions: decision.questions,
    needed: decision.needed,
    citations: decision.matches.flatMap((m) => m.sources),
  };
  const guidance =
    decision.action === "ask" || decision.action === "block"
      ? "\n\n(For the assistant: put Recon's questions to the user and wait for their answers before giving any steps.)"
      : "";
  return {
    content: [{ type: "text" as const, text: `${decision.answer}${guidance}` }],
    structuredContent: summary,
  };
}

server.registerTool(
  "recon_ask",
  {
    title: "Ask Recon",
    description:
      "Ask how to do something at Northwind (releases, merging, billing changes, data handling). Recon checks the request against Northwind's written rules, asks questions when something does not fit, and cites the handbook. Use it before answering any 'how do I ship/merge/release' question.",
    inputSchema: { question: z.string().min(1), context: contextField },
  },
  async ({ question, context }) => toToolResult(await recon.ask({ text: question, context, via: "mcp:recon_ask" })),
);

server.registerTool(
  "recon_check_plan",
  {
    title: "Check a plan with Recon",
    description:
      "Before running an action (merge, deploy, push, migration), describe it here. Returns a verdict (allow, nudge, ask, block), the rule it hits, questions for the user and citations. Fast: decided by rules only, no LLM call.",
    inputSchema: { plan: z.string().min(1).describe("What you are about to do, in a sentence or two."), context: contextField },
  },
  async ({ plan, context }) => toToolResult(await recon.checkPlan({ text: plan, context, via: "mcp:recon_check_plan" })),
);

server.registerTool(
  "recon_policies",
  {
    title: "List Recon policies",
    description: "List the Northwind rules Recon enforces, with the page and exact line each one comes from.",
    inputSchema: {},
  },
  async () => {
    const lines = recon.policies.map(
      (p) => `- ${p.id} [${p.action}, ${p.severity}]: ${p.title}\n${p.sources.map((s) => `    "${s.excerpt}" (${s.page})`).join("\n")}`,
    );
    return { content: [{ type: "text" as const, text: lines.join("\n") }] };
  },
);

for (const page of recon.pages.values()) {
  server.registerResource(
    page.path,
    `northwind://handbook/${page.path}`,
    { title: page.title, description: `Northwind handbook: ${page.title}`, mimeType: "text/markdown" },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: page.body }] }),
  );
}

await server.connect(new StdioServerTransport());
console.error("recon MCP server ready on stdio");
