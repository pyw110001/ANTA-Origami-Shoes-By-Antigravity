import { uiText } from "../i18n.ts";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Activity, AlertTriangle, CheckCircle2, Flame, Layers, Navigation, Pause, Play, ShieldAlert } from "lucide-react";
import type { LoadCase, SolidDesign, ZoneMorphologyMap } from "../solidDesign.ts";
import type { SolidLimit } from "../solidMotion.ts";
import {
  evaluateAtsslVerdicts,
  solveAtsslMechanics,
  type AtsslBlockRef,
  type AtsslResult,
  type GaitPhase,
  type VerdictTone,
} from "../mechanics/atsslSolver.ts";
import { prefersReducedMotion } from "../motion/gsapSetup.ts";
import {
  getBenchmarkById,
  LAB_BENCHMARKS,
  RADAR_AXES,
  RUNNER_PROFILE_LIST,
  RUNNER_PROFILES,
  type LabBenchmark,
  type RadarScores,
  type RunnerProfileId,
} from "../mechanics/benchmarks.ts";
import {
  MIDSOLE_MATERIAL_LIST,
  type DfmStatus,
  type MidsoleMaterialId,
  type OrigamiTopologyId,
} from "../mechanics/constitutive.ts";

export interface AtsslDashboardProps {
  design: SolidDesign;
  limit?: SolidLimit | null;
  loadKind?: LoadCase;
  family?: OrigamiTopologyId;
  throughOpening?: boolean;
  creaseStiffness?: number;
  embeddedPlateAngleDeg?: number;
  panelThicknessMm?: number;
  hasDustShield?: boolean;
  currentTravelMm?: number;
  onTravel?: (mm:number)=>void;
  blocks?: readonly AtsslBlockRef[];
  materialId?: MidsoleMaterialId;
  onMaterialChange?: (materialId: MidsoleMaterialId) => void;
  runnerProfileId?: RunnerProfileId;
  onRunnerProfileChange?: (profileId: RunnerProfileId) => void;
  benchmarkId?: string;
  onBenchmarkChange?: (benchmarkId: string) => void;
  gaitProgress?: number;
  onGaitProgressChange?: (progress: number) => void;
  zoneMorphology?: ZoneMorphologyMap;
  heatmapEnabled?: boolean;
  onHeatmapChange?: (
    enabled: boolean,
    blockStress: Record<string, number>,
    gaitProgress: number,
  ) => void;
  forceOverlayEnabled?: boolean;
  onForceOverlayChange?: (enabled: boolean) => void;
  onResultChange?: (result: AtsslResult) => void;
  className?: string;
}

type ChartTab = "hysteresis" | "radar";

const GAIT_PHASES: readonly {
  id: GaitPhase;
  label: string;
  range: string;
  midpoint: number;
}[] = [
  { id: "heel-strike", label: "着地", range: "0–35%", midpoint: 0.15 },
  { id: "midstance", label: "过渡", range: "35–70%", midpoint: 0.5 },
  { id: "toe-off", label: "蹬伸", range: "70–100%", midpoint: 0.85 },
];

