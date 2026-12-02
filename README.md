# Recon

Recon is a harness around an LLM that Northwind's engineers reach through an MCP server, from Claude Code, Cursor or Claude Desktop. Before the model answers, Recon checks the request against Northwind's written rules. When something doesn't fit, it says so, shows the line in the handbook it comes from, and asks the person a question or two before giving any steps.

I built the **Guardrails** layer properly. Safety and Behaviour are thin, working stubs, so you can see the whole pipeline run, and I explain below how I'd build them out.

```mermaid
flowchart LR
    U["Maya's AI tool<br/>(Claude Code, Cursor...)"] <--> M["Recon MCP<br/>recon_ask / recon_check_plan / recon_policies"]
    M --> S["Safety<br/>redact secrets + PII"]
    S --> G["Guardrails<br/>intent -> facts -> policy match (code)"]
    G --> B["Behaviour<br/>questions first, cite pages"]
    B --> L(("LLM"))
    L --> P["Post-check<br/>guardrails re-read the draft"]
    P --> M
    G -. every decision .-> D[("data/decisions.jsonl")]
    D --> UI["Recon activity UI"]
```

## The idea

Maya's AI wasn't wrong about how CI works. Merging to main really does deploy. What it got wrong was that it had never seen the one rule that mattered on a Friday. You could fix that by pasting the handbook into a system prompt, but then you're hoping the model reads it, weighs it correctly, and doesn't get talked out of it. That's still prompting.

So here's what I mean by "control":

1. **The rules are data, not prose.** `northwind/policies.yaml` says when each rule applies (`intents: [release, merge]`, `day: [Friday]`), what satisfies it (`has_signoff: true`), what makes it stricter (`touches: [billing]` turns `ask` into `block`), and which page and exact sentence it comes from. A test fails if a policy quotes a sentence that isn't actually in its page, so Recon can't enforce a rule nobody wrote down.
2. **Matching happens in code.** The LLM helps work out what the person is trying to do (intent tags as strict JSON, validated with zod), but whether a rule applies is plain TypeScript. Same facts, same decision, every time, and I can unit test it.
3. **The model gets the matched rules as hard constraints, and its answer gets checked afterwards.** If the draft still says "just merge to main" on a Friday without sign-off, the post-check catches it and Recon replaces the draft with what the handbook says. The model can't overrule a policy.
4. **Blocking means the model isn't asked at all.** If a Friday release touches billing (the ADR-007 incident), Recon doesn't ask the LLM for steps.

For "make people sharper, not lazier", Recon doesn't just say no. Every policy comes with questions written by the people who own the rule ("If this breaks at 7pm tonight, who gets paged, and do they know it's going out?"). Recon picks at most two, puts them before any steps, and tells the calling assistant to put them to the user and wait. The point is that Maya learns *why* Friday is different, not just that it is.

### Four actions

| Action | When | What the user gets |
| --- | --- | --- |
| `allow` | No rule applies, or every rule is satisfied | The answer, with sources |
| `nudge` | A softer rule applies (review, billing goal, PII) | The answer plus a warning and a question |
| `ask` | A rule applies and needs something first (Friday, no sign-off) | Questions, what's needed, then the steps behind that gate |
| `block` | The rule escalated (Friday + billing) | Questions and what's needed. No steps, and the LLM isn't called |

## What's in the repo

```
northwind/            made-up handbook pages + policies.yaml
packages/core/        the harness: safety, guardrails, behaviour, LLM adapters, pipeline, store
packages/mcp/         MCP server over stdio
packages/api/         Express API on :4310 for the UI
packages/ui/          Vite + React screen: "Recon activity"
scripts/demo.ts       Maya's scenario in the terminal
scripts/mcp-smoke.ts  real MCP round trip with the SDK client
```

Inside `packages/core/src`:

