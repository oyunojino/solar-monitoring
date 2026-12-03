"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import type { Theme } from "./theme";
import {
  createThemeStore,
  type ThemeState,
  type ThemeStore,
} from "./theme-store";

const ThemeStoreContext = createContext<ThemeStore | null>(null);

type ThemeProviderProps = {
  initialTheme: Theme;
  children: ReactNode;
};

export function ThemeProvider({ initialTheme, children }: ThemeProviderProps) {
  const [store] = useState(() => createThemeStore(initialTheme));
  return (
    <ThemeStoreContext.Provider value={store}>
      {children}
    </ThemeStoreContext.Provider>
  );
}

export function useTheme<T>(selector: (state: ThemeState) => T): T {
  const store = useContext(ThemeStoreContext);
  if (!store) {
    throw new Error("useTheme은 ThemeProvider 안에서 사용해야 합니다.");
  }
  return useStore(store, selector);
}
