import { spawn } from "node:child_process";
import { z } from "zod";
import type { LlmProvider, LlmRequest } from "./types.js";

const CliOutputSchema = z.object({ result: z.string(), is_error: z.boolean().optional() });
const TIMEOUT_MS = 120_000;

/**
 * Uses the developer's existing Claude Code login by running `claude -p`.
 * Built-in tools and MCP servers are switched off: Recon only needs text back.
 */
export function createClaudeCliProvider(bin = process.env.RECON_CLAUDE_BIN ?? "claude"): LlmProvider {
  return {
    name: "claude-cli",
    canClassify: true,
    complete(request: LlmRequest) {
      const args = [
        "-p",
        "--output-format", "json",
        "--system-prompt", request.system,
        "--tools", "",
        "--strict-mcp-config",
        "--no-session-persistence",
      ];
      return new Promise<string>((resolve, reject) => {
        const child = spawn(bin, args, { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
        let stdout = "";
        let stderr = "";
        const timer = setTimeout(() => {
          child.kill();
          reject(new Error(`claude CLI timed out after ${TIMEOUT_MS / 1000}s`));
        }, TIMEOUT_MS);
        child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
        child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
        child.on("error", (error) => {
          clearTimeout(timer);
          reject(error);
        });
        child.on("close", (code) => {
          clearTimeout(timer);
          if (code !== 0) return reject(new Error(`claude CLI exited ${code}: ${stderr.trim().slice(0, 300)}`));
          const parsed = CliOutputSchema.safeParse(JSON.parse(stdout));
          if (!parsed.success || parsed.data.is_error) return reject(new Error("claude CLI returned an error result"));
          resolve(parsed.data.result);
        });
        child.stdin.end(request.prompt);
      });
    },
  };
}
