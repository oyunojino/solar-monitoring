import type { ReactNode } from "react";
import { Button } from "./Button";
import { StatusIcon } from "./StatusBadge";

export function Loading({ label = "불러오는 중" }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 py-8 text-mu"
    >
      <span
        aria-hidden="true"
        className="size-4 animate-spin rounded-full border-2 border-ln border-t-ac"
      />
      {label}
    </div>
  );
}

export function EmptyState({
  children = "데이터가 없습니다.",
}: {
  children?: ReactNode;
}) {
  return <p className="py-8 text-center text-mu">{children}</p>;
}

type ErrorStateProps = { message?: string; onRetry?: () => void };

export function ErrorState({
  message = "데이터를 불러오지 못했습니다.",
  onRetry,
}: ErrorStateProps) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 py-8">
      <span className="inline-flex items-center gap-1.5 text-cr">
        <StatusIcon tone="critical" />
        {message}
      </span>
      {onRetry && <Button onClick={onRetry}>다시 시도</Button>}
    </div>
  );
}
