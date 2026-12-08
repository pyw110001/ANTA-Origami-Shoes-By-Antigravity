import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Box,
  ChevronRight,
  Database,
  Eye,
  Layers3,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Sun,
  X,
} from "lucide-react";
import { WorkbenchShell, type WorkbenchBindings } from "../WorkbenchShell.tsx";
import { download } from "../files.ts";
import { disposeAssetScene, loadCmfScene } from "../cmf/cmfAsset.ts";
import { FOLD_ENTRIES, WIDE_WATERBOMB } from "../cmf/cmfCatalog.ts";
import {
  applyPalettePreset,
  isUpperRegion,
  variantTitle,
  writeCmfProject,
  type CmfAsset,
  type CmfProject,
  type CmfView,
  type JourneyStep,
  type ShoeFold,
  type VariantId,
} from "../cmf/cmfProject.ts";
import { createCmfViewer, type CmfViewer } from "../cmf/cmfViewer.ts";
import {
  DURATION_FAST,
  DURATION_MED,
  EASE_EXPO,
  EASE_OUT,
  Flip,
  animateNumber,
  gsap,
  prefersReducedMotion,
  useGSAP,
  type CmfRevealStage,
  type StudioLighting,
} from "../motion/gsapSetup.ts";
import {
  FEATURE_LABELS,
  FOLD_TELEMETRY,
  JOURNEY_COLORWAY_PREVIEWS,
  SHOE_ENVELOPE,
  WATERBOMB_TRACES,
  foldDynamicRegionLabel,
  type GhTrace,
  type InteractiveFeatureItem,
  type JourneyColorwayPage,
  type JourneyColorwayPreview,
} from "./journeyData.ts";
import "./journey.css";

type JourneyCmfViewer = CmfViewer & {
  setRevealStage?: (stage: CmfRevealStage, options?: { instant?: boolean }) => void;
  setLighting?: (preset: StudioLighting, options?: { instant?: boolean }) => void;
  setView?: (view: CmfView, options?: { instant?: boolean }) => void;
  setFocusParts?: (parts: readonly string[] | null) => void;
};

const OPENINGS = [
  { label: "基准 1.00×", short: "1.00×", asset: FOLD_ENTRIES[0].asset },
  { label: "放宽 1.12×", short: "1.12×", asset: WIDE_WATERBOMB },
] as const;

const PROGRESSION_STAGES: readonly {
  id: JourneyStep;
  num: string;
  title: string;
  hudTag: string;
}[] = [
  { id: "sketch", num: "01", title: "折痕草图", hudTag: "01 BLUEPRINT · 折痕线框" },
  { id: "solid", num: "02", title: "实体结构", hudTag: "02 SOLID · 实体素模" },
  { id: "cmf", num: "03", title: "整鞋 CMF", hudTag: "03 STUDIO PBR · 整鞋 CMF" },
] as const;

const CAMERA_PRESETS: readonly { id: CmfView; label: string }[] = [
  { id: "lateral", label: "外侧" },
  { id: "oblique", label: "3/4" },
  { id: "detail", label: "后跟" },
  { id: "top", label: "俯视" },
] as const;

const LIGHTING_PRESETS: readonly { id: StudioLighting; label: string }[] = [
  { id: "dark-rim", label: "暗棚" },
  { id: "office", label: "冷光" },
  { id: "daylight", label: "日光" },
] as const;

function AnimatedNumber({
  value,
  decimals = 0,
  locale = false,
  className,
}: {
  value: number;
  decimals?: number;
  locale?: boolean;
  className?: string;
}) {
  const prevRef = useRef(value);
  const [text, setText] = useState(() =>
    locale ? Math.round(value).toLocaleString("en-US") : value.toFixed(decimals),
  );

  useEffect(() => {
    const from = prevRef.current;
    prevRef.current = value;
    const tween = animateNumber({
      from,
      to: value,
      decimals,
      duration: DURATION_MED,
      ease: EASE_OUT,
      onUpdate: (num, formatted) => {
        setText(locale ? Math.round(num).toLocaleString("en-US") : formatted);
      },
    });
    return () => {
      tween.kill();
    };
  }, [value, decimals, locale]);

  return <span className={className}>{text}</span>;
}

function buildPreviewProject(
  project: CmfProject,
  variant: VariantId,
  palette: JourneyColorwayPreview,
  view: CmfView,
  fold: ShoeFold,
): CmfProject {
  return {
    ...project,
    view,
    variants: {
      ...project.variants,
      [variant]: applyPalettePreset(project.variants[variant], palette.id, fold),
    },
  };
}

