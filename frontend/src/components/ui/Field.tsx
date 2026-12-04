import type {
  InputHTMLAttributes,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { cn } from "./cn";

const fieldClass = cn(
  "min-h-9 max-w-full rounded-md border border-ln bg-sf2 text-tx font-[inherit]",
  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ac",
  "disabled:opacity-50 aria-invalid:border-cr",
);

export function Select({
  className,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(fieldClass, "px-3", className)} {...props} />;
}

export function Input({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(fieldClass, "px-2.5", className)} {...props} />;
}

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        fieldClass,
        "w-full resize-y px-2.5 py-2 leading-relaxed",
        className,
      )}
      {...props}
    />
  );
}
