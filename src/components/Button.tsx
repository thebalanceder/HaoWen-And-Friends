import type { ComponentProps, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "quiet";

// One primary button per screen. 44 px tap target. Primary is pandan, the brand colour.
const variants: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover",
  secondary: "bg-surface text-text border-hairline-2 hover:border-text-2",
  quiet: "bg-transparent text-muted hover:bg-surface hover:text-text",
};

export const buttonClass = (variant: ButtonVariant = "primary", block = false) =>
  [
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-control border border-transparent px-4",
    "text-base font-semibold leading-none cursor-pointer select-none",
    "transition-[background-color,border-color,color,transform] duration-[120ms] ease-out",
    "active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45 disabled:active:translate-y-0",
    "aria-busy:cursor-progress aria-busy:opacity-100",
    block ? "w-full" : "",
    variants[variant],
  ].join(" ");

type Props = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  block?: boolean;
  /** Shows a spinner and blocks further taps until the action finishes. */
  loading?: boolean;
  loadingText?: ReactNode;
};

export function Button({
  variant = "primary",
  block = false,
  loading = false,
  loadingText,
  disabled,
  type = "button",
  className = "",
  children,
  ...rest
}: Props) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${buttonClass(variant, block)} ${className}`}
      {...rest}
    >
      {loading ? (
        <>
          <span aria-hidden="true" className="size-[18px] animate-spin rounded-full border-2 border-current border-r-transparent" />
          {loadingText ?? children}
        </>
      ) : (
        children
      )}
    </button>
  );
}
