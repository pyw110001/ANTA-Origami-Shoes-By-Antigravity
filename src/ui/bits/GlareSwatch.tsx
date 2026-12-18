import type React from "react";

export interface GlareSwatchProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  glareAngle?: number; // default 125
  glareOpacity?: number; // default 0.16
}

export function GlareSwatch({
  active = false,
  glareAngle = 125,
  glareOpacity = 0.16,
  className,
  style,
  type = "button",
  children,
  "aria-pressed": ariaPressed,
  ...rest
}: GlareSwatchProps) {
  const mergedStyle: React.CSSProperties = {
    ...style,
    ["--glare-angle" as string]: `${glareAngle}deg`,
    ["--glare-opacity" as string]: String(glareOpacity),
  };

  const classes = ["bit-glare-swatch", className].filter(Boolean).join(" ");

  return (
    <button
      type={type}
      className={classes}
      style={mergedStyle}
      data-active={active ? "true" : undefined}
      aria-pressed={ariaPressed ?? active}
      {...rest}
    >
      {children}
    </button>
  );
}