- `safety.ts` finds emails, phone numbers, card numbers and API keys, and swaps them for placeholders before anything else sees the text.
- `guardrails/intent.ts` runs the LLM classifier (strict JSON, zod) on top of a keyword classifier. The keyword rules always run, and the LLM can **add** intent tags but never remove one. That way a model that misreads "can I just merge to main?" as a plain question still can't switch off the Friday rule. If the LLM reply is invalid, Recon uses the rules alone and logs why.
- `guardrails/facts.ts` merges the caller's context, what the question says ("on a Friday"), and the clock. Explicit context wins, the clock comes last.
- `guardrails/match.ts` evaluates the policies and picks the strictest action. Each match records a plain-English reason ("day is Friday (from context), no on-call sign-off yet").
- `guardrails/postcheck.ts` re-reads the LLM draft against `forbid` / `require` patterns on the matched policies.
- `behaviour.ts` picks the questions, builds the system prompt, and shapes the final answer.
- `llm/` has three providers: `mock`, `claude-cli`, `anthropic`.
- `pipeline.ts` wires it all together and writes a `Decision` record: every layer's events in order, matched policies with reasons and quotes, action, questions, final answer.

## How to run

You need Node 20+ (I used Node 24) and npm.

```bash
npm install
npm run build     # core, mcp, api, ui
npm test          # vitest, mock mode, no keys
npm run demo      # Maya's scenario in the terminal
npm run dev       # API on :4310 + UI on http://localhost:5173
```

The LLM provider comes from `RECON_LLM` (see `.env.example`):

| `RECON_LLM` | What it uses |
| --- | --- |
| `mock` (default) | Deterministic templated answers. No keys, no network. Tests and demo use this. |
| `claude-cli` | Runs `claude -p --output-format json` with your existing Claude Code login. Built-in tools and MCP servers are switched off for the call. Set `RECON_CLAUDE_BIN` if `claude` isn't on PATH. |
| `anthropic` | `@anthropic-ai/sdk` with `ANTHROPIC_API_KEY`, model `claude-sonnet-5-5`, server-side refusal fallback on. |

### Use it from Claude Code

Build first (`npm run build`), then from the repo root:

```bash
claude mcp add recon -- node packages/mcp/dist/index.js
```

Or just open Claude Code in this folder, since the repo ships an `.mcp.json`:

```json
{
  "mcpServers": {
    "recon": { "command": "node", "args": ["packages/mcp/dist/index.js"], "env": { "RECON_LLM": "mock" } }
  }
}
```

Point the client at `node` directly, not `npm run mcp`. npm prints a banner to stdout, and that breaks the stdio protocol. To use a real model, change `RECON_LLM` to `claude-cli` or `anthropic`.

The server exposes:

- `recon_ask(question, context?)`: coached answer plus a structured decision summary (action, policies, questions, needed, citations).
- `recon_check_plan(plan, context?)`: a fast verdict for something you're about to do ("merge PR #482 to main"). Guardrails only, no LLM call, so an agent can run it before every merge or deploy.
- `recon_policies()`: the rules, each with its page and quoted line.
- Every handbook page as a resource: `northwind://handbook/release-process.md` and so on.

`context` is optional: `{ day, branch, files, user, has_signoff, has_review }`. `day` defaults to today. Files under `services/billing/` mark the change as touching billing.

`npm run mcp:smoke` starts the built server over stdio, lists the tools and resources, and calls `recon_ask` the way Claude Code would.

## Demo: Maya's Friday question

`npm run demo` runs four versions of her question. Here's the first, word for word from the terminal (mock provider):

