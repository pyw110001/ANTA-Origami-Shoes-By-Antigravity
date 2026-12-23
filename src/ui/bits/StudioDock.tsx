import { uiText } from "../../i18n.ts";
import type React from "react";
import { Fragment, useId, useRef } from "react";
import { EASE_EXPO, EASE_OUT, Flip, gsap, prefersReducedMotion, useGSAP } from "../../motion/gsapSetup.ts";

export interface StudioDockItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  active?: boolean;
  dividerBefore?: boolean;
  onClick: () => void;
  title?: string;
}

export interface StudioDockProps {
  items: readonly StudioDockItem[];
  magnification?: number; // default 1.16
  distance?: number; // default 96
  className?: string;
  ariaLabel?: string;
}

export function StudioDock({
  items,
  magnification = 1.16,
  distance = 96,
  className,
  ariaLabel = "视口工具栏",
}: StudioDockProps) {
  const dockRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const scaleToRef = useRef<(gsap.QuickToFunc | null)[]>([]);
  const reducedRef = useRef(false);
  const pendingFlipRef = useRef<Flip.FlipState | null>(null);
  const flipId = useId();

  const activeId = items.find((item) => item.active)?.id ?? "";

  // Setup GSAP quickTo scalers for zero-rerender magnification on pointermove
  useGSAP(
    () => {
      const dock = dockRef.current;
      if (!dock) return;

      const mm = gsap.matchMedia();
      mm.add(
        { reduceMotion: "(prefers-reduced-motion: reduce)" },
        (context) => {
          const reduced = Boolean(context.conditions?.reduceMotion);
          reducedRef.current = reduced;

          const buttons = itemRefs.current;
          if (reduced || magnification <= 1) {
            scaleToRef.current = [];
            buttons.forEach((btn) => {
              if (btn) gsap.set(btn, { scale: 1, clearProps: "transform" });
            });
            return;
          }

          scaleToRef.current = buttons.map((btn) =>
            btn ? gsap.quickTo(btn, "scale", { duration: 0.22, ease: EASE_OUT }) : null,
          );

          return () => {
            scaleToRef.current = [];
          };
        },
        dock,
      );

      return () => {
        mm.revert();
      };
    },
    { scope: dockRef, dependencies: [items.length, magnification], revertOnUpdate: true },
  );

  // Flip transition for active hairline indicator
  useGSAP(
    () => {
      const state = pendingFlipRef.current;
      pendingFlipRef.current = null;
      if (!state || prefersReducedMotion()) return;
      const indicator = dockRef.current?.querySelector<HTMLElement>(".bit-dock-indicator");
      if (!indicator) return;
      Flip.from(state, {
        targets: indicator,
        duration: 0.34,
        ease: EASE_EXPO,
        absolute: true,
        simple: true,
        prune: true,
      });
    },
    { scope: dockRef, dependencies: [activeId] },
  );

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (reducedRef.current || magnification <= 1) return;
    const pointerX = event.clientX;
    const buttons = itemRefs.current;

    // Batch all DOM layout reads first to avoid layout thrashing
    const centers: number[] = [];
    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      if (!btn) {
        centers.push(Number.NaN);
      } else {
        const rect = btn.getBoundingClientRect();
        centers.push(rect.left + rect.width * 0.5);
      }
    }

    // Batch all GSAP writes after reads
    const delta = magnification - 1;
    for (let i = 0; i < centers.length; i++) {
      const setter = scaleToRef.current[i];
      const cx = centers[i];
      if (!setter || Number.isNaN(cx)) continue;
      const dist = Math.abs(pointerX - cx);
      if (dist >= distance) {
        setter(1);
      } else {
        const ratio = Math.cos((dist / distance) * (Math.PI * 0.5));
        setter(1 + delta * ratio);
      }
    }
  }

  function handlePointerLeave() {
    if (reducedRef.current) return;
    for (let i = 0; i < scaleToRef.current.length; i++) {
      scaleToRef.current[i]?.(1);
    }
  }

  function handleItemClick(item: StudioDockItem) {
    if (!prefersReducedMotion()) {
      const indicator = dockRef.current?.querySelector<HTMLElement>(".bit-dock-indicator");
      pendingFlipRef.current = indicator ? Flip.getState(indicator) : null;
    } else {
      pendingFlipRef.current = null;
    }
    item.onClick();
  }

  const classes = ["bit-studio-dock", className].filter(Boolean).join(" ");

  return (
    <div
      ref={dockRef}
      className={classes}
      role="toolbar"
      aria-label={uiText(ariaLabel)}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      {items.map((item, index) => (
        <Fragment key={item.id}>
          {item.dividerBefore && <span className="bit-dock-divider" aria-hidden="true" />}
          <button
            ref={(node) => {
              itemRefs.current[index] = node;
            }}
            type="button"
            className="bit-dock-item"
            title={uiText(item.title ?? item.label)}
            aria-label={uiText(item.title ?? item.label)}
            aria-pressed={item.active}
            data-active={item.active ? "true" : undefined}
            onClick={() => handleItemClick(item)}
          >
            {item.active && (
              <span
                className="bit-dock-indicator"
                data-flip-id={`studio-dock-${flipId}`}
                aria-hidden="true"
              />
            )}
            <span className="bit-dock-item-inner">
              {item.icon && (
                <span className="bit-dock-icon" aria-hidden="true">
                  {item.icon}
                </span>
              )}
              <span className="bit-dock-label">{uiText(item.label)}</span>
            </span>
          </button>
        </Fragment>
      ))}
    </div>
  );
}
