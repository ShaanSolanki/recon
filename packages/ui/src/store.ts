import { create } from "zustand";
import type { Action } from "./api";

export type ActionFilter = Action | "all";

interface ActivityState {
  selectedId: string | null;
  filter: ActionFilter;
  select: (id: string | null) => void;
  setFilter: (filter: ActionFilter) => void;
}

/** UI state only. Server data lives in TanStack Query. */
export const useActivityStore = create<ActivityState>((set) => ({
  selectedId: null,
  filter: "all",
  select: (selectedId) => set({ selectedId }),
  setFilter: (filter) => set({ filter }),
}));
