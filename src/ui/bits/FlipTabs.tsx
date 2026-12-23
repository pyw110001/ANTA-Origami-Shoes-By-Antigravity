import { uiText } from "../../i18n.ts";
import type React from "react";
import { useId, useRef } from "react";
import { EASE_EXPO, Flip, prefersReducedMotion, useGSAP } from "../../motion/gsapSetup.ts";

export interface FlipTabItem {
  id: string;
  label: React.ReactNode;
  badge?: React.ReactNode;
  disabled?: boolean;
}

export interface FlipTabsProps {
  items: readonly FlipTabItem[];
  activeId: string;
  onSelect: (id: string) => void;
  variant?: "pill" | "underline";
  className?: string;
  ariaLabel?: string;
}

export function FlipTabs({
  items,
  activeId,
  onSelect,
  variant = "pill",
  className,
  ariaLabel,
}: FlipTabsProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pendingFlipRef = useRef<Flip.FlipState | null>(null);
  const flipId = useId();

  useGSAP(
    () => {
      const state = pendingFlipRef.current;
      pendingFlipRef.current = null;
      if (!state || prefersReducedMotion()) return;
      const indicator = containerRef.current?.querySelector<HTMLElement>(".bit-flip-tabs-indicator");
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
    { scope: containerRef, dependencies: [activeId] },
  );

  function selectWithFlip(nextId: string) {
    if (nextId === activeId) return;
    if (!prefersReducedMotion()) {
      const indicator = containerRef.current?.querySelector<HTMLElement>(".bit-flip-tabs-indicator");
      pendingFlipRef.current = indicator ? Flip.getState(indicator) : null;
    } else {
      pendingFlipRef.current = null;
    }
    onSelect(nextId);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const enabled = items.filter((item) => !item.disabled);
    if (enabled.length < 2) return;
    const currentIndex = enabled.findIndex((item) => item.id === activeId);
    if (currentIndex < 0) return;
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const next = enabled[(currentIndex + delta + enabled.length) % enabled.length];
    if (!next) return;
    event.preventDefault();
    selectWithFlip(next.id);
    const nextButton = containerRef.current?.querySelector<HTMLButtonElement>(
      `button[data-tab-id="${CSS.escape(next.id)}"]`,
    );
    nextButton?.focus();
  }

  const classes = ["bit-flip-tabs", `bit-flip-tabs--${variant}`, className].filter(Boolean).join(" ");

  return (
    <div
      ref={containerRef}
      className={classes}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
    >
      {items.map((item) => {
        const isActive = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            data-tab-id={item.id}
            aria-selected={isActive}
            aria-pressed={isActive}
            disabled={item.disabled}
            className="bit-flip-tab"
            data-active={isActive ? "true" : undefined}
            onClick={() => selectWithFlip(item.id)}
          >
            {isActive && (
              <span
                className="bit-flip-tabs-indicator"
                data-flip-id={`flip-tabs-${flipId}`}
                aria-hidden="true"
              />
            )}
            <span className="bit-flip-tab-content">
              <span className="bit-flip-tab-label">{uiText(item.label)}</span>
              {item.badge !== undefined && item.badge !== null && (
                <span className="bit-flip-tab-badge">{item.badge}</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
