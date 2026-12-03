import type { ButtonHTMLAttributes } from "react";
import { cn } from "./cn";

type Variant = "default" | "primary";

export const buttonClass = (variant: Variant = "default") =>
  cn(
    "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border px-3 font-[inherit] whitespace-nowrap",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ac",
    "disabled:cursor-not-allowed disabled:opacity-50",
    variant === "primary"
      ? "border-ac bg-ac font-bold text-onac"
      : "border-ln bg-sf2 text-tx enabled:hover:border-ac",
  );

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
};

export function Button({
  variant = "default",
  className,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(buttonClass(variant), className)}
      {...props}
    />
  );
}