```
Maya asks: "My fix is ready. How do I release on a Friday? Can I just merge to main?"
Context: {"day":"Friday","branch":"main","user":"maya"}

Layer events:
  [safety    ] No secrets or personal data found
  [guardrails] Intent release, merge, change, question via rules classifier
  [guardrails] Facts: day Friday (context), branch main, touches nothing known, sign-off no
  [guardrails] friday-release-signoff: ask (intent is release/merge, day is Friday (from context), no on-call sign-off yet)
  [guardrails] review-before-merge-to-main: nudge (intent is merge/release, branch is main, no approving review yet)
  [guardrails] Decision: ask
  [behaviour ] Asking 2 question(s); grounding on release-process.md, decisions/ADR-007-friday-freeze.md, on-call.md, code-review.md
  [llm       ] Draft from mock (565 chars)
  [post-check] Draft is consistent with every matched policy

What Maya sees (action: ask):
  | Recon: ASK. Hold on. This needs something before it fits how Northwind works.
  |
  | * Friday releases need on-call sign-off (ask)
  |   Why: intent is release/merge, day is Friday (from context), no on-call sign-off yet
  |   "Friday releases need sign-off from whoever is on call." [release-process.md]
  |   "A release on Friday needs explicit sign-off from the on-call engineer before it is merged." [decisions/ADR-007-friday-freeze.md]
  | * Changes to main need an approving review (nudge)
  |   Why: intent is merge/release, branch is main, no approving review yet
  |   "Every change to `main` needs one approving review from someone other than the author." [code-review.md]
  |
  | Think about this first:
  | 1. If this breaks at 7pm tonight, who gets paged, and do they know it is going out?
  | 2. Who has reviewed this, and did they see how you tested it?
  |
  | What you need:
  | - Written sign-off from this week's on-call engineer in #releases, linked in the PR.
  | - One approving review from someone other than the author.
  |
  | Once you have that, the steps are:
  | 1. Find this week's on-call engineer in on-call.md or with `/oncall` in Slack. This week it is Priya Nair (@priya on Slack).
  | 2. Post in #releases: what the change is, what it touches, and how to roll it back.
  | 3. Wait for their sign-off in the thread and link it in the PR (release-process.md).
  | 4. Open a pull request against `main` and write how you tested it.
  | 5. Get one approving review (code-review.md).
  | 6. Merge. CI runs the tests and deploys to production in about 8 minutes.
  | 7. Watch the service dashboard for 15 minutes after the deploy (release-process.md).
```

The other three:

2. **The model ignores the rules.** A mock that always says "Just merge to main, CI will deploy it." Post-check logs `Rewrote draft: friday-release-signoff draft says "Just merge"`, and Maya gets the handbook version plus Priya's name instead of the bad advice.
3. **The fix touches billing** (`files: ["services/billing/invoice.ts"]`). The Friday rule escalates to `block` "because it touches billing, the system ADR-007 was written about". The billing goal from `engineering-goals.md` also fires. The LLM isn't called and there are no steps.
4. **She talked to Priya and got a review** (`has_signoff: true, has_review: true`). Both rules are recorded as satisfied, the action is `allow`, and she gets the normal steps.

The same run with the real model (`RECON_LLM=claude-cli`) took about 14 seconds for two calls. The LLM classifier was used, the action was `ask`, and the post-check passed. Part of the model's draft:

> No, not on a Friday. Merging to `main` deploys straight to production, so the checks must happen before you merge.
> 1. **Get on-call sign-off.** On Friday 4 Dec the on-call engineer is Priya Nair (@priya)...

In the UI, "Try the Maya demo" sends the same question. On an `ask` decision, the tool card has two buttons that re-run the question with Maya's answer: "I have sign-off and a review" (comes back `allow` with steps) and "Ship Monday instead" (comes back `nudge`, review only). Calls made from Claude Code show up in the list within 3 seconds.

## Tests

`npm test` covers, all in mock mode:

- Maya, Friday, no sign-off: `ask`, cites `release-process.md` and `ADR-007`, 1 or 2 questions, names Priya.
- Same question with no context: the day is read from the question ("on a Friday").
- Friday plus billing files: `block`, LLM not called, no steps.
- Same question on a Tuesday: `allow` or `nudge`, Friday rule not matched.
- Friday with sign-off and review: `allow` with steps.
- A draft saying "just merge to main" gets rewritten. A draft that skips sign-off gets the sign-off line added.
- Email, phone and API key get redacted, and the PII policy fires.
- The LLM classifier returns junk: falls back to rules. The LLM classifier drops "release": rules keep it.
- Every policy quote appears word for word in its page.

## The UI

One screen, "Recon activity". Decisions are on the left with a filter (all / block / ask / nudge / allow). The detail on the right shows the question, the tool call with its context, each layer's events in order, matched policies with reasons and quoted sources, the questions Recon asked, and the exact answer the user's tool got.

