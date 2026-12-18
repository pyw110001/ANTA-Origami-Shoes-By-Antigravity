import type React from "react";
import { useRef } from "react";
import { EASE_OUT, gsap, useGSAP } from "../../motion/gsapSetup.ts";

export interface SpotlightCardProps extends React.HTMLAttributes<HTMLDivElement> {
  as?: "div" | "article" | "section" | "button";
  active?: boolean;
  spotlightSize?: number; // default 240
  spotlightColor?: string; // default "rgba(255,255,255,0.065)"
  borderGlowColor?: string; // default "rgba(255,255,255,0.24)"
  disabled?: boolean;
}

export function SpotlightCard({
  as = "div",
  active = false,
  spotlightSize = 240,
  spotlightColor,
  borderGlowColor,
  disabled = false,
  className,
  style,
  children,
  onPointerMove,
  onPointerEnter,
  onPointerLeave,
  ...rest
}: SpotlightCardProps) {
  const cardRef = useRef<HTMLElement | null>(null);
  const quickRef = useRef<{
    x: gsap.QuickToFunc | null;
    y: gsap.QuickToFunc | null;
    alpha: gsap.QuickToFunc | null;
    reduced: boolean;
  }>({ x: null, y: null, alpha: null, reduced: false });

  useGSAP(
    () => {
      const el = cardRef.current;
      if (!el) return;

      const mm = gsap.matchMedia();
      mm.add(
        { reduceMotion: "(prefers-reduced-motion: reduce)" },
        (context) => {
          const reduced = Boolean(context.conditions?.reduceMotion);
          quickRef.current.reduced = reduced;

          if (reduced || disabled) {
            quickRef.current.x = null;
            quickRef.current.y = null;
            quickRef.current.alpha = null;
            gsap.set(el, { "--spot-alpha": 0 });
            return;
          }

          gsap.set(el, { "--spot-x": 0, "--spot-y": 0, "--spot-alpha": 0 });
          quickRef.current.x = gsap.quickTo(el, "--spot-x", { duration: 0.2, ease: EASE_OUT });
          quickRef.current.y = gsap.quickTo(el, "--spot-y", { duration: 0.2, ease: EASE_OUT });
          quickRef.current.alpha = gsap.quickTo(el, "--spot-alpha", { duration: 0.24, ease: EASE_OUT });

          return () => {
            quickRef.current.x = null;
            quickRef.current.y = null;
            quickRef.current.alpha = null;
          };
        },
        el,
      );

      return () => {
        mm.revert();
      };
    },
    { scope: cardRef, dependencies: [disabled], revertOnUpdate: true },
  );

  function handlePointerEnter(event: React.PointerEvent<HTMLElement>) {
    if (!disabled && !quickRef.current.reduced) {
      const el = cardRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        const lx = event.clientX - rect.left;
        const ly = event.clientY - rect.top;
        gsap.set(el, { "--spot-x": lx, "--spot-y": ly });
        quickRef.current.alpha?.(1);
      }
    }
    onPointerEnter?.(event as React.PointerEvent<HTMLDivElement>);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLElement>) {
    if (!disabled && !quickRef.current.reduced) {
      const el = cardRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        quickRef.current.x?.(event.clientX - rect.left);
        quickRef.current.y?.(event.clientY - rect.top);
      }
    }
    onPointerMove?.(event as React.PointerEvent<HTMLDivElement>);
  }

  function handlePointerLeave(event: React.PointerEvent<HTMLElement>) {
    if (!quickRef.current.reduced) {
      quickRef.current.alpha?.(0);
    }
    onPointerLeave?.(event as React.PointerEvent<HTMLDivElement>);
  }

  const mergedStyle: React.CSSProperties = {
    ...style,
    ["--spot-size" as string]: `${spotlightSize}px`,
    ...(spotlightColor ? { ["--spot-color" as string]: spotlightColor } : null),
    ...(borderGlowColor ? { ["--spot-border-color" as string]: borderGlowColor } : null),
  };

  const classes = ["bit-spotlight-card", className].filter(Boolean).join(" ");

  if (as === "button") {
    const buttonRest = rest as React.ButtonHTMLAttributes<HTMLButtonElement>;
    return (
      <button
        ref={(node) => {
          cardRef.current = node;
        }}
        type={buttonRest.type ?? "button"}
        disabled={disabled}
        className={classes}
        style={mergedStyle}
        data-active={active ? "true" : undefined}
        onPointerEnter={handlePointerEnter}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        {...buttonRest}
      >
        {children}
      </button>
    );
  }

  const Tag = as;
  return (
    <Tag
      ref={(node: HTMLElement | null) => {
        cardRef.current = node;
      }}
      className={classes}
      style={mergedStyle}
      data-active={active ? "true" : undefined}
      data-disabled={disabled ? "true" : undefined}
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      {...rest}
    >
      {children}
    </Tag>
  );
}
