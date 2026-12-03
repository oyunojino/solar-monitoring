import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// docs/design/README.md 색상 토큰 표
const EXPECTED = {
  dark: {
    bg: "#101120",
    sf: "#181a2d",
    sf2: "#222540",
    ln: "#3d4166",
    tx: "#eff0f8",
    mu: "#b7bbd4",
    ac: "#a5b4fc",
    onac: "#14152b",
    ok: "#4fd1a0",
    wa: "#f0b94f",
    cr: "#ff8a82",
    old: "#b4becb",
    bar: "#818cf8",
    s4: "#5cd0e6",
    nav: "#0b0c18",
    navtx: "#ffffff",
    navmu: "#b7bbd4",
    navon: "#2b2e57",
  },
  light: {
    bg: "#eef0f6",
    sf: "#ffffff",
    sf2: "#f3f4fa",
    ln: "#c3c8dc",
    tx: "#161a2b",
    mu: "#3b415a",
    ac: "#4338ca",
    onac: "#ffffff",
    ok: "#087048",
    wa: "#9a5200",
    cr: "#bd1f18",
    old: "#4e596a",
    bar: "#4f46e5",
    s4: "#0e7490",
    nav: "#1e1b4b",
    navtx: "#ffffff",
    navmu: "#c7c9ea",
    navon: "#38357a",
  },
} as const;

const css = readFileSync(resolve(import.meta.dirname, "tokens.css"), "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  expect(start, `${selector} 블록이 없음`).toBeGreaterThanOrEqual(0);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [
      name,
      value.trim(),
    ]),
  );
}

describe("색상 토큰", () => {
  it.each(["dark", "light"] as const)(
    "%s 테마 토큰이 목업 값과 같다",
    (theme) => {
      expect(block(`:root[data-theme="${theme}"]`)).toEqual(EXPECTED[theme]);
    },
  );
});
