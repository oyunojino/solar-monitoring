import { ThemeToggle } from "@/features/theme";

// 1단계 확인용 임시 화면. 2단계에서 공통 레이아웃과 대시보드로 바뀐다.
const SWATCHES = [
  { name: "bg", use: "배경", className: "bg-bg" },
  { name: "sf", use: "카드", className: "bg-sf" },
  { name: "sf2", use: "입력, 보조 면", className: "bg-sf2" },
  { name: "ln", use: "경계선", className: "bg-ln" },
  { name: "tx", use: "본문", className: "bg-tx" },
  { name: "mu", use: "보조 글자", className: "bg-mu" },
  { name: "ac", use: "강조", className: "bg-ac" },
  { name: "onac", use: "강조 위 글자", className: "bg-onac" },
  { name: "ok", use: "정상", className: "bg-ok" },
  { name: "wa", use: "경고", className: "bg-wa" },
  { name: "cr", use: "긴급", className: "bg-cr" },
  { name: "old", use: "통신 비정상(OLD)", className: "bg-old" },
  { name: "bar", use: "차트 막대", className: "bg-bar" },
  { name: "s4", use: "차트 보조", className: "bg-s4" },
  { name: "nav", use: "메뉴 배경", className: "bg-nav" },
  { name: "navtx", use: "메뉴 글자", className: "bg-navtx" },
  { name: "navmu", use: "메뉴 보조 글자", className: "bg-navmu" },
  { name: "navon", use: "선택 메뉴", className: "bg-navon" },
];

const STATUSES = [
  { icon: "●", text: "정상", className: "text-ok" },
  { icon: "▲", text: "경고", className: "text-wa" },
  { icon: "■", text: "긴급", className: "text-cr" },
  { icon: "◌", text: "OLD", className: "text-old" },
];

export default function Home() {
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">햇살관제 · 테마 토큰</h1>
        <ThemeToggle />
      </header>

      <section
        aria-labelledby="status-title"
        className="rounded-lg border border-ln bg-sf p-4"
      >
        <h2 id="status-title" className="mb-3 font-medium text-mu">
          상태 표시
        </h2>
        <ul className="flex flex-wrap gap-4">
          {STATUSES.map((s) => (
            <li key={s.text} className={`font-semibold ${s.className}`}>
              <span aria-hidden="true">{s.icon}</span> {s.text}
            </li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="token-title"
        className="rounded-lg border border-ln bg-sf p-4"
      >
        <h2 id="token-title" className="mb-3 font-medium text-mu">
          색상 토큰
        </h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {SWATCHES.map((s) => (
            <li key={s.name} className="flex flex-col gap-1.5">
              <span
                className={`h-10 rounded-md border border-ln ${s.className}`}
              />
              <code className="text-tx">--{s.name}</code>
              <span className="text-xs text-mu">{s.use}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
