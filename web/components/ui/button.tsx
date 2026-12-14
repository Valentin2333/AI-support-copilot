import { CircleNotch } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

export type ButtonVariant =
  | "primary"
  | "primary-blocked"
  | "secondary"
  | "ghost"
  | "ghost-canvas"
  | "danger"
  | "danger-secondary";
export type ButtonSize = "sm" | "md" | "lg";

const FORCED_BOUNDARY =
  "border border-transparent forced-colors:border-[color:ButtonText] forced-colors:disabled:border-[color:GrayText] forced-colors:aria-busy:border-[color:GrayText] forced-colors:aria-busy:text-[color:GrayText]";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: `${FORCED_BOUNDARY} bg-accent text-fg-on-accent hover:bg-accent-hover active:bg-accent-pressed disabled:bg-skeleton disabled:text-fg-disabled`,
  "primary-blocked":
    "border border-transparent bg-skeleton text-fg-disabled forced-colors:border-[color:GrayText] forced-colors:text-[color:GrayText]",
  secondary:
    "border border-line-strong bg-muted text-fg hover:bg-muted-hover active:bg-muted-pressed disabled:border-line disabled:bg-muted disabled:text-fg-disabled",
  ghost:
    "text-fg-secondary hover:bg-surface-hover hover:text-fg active:bg-surface-hover-canvas disabled:text-fg-disabled",
  "ghost-canvas":
    "text-fg-secondary hover:bg-surface-hover-canvas hover:text-fg disabled:text-fg-disabled",
  danger: `${FORCED_BOUNDARY} bg-danger-solid text-fg-on-danger hover:bg-danger-solid-hover disabled:bg-skeleton disabled:text-fg-disabled`,
  "danger-secondary":
    "border border-line-strong bg-muted text-danger-fg hover:bg-muted-hover active:bg-muted-pressed disabled:border-line disabled:bg-muted disabled:text-fg-disabled",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "h-control-sm gap-1.5 px-2 text-small",
  md: "h-control gap-2 px-3 text-body",
  lg: "h-control-lg gap-2 px-4 text-body",
};

export function buttonClasses(
  variant: ButtonVariant = "secondary",
  size: ButtonSize = "md",
  className?: string,
) {
  return cn(
    "color-motion inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-md font-medium",
    "pointer-coarse:min-h-touch disabled:cursor-not-allowed aria-disabled:cursor-not-allowed",
    VARIANTS[variant],
    SIZES[size],
    className,
  );
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  trailing?: ReactNode;
  loading?: boolean;
};

export function Button({
  variant = "secondary",
  size = "md",
  icon,
  trailing,
  loading = false,
  className,
  children,
  onClick,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      {...rest}
      aria-busy={loading || undefined}
      aria-disabled={loading || rest["aria-disabled"] || undefined}
      onClick={loading ? (event) => event.preventDefault() : onClick}
      className={buttonClasses(variant, size, className)}
    >
      {loading ? <CircleNotch size={16} aria-hidden="true" className="spin" /> : icon}
      {children}
      {trailing}
    </button>
  );
}

type ButtonLinkProps = ComponentProps<typeof Link> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
};

export function ButtonLink({
  variant = "secondary",
  size = "md",
  icon,
  className,
  children,
  ...rest
}: ButtonLinkProps) {
  return (
    <Link {...rest} className={buttonClasses(variant, size, className)}>
      {icon}
      {children}
    </Link>
  );
}

export const linkClasses =
  "color-motion rounded-xs text-fg-accent underline decoration-1 underline-offset-2 hover:decoration-2 focus-visible:decoration-2";

export const plainLinkClasses =
  "color-motion rounded-xs text-fg-accent underline-offset-2 hover:underline";