const S = {
  root: {
    display: "flex",
    flexDirection: "column",
    gap: 5,
    width: "100%",
    maxHeight: "100%",
    overflow: "hidden",
    background: "var(--bg-surface, #07080A)",
    border: "1px solid var(--border-hairline, var(--border-hairline))",
    borderRadius: 2,
    padding: "7px 8px",
    color: "var(--ink-primary, #FFFFFF)",
    fontVariantNumeric: "tabular-nums",
    boxSizing: "border-box",
  } satisfies CSSProperties,
  topRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    minHeight: 18,
  } satisfies CSSProperties,
  titleGroup: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    fontSize: 10.5,
    fontWeight: 700,
    letterSpacing: "0.1em",
    textTransform: "uppercase",
    color: "var(--ink-primary)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  disclaimer: {
    fontSize: 9.5,
    color: "var(--ink-muted, #7B8494)",
    fontFamily: "var(--font-mono, monospace)",
    border: "1px solid var(--border-hairline)",
    background: "var(--bg-panel-deep)",
    borderRadius: 2,
    padding: "1px 5px",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  } satisfies CSSProperties,
  selectorGrid: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) minmax(0, 0.88fr) minmax(0, 1.15fr)",
    gap: 4,
  } satisfies CSSProperties,
  selectWrap: {
    display: "flex",
    flexDirection: "column",
    gap: 2,
    minWidth: 0,
  } satisfies CSSProperties,
  selectLabelRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 3,
    fontSize: 9.5,
    color: "var(--ink-muted, #7B8494)",
    letterSpacing: "0.06em",
    textTransform: "uppercase",
  } satisfies CSSProperties,
  select: {
    width: "100%",
    height: 24,
    padding: "0 4px",
    fontSize: 10.5,
    fontFamily: "var(--font-sans, sans-serif)",
    fontWeight: 600,
    color: "var(--ink-primary)",
    background: "var(--bg-panel-deep)",
    border: "1px solid var(--border-hairline)",
    borderRadius: 2,
    outline: "none",
  } satisfies CSSProperties,
  speedBadge: {
    fontSize: 9,
    fontFamily: "var(--font-mono, monospace)",
    fontWeight: 700,
    color: "var(--accent-telemetry)",
    background: "rgba(56,189,248,0.12)",
    border: "1px solid rgba(56,189,248,0.35)",
    borderRadius: 2,
    padding: "0 3px",
    lineHeight: "13px",
  } satisfies CSSProperties,
  kpiGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: 4,
  } satisfies CSSProperties,
  kpiCard: {
    background: "var(--bg-panel-deep)",
    border: "1px solid var(--border-hairline)",
    borderRadius: 2,
    padding: "3px 5px 4px",
    display: "flex",
    flexDirection: "column",
    gap: 2,
    minWidth: 0,
  } satisfies CSSProperties,
  kpiLabelRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 2,
    fontSize: 9,
    color: "var(--ink-muted, #7B8494)",
    letterSpacing: "0.03em",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  kpiValueRow: {
    display: "flex",
    alignItems: "baseline",
    gap: 3,
    fontFamily: "var(--font-mono, monospace)",
    lineHeight: 1.1,
  } satisfies CSSProperties,
  kpiVal: {
    fontSize: 13,
    fontWeight: 700,
    color: "var(--ink-primary)",
    letterSpacing: "-0.02em",
  } satisfies CSSProperties,
  kpiUnit: {
    fontSize: 9,
    color: "var(--ink-muted, #7B8494)",
  } satisfies CSSProperties,
  kpiBarTrack: {
    width: "100%",
    height: 3,
    borderRadius: 1,
    background: "var(--border-hairline)",
    overflow: "hidden",
    marginTop: 1,
  } satisfies CSSProperties,
  verdictBadge: (tone: VerdictTone, solidCyan = false): CSSProperties => {
    const colorMap: Record<VerdictTone, { fg: string; bg: string; bd: string }> = {
      teal: { fg: "var(--accent-teal)", bg: "rgba(45,212,191,0.13)", bd: "rgba(45,212,191,0.38)" },
      cyan: { fg: "var(--accent-telemetry)", bg: "rgba(56,189,248,0.14)", bd: "rgba(56,189,248,0.42)" },
      emerald: { fg: "var(--accent-teal)", bg: "rgba(16,185,129,0.14)", bd: "rgba(16,185,129,0.42)" },
      amber: { fg: "var(--accent-amber)", bg: "rgba(245,158,11,0.13)", bd: "rgba(245,158,11,0.38)" },
      muted: { fg: "var(--ink-muted)", bg: "rgba(148,163,184,0.11)", bd: "rgba(148,163,184,0.28)" },
    };
    if (solidCyan) {
      return {
        fontSize: 8,
        fontWeight: 700,
        color: "var(--bg-canvas)",
        background: "var(--accent-telemetry)",
        border: "1px solid var(--accent-telemetry)",
        borderRadius: 2,
        padding: "0 3px",
        lineHeight: "12px",
        letterSpacing: "0.02em",
        whiteSpace: "nowrap",
      };
    }
    const c = colorMap[tone];
    return {
      fontSize: 8.5,
      fontWeight: 700,
      color: c.fg,
      background: c.bg,
      border: `1px solid ${c.bd}`,
      borderRadius: 2,
      padding: "0 3px",
      lineHeight: "12px",
      letterSpacing: "0.02em",
      whiteSpace: "nowrap",
    };
  },
  chartBox: {
    background: "var(--bg-panel-deep)",
    border: "1px solid var(--border-hairline)",
    borderRadius: 2,
    padding: "5px 6px 4px",
    display: "flex",
    flexDirection: "column",
    gap: 4,
  } satisfies CSSProperties,
  chartHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  } satisfies CSSProperties,
  tabs: {
    display: "inline-flex",
    background: "var(--bg-canvas)",
    border: "1px solid var(--border-hairline)",
    borderRadius: 2,
    padding: 1,
    gap: 2,
  } satisfies CSSProperties,
  tabBtn: (active: boolean): CSSProperties => ({
    border: 0,
    borderRadius: 1,
    height: 20,
    padding: "0 7px",
    fontSize: 10,
    fontWeight: 600,
    background: active ? "var(--ink-primary)" : "transparent",
    color: active ? "var(--bg-canvas)" : "var(--ink-muted)",
    cursor: "pointer",
    whiteSpace: "nowrap",
  }),
  chartMeta: {
    fontSize: 9.5,
    fontFamily: "var(--font-mono, monospace)",
    color: "var(--ink-secondary, #B8C0CC)",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  } satisfies CSSProperties,
  gaitCard: {
    background: "var(--bg-panel-deep)",
    border: "1px solid var(--border-hairline)",
    borderRadius: 2,
    padding: "5px 6px",
    display: "flex",
    flexDirection: "column",
    gap: 4,
  } satisfies CSSProperties,
  gaitRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
  } satisfies CSSProperties,
  phaseBtn: (active: boolean): CSSProperties => ({
    flex: "1 1 0%",
    height: 20,
    border: active
      ? "1px solid var(--ink-primary)"
      : "1px solid var(--border-hairline)",
    borderRadius: 2,
    background: active ? "var(--ink-primary)" : "var(--bg-surface)",
    color: active ? "var(--bg-canvas)" : "var(--ink-secondary)",
    fontSize: 9.5,
    fontWeight: 600,
    padding: "0 4px",
    whiteSpace: "nowrap",
    cursor: "pointer",
  }),
  heatBtn: (active: boolean, accent = "var(--accent-telemetry)"): CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 3,
    height: 20,
    padding: "0 5px",
    borderRadius: 2,
    border: active
      ? `1px solid ${accent}`
      : "1px solid var(--border-hairline)",
    background: active ? `color-mix(in srgb, ${accent} 15%, transparent)` : "var(--bg-surface)",
    color: active ? accent : "var(--ink-secondary)",
    fontSize: 9,
    fontWeight: 600,
    whiteSpace: "nowrap",
    cursor: "pointer",
    flexShrink: 0,
  }),
  playBtn: (playing: boolean): CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    height: 20,
    padding: "0 6px",
    borderRadius: 2,
    border: playing ? "1px solid var(--accent-amber)" : "1px solid var(--ink-primary)",
    background: playing ? "rgba(245,158,11,0.18)" : "var(--ink-primary)",
    color: playing ? "var(--accent-amber)" : "var(--bg-canvas)",
    fontSize: 9,
    fontWeight: 700,
    whiteSpace: "nowrap",
    cursor: "pointer",
    flexShrink: 0,
  }),
  sliderRow: {
    display: "grid",
    gridTemplateColumns: "auto 38px 1fr auto",
    alignItems: "center",
    gap: 5,
    fontSize: 9,
    fontFamily: "var(--font-mono, monospace)",
    color: "var(--ink-secondary)",
  } satisfies CSSProperties,
  heatbar: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: 3,
  } satisfies CSSProperties,
  dfmRow: {
    display: "grid",
    gridTemplateColumns: "repeat(4, minmax(0, 1fr)) auto",
    gap: 3,
    alignItems: "stretch",
  } satisfies CSSProperties,
  dfmPill: (status: DfmStatus): CSSProperties => ({
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    padding: "3px 4px",
    borderRadius: 2,
    border: `1px solid ${statusColor(status, 0.42)}`,
    background: statusColor(status, 0.1),
    minWidth: 0,
  }),
  massBox: {
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "flex-end",
    padding: "2px 5px",
    borderRadius: 2,
    border: "1px solid var(--border-hairline)",
    background: "var(--bg-panel-deep)",
    fontFamily: "var(--font-mono, monospace)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  warnBar: (isFail: boolean): CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 5,
    padding: "3px 6px",
    borderRadius: 2,
    border: `1px solid ${isFail ? "rgba(239,68,68,0.45)" : "rgba(245,158,11,0.4)"}`,
    background: isFail ? "rgba(239,68,68,0.12)" : "rgba(245,158,11,0.1)",
    color: isFail ? "var(--danger)" : "var(--accent-amber)",
    fontSize: 9.5,
    lineHeight: 1.3,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  }),
};