function FoldSketch({
  trace,
  activeFeature,
  step,
  onHoverSketch,
  onSelectSketch,
}: {
  trace: GhTrace;
  activeFeature: InteractiveFeatureItem | null;
  step: JourneyStep;
  onHoverSketch: (sketchId: string | null) => void;
  onSelectSketch: (sketchId: string) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const elements = trace.feature.sketch;
  const activeSketchSet = useMemo(
    () => new Set(activeFeature?.sketchIds ?? []),
    [activeFeature],
  );
  const hasSelection = activeSketchSet.size > 0;

  useGSAP(
    () => {
      const svg = svgRef.current;
      if (!svg) return;
      const strokes = Array.from(
        svg.querySelectorAll<SVGGeometryElement>(".sketch-sheet, .sketch-fold, .sketch-valley, .sketch-window"),
      );
      const pins = Array.from(svg.querySelectorAll<SVGCircleElement>(".sketch-pin"));
      if (prefersReducedMotion()) {
        gsap.set(strokes, { clearProps: "strokeDasharray,strokeDashoffset,opacity" });
        gsap.set(pins, { clearProps: "transform,opacity" });
        return;
      }

      const tl = gsap.timeline({ defaults: { ease: EASE_OUT } });
      strokes.forEach((el, index) => {
        const length = typeof el.getTotalLength === "function" ? el.getTotalLength() : 220;
        gsap.set(el, { strokeDasharray: length, strokeDashoffset: length });
        tl.to(
          el,
          {
            strokeDashoffset: 0,
            duration: el.classList.contains("sketch-sheet") ? 0.52 : 0.4,
            clearProps: "strokeDasharray,strokeDashoffset",
          },
          index * 0.032,
        );
      });

      if (pins.length > 0) {
        tl.fromTo(
          pins,
          { scale: 0, opacity: 0, transformOrigin: "center center" },
          { scale: 1, opacity: 1, duration: 0.3, stagger: 0.05, ease: "back.out(1.6)" },
          0.22,
        );
      }
    },
    { scope: svgRef, dependencies: [trace.fold, trace.sha256, step === "sketch"], revertOnUpdate: true },
  );

  const sketchProps = (id: string) => ({
    "data-sketch": id,
    "data-highlighted": activeSketchSet.has(id) ? "true" : "false",
    "data-dimmed": hasSelection && !activeSketchSet.has(id) ? "true" : "false",
    onMouseEnter: () => onHoverSketch(id),
    onMouseLeave: () => onHoverSketch(null),
    onClick: () => onSelectSketch(id),
    role: "button" as const,
    tabIndex: 0,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onSelectSketch(id);
      }
    },
  });

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 360 144"
      preserveAspectRatio="xMidYMid meet"
      className="journey-crease"
      aria-label="折纸折痕母型交互草图"
    >
      {trace.fold === "waterbomb" && (
        <>
          <path
            {...sketchProps(elements[0])}
            className="sketch-sheet sketch-interactive"
            d="M23 42 54 24 125 24 179 37 231 24 302 24 337 42 306 63 269 75 218 65 179 60 139 65 90 75 52 63Z"
          />
          <path
            {...sketchProps(elements[1])}
            className="sketch-sheet sketch-interactive"
            d="M23 108 52 86 90 75 139 85 179 90 218 85 269 75 306 86 337 108 302 126 231 126 179 113 125 126 54 126Z"
          />
          <path
            className="sketch-fold"
            d="M23 42 90 75 54 24 M125 24 90 75 179 37 269 75 231 24 M302 24 269 75 337 42 M23 108 90 75 54 126 M125 126 90 75 179 113 269 75 231 126 M302 126 269 75 337 108"
          />
          <path
            className="sketch-valley"
            d="M54 24 52 63 M125 24 139 65 M231 24 218 65 M302 24 306 63 M54 126 52 86 M125 126 139 85 M231 126 218 85 M302 126 306 86"
          />
          <path
            {...sketchProps(elements[4])}
            className="sketch-window sketch-interactive"
            d="M96 75 139 65 179 60 218 65 263 75 218 85 179 90 139 85Z"
          />
          <circle {...sketchProps(elements[2])} className="sketch-pin sketch-interactive" cx="90" cy="75" r="4.6" />
          <circle {...sketchProps(elements[3])} className="sketch-pin sketch-interactive" cx="269" cy="75" r="4.6" />
        </>
      )}
      {trace.fold === "miura" &&
        elements.map((element, index) => (
          <g
            key={element}
            {...sketchProps(element)}
            className="sketch-group sketch-interactive"
            transform={`translate(${30 + index * 99} 12)`}
          >
            <path className="sketch-sheet" d="M0 34 98 17 69 63 98 106 0 121 28 76Z" />
            <path className="sketch-fold" d="M0 34 69 63 28 76 98 106 M28 76 98 17" />
            <path className="sketch-valley" d="M0 34 24 61 85 38 M0 121 69 63" />
            <path className="sketch-window" d="M35 64 69 58 60 73 26 81Z" />
          </g>
        ))}
      {trace.fold === "yoshimura" && (
        <>
          {[
            { x: 14, id: elements[1] },
            { x: 241, id: elements[0] },
          ].map(({ x, id }) => (
            <g
              key={id}
              {...sketchProps(id)}
              className="sketch-group sketch-interactive"
              transform={`translate(${x} 31)`}
            >
              <path className="sketch-sheet" d="M0 36 22 5 80 1 105 32 83 70 24 75Z" />
              <path className="sketch-fold" d="M0 36 52 39 22 5 M80 1 52 39 105 32 M83 70 52 39 24 75" />
              <path className="sketch-valley" d="M22 5 83 70 M80 1 24 75" />
            </g>
          ))}
          <path
            {...sketchProps(elements[2])}
            className="sketch-sheet sketch-bridge-sheet sketch-interactive"
            fillRule="evenodd"
            d="M112 109 164 40 194 40 247 109Z M151 92 178 55 182 55 209 92Z"
          />
          <path className="sketch-fold" d="M113 109 151 92 M194 40 182 55 M247 109 209 92" />
        </>
      )}
    </svg>
  );
}

function Footprint({ trace }: { trace: GhTrace }) {
  const clip = useId();
  const outline = [
    ...trace.rim.map(([x, , , lateral]) => [x, lateral]),
    ...trace.rim.slice().reverse().map(([x, , medial]) => [x, medial]),
  ]
    .map(([x, z]) => `${x},${z}`)
    .join(" ");
  const [start, end] = trace.feature.footprintX;
  return (
    <svg
      viewBox="-8 -62 296 126"
      preserveAspectRatio="xMidYMid meet"
      className="journey-footprint-svg"
      role="img"
      aria-label="鞋底俯视定位，外侧在下，鞋头向右"
    >
      <defs>
        <clipPath id={clip}>
          <polygon points={outline} />
        </clipPath>
      </defs>
      <line x1="0" y1="0" x2="280" y2="0" className="journey-centerline" />
      <polygon points={outline} className="journey-shoe-outline" />
      <g clipPath={`url(#${clip})`}>
        <rect x={start} width={end - start} y="10" height="48" className="journey-foot-region" />
        <line x1="0" y1="20" x2="280" y2="20" className="journey-section-line" />
      </g>
      {trace.measurement && (
        <g
          className="journey-probe-callout"
          role="img"
          aria-label={`腰窗净高 ${trace.measurement.clearanceMm.toFixed(3)} 毫米`}
        >
          <path d={`M${trace.measurement.xMm} ${-trace.measurement.yMm} l12 -21 h9`} />
          <circle cx={trace.measurement.xMm} cy={-trace.measurement.yMm} r="3.4" className="sketch-pin" />
          <rect x={trace.measurement.xMm + 20} y="-11" width="80" height="16" rx="2" />
          <text x={trace.measurement.xMm + 25} y="0">
            腰窗 {trace.measurement.clearanceMm.toFixed(3)} mm
          </text>
        </g>
      )}
      <path className="journey-centerline" d="M0 -53V-45 M0 -49H280 M280 -53V-45" />
      <text className="journey-svg-label" textAnchor="middle" x="140" y="-52">
        280.0 MM
      </text>
      <text className="journey-svg-label" textAnchor="start" x="2" y="59">
        Y = −20 MM SECTION
      </text>
      <text className="journey-svg-label" textAnchor="end" x="280" y="59">
        TOE +X →
      </text>
    </svg>
  );
}

