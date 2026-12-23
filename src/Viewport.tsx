import { uiText } from "./i18n.ts";
import { useEffect, useId, useRef, useState } from "react";
import { RotateCcw, ScanSearch } from "lucide-react";
import { AnimatedReadout } from "./Controls.tsx";
import { DURATION_FAST, EASE_OUT, Flip, prefersReducedMotion, useGSAP } from "./motion/gsapSetup.ts";
import { createViewer, type CameraView, type Ruler, type SceneFrame } from "./viewer.ts";

const VIEWS = [
  ["oblique", "斜视"],
  ["top", "俯视"],
  ["side", "侧视"],
  ["heel", "后跟"],
] as const;

function RulerOverlay({ ruler }: { ruler: Ruler }) {
  const width = Math.ceil(Math.max(57, ruler.pixels + 24));
  return (
    <svg className="viewport-ruler" width={width} height="77" viewBox={"0 0 " + width + " 77"} aria-hidden="true">
      {ruler.axes.map(({ x, y, name }) => Math.hypot(x, y) > .07 && (
        <g key={name}>
          <line x1="25" y1="31" x2={25 + x * 24} y2={31 - y * 24}/>
          <text x={25 + x * 32} y={32 - y * 32} textAnchor="middle">{uiText(name)}</text>
        </g>
      ))}
      <path d={"M 9 61 v 6 h " + ruler.pixels + " v -6"}/>
      <text x="9" y="57" textAnchor="start">0</text>
      <text x={9 + ruler.pixels} y="57" textAnchor="end">{ruler.millimetres} mm</text>
    </svg>
  );
}

export interface ViewportTelemetryBadge {
  text: string;
  active?: boolean;
  title?: string;
}

export interface ViewportBiomechChip {
  key: string;
  label: string;
  value: string;
  verdict?: string;
  tone: "teal" | "cyan" | "emerald" | "amber" | "muted";
  title?: string;
}

const EXPLODED_LAYERS = [
  { color: "#CBD5E1", label: "上承托" },
  { color: "#A8B6C8", label: "折纸中底" },
  { color: "#8FA0B5", label: "下承托" },
  { color: "#4B5563", label: "橡胶外底" },
] as const;

