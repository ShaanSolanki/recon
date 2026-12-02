import { ToolApproval, type ToolApprovalStatus } from "@/components/agents/tool-approval";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/motion/card";
import { cn } from "@/lib/utils";
import type { Action, Decision, LayerEvent } from "../api";
import { useAsk } from "../queries";
import { ActionBadge } from "./ActionBadge";

const STATUS: Record<Action, ToolApprovalStatus> = {
  allow: "complete",
  nudge: "complete",
  ask: "pending",
  block: "denied",
};

const TITLES: Record<Action, string> = {
  allow: "Answered",
  nudge: "Answered with a warning",
  ask: "Recon asked before answering",
  block: "Recon held back the steps",
};

const LAYER_STYLES: Record<LayerEvent["layer"], string> = {
  safety: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  guardrails: "bg-amber-500/20 text-amber-800 dark:text-amber-300",
  behaviour: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  llm: "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300",
  "post-check": "bg-red-500/15 text-red-700 dark:text-red-300",
};

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card size="compact">
      <CardHeader>
        <CardTitle as="h3" className="text-sm font-semibold">
          {title}
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** The tool call as Recon saw it. On "ask", Maya can re-run it with the answer to Recon's question. */
function ToolCall({ decision }: { decision: Decision }) {
  const ask = useAsk();
  const rerun = (patch: Decision["context"]) => ask.mutate({ question: decision.question, context: { ...decision.context, ...patch } });
  const parameters = Object.entries({ question: decision.question, ...decision.context }).map(([key, value]) => ({
    id: key,
    label: key,
    value: Array.isArray(value) ? value.join(", ") : String(value),
  }));
  const isAsk = decision.action === "ask";

  return (
    <ToolApproval
      tool={decision.via}
      title={TITLES[decision.action]}
      description={`Day ${decision.facts.day} (${decision.facts.daySource}), branch ${decision.facts.branch ?? "unknown"}, ${decision.llm.called ? `LLM: ${decision.llm.provider}` : "LLM not called"}`}
      status={STATUS[decision.action]}
      defaultOpen={false}
      parameters={parameters}
      onApprove={isAsk ? () => rerun({ has_signoff: true, has_review: true }) : undefined}
      onDeny={isAsk ? () => rerun({ day: "Monday" }) : undefined}
      labels={{ pending: "Waiting on you", allowOnce: "I have sign-off and a review", deny: "Ship Monday instead" }}
    />
  );
}

export function DecisionDetail({ decision }: { decision: Decision }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs text-muted-foreground">
            {new Date(decision.createdAt).toLocaleString()} · {decision.via} · {decision.context.user ?? "unknown user"}
          </p>
          <h2 className="mt-1 text-lg font-semibold leading-snug">{decision.question}</h2>
        </div>
        <ActionBadge action={decision.action} className="mt-1 shrink-0 text-sm" />
      </div>

      <ToolCall decision={decision} />

      <Section title="What each layer did" description="In the order they ran.">
        <ol className="flex flex-col gap-2">
          {decision.events.map((event, i) => (
            <li key={i} className="flex items-start gap-2 text-sm">
              <span className={cn("w-20 shrink-0 rounded px-1.5 py-0.5 text-center text-[11px] font-medium", LAYER_STYLES[event.layer])}>
                {event.layer}
              </span>
              <span className="min-w-0 break-words">{event.message}</span>
            </li>
          ))}
        </ol>
      </Section>

      <Section
        title="Matched policies"
        description={decision.matches.length === 0 ? "No Northwind rule applied." : "Matched in code, quoted from the handbook."}
      >
        <ul className="flex flex-col gap-4">
          {decision.matches.map((match) => (
            <li key={match.policyId} className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <ActionBadge action={match.action} />
                <span className="text-sm font-medium">{match.title}</span>
                {match.satisfied && <span className="text-xs text-muted-foreground">(satisfied)</span>}
              </div>
              <p className="text-sm text-muted-foreground">Why: {match.reason}</p>
              {match.sources.map((source) => (
                <blockquote key={source.page} className="border-l-2 border-border pl-3 text-sm">
                  "{source.excerpt}" <span className="font-mono text-xs text-muted-foreground">{source.page}</span>
                </blockquote>
              ))}
            </li>
          ))}
        </ul>
      </Section>

      {decision.questions.length > 0 && (
        <Section title="Questions Recon asked" description="Asked before giving steps, so the user thinks it through.">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {decision.questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ol>
        </Section>
      )}

      <Section title="Final answer" description="Exactly what the user's AI tool received.">
        <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed">{decision.answer}</pre>
      </Section>
    </div>
  );
}