function sectionPaths(
  trace: GhTrace,
  parts: readonly string[],
  active: boolean,
  focusedParts: readonly string[] | null,
) {
  const focusSet = focusedParts && focusedParts.length > 0 ? new Set(focusedParts) : null;
  return trace.section.flatMap(({ part, paths }) => {
    const tracked = parts.includes(part);
    if (!active && !tracked) return [];
    const isFocused = focusSet ? focusSet.has(part) : false;
    const cls = !active
      ? "section-alternative"
      : isFocused
        ? "section-track-focus"
        : tracked
          ? focusSet
            ? "section-track-dim"
            : "section-track"
          : "section-context";
    return paths.map((points, index) => (
      <polyline
        key={`${part}-${index}`}
        data-part={part}
        className={cls}
        points={points.map(([x, z]) => `${x},${-z}`).join(" ")}
      />
    ));
  });
}

function SectionPlot({
  trace,
  activeFeature,
}: {
  trace: GhTrace;
  activeFeature: InteractiveFeatureItem | null;
}) {
  const probe = trace.measurement;
  const [x0, x1] = trace.feature.footprintX;
  const clip = useId();
  const focusedParts = activeFeature?.parts ?? null;

  if (!probe) {
    return (
      <div className="journey-section">
        <div className="journey-minihead">
          <span>GH SECTION · Y = −20 MM</span>
          <span className="technical">X {x0.toFixed(1)}–{x1.toFixed(1)} mm</span>
        </div>
        <svg
          viewBox={`${x0 - 9} -50 ${x1 - x0 + 18} 54`}
          className="journey-section-svg"
          role="img"
          aria-label="追踪部位在 Y 负二十毫米的 GH 实际剖面"
        >
          <defs>
            <clipPath id={clip}>
              <rect x={x0 - 9} y="-50" width={x1 - x0 + 18} height="54" />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clip})`}>{sectionPaths(trace, trace.feature.parts, true, focusedParts)}</g>
        </svg>
      </div>
    );
  }

  const [baseline, wide] = WATERBOMB_TRACES;
  const compare = trace.sha256 === baseline.sha256 ? wide : baseline;
  const from = probe.xMm - 9;
  const cropWidth = 18;
  const mid = (probe.lowerMm + probe.upperMm) / 2;
  const cropTop = -mid - 5.5;
  const cropHeight = 11;

  return (
    <div className="journey-section journey-window-section">
      <div className="journey-minihead">
        <span>GH SECTION · 腰窗净高实测</span>
        <span className="technical">X {probe.xMm} / Y {probe.yMm} mm</span>
      </div>
      <div className="journey-probe">
        <svg
          viewBox={`${from} ${cropTop} ${cropWidth} ${cropHeight}`}
          className="journey-section-svg"
          role="img"
          aria-label={`同一测点，基准净高 ${baseline.measurement!.clearanceMm.toFixed(3)} 毫米，放宽净高 ${wide.measurement!.clearanceMm.toFixed(3)} 毫米`}
        >
          <defs>
            <clipPath id={clip}>
              <rect x={from} y={cropTop} width={cropWidth} height={cropHeight} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clip})`}>
            {sectionPaths(trace, trace.feature.parts, true, focusedParts)}
            {sectionPaths(compare, compare.feature.parts, false, null)}
            <line
              className="journey-probe-axis"
              x1={probe.xMm}
              x2={probe.xMm}
              y1={cropTop}
              y2={cropTop + cropHeight}
            />
            <path
              className="journey-probe-dimension"
              d={`M${probe.xMm} ${-probe.upperMm}V${-probe.lowerMm} M${probe.xMm - 0.55} ${-probe.upperMm}h1.1 M${probe.xMm - 0.55} ${-probe.lowerMm}h1.1`}
            />
          </g>
        </svg>
        <div className="journey-readings">
          {WATERBOMB_TRACES.map((caseTrace, index) => {
            const current = caseTrace.sha256 === trace.sha256;
            return (
              <div key={caseTrace.sha256} className="journey-reading" data-current={current}>
                <small>{OPENINGS[index].short}</small>
                <strong className="technical">
                  {caseTrace.measurement!.clearanceMm.toFixed(3)}
                  <span>mm</span>
                </strong>
              </div>
            );
          })}
          <div className="journey-reading-delta technical">
            <span>Δ</span>
            <strong>+12.0%</strong>
          </div>
        </div>
      </div>
    </div>
  );
}

