import type React from "react";
import { useRef } from "react";
import { EASE_OUT, gsap, useGSAP } from "../../motion/gsapSetup.ts";

export interface AnimatedPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  direction?: "up" | "left" | "right" | "fade";
  distance?: number; // default 12
  duration?: number; // default 0.42
  staggerSelector?: string; // optional child stagger e.g. "[data-bit-item]"
  triggerKey?: string | number;
}

export function AnimatedPanel({
  direction = "up",
  distance = 12,
  duration = 0.42,
  staggerSelector,
  triggerKey,
  className,
  children,
  ...rest
}: AnimatedPanelProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);

  useGSAP(
    () => {
      const panel = panelRef.current;
      if (!panel) return;

      const fromX = direction === "left" ? -distance : direction === "right" ? distance : 0;
      const fromY = direction === "up" ? distance : 0;

      const mm = gsap.matchMedia();
      mm.add(
        { reduceMotion: "(prefers-reduced-motion: reduce)" },
        (context) => {
          const reduced = Boolean(context.conditions?.reduceMotion);
          const staggerTargets = staggerSelector
            ? panel.querySelectorAll<HTMLElement>(staggerSelector)
            : null;

          if (reduced) {
            gsap.set(panel, { autoAlpha: 1, x: 0, y: 0, clearProps: "transform,opacity,visibility" });
            if (staggerTargets?.length) {
              gsap.set(staggerTargets, {
                autoAlpha: 1,
                x: 0,
                y: 0,
                clearProps: "transform,opacity,visibility",
              });
            }
            return;
          }

          const tl = gsap.timeline({
            defaults: { duration, ease: EASE_OUT },
          });

          tl.fromTo(
            panel,
            { autoAlpha: 0, x: fromX, y: fromY },
            {
              autoAlpha: 1,
              x: 0,
              y: 0,
              clearProps: "transform,opacity,visibility",
            },
            0,
          );

          if (staggerTargets?.length) {
            tl.fromTo(
              staggerTargets,
              { autoAlpha: 0, y: Math.min(8, distance) },
              {
                autoAlpha: 1,
                y: 0,
                duration: Math.max(0.24, duration * 0.8),
                stagger: 0.04,
                clearProps: "transform,opacity,visibility",
              },
              0.06,
            );
          }
        },
        panel,
      );

      return () => {
        mm.revert();
      };
    },
    {
      scope: panelRef,
      dependencies: [direction, distance, duration, staggerSelector, triggerKey],
      revertOnUpdate: true,
    },
  );

  const classes = ["bit-animated-panel", className].filter(Boolean).join(" ");

  return (
    <div ref={panelRef} className={classes} {...rest}>
      {children}
    </div>
  );
}
