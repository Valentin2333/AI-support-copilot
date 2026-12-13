import type { Tone } from "@/lib/labels";

/**
 * Tone classes as complete literals, so Tailwind finds them (no string building).
 * Every tone has text, icon, tint and line roles (docs/DESIGN.md 6.2).
 */
export const TONE_CLASSES: Record<Tone, { fg: string; icon: string; bg: string; line: string }> = {
  success: {
    fg: "text-success-fg",
    icon: "text-success-icon",
    bg: "bg-success-bg",
    line: "border-success-line",
  },
  attention: {
    fg: "text-attention-fg",
    icon: "text-attention-icon",
    bg: "bg-attention-bg",
    line: "border-attention-line",
  },
  money: {
    fg: "text-money-fg",
    icon: "text-money-icon",
    bg: "bg-money-bg",
    line: "border-money-line",
  },
  danger: {
    fg: "text-danger-fg",
    icon: "text-danger-icon",
    bg: "bg-danger-bg",
    line: "border-danger-line",
  },
  info: {
    fg: "text-info-fg",
    icon: "text-info-icon",
    bg: "bg-info-bg",
    line: "border-info-line",
  },
  neutral: {
    fg: "text-neutral-fg",
    icon: "text-neutral-icon",
    bg: "bg-neutral-bg",
    line: "border-neutral-line",
  },
};
