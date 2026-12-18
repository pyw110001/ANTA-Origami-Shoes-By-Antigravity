import type React from "react";

export interface ShinyBadgeProps {
  children: React.ReactNode;
  active?: boolean; // default true
  speed?: number; // default 4 (seconds)
  className?: string;
}

export function ShinyBadge({ children, active = true, speed = 4, className }: ShinyBadgeProps) {
  const classes = ["bit-shiny-badge", active ? "is-active" : undefined, className]
    .filter(Boolean)
    .join(" ");

  const style: React.CSSProperties = {
    ["--shiny-speed" as string]: `${speed}s`,
  };

  return (
    <span className={classes} style={style} data-active={active ? "true" : undefined}>
      <span className="bit-shiny-text">{children}</span>
    </span>
  );
}
