import type { ContextInput, Decision } from "@recon/core";

export type { Action, ContextInput, Decision, LayerEvent, PolicyMatch } from "@recon/core";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { headers: { "Content-Type": "application/json" }, ...init });
  if (!response.ok) throw new Error(`${init?.method ?? "GET"} ${path} failed: ${response.status}`);
  return (await response.json()) as T;
}

export const api = {
  decisions: () => request<Decision[]>("/api/decisions"),
  ask: (question: string, context?: ContextInput) =>
    request<Decision>("/api/ask", { method: "POST", body: JSON.stringify({ question, context }) }),
};
