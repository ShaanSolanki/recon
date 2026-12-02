import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { cn } from "@/lib/utils";
import type { Decision } from "../api";
import { type ActionFilter, useActivityStore } from "../store";
import { ActionBadge } from "./ActionBadge";

const FILTERS: ActionFilter[] = ["all", "block", "ask", "nudge", "allow"];

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
}

export function DecisionList({ decisions }: { decisions: Decision[] }) {
  const { selectedId, filter, select, setFilter } = useActivityStore();
  const visible = filter === "all" ? decisions : decisions.filter((d) => d.action === filter);

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <Tabs value={filter} onValueChange={setFilter} variant="segment">
        <TabsList>
          {FILTERS.map((f) => (
            <TabsTrigger key={f} value={f} className="capitalize">
              {f}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {visible.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Nothing yet. Press "Try the Maya demo", or call recon_ask from Claude Code.
        </p>
      )}

      <ul className="flex min-h-0 flex-col gap-2 overflow-y-auto pr-1">
        {visible.map((decision) => (
          <li key={decision.id}>
            <button
              type="button"
              onClick={() => select(decision.id)}
              className={cn(
                "w-full rounded-lg border px-3 py-2.5 text-left transition-colors hover:bg-muted/60",
                decision.id === selectedId ? "border-foreground/40 bg-muted" : "border-border",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <ActionBadge action={decision.action} />
                <span className="text-xs text-muted-foreground">{timeLabel(decision.createdAt)}</span>
              </div>
              <p className="mt-1.5 line-clamp-2 text-sm">{decision.question}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {decision.via} · {decision.context.user ?? "unknown user"} · {decision.facts.day}
              </p>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