export function Viewport({ frame, title, subtitle, view, onView, onPick, onInspect, stats, pressLabel, extraViews, telemetryBadge, biomechChips }: {
  frame: SceneFrame;
  title: string;
  subtitle: string;
  view: CameraView;
  onView: (value: CameraView) => void;
  onPick: (id: string, open: boolean) => void;
  onInspect: () => void;
  stats: { label: string; value: string; unit?: string }[];
  pressLabel?: string;
  extraViews?: { label:string; active:boolean; run:()=>void }[];
  telemetryBadge?: ViewportTelemetryBadge;
  biomechChips?: ViewportBiomechChip[];
}) {
  const panelRef = useRef<HTMLElement>(null);
  const viewBarRef = useRef<HTMLDivElement>(null);
  const viewFlipState = useRef<Flip.FlipState | null>(null);
  const flipId = useId();
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<ReturnType<typeof createViewer> | null>(null);
  const pick = useRef(onPick);
  const [ruler, setRuler] = useState<Ruler | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [reset, setReset] = useState(0);

  const activeExtra = extraViews?.find(item => item.active)?.label;
  const activeViewKey = activeExtra ?? (!frame.solid || frame.solid.presentation === "assembly" ? view : "");

  useEffect(() => { pick.current = onPick; }, [onPick]);
  useEffect(() => {
    if (!host.current) return;
    try {
      viewer.current = createViewer(host.current, (id, open) => pick.current(id, open), setRuler);
    } catch {
      setUnavailable(true);
    }
    return () => {
      viewer.current?.dispose();
      viewer.current = null;
    };
  }, []);

  useEffect(() => {
    const dimensions = frame.inspect
      ? String(frame.poses[0]?.cell.settings.width) + "x" + String(frame.poses[0]?.cell.settings.height)
      : String(frame.outline[0]?.[0]) + "/" + Math.max(...frame.outline.map(p => p[0])) +
        "x" + Math.max(...frame.outline.map(p => p[1]));
    viewer.current?.update(frame, view, [frame.inspect, frame.platen !== null, dimensions,
      frame.inspect && (frame.sheet || frame.solid) ? frame.selected : "",
      frame.solid?.presentation, frame.solid?.cut?.side, Boolean(frame.solid?.fixture), reset].join("/"));
  }, [frame, view, reset]);

  useGSAP(
    () => {
      const state = viewFlipState.current;
      viewFlipState.current = null;
      if (!state || prefersReducedMotion()) return;
      const pill = viewBarRef.current?.querySelector<HTMLElement>(".view-active-pill");
      if (!pill) return;
      Flip.from(state, {
        targets: pill,
        duration: DURATION_FAST,
        ease: EASE_OUT,
        simple: true,
        prune: true,
      });
    },
    { scope: panelRef, dependencies: [activeViewKey] },
  );

  function captureViewFlip() {
    if (!prefersReducedMotion()) {
      const pill = viewBarRef.current?.querySelector<HTMLElement>(".view-active-pill");
      viewFlipState.current = pill ? Flip.getState(pill) : null;
    } else {
      viewFlipState.current = null;
    }
  }

  return (
    <section ref={panelRef} className={"model-panel"+(frame.solid?" solid-panel":"")} aria-label={uiText("仿真视窗")}>
      <div className="model-titlebar">
        <div className="model-title">
          <h2>{uiText(title)}</h2>
          <span>{uiText(subtitle)}</span>
          {telemetryBadge && (
            <span
              className={"viewport-telemetry-badge" + (telemetryBadge.active ? " is-solving" : "")}
              title={uiText(telemetryBadge.title)}
              role="status"
              aria-live="polite"
            >
              <i className="telemetry-dot" aria-hidden="true" />
              {uiText(telemetryBadge.text)}
            </span>
          )}
        </div>
        <div ref={viewBarRef} className="view-buttons view-toolbar-glass" role="group" aria-label={uiText("模型视角")}>
          {VIEWS.map(([key, label]) => {
            const active = view === key && (!frame.solid || frame.solid.presentation === "assembly");
            return (
              <button
                type="button"
                className="button view-pill-btn"
                aria-pressed={active}
                key={key}
                onClick={() => {
                  captureViewFlip();
                  onView(key);
                  setReset(value => value + 1);
                }}
              >
                {active && <span className="view-active-pill" data-flip-id={"view-" + flipId} aria-hidden="true" />}
                <span className="view-btn-label">{uiText(label)}</span>
              </button>
            );
          })}
          {extraViews?.map(({ label, active, run }) => (
            <button
              type="button"
              className="button view-pill-btn"
              aria-pressed={active}
              key={label}
              onClick={() => {
                captureViewFlip();
                run();
                setReset(value => value + 1);
              }}
            >
              {active && <span className="view-active-pill" data-flip-id={"view-" + flipId} aria-hidden="true" />}
              <span className="view-btn-label">{uiText(label)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="model-stage">
        <div className="canvas-host" ref={host}/>
        {unavailable ? <div className="viewport-unavailable">{uiText("当前浏览器无法创建 WebGL 2 视窗。可用支持硬件加速的 Chrome 或 Edge 打开工作台。")}</div> : (
          <>
            <div className="viewport-hud-top-left">
              {biomechChips && biomechChips.length > 0 && (
                <div className="viewport-biomech-bar hud-pill" aria-label={uiText("ATSSL 实时生物力学遥测")}>
                  {biomechChips.map(chip => (
                    <span
                      key={chip.key}
                      className={`biomech-chip biomech-chip--${chip.tone}`}
                      title={uiText(chip.title)}
                    >
                      <i className="biomech-dot" aria-hidden="true" />
                      <span className="biomech-label">{uiText(chip.label)}</span>
                      <strong className="biomech-val">{uiText(chip.value)}</strong>
                      {uiText(chip.verdict && <em className="biomech-verdict">{uiText(chip.verdict)}</em>)}
                    </span>
                  ))}
                </div>
              )}
              {uiText(frame.solid?.presentation === "exploded" ? (
                <div className="viewport-layer-legend hud-pill" aria-label={uiText("分层材质图例")}>
                  {EXPLODED_LAYERS.map(layer => (
                    <span key={layer.label} className="layer-legend-item">
                      <i
                        className="layer-swatch"
                        style={{ backgroundColor: layer.color }}
                        aria-hidden="true"
                      />
                      <span>{uiText(layer.label)}</span>
                    </span>
                  ))}
                </div>
              ) : (
                pressLabel && <div className="press-overlay hud-pill">{uiText(pressLabel)}</div>
              ))}
            </div>
            {Boolean(frame.solid?.stressMap) && (
              <div className="viewport-stress-legend hud-pill" aria-label={uiText("3D 应力云图色标")}>
                <span>LOW</span>
                <i className="stress-gradient-bar" aria-hidden="true" />
                <span>PEAK</span>
              </div>
            )}
            <button type="button" className="button view-reset hud-pill" aria-label={uiText("重置视角")} title={uiText("重置视角")}
              onClick={() => setReset(value => value + 1)}><RotateCcw size={15}/></button>
            {ruler && <RulerOverlay ruler={ruler}/>}
            <div className="viewport-hints">
              {uiText(frame.selected && !frame.inspect && (
                <button type="button" className="button selected-module hud-pill" onClick={onInspect}><ScanSearch size={13}/>{uiText("查看")} {uiText(frame.selected)}</button>
              ))}
              <span className="hud-pill">{uiText("拖动旋转 · 滚轮缩放")}{uiText(frame.inspect && !frame.sheet && !frame.solid ? "" : " · 点击选中")}</span>
            </div>
          </>
        )}
      </div>
      <div className="readouts">
        {stats.map(({ label, value, unit }) => (
          <div key={label} className="readout">
            <span>{uiText(label)}</span>
            <strong><AnimatedReadout value={value}/>{uiText(unit && <small>{uiText(unit)}</small>)}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}
