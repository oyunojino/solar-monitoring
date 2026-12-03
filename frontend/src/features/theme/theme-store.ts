import { createStore } from "zustand/vanilla";
import { oppositeTheme, persistTheme, type Theme } from "./theme";

export type ThemeState = {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
};

export type ThemeStore = ReturnType<typeof createThemeStore>;

/** 서버가 쿠키에서 읽은 테마로 초기화한다. 요청마다 상태가 섞이지 않도록 스토어를 Provider에서 만든다. */
export function createThemeStore(initialTheme: Theme) {
  return createStore<ThemeState>()((set, get) => ({
    theme: initialTheme,
    setTheme: (theme) => {
      persistTheme(theme);
      set({ theme });
    },
    toggleTheme: () => get().setTheme(oppositeTheme(get().theme)),
  }));
}