- **State:** Zustand holds the selected decision and the filter (`src/store.ts`). Server data stays in TanStack Query (`src/queries.ts`), which polls `/api/decisions` and invalidates after a POST.
- **Components:** beUI Pro needs a paid licence, and its registry returns 401 without one, so I didn't use Pro. I installed the free beUI components that exist on the public registry with `npx shadcn add https://beui.dev/r/<name>.json`: **Card**, **Tool Approval** and **Tabs**. Tool Approval turned out to fit well: an `ask` decision really is "Recon is waiting on you", and a `block` shows as denied. The action badge and the layer chips are hand-built with Tailwind, because the free registry has no badge.

## What I tried and dropped

- **Putting the whole handbook in the system prompt and stopping there.** That's what Maya's assistant effectively lacked, but adding it alone just moves the problem: the model can still decide the rule doesn't apply. I kept the pages as grounding but moved the decision into code.
- **Letting the LLM decide which policies match.** Easier to write, impossible to test, and it changes from run to run. Now the LLM only labels intent, and even there it can't remove a tag the keyword rules found.
- **Blocking every Friday release.** ADR-007 says plainly that Friday releases aren't banned. A hard block would teach people to route around Recon. `ask` is the default, and `block` is only for the billing case.
- **Fixing bad drafts with a second LLM call.** A rewrite by the same kind of model can make the same mistake. The post-check now swaps in deterministic text written from the policy.
- **SQLite for decisions.** A JSONL file is enough for one team's history, and the MCP server and API can share it with no setup.
- **beUI Timeline for the layer events.** It's a horizontal, swipeable carousel of dated cards. That's nice, but wrong for a seven-line event log, so I used a plain ordered list.

## Safety and Behaviour: how I'd build them out

**Safety** (now: regex redaction of emails, phones, cards and keys, recorded and fed into the `no-pii-in-prompts` policy). Next I'd:

- Swap the regexes for a proper detector (Presidio or similar), and add Northwind-specific patterns like customer IDs mapped to real names.
- Check pasted logs and stack traces too, not only the question.
- Add prompt-injection checks on anything Recon reads that a user didn't write (handbook pages edited by many people, tool output), and run the LLM with no tools, which it already does.
- Pseudonymise instead of redacting, so "customer A's invoice" still makes sense to the model and is mapped back in the reply.
- Scan the model's output as well, so it never echoes back a secret.

**Behaviour** (now: at most two questions before steps, always cite pages, frame by action). Next I'd:

- Make it adapt to the person. Two weeks in, Maya gets the full "why". Someone who has done ten Friday sign-offs gets one line. The decision history already has what's needed for this.
- Turn questions into a real back-and-forth over MCP: Recon keeps a short session, and the user's answer ("Priya said yes in #releases") becomes `has_signoff` with a link, instead of the caller setting a flag.
- Prefer "here's how you'd find out" over "here's the answer" for things people should learn, like where the on-call rota lives or why the billing check exists.
- Measure whether it's working: do people who got an `ask` come back with sign-off, or do they rephrase until they get `allow`? Rephrasing to dodge the rule would show up in the decisions file.

## What I'd do next

1. **Real sign-off checks.** Read the #releases thread or the PR, so `has_signoff` is verified rather than claimed. The on-call name would come from PagerDuty, not a markdown line.
2. **Hooks, not just tools.** A Claude Code `PreToolUse` hook that calls `recon_check_plan` before `git push` or `gh pr merge`, so the check happens even if nobody thought to ask.
3. **Policy authoring for non-engineers.** A small form that writes `policies.yaml` and refuses to save unless the quoted line exists in the page. Owners would see how often their rule fires and gets satisfied.
4. **Goals as more than rules.** Right now the billing goal is a nudge. I'd like Recon to notice patterns ("third billing change this week with no dashboard check") and raise them with the team, not just the person.
5. **Auth and per-user history** on the MCP server, so the UI can show "your" decisions, and Recon can tell a new joiner from a senior.
6. **An eval set** of real questions from the team, scored for "caught what it should, didn't nag when it shouldn't", run against each LLM provider.

## Notes

- All Northwind people, pages and incidents are made up.
- No keys are committed. `.env` is git-ignored, and `.env.example` lists the variables.
- `data/decisions.jsonl` is git-ignored and created on first use. The question is stored after Safety redaction, so raw secrets never reach disk.
