import type { Action } from "../api";
import { cn } from "@/lib/utils";

// Hand-built: the free beUI registry has no badge component.
const STYLES: Record<Action, string> = {
  allow: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  nudge: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  ask: "bg-amber-500/20 text-amber-800 dark:text-amber-300",
  block: "bg-red-500/15 text-red-700 dark:text-red-300",
};

export function ActionBadge({ action, className }: { action: Action; className?: string }) {
  return (
    <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-semibold uppercase tracking-wide", STYLES[action], className)}>
      {action}
    </span>
  );
}