function toneFillColor(tone: VerdictTone): string {
  if (tone === "teal") return "var(--accent-teal)";
  if (tone === "cyan") return "var(--accent-telemetry)";
  if (tone === "emerald") return "var(--accent-teal)";
  if (tone === "amber") return "var(--accent-amber)";
  return "#64748B";
}

function statusColor(status: DfmStatus, alpha = 1): string {
  if (status === "fail") return `rgba(239, 68, 68, ${alpha})`;
  if (status === "warn") return `rgba(245, 158, 11, ${alpha})`;
  return `rgba(45, 212, 191, ${alpha})`;
}

function stressColor(intensity: number): string {
  if (intensity >= 0.72) return "var(--accent-amber)";
  if (intensity >= 0.42) return "var(--accent-telemetry)";
  return "var(--border-strong)";
}

function HysteresisChart({
  result,
  currentTravelMm,
  onTravel,
}: {
  result: AtsslResult;
  currentTravelMm?: number;
  onTravel?: (mm:number)=>void;
}) {
  const W = 336;
  const H = 155;
  const pad = { l: 34, r: 10, t: 10, b: 22 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;

  const maxX = Math.max(8, Math.ceil(result.peakTravelMm * 1.06));
  const maxY = Math.max(850, Math.ceil(result.peakLoadN / 100) * 100);

  const seek = (svg: SVGSVGElement,clientX:number) => {
    const box=svg.getBoundingClientRect();
    const scale=Math.min(box.width/W,box.height/H);
    const x=(clientX-box.left-box.width/2)/scale+W/2;
    onTravel?.(Math.round(20*Math.max(0,Math.min(8,(x-pad.l)*maxX/plotW)))/20);
  };
  const sx = (mm: number) => pad.l + (Math.min(mm, maxX) / maxX) * plotW;
  const sy = (n: number) => pad.t + plotH - (Math.min(n, maxY) / maxY) * plotH;

  const loadPath = result.curve
    .map((pt, i) => `${i === 0 ? "M" : "L"}${sx(pt.travelMm).toFixed(1)},${sy(pt.loadN).toFixed(1)}`)
    .join(" ");
  const unloadPath = result.curve
    .map((pt, i) => `${i === 0 ? "M" : "L"}${sx(pt.travelMm).toFixed(1)},${sy(pt.unloadN).toFixed(1)}`)
    .join(" ");
  const loopAreaPath =
    result.curve.length > 1
      ? [
          ...result.curve.map(
            (pt, i) => `${i === 0 ? "M" : "L"}${sx(pt.travelMm).toFixed(1)},${sy(pt.loadN).toFixed(1)}`,
          ),
          ...result.curve
            .slice()
            .reverse()
            .map((pt) => `L${sx(pt.travelMm).toFixed(1)},${sy(pt.unloadN).toFixed(1)}`),
          "Z",
        ].join(" ")
      : "";

  const lockX = sx(result.lockupTravelMm);
  const y100 = sy(100);
  const y200 = sy(200);
  const y500 = sy(500);
  const y750 = sy(750);

  // Current operating point marker on loading curve if provided
  let activeDot: { x: number; y: number } | null = null;
  if (typeof currentTravelMm === "number" && currentTravelMm > 0 && result.curve.length > 1) {
    const clamped = Math.min(currentTravelMm, result.peakTravelMm);
    const nearest = result.curve.reduce((best, pt) =>
      Math.abs(pt.travelMm - clamped) < Math.abs(best.travelMm - clamped) ? pt : best,
    );
    activeDot = { x: sx(nearest.travelMm), y: sy(nearest.loadN) };
  }

  return (
    <svg
      className="atssl-chart-svg"
      viewBox={`0 0 ${W} ${H}`}
      style={{ width:"100%",height:132,display:"block",touchAction:onTravel?"none":"auto",cursor:onTravel?"ew-resize":"default" }}
      role={onTravel?"slider":"img"} tabIndex={onTravel?0:undefined}
      aria-valuemin={onTravel?0:undefined} aria-valuemax={onTravel?8:undefined} aria-valuenow={onTravel?currentTravelMm:undefined}
      onPointerDown={e=>{if(onTravel){e.currentTarget.setPointerCapture(e.pointerId);seek(e.currentTarget,e.clientX)}}}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))seek(e.currentTarget,e.clientX)}}
      onKeyDown={e=>{
        if(!onTravel||!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
        e.preventDefault();
        onTravel(e.key==="Home"?0:e.key==="End"?8:Math.max(0,Math.min(8,(currentTravelMm??0)+(e.key==="ArrowRight"?.1:-.1))));
      }}
      aria-label={uiText("ATSSL 800 N 载荷-位移滞回曲线")}
    >
      {/* DS I (100–200 N) & DS II (500–750 N) shaded evaluation bands */}
      <rect
        x={pad.l}
        y={y200}
        width={plotW}
        height={Math.max(0, y100 - y200)}
        fill="rgba(45, 212, 191, 0.11)"
      />
      <rect
        x={pad.l}
        y={y750}
        width={plotW}
        height={Math.max(0, y500 - y750)}
        fill="rgba(255, 255, 255, 0.06)"
      />
      <text
        x={pad.l + 4}
        y={y200 + 8.5}
        fill="var(--accent-teal)"
        fontSize="7.5"
        fontFamily="var(--font-mono, monospace)"
      >
        DS I · 100–200N
      </text>
      <text
        x={pad.l + 4}
        y={y750 + 9}
        fill="var(--ink-secondary)"
        fontSize="7.5"
        fontFamily="var(--font-mono, monospace)"
      >
        DS II · 500–750N
      </text>

      {/* Horizontal force gridlines */}
      {[0, 200, 400, 600, 800].map((val) => {
        const y = sy(val);
        return (
          <g key={val}>
            <line
              x1={pad.l}
              x2={W - pad.r}
              y1={y}
              y2={y}
              stroke="var(--border-hairline)"
              strokeDasharray={val === 0 ? undefined : "2 2"}
            />
            <text
              x={pad.l - 4}
              y={y + 3}
              textAnchor="end"
              fill="var(--ink-muted)"
              fontSize="8"
              fontFamily="var(--font-mono, monospace)"
            >
              {val}
            </text>
          </g>
        );
      })}

      {/* X axis ticks */}
      {[0, Math.round(maxX * 0.33), Math.round(maxX * 0.66), maxX].map((mm) => (
        <text
          key={mm}
          x={sx(mm)}
          y={H - 6}
          textAnchor="middle"
          fill="var(--ink-muted)"
          fontSize="8"
          fontFamily="var(--font-mono, monospace)"
        >
          {mm}mm
        </text>
      ))}

      {/* Axes */}
      <line x1={pad.l} x2={pad.l} y1={pad.t} y2={H - pad.b} stroke="var(--border-strong)" />
      <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="var(--border-strong)" />

      {/* Contact lock-up amber vertical marker at limit.at */}
      {result.lockupTravelMm > 0 && result.lockupTravelMm <= maxX && (
        <g>
          <line
            x1={lockX}
            x2={lockX}
            y1={pad.t}
            y2={H - pad.b}
            stroke="var(--accent-amber)"
            strokeWidth={1.1}
            strokeDasharray="3 2"
          />
          <text
            x={Math.min(lockX + 3, W - 76)}
            y={pad.t + 8}
            fill="var(--accent-amber)"
            fontSize="7.5"
            fontFamily="var(--font-mono, monospace)"
          >
            {uiText("锁止")} {uiText(result.lockupTravelMm.toFixed(1))}mm
          </text>
        </g>
      )}

      {/* Hysteresis loop fill + loading/unloading strokes */}
      {uiText(loopAreaPath && <path d={loopAreaPath} fill="rgba(56, 189, 248, 0.14)" />)}
      <path d={unloadPath} fill="none" stroke="var(--accent-telemetry)" strokeWidth={1.3} strokeDasharray="3 2" />
      <path d={loadPath} fill="none" stroke="var(--ink-primary)" strokeWidth={1.7} />

      {activeDot && (
        <circle
          cx={activeDot.x}
          cy={activeDot.y}
          r={3.2}
          fill="var(--accent-amber)"
          stroke="var(--bg-canvas)"
          strokeWidth={1}
        />
      )}

      {/* Legend */}
      <g transform={`translate(${W - 116}, ${H - 36})`}>
        <line x1={0} x2={12} y1={0} y2={0} stroke="var(--ink-primary)" strokeWidth={1.6} />
        <text x={15} y={3} fill="var(--ink-primary)" fontSize="7.5" fontFamily="var(--font-mono, monospace)">
          {uiText("加载")}
        </text>
        <line x1={42} x2={54} y1={0} y2={0} stroke="var(--accent-telemetry)" strokeWidth={1.3} strokeDasharray="3 2" />
        <text x={57} y={3} fill="var(--accent-telemetry)" fontSize="7.5" fontFamily="var(--font-mono, monospace)">
          {uiText("卸载 ER")} {result.energyReturnPct}%
        </text>
      </g>
    </svg>
  );
}

