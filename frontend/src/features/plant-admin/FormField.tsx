import { type ReactNode, useId } from "react";
import { cn } from "@/components/ui";

/** 이름표 + 입력 + 오류. 입력에는 id, aria-invalid, aria-describedby를 넘긴다. */
export function FormField({
  label,
  error,
  hint,
  className,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  className?: string;
  children: (props: {
    id: string;
    "aria-invalid": boolean;
    "aria-describedby": string | undefined;
  }) => ReactNode;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-xs text-mu">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": Boolean(error),
        "aria-describedby": note ? noteId : undefined,
      })}
      {note && (
        <p id={noteId} className={cn("text-xs", error ? "text-cr" : "text-mu")}>
          {error && <span aria-hidden="true">! </span>}
          {note}
        </p>
      )}
    </div>
  );
}