export function JourneyWorkbench({
  project,
  trace,
  bindings,
  onFold,
  onGeometry,
  onStep,
  onVariant,
  onEdit,
}: {
  project: CmfProject;
  trace: GhTrace;
  bindings: WorkbenchBindings;
  onFold: (asset: CmfAsset) => void;
  onGeometry: (asset: CmfAsset) => void;
  onStep: (step: JourneyStep) => void;
  onVariant: (variant: VariantId) => void;
  onEdit: () => void;
}) {
  const { asset } = project;
  const step: JourneyStep = project.journey?.step ?? "sketch";
  const variant: VariantId = project.journey?.variant ?? "A";
  const feature = FEATURE_LABELS[trace.fold];
  const telemetry = FOLD_TELEMETRY[trace.fold];
  const isWideWaterbomb = trace.fold === "waterbomb" && trace.sha256 === WIDE_WATERBOMB.manifest.sha256;

  const [highlighted, setHighlighted] = useState(true);
  const [lighting, setLighting] = useState<StudioLighting>("dark-rim");
  const [cameraView, setCameraView] = useState<CmfView>(() => telemetry.defaultCameraView[step]);
  const [previewPaletteId, setPreviewPaletteId] = useState<JourneyColorwayPreview["id"]>(
    () => (variant === "B" ? "super-a-graphite" : "ocean-breeze"),
  );
  const [palettePage, setPalettePage] = useState<JourneyColorwayPage>("selected");
  const [hoveredFeatureId, setHoveredFeatureId] = useState<string | null>(null);
  const [selectedFeatureId, setSelectedFeatureId] = useState<string | null>(null);
  const [walkthroughPlaying, setWalkthroughPlaying] = useState(false);
  const [status, setStatus] = useState<{ asset: CmfAsset; error?: string } | null>(null);

  const rootRef = useRef<HTMLElement>(null);
  const foldGroupRef = useRef<HTMLDivElement>(null);
  const stepRailRef = useRef<HTMLElement>(null);
  const progressFillRef = useRef<HTMLDivElement>(null);
  const stagePanelRef = useRef<HTMLDivElement>(null);
  const walkthroughBarRef = useRef<HTMLDivElement>(null);
  const heroHostRef = useRef<HTMLDivElement>(null);
  const auditDialogRef = useRef<HTMLDialogElement>(null);
  const viewerRef = useRef<JourneyCmfViewer | null>(null);
  const walkthroughTlRef = useRef<gsap.core.Timeline | null>(null);
  const pendingStepFlipRef = useRef<Flip.FlipState | null>(null);
  const pendingFoldFlipRef = useRef<Flip.FlipState | null>(null);

  const activePalette = useMemo(
    () => JOURNEY_COLORWAY_PREVIEWS.find(item => item.id === previewPaletteId) ?? JOURNEY_COLORWAY_PREVIEWS[0],
    [previewPaletteId],
  );

  const effectiveProject = useMemo(
    () => buildPreviewProject(project, variant, activePalette, cameraView, trace.fold),
    [project, variant, activePalette, cameraView, trace.fold],
  );

  const visiblePalettes = useMemo(
    () => JOURNEY_COLORWAY_PREVIEWS.filter(item => item.page === palettePage),
    [palettePage],
  );

  const activeFeature = useMemo(() => {
    const id = hoveredFeatureId ?? selectedFeatureId;
    if (!id) return null;
    return telemetry.interactiveFeatures.find(item => item.id === id) ?? null;
  }, [hoveredFeatureId, selectedFeatureId, telemetry]);

  const displayRef = useRef({
    effectiveProject,
    variant,
    highlighted,
    step,
    lighting,
    cameraView,
    activeFeature,
  });
  displayRef.current = {
    effectiveProject,
    variant,
    highlighted,
    step,
    lighting,
    cameraView,
    activeFeature,
  };

  const error = status?.asset === asset ? status.error : undefined;
  const ready = status?.asset === asset && !error;

  const stopWalkthrough = useCallback(() => {
    if (walkthroughTlRef.current) {
      walkthroughTlRef.current.kill();
      walkthroughTlRef.current = null;
    }
    setWalkthroughPlaying(false);
    if (walkthroughBarRef.current) {
      gsap.set(walkthroughBarRef.current, { scaleX: 0 });
    }
  }, []);

  // Reset feature selection & default camera when switching fold
  useEffect(() => {
    setHoveredFeatureId(null);
    setSelectedFeatureId(null);
    setCameraView(FOLD_TELEMETRY[trace.fold].defaultCameraView[step]);
  }, [trace.fold]);

  // Single Unified Stealth-Dark 3D Viewer Lifecycle
  useEffect(() => {
    let alive = true;
    let scene: Awaited<ReturnType<typeof loadCmfScene>> | undefined;
    let viewer: JourneyCmfViewer | undefined;
    setStatus(null);

    loadCmfScene(asset)
      .then(group => {
        if (!alive) {
          disposeAssetScene(group);
          return;
        }
        scene = group;
        if (!heroHostRef.current) return;
        const snap = displayRef.current;
        viewer = createCmfViewer(
          heroHostRef.current,
          {
            kind: "preview",
            scene: group,
            detail: false,
            ranges: trace.ranges,
            variant: snap.variant,
            highlighted: snap.highlighted || Boolean(snap.activeFeature),
          },
          snap.effectiveProject,
        ) as JourneyCmfViewer;

        viewer.setLighting?.(snap.lighting, { instant: true });
        viewer.setRevealStage?.(snap.step, { instant: true });
        viewer.setView?.(snap.cameraView, { instant: true });
        if (snap.activeFeature) {
          viewer.setFocusParts?.(snap.activeFeature.parts);
        }

        viewerRef.current = viewer;
        setStatus({ asset });
      })
      .catch(err => {
        if (!alive) return;
        viewer?.dispose();
        viewer = undefined;
        if (scene) disposeAssetScene(scene);
        scene = undefined;
        setStatus({ asset, error: err instanceof Error ? err.message : "无法载入 3D 演进模型。" });
      });

    return () => {
      alive = false;
      viewerRef.current = null;
      viewer?.dispose();
      if (scene) disposeAssetScene(scene);
    };
  }, [asset, trace]);

  // Sync Reveal Stage (`sketch` -> `solid` -> `cmf`) + Hero Camera Flight
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    viewer.setRevealStage?.(step);
    const recommendedView = FOLD_TELEMETRY[trace.fold].defaultCameraView[step];
    setCameraView(recommendedView);
    viewer.setView?.(recommendedView);
  }, [step, trace.fold]);

  // Sync Studio Lighting Preset
  useEffect(() => {
    viewerRef.current?.setLighting?.(lighting);
  }, [lighting]);

  // Sync Project / Colorway Palette & View
  useEffect(() => {
    viewerRef.current?.update(effectiveProject);
  }, [effectiveProject]);

  // Sync Variant, Highlight Overlay & Per-Part 3D Focus
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const showHighlight = highlighted || Boolean(activeFeature);
    viewer.setPreview(variant, showHighlight);
    viewer.setFocusParts?.(activeFeature ? activeFeature.parts : null);
  }, [variant, highlighted, activeFeature]);

  // Cleanup walkthrough on unmount
  useEffect(() => () => stopWalkthrough(), [stopWalkthrough]);

  // GSAP Flip on 3-Stage Stepper + 2px Bottom Progress Bar (`scaleX`)
  useGSAP(
    () => {
      const state = pendingStepFlipRef.current;
      pendingStepFlipRef.current = null;
      const stepIndex = PROGRESSION_STAGES.findIndex(item => item.id === step);
      const progress = stepIndex <= 0 ? 0.333 : stepIndex === 1 ? 0.667 : 1;

      if (progressFillRef.current) {
        if (prefersReducedMotion()) {
          gsap.set(progressFillRef.current, { scaleX: progress });
        } else {
          gsap.to(progressFillRef.current, {
            scaleX: progress,
            duration: DURATION_MED,
            ease: EASE_EXPO,
            overwrite: "auto",
          });
        }
      }

      if (state && !prefersReducedMotion()) {
        const pill = stepRailRef.current?.querySelector<HTMLElement>(".journey-step-pill");
        if (pill) {
          Flip.from(state, {
            targets: pill,
            duration: DURATION_MED,
            ease: EASE_EXPO,
            simple: true,
            prune: true,
          });
        }
      }

      if (stagePanelRef.current && !prefersReducedMotion()) {
        gsap.fromTo(
          stagePanelRef.current,
          { opacity: 0, y: 6 },
          {
            opacity: 1,
            y: 0,
            duration: DURATION_FAST + 0.04,
            ease: EASE_OUT,
            clearProps: "transform,opacity",
            overwrite: "auto",
          },
        );
      }
    },
    { scope: rootRef, dependencies: [step] },
  );

  // GSAP Flip on Fold Switcher Pill
  useGSAP(
    () => {
      const state = pendingFoldFlipRef.current;
      pendingFoldFlipRef.current = null;
      if (!state || prefersReducedMotion()) return;
      const pill = foldGroupRef.current?.querySelector<HTMLElement>(".journey-fold-pill");
      if (!pill) return;
      Flip.from(state, {
        targets: pill,
        duration: DURATION_MED,
        ease: EASE_EXPO,
        simple: true,
        prune: true,
      });
    },
    { scope: rootRef, dependencies: [trace.fold] },
  );

  const selectStep = useCallback(
    (nextStep: JourneyStep, fromWalkthrough = false) => {
      if (!fromWalkthrough) stopWalkthrough();
      if (nextStep === step) return;
      if (!prefersReducedMotion()) {
        const pill = stepRailRef.current?.querySelector<HTMLElement>(".journey-step-pill");
        pendingStepFlipRef.current = pill ? Flip.getState(pill) : null;
      }
      onStep(nextStep);
    },
    [step, onStep, stopWalkthrough],
  );

  function handleFoldClick(nextAsset: CmfAsset, foldKey: string) {
    stopWalkthrough();
    if (foldKey === trace.fold) return;
    if (!prefersReducedMotion()) {
      const pill = foldGroupRef.current?.querySelector<HTMLElement>(".journey-fold-pill");
      pendingFoldFlipRef.current = pill ? Flip.getState(pill) : null;
    }
    onFold(nextAsset);
  }

  function handleCameraSelect(view: CmfView) {
    setCameraView(view);
    viewerRef.current?.setView?.(view);
  }

  function handlePaletteSelect(palette: JourneyColorwayPreview) {
    setPreviewPaletteId(palette.id);
    setPalettePage(palette.page);
    if (palette.id === "ocean-breeze") {
      onVariant("A");
    } else if (palette.id === "super-a-graphite") {
      onVariant("B");
    }
  }

  function handleHoverSketch(sketchId: string | null) {
    if (!sketchId) {
      setHoveredFeatureId(null);
      return;
    }
    const found = telemetry.interactiveFeatures.find(item => item.sketchIds.includes(sketchId));
    setHoveredFeatureId(found?.id ?? null);
  }

  function handleSelectSketch(sketchId: string) {
    const found = telemetry.interactiveFeatures.find(item => item.sketchIds.includes(sketchId));
    if (!found) return;
    setHighlighted(true);
    setSelectedFeatureId(current => (current === found.id ? null : found.id));
  }

  function toggleWalkthrough() {
    if (walkthroughPlaying) {
      stopWalkthrough();
      return;
    }
    stopWalkthrough();
    setWalkthroughPlaying(true);
    setHighlighted(true);

    const tl = gsap.timeline({
      onComplete: () => {
        walkthroughTlRef.current = null;
        setWalkthroughPlaying(false);
      },
    });

    if (walkthroughBarRef.current) {
      gsap.set(walkthroughBarRef.current, { scaleX: 0 });
      tl.to(
        walkthroughBarRef.current,
        {
          scaleX: 1,
          duration: 10.2,
          ease: "none",
        },
        0,
      );
    }

    tl.call(() => selectStep("sketch", true), undefined, 0);
    tl.call(() => selectStep("solid", true), undefined, 3.3);
    tl.call(() => selectStep("cmf", true), undefined, 6.9);
    tl.to({}, { duration: 3.3 }, 6.9);

    walkthroughTlRef.current = tl;
  }

  function save() {
    download("super-a-journey-" + asset.manifest.revision + ".json", writeCmfProject(project), "application/json");
    bindings.setNotice({ text: "已保存当前部位、几何和两套配方。" });
  }

  const currentStageMeta = PROGRESSION_STAGES.find(item => item.id === step) ?? PROGRESSION_STAGES[0];
  const currentStageIndex = PROGRESSION_STAGES.findIndex(item => item.id === step);
  const soleRegions = asset.manifest.regions.filter(region => !isUpperRegion(region));
  const upperRegions = asset.manifest.regions.filter(isUpperRegion);
  const primaryLeverValue =
    isWideWaterbomb && telemetry.primaryLever.wideValue !== undefined
      ? telemetry.primaryLever.wideValue
      : telemetry.primaryLever.nominalValue;

  const activeDetailText = activeFeature ? `${activeFeature.code} · ${activeFeature.detail}` : feature.summary;

  const previewStatus = !ready && (
    <div className={"journey-viewport-status" + (error ? " is-error" : "")} role={error ? "alert" : "status"}>
      {error ?? "正在载入 GH 整鞋网格…"}
    </div>
  );

  return (
    <WorkbenchShell
      {...bindings}
      mode={null}
      edition="SUPER A · 折纸鞋履"
      footer="SUPER A · 草图 → 实体 → CMF"
      exports={[]}
      onSave={save}
    >
      <section
        ref={rootRef}
        className="journey journey-workspace"
        aria-label="设计演进"
        data-revision={trace.revision}
        data-feature={trace.feature.id}
        data-step={step}
      >
        {/* ── 1. Consolidated 40px SpaceX Mission Control Strip ── */}
        <header className="journey-mission-bar">
          <div className="journey-mission-left">
            <div ref={foldGroupRef} className="journey-folds" role="group" aria-label="折纸构型">
              {FOLD_ENTRIES.map(form => {
                const active = form.key === trace.fold;
                return (
                  <button
                    type="button"
                    key={form.key}
                    aria-pressed={active}
                    title={FEATURE_LABELS[form.key].english}
                    onClick={() => handleFoldClick(form.asset, form.key)}
                  >
                    {active && <span className="journey-fold-pill" data-flip-id="journey-fold-pill" aria-hidden="true" />}
                    <span className="journey-fold-label">{form.label}</span>
                  </button>
                );
              })}
            </div>

            {trace.measurement && (
              <div className="journey-opening-inline" role="group" aria-label="水雷折腰窗开度">
                <div className="journey-opening-seg">
                  {OPENINGS.map(({ label, short, asset: openingAsset }) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={openingAsset.manifest.sha256 === trace.sha256}
                      onClick={() => {
                        stopWalkthrough();
                        onGeometry(openingAsset);
                      }}
                    >
                      {short}
                    </button>
                  ))}
                </div>
                <span className="journey-opening-readout technical" title="Y = −20 mm 腰窗净高">
                  <AnimatedNumber value={trace.measurement.clearanceMm} decimals={3} />
                  <em> mm</em>
                </span>
              </div>
            )}
          </div>

          <nav ref={stepRailRef} className="journey-stepper" aria-label="三阶段演进导航">
            {PROGRESSION_STAGES.map((item, idx) => {
              const active = step === item.id;
              const passed = idx < currentStageIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="journey-stepper-node"
                  data-active={active}
                  data-passed={passed}
                  aria-pressed={active}
                  onClick={() => selectStep(item.id)}
                >
                  {active && <span className="journey-step-pill" data-flip-id="journey-step-pill" aria-hidden="true" />}
                  <span className="journey-stepper-inner">
                    <span className="journey-stepper-num technical">{item.num}</span>
                    <span className="journey-stepper-title">{item.title}</span>
                  </span>
                </button>
              );
            })}
            <div className="journey-rail-track" aria-hidden="true">
              <div ref={progressFillRef} className="journey-rail-fill" />
            </div>
          </nav>

          <div className="journey-mission-right">
            <button
              type="button"
              className={"journey-ctrl-btn" + (walkthroughPlaying ? " is-playing" : "")}
              onClick={toggleWalkthrough}
              aria-pressed={walkthroughPlaying}
              title="自动演进演示"
            >
              {walkthroughPlaying ? <Pause size={12} /> : <Play size={12} />}
              <span>{walkthroughPlaying ? "暂停" : "自动演示"}</span>
            </button>

            <button
              type="button"
              className="journey-ctrl-btn journey-highlight-btn"
              aria-pressed={highlighted}
              onClick={() => setHighlighted(v => !v)}
              title="切换 3D 追踪部位高亮"
            >
              <span className="journey-dot" />
              <span>部位高亮</span>
            </button>
          </div>
        </header>

        {/* ── 2. Strict One-Screen 2-Column Stage: Left Telemetry Column + Right 3D Hero Viewport ── */}
        <div className="journey-stage-grid">
          {/* LEFT: Zero-Scroll Telemetry Column */}
          <aside className="journey-tech-panel" aria-label="同步技术演进面板">
            {/* Top Block: Compact Bi-Directional Feature Pills */}
            <div className="journey-feature-strip">
              <div className="journey-strip-head">
                <span className="journey-microhead">双向追踪部位 · TRACE</span>
                <span className="technical journey-parts-code">{trace.feature.parts.join(" / ")}</span>
              </div>
              <div className="journey-feature-pills" role="group" aria-label="双向高亮折痕与3D零件">
                {telemetry.interactiveFeatures.map(item => {
                  const selected = selectedFeatureId === item.id;
                  const hovered = hoveredFeatureId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="journey-feature-pill"
                      data-selected={selected}
                      data-hovered={hovered}
                      aria-pressed={selected}
                      onMouseEnter={() => setHoveredFeatureId(item.id)}
                      onMouseLeave={() => setHoveredFeatureId(null)}
                      onClick={() => {
                        setHighlighted(true);
                        setSelectedFeatureId(curr => (curr === item.id ? null : item.id));
                      }}
                    >
                      <span className="technical">{item.code}</span>
                      <strong>{item.label}</strong>
                    </button>
                  );
                })}
              </div>
              <p className="journey-feature-detail" title={activeDetailText}>
                {activeFeature ? (
                  <>
                    <strong className="technical">{activeFeature.code}</strong> · {activeFeature.detail}
                  </>
                ) : (
                  feature.summary
                )}
              </p>
            </div>

            {/* Middle Block: Stage-Adaptive Zero-Scroll Telemetry Body */}
            <div ref={stagePanelRef} className="journey-stage-body">
              {step === "sketch" && (
                <div className="journey-pane journey-pane-sketch">
                  <div className="journey-blueprint-card">
                    <div className="journey-minihead">
                      <span>CREASE BLUEPRINT · 折纸母型</span>
                      <span className="journey-crease-legend">
                        <i className="legend-m" />山
                        <i className="legend-v" />谷
                        <i className="legend-w" />窗
                      </span>
                    </div>
                    <FoldSketch
                      trace={trace}
                      activeFeature={activeFeature}
                      step={step}
                      onHoverSketch={handleHoverSketch}
                      onSelectSketch={handleSelectSketch}
                    />
                  </div>

                  <div className="journey-footprint-card">
                    <div className="journey-minihead">
                      <span>FOOTPRINT · 280 MM 定位</span>
                      <span className="technical">{telemetry.foldRegionLabel}</span>
                    </div>
                    <Footprint trace={trace} />
                  </div>
                </div>
              )}

              {step === "solid" && (
                <div className="journey-pane journey-pane-solid">
                  <SectionPlot trace={trace} activeFeature={activeFeature} />

                  <div className="journey-lever-card">
                    <div className="journey-lever-top">
                      <span className="journey-microhead">GH SLIDER 2 · {telemetry.primaryLever.label}</span>
                      <span className="journey-lever-num technical">
                        <AnimatedNumber
                          value={primaryLeverValue}
                          decimals={telemetry.primaryLever.decimals}
                        />
                        <em>{telemetry.primaryLever.unit}</em>
                      </span>
                    </div>
                    <div className="journey-lever-bottom">
                      <span className="journey-lever-note" title={telemetry.primaryLever.note}>
                        {telemetry.primaryLever.note}
                      </span>
                      <span className="technical journey-lever-range">{telemetry.primaryLever.rangeLabel}</span>
                    </div>
                  </div>

                  <div className="journey-kpi-grid" aria-label="GH 上游工程指标">
                    <div className="journey-kpi">
                      <span className="journey-kpi-label">贯通孔 · OPENINGS</span>
                      <strong className="technical">
                        <AnimatedNumber value={telemetry.throughOpenings} decimals={0} />
                      </strong>
                      <small title={telemetry.openingSummary}>{telemetry.openingSummary}</small>
                    </div>
                    <div className="journey-kpi">
                      <span className="journey-kpi-label">封闭 BREP · SOLIDS</span>
                      <strong className="technical">
                        <AnimatedNumber value={telemetry.closedBreps} decimals={0} />
                      </strong>
                      <small>{telemetry.sectionCurves} 条剖面曲线</small>
                    </div>
                    <div className="journey-kpi">
                      <span className="journey-kpi-label">贴合探针 · PROBES</span>
                      <strong className="technical">
                        <AnimatedNumber value={telemetry.seatingProbes} decimals={0} />
                      </strong>
                      <small className="technical">MAX GAP {telemetry.maxProbeGapMm}</small>
                    </div>
                    <div className="journey-kpi">
                      <span className="journey-kpi-label">核心折面 · FACES</span>
                      <strong className="technical">
                        <AnimatedNumber value={telemetry.foldFaces} decimals={0} locale />
                      </strong>
                      <small>{telemetry.foldRegionLabel}</small>
                    </div>
                  </div>

                  <p className="journey-eng-note" title={telemetry.testFocus}>
                    <strong className="technical">TEST</strong>
                    <span>{telemetry.testFocus}</span>
                  </p>
                </div>
              )}

              {step === "cmf" && (
                <div className="journey-pane journey-pane-cmf">
                  <div className="journey-palette-section">
                    <div className="journey-minihead">
                      <span>
                        <Palette size={11} /> COLORWAY · 12 套汇报 CMF
                      </span>
                      <div
                        role="group"
                        aria-label="切换汇报入选与官方竞速配色页"
                        style={{
                          display: "inline-flex",
                          gap: "2px",
                          padding: "1px",
                          background: "#000000",
                          border: "1px solid var(--border-hairline)",
                          borderRadius: "2px",
                        }}
                      >
                        {(
                          [
                            { id: "selected", label: "☑ 入选" },
                            { id: "studio", label: "官方·竞速" },
                          ] as const
                        ).map(tab => {
                          const active = palettePage === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setPalettePage(tab.id)}
                              style={{
                                height: "16px",
                                padding: "0 5px",
                                border: 0,
                                borderRadius: "1px",
                                background: active ? "var(--accent-white)" : "transparent",
                                color: active ? "#000000" : "var(--ink-muted)",
                                fontSize: "9.5px",
                                fontWeight: active ? 700 : 600,
                                letterSpacing: "0.02em",
                                lineHeight: 1,
                              }}
                            >
                              {tab.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="journey-palette-grid" role="group" aria-label="整鞋配色快速预览">
                      {visiblePalettes.map(item => (
                        <button
                          key={item.id}
                          type="button"
                          className="journey-palette-chip"
                          aria-pressed={previewPaletteId === item.id}
                          title={item.subtitle}
                          onClick={() => handlePaletteSelect(item)}
                        >
                          <span className="journey-swatches" aria-hidden="true">
                            {item.swatches.map((hex, i) => (
                              <i key={hex + i} style={{ background: hex }} />
                            ))}
                          </span>
                          <strong className="journey-palette-name">{item.label}</strong>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="journey-regions-card">
                    <div className="journey-minihead">
                      <span>
                        <Layers3 size={11} /> 13-REGION CMF TRACE
                      </span>
                      <span className="technical">
                        {soleRegions.length} SOLE + {upperRegions.length} UPPER
                      </span>
                    </div>

                    <div className="journey-region-group">
                      <span className="journey-region-group-title technical">SOLE · GH TAGS 0–5</span>
                      <div className="journey-region-badges">
                        {soleRegions.map(reg => {
                          const color = effectiveProject.variants[variant].assignments[reg.id]?.color ?? "#64748b";
                          const isTracked =
                            reg.id === trace.feature.editorRegion ||
                            activeFeature?.region === reg.id;
                          const displayLabel = foldDynamicRegionLabel(trace.fold, reg.id, reg.label);
                          return (
                            <span
                              key={reg.id}
                              className="journey-region-badge"
                              data-tracked={isTracked}
                              title={`${reg.id} (${reg.faceCount ?? "-"} faces)`}
                            >
                              <i style={{ background: color }} />
                              <span>{displayLabel}</span>
                              {reg.faceCount && <em className="technical">{reg.faceCount}</em>}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <div className="journey-region-group">
                      <span className="journey-region-group-title technical">
                        UPPER · {SHOE_ENVELOPE.upperRevision}
                      </span>
                      <div className="journey-region-badges">
                        {upperRegions.map(reg => {
                          const color = effectiveProject.variants[variant].assignments[reg.id]?.color ?? "#64748b";
                          return (
                            <span key={reg.id} className="journey-region-badge">
                              <i style={{ background: color }} />
                              <span>{reg.label}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    {telemetry.closedDiamondNote && (
                      <p className="journey-yoshimura-note" title={telemetry.closedDiamondNote}>
                        {telemetry.closedDiamondNote}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Block: Sleek 1-Row SpaceX Progression CTA Strip */}
            <div className="journey-cta-strip" aria-label="工作台快速跳转">
              <button
                type="button"
                className="journey-cta-sec"
                onClick={() => bindings.stages.select("crease")}
              >
                <span>草图</span>
                <ChevronRight size={12} />
              </button>
              <button
                type="button"
                className="journey-cta-sec"
                onClick={() => bindings.stages.select("solid")}
              >
                <span>实体</span>
                <ChevronRight size={12} />
              </button>
              <button
                type="button"
                className="journey-cta-primary"
                disabled={!ready}
                onClick={onEdit}
              >
                <span>进入 CMF 评审</span>
                <ArrowRight size={13} />
              </button>
            </div>
          </aside>

          {/* RIGHT: Stealth Black Full-Height 3D Hero Viewport */}
          <div className="journey-hero-stage" aria-busy={!ready && !error} data-lighting={lighting}>
            <div className="journey-hero-canvas" ref={heroHostRef} />

            {/* Top-Left Stage Telemetry HUD */}
            <div className="journey-hud-tl">
              <span className="journey-hud-pill technical" data-step={step}>
                <i className="journey-hud-indicator" aria-hidden="true" />
                {currentStageMeta.hudTag}
              </span>
              <span className="journey-hud-sub technical">
                {FEATURE_LABELS[trace.fold].english.toUpperCase()} · {telemetry.foldRegionLabel}
                {activeFeature ? ` · ${activeFeature.code}` : ""}
              </span>
            </div>

            {/* Top-Right Camera & Lighting Micro-Bar */}
            <div className="journey-hud-tr">
              <div className="journey-hud-group" role="group" aria-label="3D 视角预设">
                <Eye size={12} className="journey-hud-icon" />
                {CAMERA_PRESETS.map(preset => (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={cameraView === preset.id}
                    onClick={() => handleCameraSelect(preset.id)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="journey-hud-group" role="group" aria-label="影棚灯光预设">
                <Sun size={12} className="journey-hud-icon" />
                {LIGHTING_PRESETS.map(preset => (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={lighting === preset.id}
                    onClick={() => setLighting(preset.id)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="journey-hud-iconbtn"
                title="重置视角"
                aria-label="重置视角"
                onClick={() => {
                  const fallback = telemetry.defaultCameraView[step];
                  setCameraView(fallback);
                  if (viewerRef.current?.setView) {
                    viewerRef.current.setView(fallback);
                  } else {
                    viewerRef.current?.resetView();
                  }
                }}
              >
                <RotateCcw size={13} />
              </button>
            </div>

            {/* Bottom-Left Envelope Spec & GH Audit Modal Trigger */}
            <div className="journey-hud-bl">
              <div className="journey-hud-bl-row">
                <div className="journey-envelope-badge technical">
                  <Box size={12} />
                  <span>
                    {SHOE_ENVELOPE.lengthMm.toFixed(1)} × {SHOE_ENVELOPE.widthMm.toFixed(1)} ×{" "}
                    {SHOE_ENVELOPE.heightMm.toFixed(1)} mm
                  </span>
                  <em>/</em>
                  <span>{variantTitle(effectiveProject, variant)}</span>
                </div>
                <button
                  type="button"
                  className="journey-audit-trigger technical"
                  title="查看 GH 部位映射与 SHA-256 校验"
                  onClick={() => auditDialogRef.current?.showModal()}
                >
                  <Database size={11} />
                  <span>GH 校验</span>
                </button>
              </div>
              <div className="journey-walkthrough-track" data-visible={walkthroughPlaying} aria-hidden="true">
                <div ref={walkthroughBarRef} className="journey-walkthrough-fill" />
              </div>
            </div>

            {/* Bottom-Right Quick Stage Stepper */}
            <div className="journey-hud-br">
              <button
                type="button"
                className="journey-step-nav"
                disabled={currentStageIndex <= 0}
                onClick={() => {
                  if (currentStageIndex > 0) selectStep(PROGRESSION_STAGES[currentStageIndex - 1].id);
                }}
              >
                <ArrowLeft size={12} />
                <span>上一步</span>
              </button>
              <button
                type="button"
                className="journey-step-nav is-next"
                onClick={() => {
                  if (currentStageIndex < PROGRESSION_STAGES.length - 1) {
                    selectStep(PROGRESSION_STAGES[currentStageIndex + 1].id);
                  } else {
                    onEdit();
                  }
                }}
              >
                <span>{currentStageIndex < PROGRESSION_STAGES.length - 1 ? "下一步" : "进入 CMF"}</span>
                <ArrowRight size={12} />
              </button>
            </div>

            {previewStatus}
          </div>
        </div>

        {/* ── On-Demand GH Source & GLB Triangle Mapping Audit Modal (0px layout footprint) ── */}
        <dialog
          ref={auditDialogRef}
          className="journey-audit-dialog"
          aria-labelledby="journey-audit-title"
          onClick={event => {
            if (event.target === event.currentTarget) auditDialogRef.current?.close();
          }}
        >
          <div className="journey-audit-frame">
            <header className="journey-audit-header">
              <div>
                <h3 id="journey-audit-title" className="technical">GH TRACEABILITY AUDIT · {trace.soleRevision}</h3>
                <span className="technical">{asset.manifest.source.file}</span>
              </div>
              <button
                type="button"
                className="button icon-button"
                aria-label="关闭校验详情"
                onClick={() => auditDialogRef.current?.close()}
              >
                <X size={14} />
              </button>
            </header>
            <div className="journey-audit-body">
              <dl>
                <div>
                  <dt>GH 定义</dt>
                  <dd className="technical">{asset.manifest.source.file}</dd>
                </div>
                <div>
                  <dt>GH SHA-256</dt>
                  <dd className="technical">{trace.sourceSha256}</dd>
                </div>
                <div>
                  <dt>鞋底 GLB SHA-256</dt>
                  <dd className="technical">{trace.soleSha256}</dd>
                </div>
                <div>
                  <dt>整鞋 GLB SHA-256</dt>
                  <dd className="technical">{trace.sha256}</dd>
                </div>
                <div>
                  <dt>折痕元素</dt>
                  <dd className="technical">{trace.feature.sketch.join(" / ")}</dd>
                </div>
              </dl>
              <table>
                <thead>
                  <tr>
                    <th>GH 零件</th>
                    <th>CMF 分区</th>
                    <th>GLB 节点内三角面</th>
                  </tr>
                </thead>
                <tbody>
                  {trace.ranges.map(range => (
                    <tr key={range.node + "/" + range.part}>
                      <td className="technical">{range.part}</td>
                      <td>
                        {foldDynamicRegionLabel(
                          trace.fold,
                          range.region,
                          asset.manifest.regions.find(r => r.id === range.region)?.label ?? range.region,
                        )}
                      </td>
                      <td className="technical">
                        {range.start}–{range.start + range.count - 1} ({range.count})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </dialog>
      </section>
    </WorkbenchShell>
  );
}
