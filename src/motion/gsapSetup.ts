import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { Flip } from "gsap/Flip";
import { Observer } from "gsap/Observer";
import { ScrambleTextPlugin } from "gsap/ScrambleTextPlugin";
import { SplitText } from "gsap/SplitText";
import type { RefObject } from "react";

gsap.registerPlugin(Flip, Observer, ScrambleTextPlugin, SplitText, useGSAP);

export { Flip, gsap, Observer, ScrambleTextPlugin, SplitText, useGSAP };

/** Shared studio motion constants */
export const EASE_OUT = "power3.out" as const;
export const EASE_EXPO = "expo.out" as const;
export const EASE_SMOOTH = "power2.inOut" as const;

export const DURATION_FAST = 0.28 as const;
export const DURATION_MED = 0.52 as const;
export const DURATION_STAGE = 0.72 as const;

/** Shared Phase 2 contract types */
export type CmfRevealStage = "sketch" | "solid" | "cmf";
export type StudioLighting = "dark-rim" | "office" | "daylight" | "raking";

/** Checks whether the user prefers reduced motion. Safe in non-DOM/SSR environments. */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export interface AnimateNumberOptions {
  from: number;
  to: number;
  duration?: number;
  ease?: string;
  decimals?: number;
  onUpdate: (value: number, formatted: string) => void;
  onComplete?: () => void;
}

/**
 * Smoothly tweens a numeric readout via GSAP, honoring prefers-reduced-motion.
 * Returns the GSAP Tween so callers can kill it on cleanup or interruption.
 */
export function animateNumber({
  from,
  to,
  duration = DURATION_MED,
  ease = EASE_OUT,
  decimals = 2,
  onUpdate,
  onComplete,
}: AnimateNumberOptions): gsap.core.Tween {
  const format = (value: number) => value.toFixed(decimals);
  const proxy = { value: from };

  if (prefersReducedMotion() || duration <= 0 || from === to) {
    proxy.value = to;
    onUpdate(to, format(to));
    onComplete?.();
    return gsap.set(proxy, { value: to });
  }

  return gsap.to(proxy, {
    value: to,
    duration,
    ease,
    onUpdate: () => {
      onUpdate(proxy.value, format(proxy.value));
    },
    onComplete: () => {
      onUpdate(to, format(to));
      onComplete?.();
    },
  });
}

export interface Vector3Like {
  x: number;
  y: number;
  z: number;
}

export interface CameraLike {
  position: Vector3Like;
  fov?: number;
  updateProjectionMatrix?: () => void;
}

export interface OrbitControlsLike {
  target: Vector3Like;
  update: () => void;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

export interface TweenCameraOptions {
  camera: CameraLike;
  controls: OrbitControlsLike;
  position: readonly [number, number, number] | Vector3Like;
  target: readonly [number, number, number] | Vector3Like;
  fov?: number;
  duration?: number;
  ease?: string;
  onUpdate?: () => void;
  onComplete?: () => void;
}

function toVec3(input: readonly [number, number, number] | Vector3Like): Vector3Like {
  if (Array.isArray(input)) {
    return { x: input[0], y: input[1], z: input[2] };
  }
  return input as Vector3Like;
}

/**
 * Smoothly tweens a Three.js camera.position and OrbitControls.target in sync using a GSAP timeline.
 * Automatically kills the active camera tween when the user begins dragging/zooming OrbitControls,
 * and cleans up all listeners on completion or interruption.
 */
export function tweenCamera({
  camera,
  controls,
  position,
  target,
  fov,
  duration = DURATION_STAGE,
  ease = EASE_EXPO,
  onUpdate,
  onComplete,
}: TweenCameraOptions): gsap.core.Timeline {
  const nextPos = toVec3(position);
  const nextTarget = toVec3(target);

  gsap.killTweensOf(camera.position);
  gsap.killTweensOf(controls.target);
  if (typeof fov === "number") {
    gsap.killTweensOf(camera);
  }

  if (prefersReducedMotion() || duration <= 0) {
    camera.position.x = nextPos.x;
    camera.position.y = nextPos.y;
    camera.position.z = nextPos.z;
    controls.target.x = nextTarget.x;
    controls.target.y = nextTarget.y;
    controls.target.z = nextTarget.z;
    if (typeof fov === "number" && typeof camera.fov === "number") {
      camera.fov = fov;
      camera.updateProjectionMatrix?.();
    }
    controls.update();
    onUpdate?.();
    onComplete?.();
    return gsap.timeline();
  }

  let detached = false;
  let tl: gsap.core.Timeline;

  const detach = () => {
    if (detached) return;
    detached = true;
    controls.removeEventListener?.("start", onUserInteract);
  };

  const onUserInteract = () => {
    detach();
    tl.kill();
  };

  tl = gsap.timeline({
    defaults: { duration, ease, overwrite: "auto" },
    onUpdate: () => {
      if (typeof fov === "number" && typeof camera.fov === "number") {
        camera.updateProjectionMatrix?.();
      }
      controls.update();
      onUpdate?.();
    },
    onComplete: () => {
      detach();
      onComplete?.();
    },
    onInterrupt: () => {
      detach();
    },
  });

  tl.to(camera.position, { x: nextPos.x, y: nextPos.y, z: nextPos.z }, 0);
  tl.to(controls.target, { x: nextTarget.x, y: nextTarget.y, z: nextTarget.z }, 0);
  if (typeof fov === "number" && typeof camera.fov === "number") {
    tl.to(camera, { fov }, 0);
  }

  controls.addEventListener?.("start", onUserInteract);

  return tl;
}

export interface StageEnterOptions {
  selector?: string;
  y?: number;
  duration?: number;
  stagger?: number;
  ease?: string;
}

/**
 * Runs a crisp, compositor-only (transform + opacity) staggered reveal for elements matching
 * `[data-gsap="reveal"]` inside `containerRef` whenever `deps` change.
 * Uses `useGSAP` + `gsap.matchMedia()` for automatic cleanup and reduced-motion accessibility.
 */
export function useStageEnter(
  containerRef: RefObject<HTMLElement | null>,
  deps: readonly unknown[] = [],
  options: StageEnterOptions = {},
): void {
  const {
    selector = '[data-gsap="reveal"]',
    y = 14,
    duration = DURATION_MED,
    stagger = 0.055,
    ease = EASE_OUT,
  } = options;

  useGSAP(
    () => {
      const root = containerRef.current;
      if (!root) return;
      const targets = root.querySelectorAll<HTMLElement>(selector);
      if (!targets.length) return;

      const mm = gsap.matchMedia();
      mm.add(
        { reduceMotion: "(prefers-reduced-motion: reduce)" },
        (context) => {
          const reduceMotion = Boolean(context.conditions?.reduceMotion);
          if (reduceMotion) {
            gsap.set(targets, { opacity: 1, y: 0, clearProps: "transform,opacity" });
            return;
          }
          gsap.fromTo(
            targets,
            { opacity: 0, y },
            {
              opacity: 1,
              y: 0,
              duration,
              stagger,
              ease,
              clearProps: "transform,opacity",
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
      scope: containerRef,
      dependencies: [...deps],
      revertOnUpdate: true,
    },
  );
}
