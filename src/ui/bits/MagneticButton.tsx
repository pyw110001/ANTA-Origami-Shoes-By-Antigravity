import type React from "react";
import { useRef } from "react";
import { EASE_OUT, gsap, useGSAP } from "../../motion/gsapSetup.ts";

export interface MagneticButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "outline" | "ghost";
  strength?: number; // default 0.22
  maxOffset?: number; // default 5 (px)
  specular?: boolean; // default true (1px hairline top edge)
}

export function MagneticButton({
  variant = "outline",
  strength = 0.22,
  maxOffset = 5,
  specular = true,
  className,
  children,
  disabled,
  type = "button",
  onPointerMove,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  onBlur,
  onClick,
  ...rest
}: MagneticButtonProps) {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const innerRef = useRef<HTMLSpanElement | null>(null);
  const quickRef = useRef<{
    x: gsap.QuickToFunc | null;
    y: gsap.QuickToFunc | null;
    scale: gsap.QuickToFunc | null;
    reduced: boolean;
  }>({ x: null, y: null, scale: null, reduced: false });

  useGSAP(
    () => {
      const inner = innerRef.current;
      const btn = buttonRef.current;
      if (!inner || !btn) return;

      const mm = gsap.matchMedia();
      mm.add(
        { reduceMotion: "(prefers-reduced-motion: reduce)" },
        (context) => {
          const reduced = Boolean(context.conditions?.reduceMotion);
          quickRef.current.reduced = reduced;

          if (reduced || disabled) {
            quickRef.current.x = null;
            quickRef.current.y = null;
            quickRef.current.scale = null;
            gsap.set(inner, { x: 0, y: 0, scale: 1, clearProps: "transform" });
            return;
          }

          quickRef.current.x = gsap.quickTo(inner, "x", { duration: 0.32, ease: EASE_OUT });
          quickRef.current.y = gsap.quickTo(inner, "y", { duration: 0.32, ease: EASE_OUT });
          quickRef.current.scale = gsap.quickTo(inner, "scale", { duration: 0.18, ease: EASE_OUT });

          return () => {
            quickRef.current.x = null;
            quickRef.current.y = null;
            quickRef.current.scale = null;
          };
        },
        btn,
      );

      return () => {
        mm.revert();
      };
    },
    { scope: buttonRef, dependencies: [disabled], revertOnUpdate: true },
  );

  function resetMagnet() {
    if (quickRef.current.reduced) return;
    quickRef.current.x?.(0);
    quickRef.current.y?.(0);
    quickRef.current.scale?.(1);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    if (!disabled && !quickRef.current.reduced) {
      const btn = buttonRef.current;
      if (btn) {
        const rect = btn.getBoundingClientRect();
        const dx = (event.clientX - (rect.left + rect.width / 2)) * strength;
        const dy = (event.clientY - (rect.top + rect.height / 2)) * strength;
        quickRef.current.x?.(gsap.utils.clamp(-maxOffset, maxOffset, dx));
        quickRef.current.y?.(gsap.utils.clamp(-maxOffset, maxOffset, dy));
      }
    }
    onPointerMove?.(event);
  }

  function handlePointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    if (!disabled && !quickRef.current.reduced) {
      quickRef.current.scale?.(0.985);
    }
    onPointerDown?.(event);
  }

  function handlePointerUp(event: React.PointerEvent<HTMLButtonElement>) {
    if (!quickRef.current.reduced) {
      quickRef.current.scale?.(1);
    }
    onPointerUp?.(event);
  }

  function handlePointerLeave(event: React.PointerEvent<HTMLButtonElement>) {
    resetMagnet();
    onPointerLeave?.(event);
  }

  function handlePointerCancel(event: React.PointerEvent<HTMLButtonElement>) {
    resetMagnet();
    onPointerCancel?.(event);
  }

  function handleBlur(event: React.FocusEvent<HTMLButtonElement>) {
    resetMagnet();
    onBlur?.(event);
  }

  function handleClick(event: React.MouseEvent<HTMLButtonElement>) {
    resetMagnet();
    onClick?.(event);
  }

  const classes = ["bit-magnetic-btn", `bit-magnetic-btn--${variant}`, className].filter(Boolean).join(" ");

  return (
    <button
      ref={buttonRef}
      type={type}
      disabled={disabled}
      className={classes}
      data-specular={specular ? "true" : undefined}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onPointerCancel={handlePointerCancel}
      onBlur={handleBlur}
      onClick={handleClick}
      {...rest}
    >
      <span ref={innerRef} className="bit-magnetic-inner">
        {children}
      </span>
    </button>
  );
}
