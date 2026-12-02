import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { DEFAULT_DECISIONS_FILE } from "./paths.js";
import type { Decision } from "./types.js";

export interface DecisionStore {
  append(decision: Decision): void;
  list(): Decision[];
  get(id: string): Decision | undefined;
}

/** One JSON object per line. The MCP server writes, the API reads; no database needed at this size. */
export function createJsonlStore(file: string = DEFAULT_DECISIONS_FILE): DecisionStore {
  const readAll = (): Decision[] => {
    if (!existsSync(file)) return [];
    return readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line) as Decision);
  };
  return {
    append(decision) {
      mkdirSync(dirname(file), { recursive: true });
      appendFileSync(file, `${JSON.stringify(decision)}\n`);
    },
    list: () => readAll().reverse(),
    get: (id) => readAll().find((d) => d.id === id),
  };
}
