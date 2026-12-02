import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ContextInput } from "./api";
import { useActivityStore } from "./store";

const DECISIONS_KEY = ["decisions"] as const;

/** Polls so calls made from Claude Code through MCP show up without a reload. */
export function useDecisions() {
  return useQuery({ queryKey: DECISIONS_KEY, queryFn: api.decisions, refetchInterval: 3000 });
}

export function useAsk() {
  const queryClient = useQueryClient();
  const select = useActivityStore((s) => s.select);
  return useMutation({
    mutationFn: ({ question, context }: { question: string; context?: ContextInput }) => api.ask(question, context),
    onSuccess: async (decision) => {
      await queryClient.invalidateQueries({ queryKey: DECISIONS_KEY });
      select(decision.id);
    },
  });
}
