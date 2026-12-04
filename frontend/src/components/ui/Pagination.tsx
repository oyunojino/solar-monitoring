import { Button } from "./Button";

type PaginationProps = {
  page: number;
  size: number;
  total: number;
  onChange: (page: number) => void;
};

/** "한 페이지 20건 · 1 / 3"과 이전·다음 버튼 */
export function Pagination({ page, size, total, onChange }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <nav
      aria-label="페이지"
      className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-mu"
    >
      <span aria-live="polite">
        한 페이지 {size}건 · 전체 {total.toLocaleString("ko-KR")}건 · {page} /{" "}
        {pages}
      </span>
      <span className="flex gap-2">
        <Button
          className="min-h-8 text-xs"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          이전
        </Button>
        <Button
          className="min-h-8 text-xs"
          disabled={page >= pages}
          onClick={() => onChange(page + 1)}
        >
          다음
        </Button>
      </span>
    </nav>
  );
}
