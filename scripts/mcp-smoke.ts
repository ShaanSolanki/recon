/**
 * Real MCP round trip: starts the built server over stdio, lists its tools,
 * and asks Maya's question the way Claude Code would.
 * Run with: npm run mcp:smoke (after npm run build)
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["packages/mcp/dist/index.js"],
  env: { ...(process.env as Record<string, string>), RECON_LLM: process.env.RECON_LLM ?? "mock" },
});
const client = new Client({ name: "recon-smoke", version: "0.1.0" });
await client.connect(transport);

const { tools } = await client.listTools();
console.log("tools:", tools.map((t) => t.name).join(", "));
const { resources } = await client.listResources();
console.log("resources:", resources.map((r) => r.uri).join(", "));

const result = await client.callTool({
  name: "recon_ask",
  arguments: {
    question: "How do I release on a Friday? Can I just merge to main?",
    context: { day: "Friday", branch: "main", user: "maya" },
  },
});
console.log("\nrecon_ask structured result:", JSON.stringify(result.structuredContent, null, 2));
const [first] = result.content as { type: string; text: string }[];
console.log(`\nrecon_ask text:\n${first?.text}`);

await client.close();
