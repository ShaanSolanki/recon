import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// This file lives at packages/core/{src,dist}/paths.*, so the repo root is three levels up.
const here = dirname(fileURLToPath(import.meta.url));

export const REPO_ROOT = process.env.RECON_ROOT ?? resolve(here, "../../..");
export const KNOWLEDGE_DIR = resolve(REPO_ROOT, "northwind");
export const DEFAULT_DECISIONS_FILE = process.env.RECON_DATA_FILE ?? resolve(REPO_ROOT, "data/decisions.jsonl");
