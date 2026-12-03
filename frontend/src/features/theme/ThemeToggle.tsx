"use client";

import { useTheme } from "./ThemeProvider";

const LABEL = {
  dark: { icon: "☀", text: "화이트 모드로" },
  light: { icon: "☾", text: "다크 모드로" },
} as const;

export function ThemeToggle() {
  const theme = useTheme((s) => s.theme);
  const toggleTheme = useTheme((s) => s.toggleTheme);
  const { icon, text } = LABEL[theme];

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-ln bg-sf2 px-3 text-tx hover:border-ac focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ac"
    >
      <span aria-hidden="true">{icon}</span>
      {text}
    </button>
  );
}
