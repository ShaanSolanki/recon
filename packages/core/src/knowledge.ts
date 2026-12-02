import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { KNOWLEDGE_DIR } from "./paths.js";
import { type Page, type Policy, PolicySchema } from "./types.js";

const FrontmatterSchema = z.object({
  title: z.string(),
  tags: z.array(z.string()).default([]),
});

export interface Knowledge {
  pages: Map<string, Page>;
  policies: Policy[];
}

function listMarkdown(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return listMarkdown(full);
    return name.endsWith(".md") && name !== "README.md" ? [full] : [];
  });
}

export function parsePage(path: string, raw: string): Page {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(raw);
  if (!match) throw new Error(`${path}: missing frontmatter`);
  const meta = FrontmatterSchema.parse(parseYaml(match[1] ?? ""));
  return { path, title: meta.title, tags: meta.tags, body: (match[2] ?? "").trim() };
}

export function loadKnowledge(dir: string = KNOWLEDGE_DIR): Knowledge {
  const pages = new Map<string, Page>();
  for (const file of listMarkdown(dir)) {
    const path = relative(dir, file).split("\\").join("/");
    pages.set(path, parsePage(path, readFileSync(file, "utf8")));
  }
  const rawPolicies: unknown = parseYaml(readFileSync(join(dir, "policies.yaml"), "utf8"));
  const policies = z.array(PolicySchema).parse(rawPolicies);
  return { pages, policies };
}

/** Reads "- Primary: Name (@handle)" from on-call.md, so answers name a real person. */
export function currentOnCall(pages: Map<string, Page>): string | undefined {
  const body = pages.get("on-call.md")?.body ?? "";
  return /^- Primary:\s*(.+)$/m.exec(body)?.[1]?.trim();
}