function RadarChart({
  scores,
  benchmark,
}: {
  scores: RadarScores;
  benchmark: LabBenchmark;
}) {
  const W = 336;
  const H = 155;
  const cx = 112;
  const cy = 79;
  const radius = 56;
  const count = RADAR_AXES.length;

  const ptAt = (index: number, value0to100: number): [number, number] => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / count;
    const r = (value0to100 / 100) * radius;
    return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r];
  };

  const polyPoints = (data: RadarScores) =>
    RADAR_AXES.map((axis, idx) => ptAt(idx, data[axis.key]).map((v) => v.toFixed(1)).join(",")).join(" ");

  return (
    <svg
      className="atssl-chart-svg"
      viewBox={`0 0 ${W} ${H}`}
      style={{ width: "100%", height: 132, display: "block" }}
      role="img"
      aria-label={uiText("6 轴生物力学对标雷达图")}
    >
      {/* Concentric hexagonal grid rings */}
      {[25, 50, 75, 100].map((level) => (
        <polygon
          key={level}
          points={RADAR_AXES.map((_, idx) => ptAt(idx, level).map((v) => v.toFixed(1)).join(",")).join(" ")}
          fill="none"
          stroke={level === 100 ? "var(--border-strong)" : "var(--border-hairline)"}
          strokeWidth={0.9}
        />
      ))}

      {/* Spokes & axis labels */}
      {RADAR_AXES.map((axis, idx) => {
        const [x, y] = ptAt(idx, 100);
        const [lx, ly] = ptAt(idx, 123);
        const anchor = Math.abs(lx - cx) < 6 ? "middle" : lx > cx ? "start" : "end";
        return (
          <g key={axis.key}>
            <line x1={cx} y1={cy} x2={x} y2={y} stroke="var(--border-hairline)" strokeWidth={0.8} />
            <text
              x={lx}
              y={ly + 3}
              textAnchor={anchor}
              fill="var(--ink-secondary)"
              fontSize="8.5"
              fontWeight="600"
            >
              {uiText(axis.shortLabel)}
            </text>
          </g>
        );
      })}

      {/* Benchmark polygon (ice-cyan dashed) */}
      <polygon
        points={polyPoints(benchmark.radarScores)}
        fill="rgba(56, 189, 248, 0.14)"
        stroke="var(--accent-telemetry)"
        strokeWidth={1.35}
        strokeDasharray="3 2"
      />

      {/* Current design polygon (white solid) */}
      <polygon
        points={polyPoints(scores)}
        fill="rgba(255, 255, 255, 0.15)"
        stroke="var(--ink-primary)"
        strokeWidth={1.7}
      />

      {/* Right-side compact telemetry score table */}
      <g transform="translate(204, 16)">
        <line x1={0} x2={12} y1={4} y2={4} stroke="var(--ink-primary)" strokeWidth={1.7} />
        <text x={16} y={7} fill="var(--ink-primary)" fontSize="8.5" fontWeight="700">
          {uiText("当前方案")}
        </text>
        <line x1={0} x2={12} y1={18} y2={18} stroke="var(--accent-telemetry)" strokeWidth={1.3} strokeDasharray="3 2" />
        <text x={16} y={21} fill="var(--accent-telemetry)" fontSize="8.5" fontWeight="600">
          {uiText(benchmark.shortName)} · {uiText(benchmark.speedTag)}
        </text>

        {RADAR_AXES.map((axis, idx) => {
          const y = 39 + idx * 17;
          const cur = scores[axis.key];
          const ref = benchmark.radarScores[axis.key];
          const delta = cur - ref;
          return (
            <g key={axis.key} transform={`translate(0, ${y})`}>
              <text x={0} y={0} fill="var(--ink-muted)" fontSize="8.5">
                {uiText(axis.label)}
              </text>
              <text
                x={72}
                y={0}
                textAnchor="end"
                fill="var(--ink-primary)"
                fontSize="8.5"
                fontFamily="var(--font-mono, monospace)"
                fontWeight="700"
              >
                {cur}
              </text>
              <text
                x={120}
                y={0}
                textAnchor="end"
                fill={delta >= 0 ? "var(--accent-teal)" : "var(--accent-amber)"}
                fontSize="8"
                fontFamily="var(--font-mono, monospace)"
              >
                {uiText(delta >= 0 ? `+${delta}` : delta)}
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}

export function AtsslDashboard({
  design,
  limit,
  loadKind = "heel",
  family = "waterbomb-block",
  throughOpening = false,
  creaseStiffness = 1.0,
  embeddedPlateAngleDeg = 0,
  panelThicknessMm,
  hasDustShield = false,
  currentTravelMm,
  onTravel,
  blocks,
  materialId: controlledMaterialId,
  onMaterialChange,
  runnerProfileId: controlledProfileId,
  onRunnerProfileChange,
  benchmarkId: controlledBenchmarkId,
  onBenchmarkChange,
  gaitProgress: controlledGaitProgress,
  onGaitProgressChange,
  zoneMorphology,
  heatmapEnabled: controlledHeatmap,
  onHeatmapChange,
  forceOverlayEnabled: controlledForceOverlay,
  onForceOverlayChange,
  onResultChange,
  className,
}: AtsslDashboardProps) {
  const [internalMaterial, setInternalMaterial] = useState<MidsoleMaterialId>("nitrogen-80");
  const [internalProfile, setInternalProfile] = useState<RunnerProfileId>("novice");
  const [internalBenchmark, setInternalBenchmark] = useState<string>("atssl-h1");
  const [internalGait, setInternalGait] = useState<number>(0.15);
  const [internalHeatmap, setInternalHeatmap] = useState<boolean>(false);
  const [internalForceOverlay, setInternalForceOverlay] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<ChartTab>("hysteresis");
  const [gaitPlaying, setGaitPlaying] = useState<boolean>(false);

  const materialId = controlledMaterialId ?? internalMaterial;
  const profileId = controlledProfileId ?? internalProfile;
  const benchmarkId = controlledBenchmarkId ?? internalBenchmark;
  const gaitProgress = controlledGaitProgress ?? internalGait;
  const heatmapEnabled = controlledHeatmap ?? internalHeatmap;
  const forceOverlayEnabled = controlledForceOverlay ?? internalForceOverlay;

  const gaitProgressRef = useRef<number>(gaitProgress);
  gaitProgressRef.current = gaitProgress;

  const profile = RUNNER_PROFILES[profileId];
  const benchmark = useMemo(() => getBenchmarkById(benchmarkId), [benchmarkId]);

  const result = useMemo(
    () =>
      solveAtsslMechanics({
        design,
        materialId,
        loadKind,
        limit,
        family,
        throughOpening,
        creaseStiffness,
        embeddedPlateAngleDeg,
        panelThicknessMm,
        hasDustShield,
        gaitProgress,
        blocks,
        zoneMorphology,
      }),
    [
      design,
      materialId,
      loadKind,
      limit,
      family,
      throughOpening,
      creaseStiffness,
      embeddedPlateAngleDeg,
      panelThicknessMm,
      hasDustShield,
      gaitProgress,
      blocks,
      zoneMorphology,
    ],
  );

  const verdicts = useMemo(() => evaluateAtsslVerdicts(result), [result]);

  useEffect(() => {
    onResultChange?.(result);
  }, [result, onResultChange]);

  useEffect(() => {
    if (heatmapEnabled) {
      onHeatmapChange?.(true, result.blockStress, result.gaitProgress);
    }
  }, [heatmapEnabled, result.blockStress, result.gaitProgress, onHeatmapChange]);

  const emitGait = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(1, next));
      gaitProgressRef.current = clamped;
      if (controlledGaitProgress === undefined) setInternalGait(clamped);
      onGaitProgressChange?.(clamped);
    },
    [controlledGaitProgress, onGaitProgressChange],
  );

  // Smooth 0 -> 1 gait demo loop via requestAnimationFrame (respects prefers-reduced-motion)
  useEffect(() => {
    if (!gaitPlaying) return;
    if (prefersReducedMotion()) {
      const steps = [0.15, 0.5, 0.85];
      let idx = steps.findIndex((s) => Math.abs(s - gaitProgressRef.current) < 0.2);
      if (idx < 0) idx = 0;
      const timer = window.setInterval(() => {
        idx = (idx + 1) % steps.length;
        emitGait(steps[idx]);
      }, 950);
      return () => window.clearInterval(timer);
    }

    let rafId = 0;
    let lastTime = performance.now();
    const cycleSeconds = 3.2;

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      const next = (gaitProgressRef.current + dt / cycleSeconds) % 1;
      emitGait(Number(next.toFixed(3)));
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [gaitPlaying, emitGait]);

  const handleMaterial = (next: MidsoleMaterialId) => {
    if (controlledMaterialId === undefined) setInternalMaterial(next);
    onMaterialChange?.(next);
  };

  const handleProfile = (next: RunnerProfileId) => {
    if (controlledProfileId === undefined) setInternalProfile(next);
    onRunnerProfileChange?.(next);
    const recBench = RUNNER_PROFILES[next].referenceBenchmarkId;
    if (controlledBenchmarkId === undefined) setInternalBenchmark(recBench);
    onBenchmarkChange?.(recBench);
  };

  const handleBenchmark = (next: string) => {
    if (controlledBenchmarkId === undefined) setInternalBenchmark(next);
    onBenchmarkChange?.(next);
  };

  const handleGait = (next: number) => {
    if (gaitPlaying) setGaitPlaying(false);
    emitGait(next);
  };

  const toggleHeatmap = () => {
    const next = !heatmapEnabled;
    if (controlledHeatmap === undefined) setInternalHeatmap(next);
    onHeatmapChange?.(next, result.blockStress, result.gaitProgress);
  };

  const toggleForceOverlay = () => {
    const next = !forceOverlayEnabled;
    if (controlledForceOverlay === undefined) setInternalForceOverlay(next);
    onForceOverlayChange?.(next);
  };

  const toggleGaitPlayback = () => {
    const nextPlaying = !gaitPlaying;
    setGaitPlaying(nextPlaying);
    if (nextPlaying) {
      if (!forceOverlayEnabled) {
        if (controlledForceOverlay === undefined) setInternalForceOverlay(true);
        onForceOverlayChange?.(true);
      }
      if (!heatmapEnabled) {
        if (controlledHeatmap === undefined) setInternalHeatmap(true);
        onHeatmapChange?.(true, result.blockStress, result.gaitProgress);
      }
    }
  };

  // Compute zone peak stresses & global peak block for the compact gait heatbar
  const { peakBlockId, peakStressPct, zoneStress } = useMemo(() => {
    let bestId = "L-H1";
    let bestVal = 0;
    const zones = { heel: 0, midfoot: 0, forefoot: 0 };
    for (const [id, val] of Object.entries(result.blockStress)) {
      if (val > bestVal) {
        bestVal = val;
        bestId = id;
      }
      if (id.includes("-H")) zones.heel = Math.max(zones.heel, val);
      else if (id.includes("-M")) zones.midfoot = Math.max(zones.midfoot, val);
      else if (id.includes("-F")) zones.forefoot = Math.max(zones.forefoot, val);
    }
    return {
      peakBlockId: bestId,
      peakStressPct: Math.round(bestVal * 100),
      zoneStress: zones,
    };
  }, [result.blockStress]);

  // First active warning for compact single-line telemetry alert bar
  const activeAlert = useMemo(() => {
    const failCheck = result.dfm.checks.find((c) => c.status === "fail");
    if (failCheck) return { isFail: true, text: `${failCheck.label}: ${failCheck.detail}` };
    if (result.dfm.materialWarning) return { isFail: false, text: result.dfm.materialWarning };
    const warnCheck = result.dfm.checks.find((c) => c.status === "warn");
    if (warnCheck) return { isFail: false, text: `${warnCheck.label}: ${warnCheck.detail}` };
    return null;
  }, [result.dfm]);

  const contactTimeSec = (gaitProgress * 0.2).toFixed(2);

  return (
    <section
      className={className ? `atssl-dashboard ${className}` : "atssl-dashboard"}
      style={S.root}
      aria-label={uiText("ATSSL 5D 力学仿真与 DFM 仪表盘")}
    >
      {/* Header + subtle engineering disclaimer */}
      <div style={S.topRow}>
        <span style={S.titleGroup}>
          <Activity size={12} color="var(--accent-telemetry)" />
          {uiText("ATSSL 工程估算")}
        </span>
        <span style={S.disclaimer} title={uiText("基于陈焱虚折痕势能与安踏 ATSSL 14-Block 标定代理模型")}>
          {uiText("工程趋势估算 · 非最终 FEA 认证")}
        </span>
      </div>

      {/* Compact selector row: Material + Runner Profile + Speed-Tagged Benchmark */}
      <div style={S.selectorGrid}>
        <label style={S.selectWrap}>
          <span style={S.selectLabelRow}>{uiText("材料工艺")}</span>
          <select
            aria-label={uiText("中底材料工艺")}
            style={S.select}
            value={materialId}
            onChange={(e) => handleMaterial(e.target.value as MidsoleMaterialId)}
          >
            {MIDSOLE_MATERIAL_LIST.map((m) => (
              <option key={m.id} value={m.id}>
                {uiText(m.shortLabel)} ({m.densityGcm3})
              </option>
            ))}
          </select>
        </label>

        <label style={S.selectWrap}>
          <span style={S.selectLabelRow}>{uiText("跑者画像")}</span>
          <select
            aria-label={uiText("目标跑者画像")}
            style={S.select}
            value={profileId}
            onChange={(e) => handleProfile(e.target.value as RunnerProfileId)}
          >
            {RUNNER_PROFILE_LIST.map((p) => (
              <option key={p.id} value={p.id}>
                {uiText(p.shortLabel)}
              </option>
            ))}
          </select>
        </label>

        <label style={S.selectWrap}>
          <span style={S.selectLabelRow}>
            <span>{uiText("独立实测对标")}</span>
            <span style={S.speedBadge}>{uiText(benchmark.speedTag)}</span>
          </span>
          <select
            aria-label={uiText("实验室对标鞋款")}
            style={S.select}
            value={benchmark.id}
            onChange={(e) => handleBenchmark(e.target.value)}
          >
            {LAB_BENCHMARKS.map((b) => (
              <option key={b.id} value={b.id}>
                {uiText(b.shortName)} · {uiText(b.speedTag)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Compact 6-KPI SpaceX Telemetry Grid with Plain-Chinese Verdict Badges + Visual Range Bars */}
      <div style={S.kpiGrid}>
        <div style={S.kpiCard} title={uiText(`100–200 N 初触地脚感刚度（越低越软，目标 ${profile.targetKpis.ds1Range[0]}–${profile.targetKpis.ds1Range[1]} N/mm）`)}>
          <div style={S.kpiLabelRow}>
            <span>{uiText("DS I 脚感")}</span>
            <span style={S.verdictBadge(verdicts.ds1.tone)}>{uiText(verdicts.ds1.label)}</span>
          </div>
          <div style={S.kpiValueRow}>
            <strong style={S.kpiVal}>{uiText(result.ds1.toFixed(1))}</strong>
            <span style={S.kpiUnit}>N/mm</span>
          </div>
          <div style={S.kpiBarTrack} aria-hidden="true">
            <div style={{ width: `${Math.round(verdicts.ds1.fill * 100)}%`, height: "100%", background: toneFillColor(verdicts.ds1.tone), transition: "width 140ms ease" }} />
          </div>
        </div>

        <div style={S.kpiCard} title={uiText("500–750 N 动态冲击缓震刚度（越低缓震越佳）")}>
          <div style={S.kpiLabelRow}>
            <span>{uiText("DS II 缓震")}</span>
            <span style={S.verdictBadge(verdicts.ds2.tone)}>{uiText(verdicts.ds2.label)}</span>
          </div>
          <div style={S.kpiValueRow}>
            <strong style={S.kpiVal}>{uiText(result.ds2.toFixed(1))}</strong>
            <span style={S.kpiUnit}>N/mm</span>
          </div>
          <div style={S.kpiBarTrack} aria-hidden="true">
            <div style={{ width: `${Math.round(verdicts.ds2.fill * 100)}%`, height: "100%", background: toneFillColor(verdicts.ds2.tone), transition: "width 140ms ease" }} />
          </div>
        </div>

        <div style={S.kpiCard} title={uiText(`能量回归率（目标 ≥ ${profile.targetKpis.minErPct}%）`)}>
          <div style={S.kpiLabelRow}>
            <span>{uiText("ER 回弹")}</span>
            <span style={S.verdictBadge(verdicts.er.tone)}>{uiText(verdicts.er.label)}</span>
          </div>
          <div style={S.kpiValueRow}>
            <strong style={S.kpiVal}>{uiText(result.energyReturnPct.toFixed(1))}</strong>
            <span style={S.kpiUnit}>%</span>
          </div>
          <div style={S.kpiBarTrack} aria-hidden="true">
            <div style={{ width: `${Math.round(verdicts.er.fill * 100)}%`, height: "100%", background: toneFillColor(verdicts.er.tone), transition: "width 140ms ease" }} />
          </div>
        </div>

        <div style={S.kpiCard} title={uiText("800 N 冲击前后向推进分力（受斜折构型与折痕倾角驱动）")}>
          <div style={S.kpiLabelRow}>
            <span>{uiText("A-P 推进")}</span>
            <span style={S.verdictBadge(verdicts.ap.tone)}>{uiText(verdicts.ap.label)}</span>
          </div>
          <div style={S.kpiValueRow}>
            <strong style={S.kpiVal}>{uiText(result.apPropulsionN.toFixed(1))}</strong>
            <span style={S.kpiUnit}>N</span>
          </div>
          <div style={S.kpiBarTrack} aria-hidden="true">
            <div style={{ width: `${Math.round(verdicts.ap.fill * 100)}%`, height: "100%", background: toneFillColor(verdicts.ap.tone), transition: "width 140ms ease" }} />
          </div>
        </div>

        <div style={S.kpiCard} title={uiText(`内外侧摆动力（越低越稳，目标 ≤ ${profile.targetKpis.maxMlStabilityN} N）`)}>
          <div style={S.kpiLabelRow}>
            <span>{uiText("M-L 稳定")}</span>
            <span style={S.verdictBadge(verdicts.ml.tone)}>{uiText(verdicts.ml.label)}</span>
          </div>
          <div style={S.kpiValueRow}>
            <strong style={S.kpiVal}>{uiText(result.mlStabilityN.toFixed(1))}</strong>
            <span style={S.kpiUnit}>N</span>
          </div>
          <div style={S.kpiBarTrack} aria-hidden="true">
            <div style={{ width: `${Math.round(verdicts.ml.fill * 100)}%`, height: "100%", background: toneFillColor(verdicts.ml.tone), transition: "width 140ms ease" }} />
          </div>
        </div>

        <div
          style={{
            ...S.kpiCard,
            borderColor: result.auxeticActive
              ? "rgba(56,189,248,0.48)"
              : "var(--border-hairline)",
          }}
          title={uiText("等效泊松比 ν（负值表示受压向心收缩的负泊松比吸能效应）")}
        >
          <div style={S.kpiLabelRow}>
            <span>{uiText("泊松比 ν")}</span>
            <span style={S.verdictBadge(verdicts.nu.tone, result.auxeticActive)}>
              {uiText(verdicts.nu.label)}
            </span>
          </div>
          <div style={S.kpiValueRow}>
            <strong
              style={{
                ...S.kpiVal,
                color: result.auxeticActive ? "var(--accent-telemetry)" : "var(--ink-primary)",
              }}
            >
              {uiText(result.effectiveNu > 0 ? `+${result.effectiveNu.toFixed(2)}` : result.effectiveNu.toFixed(2))}
            </strong>
            <span style={S.kpiUnit}>{uiText(result.auxeticActive ? "向心收" : "常规")}</span>
          </div>
          <div style={S.kpiBarTrack} aria-hidden="true">
            <div style={{ width: `${Math.round(verdicts.nu.fill * 100)}%`, height: "100%", background: toneFillColor(verdicts.nu.tone), transition: "width 140ms ease" }} />
          </div>
        </div>
      </div>

      {/* Dual Tabbed Vector Chart (F–δ Hysteresis | 6-Axis Benchmark Radar) */}
      <div style={S.chartBox}>
        <div style={S.chartHeader}>
          <div style={S.tabs} role="tablist" aria-label={uiText("力学图表切换")}>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "hysteresis"}
              style={S.tabBtn(activeTab === "hysteresis")}
              onClick={() => setActiveTab("hysteresis")}
            >
              {uiText("F–δ 滞回曲线")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "radar"}
              style={S.tabBtn(activeTab === "radar")}
              onClick={() => setActiveTab("radar")}
            >
              {uiText("6 轴对标雷达")}
            </button>
          </div>
          <span style={S.chartMeta}>
            {uiText(activeTab === "hysteresis"
              ? `800N @ ${result.peakTravelMm.toFixed(1)}mm`
              : `${benchmark.protocol} · ${benchmark.speedTag}`)}
          </span>
        </div>

        {activeTab === "hysteresis" ? (
          <><HysteresisChart result={result} currentTravelMm={currentTravelMm} onTravel={onTravel}/>
          {onTravel&&<small className="sim-caption">{uiText("拖动曲线或用方向键调节几何下压量，首次接触处限位。800 N 曲线为代理模型估算，与实测对标分开。")}</small>}</>
        ) : (
          <RadarChart scores={result.radarScores} benchmark={benchmark} />
        )}
      </div>

      {/* Compact 0–0.20 s 3-Phase Gait Scrubber + Live Gait Play/Pause + 3D Force Vector & Stress Toggles */}
      <div style={S.gaitCard}>
        <div style={S.gaitRow}>
          <div style={{ display: "flex", gap: 3, flex: 1, minWidth: 0 }}>
            {GAIT_PHASES.map((phase) => {
              const active = result.gaitPhase === phase.id;
              return (
                <button
                  key={phase.id}
                  type="button"
                  aria-pressed={active}
                  style={S.phaseBtn(active)}
                  onClick={() => handleGait(phase.midpoint)}
                  title={uiText(`${phase.label} ${phase.range}`)}
                >
                  {uiText(phase.label)}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            aria-pressed={forceOverlayEnabled}
            style={S.heatBtn(forceOverlayEnabled, "var(--accent-teal)")}
            onClick={toggleForceOverlay}
            title={uiText("在 3D 鞋底上实时叠加下压力、A-P 推进、M-L 稳态与负泊松比收缩矢量箭头")}
          >
            <Navigation size={10} />
            {uiText("3D 力流箭头")}
          </button>
          <button
            type="button"
            aria-pressed={heatmapEnabled}
            style={S.heatBtn(heatmapEnabled, "var(--accent-telemetry)")}
            onClick={toggleHeatmap}
            title={uiText("将当前步态各 Block 归一化应力同步至 3D 视口云图")}
          >
            <Flame size={10} />
            {uiText("应力趋势示意")}
          </button>
        </div>

        <div style={S.sliderRow}>
          <button
            type="button"
            aria-pressed={gaitPlaying}
            style={S.playBtn(gaitPlaying)}
            onClick={toggleGaitPlayback}
            title={uiText(gaitPlaying ? "暂停步态力流演示" : "连续播放 0–0.20s 着地→过渡→蹬伸 3D 步态演示")}
          >
            {gaitPlaying ? <Pause size={9} /> : <Play size={9} />}
            <span>{uiText(gaitPlaying ? "暂停" : "步态演示")}</span>
          </button>
          <span>{uiText(contactTimeSec)}s</span>
          <input
            type="range"
            className="range"
            aria-label={uiText("触地步态进度")}
            min={0}
            max={100}
            step={1}
            value={Math.round(gaitProgress * 100)}
            style={{ "--progress": `${Math.round(gaitProgress * 100)}%` } as CSSProperties}
            onChange={(e) => handleGait(Number(e.target.value) / 100)}
          />
          <span style={{ color: "var(--accent-amber)" }}>
            {uiText(peakBlockId)} {peakStressPct}%
          </span>
        </div>

        <div style={S.heatbar} aria-label={uiText("三区力流热条")}>
          {(
            [
              { key: "heel", label: "后跟", val: zoneStress.heel },
              { key: "midfoot", label: "中足", val: zoneStress.midfoot },
              { key: "forefoot", label: "前掌", val: zoneStress.forefoot },
            ] as const
          ).map((z) => (
            <div
              key={z.key}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                fontSize: 9,
                fontFamily: "var(--font-mono, monospace)",
                color: "var(--ink-muted)",
              }}
            >
              <span>{uiText(z.label)}</span>
              <div
                style={{
                  flex: 1,
                  height: 4,
                  background: "rgba(255,255,255,0.08)",
                  borderRadius: 1,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${Math.round(z.val * 100)}%`,
                    height: "100%",
                    background: stressColor(z.val),
                    transition: "width 120ms ease",
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Compact DFM Traffic-Light Strip */}
      <div style={S.dfmRow} aria-label={uiText("DFM 制造与痛点红绿灯检查")}>
        {result.dfm.checks.map((item) => (
          <div key={item.id} style={S.dfmPill(item.status)} title={uiText(item.detail)}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 2,
                fontSize: 8.5,
                color: "var(--ink-secondary)",
              }}
            >
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {uiText(item.label)}
              </span>
              {item.status === "pass" ? (
                <CheckCircle2 size={9} color="var(--accent-teal)" />
              ) : item.status === "warn" ? (
                <AlertTriangle size={9} color="var(--accent-amber)" />
              ) : (
                <ShieldAlert size={9} color="#EF4444" />
              )}
            </div>
            <strong
              style={{
                fontSize: 9.5,
                fontFamily: "var(--font-mono, monospace)",
                color: "var(--ink-primary)",
                whiteSpace: "nowrap",
              }}
            >
              {uiText(item.valueText)}
            </strong>
          </div>
        ))}

        <div style={S.massBox} title={uiText(`单只鞋底估算质量 · ${profile.strategyNote}`)}>
          <span style={{ fontSize: 8, color: "var(--ink-muted)", display: "inline-flex", alignItems: "center", gap: 2 }}>
            <Layers size={8} />
            {uiText("估重")}
          </span>
          <strong style={{ fontSize: 10.5, color: "var(--ink-primary)" }}>
            {Math.round(result.dfm.estimatedSoleMassG)}g
          </strong>
        </div>
      </div>

      {activeAlert && (
        <div style={S.warnBar(activeAlert.isFail)} role="status" title={uiText(activeAlert.text)}>
          <AlertTriangle size={11} style={{ flexShrink: 0 }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
            {uiText(activeAlert.text)}
          </span>
        </div>
      )}
    </section>
  );
}
