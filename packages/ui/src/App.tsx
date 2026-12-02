import { DecisionDetail } from "./features/DecisionDetail";
import { DecisionList } from "./features/DecisionList";
import { useAsk, useDecisions } from "./queries";
import { useActivityStore } from "./store";

const MAYA_QUESTION = "My fix is ready. How do I release on a Friday? Can I just merge to main?";

export function App() {
  const decisions = useDecisions();
  const ask = useAsk();
  const selectedId = useActivityStore((s) => s.selectedId);
  const list = decisions.data ?? [];
  const selected = list.find((d) => d.id === selectedId) ?? list[0];

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
        <div>
          <h1 className="text-lg font-semibold">Recon activity</h1>
          <p className="text-sm text-muted-foreground">What Recon did with each request from Northwind's AI tools, and why.</p>
        </div>
        <button
          type="button"
          disabled={ask.isPending}
          onClick={() => ask.mutate({ question: MAYA_QUESTION, context: { day: "Friday", branch: "main", user: "maya" } })}
          className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {ask.isPending ? "Asking Recon..." : "Try the Maya demo"}
        </button>
      </header>

      {(decisions.error || ask.error) && (
        <p className="border-b border-border bg-red-500/10 px-6 py-2 text-sm text-red-700 dark:text-red-300">
          {(decisions.error ?? ask.error)?.message}. Is the API running on port 4310?
        </p>
      )}

      <main className="grid min-h-0 flex-1 grid-cols-1 gap-6 overflow-hidden p-6 md:grid-cols-[minmax(280px,360px)_1fr]">
        <DecisionList decisions={list} />
        <section className="min-h-0 overflow-y-auto pr-1">
          {selected ? (
            <DecisionDetail decision={selected} />
          ) : (
            <p className="text-sm text-muted-foreground">{decisions.isLoading ? "Loading..." : "Select a decision."}</p>
          )}
        </section>
      </main>
    </div>
  );
}
