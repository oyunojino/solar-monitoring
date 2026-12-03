import type { HTMLAttributes, ReactNode } from "react";
import { useId } from "react";
import { cn } from "./cn";

type PanelProps = Omit<HTMLAttributes<HTMLElement>, "title"> & {
  title?: ReactNode;
  /** 제목 오른쪽에 두는 보조 정보나 버튼 */
  actions?: ReactNode;
};

/** 목업의 카드 면. 제목이 있으면 section의 이름이 된다. */
export function Panel({
  title,
  actions,
  className,
  children,
  ...props
}: PanelProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={title ? titleId : undefined}
      className={cn(
        "min-w-0 rounded-[10px] bg-sf px-6 py-5 max-sm:px-4",
        className,
      )}
      {...props}
    >
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && (
            <h2 id={titleId} className="text-[15px] font-semibold">
              {title}
            </h2>
          )}
          {actions && (
            <div className="flex flex-wrap items-center gap-2">{actions}</div>
          )}
        </div>
      )}
      {children}
    </section>
  );
}
