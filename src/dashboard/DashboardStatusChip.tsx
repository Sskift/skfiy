import type { ReactNode } from "react";
import type { Tone } from "./model";

export function StatusChip({
  ariaLabel,
  children,
  tone
}: {
  ariaLabel?: string;
  children: ReactNode;
  tone: Tone;
}) {
  return (
    <span
      aria-label={ariaLabel}
      className="skfiy-dashboard-chip chip"
      data-tone={tone}
    >
      <span>{children}</span>
    </span>
  );
}
