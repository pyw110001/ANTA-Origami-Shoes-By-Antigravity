import { useRef } from "react";
import { animateNumber, EASE_OUT, gsap, useGSAP } from "../../motion/gsapSetup.ts";

export interface DecryptedMetricProps {
  value: string | number;
  decimals?: number; // numeric count-up mode when value is number
  suffix?: string;
  prefix?: string;
  duration?: number; // default 0.36
  chars?: string; // default "0123456789ABCDEF·-"
  className?: string;
}

export function DecryptedMetric({
  value,
  decimals,
  suffix = "",
  prefix = "",
  duration = 0.36,
  chars = "0123456789ABCDEF·-",
  className,
}: DecryptedMetricProps) {
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const prevRef = useRef<string | number | null>(null);

  const resolvedDecimals =
    typeof value === "number" ? (decimals ?? (Number.isInteger(value) ? 0 : 2)) : 0;

  const formattedValue =
    typeof value === "number"
      ? `${prefix}${value.toFixed(resolvedDecimals)}${suffix}`
      : `${prefix}${value}${suffix}`;

  useGSAP(
    () => {
      const el = spanRef.current;
      if (!el) return;

      const prev = prevRef.current;
      prevRef.current = value;

      // Initial render: show clean formatted value immediately without idle scramble
      if (prev === null || prev === value) {
        el.textContent = formattedValue;
        return;
      }

      const mm = gsap.matchMedia();
      mm.add(
        { reduceMotion: "(prefers-reduced-motion: reduce)" },
        (context) => {
          const reduced = Boolean(context.conditions?.reduceMotion);
          if (reduced || duration <= 0) {
            el.textContent = formattedValue;
            return;
          }

          if (typeof value === "number") {
            const fromNum = typeof prev === "number" ? prev : value;
            const tween = animateNumber({
              from: fromNum,
              to: value,
              duration,
              ease: EASE_OUT,
              decimals: resolvedDecimals,
              onUpdate: (_n, formatted) => {
                el.textContent = `${prefix}${formatted}${suffix}`;
              },
            });
            return () => {
              tween.kill();
            };
          }

          const tween = gsap.to(el, {
            duration,
            ease: "none",
            scrambleText: {
              text: formattedValue,
              chars,
              speed: 0.45,
            },
            onComplete: () => {
              el.textContent = formattedValue;
            },
          });

          return () => {
            tween.kill();
          };
        },
        el,
      );

      return () => {
        mm.revert();
      };
    },
    {
      scope: spanRef,
      dependencies: [value, resolvedDecimals, prefix, suffix, duration, chars],
    },
  );

  const classes = ["bit-decrypted-metric", className].filter(Boolean).join(" ");

  return (
    <span ref={spanRef} className={classes}>
      {formattedValue}
    </span>
  );
}
