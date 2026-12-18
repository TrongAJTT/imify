import { create } from "zustand";

interface HomeSearchState {
  query: string;
  setQuery: (query: string) => void;
  clearQuery: () => void;
}

export const useHomeSearchStore = create<HomeSearchState>((set) => ({
  query: "",
  setQuery: (query) => set({ query }),
  clearQuery: () => set({ query: "" }),
}));
