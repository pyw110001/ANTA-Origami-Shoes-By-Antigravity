import { useMemo, useRef } from "react";
import { EASE_OUT, gsap, useGSAP } from "../../motion/gsapSetup.ts";

export interface BlurTextProps {
  text: string;
  as?: "h1" | "h2" | "h3" | "p" | "span";
  by?: "chars" | "words"; // default "chars" (CJK-safe via Intl.Segmenter)
  y?: number; // default 10
  blur?: number; // default 5
  stagger?: number; // default 0.024
  duration?: number; // default 0.44
  triggerKey?: string | number;
  className?: string;
}

function segmentText(text: string, by: "chars" | "words"): string[] {
  if (!text) return [];
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    const granularity = by === "words" ? "word" : "grapheme";
    const segmenter = new Intl.Segmenter(undefined, { granularity });
    return Array.from(segmenter.segment(text), (item) => item.segment);
  }
  return by === "words" ? text.split(/(\s+)/).filter(Boolean) : Array.from(text);
}

export function BlurText({
  text,
  as = "span",
  by = "chars",
  y = 10,
  blur = 5,
  stagger = 0.024,
  duration = 0.44,
  triggerKey,
  className,
}: BlurTextProps) {
  const rootRef = useRef<HTMLElement | null>(null);
  const segments = useMemo(() => segmentText(text, by), [text, by]);

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;
      const targets = root.querySelectorAll<HTMLElement>("[data-bit-blur-seg]");
      if (!targets.length) return;

      const mm = gsap.matchMedia();
      mm.add(
        { reduceMotion: "(prefers-reduced-motion: reduce)" },
        (context) => {
          const reduced = Boolean(context.conditions?.reduceMotion);
          if (reduced) {
            gsap.set(targets, {
              opacity: 1,
              y: 0,
              filter: "none",
              clearProps: "transform,opacity,filter",
            });
            return;
          }

          gsap.fromTo(
            targets,
            {
              opacity: 0,
              y,
              filter: `blur(${blur}px)`,
            },
            {
              opacity: 1,
              y: 0,
              filter: "blur(0px)",
              duration,
              stagger,
              ease: EASE_OUT,
              clearProps: "transform,opacity,filter",
            },
          );
        },
        root,
      );

      return () => {
        mm.revert();
      };
    },
    {
      scope: rootRef,
      dependencies: [text, by, y, blur, stagger, duration, triggerKey],
      revertOnUpdate: true,
    },
  );

  const Tag = as;
  const classes = ["bit-blur-text", className].filter(Boolean).join(" ");

  return (
    <Tag
      ref={(node: HTMLElement | null) => {
        rootRef.current = node;
      }}
      className={classes}
      aria-label={text}
    >
      {segments.map((seg, index) => (
        <span key={`${index}-${seg}`} className="bit-blur-seg-mask" aria-hidden="true">
          <span data-bit-blur-seg className="bit-blur-seg">
            {seg === " " ? "\u00A0" : seg}
          </span>
        </span>
      ))}
    </Tag>
  );
}
