import { uiText, getLanguage } from "../i18n.ts";
import { useEffect, useId, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  PencilLine,
  X,
  Pause,
  Play,
  RotateCcw,
  Box,
  Star,
} from "lucide-react";
import { studyFor } from "../study/registry.ts";
import { story as originStory } from "../study/story.ts";
import { OriginButton } from "../study/Origins.tsx";
import { chapterTool } from "../workflow.ts";
import { WorkbenchShell, ThemeButton, type WorkbenchBindings, type Flow } from "../WorkbenchShell.tsx";
import { openingAsset, type FoldEntry } from "../cmf/cmfCatalog.ts";
import {
  CMF_VIEWS,
  designName,
  CMF_PALETTE_PRESETS,
  applyPalettePreset,
  type CmfAsset,
  type CmfProject,
  type JourneyStep,
} from "../cmf/cmfProject.ts";
import { createCmfViewer, type CmfViewer } from "../cmf/cmfViewer.ts";
import { disposeAssetScene, loadCmfScene } from "../cmf/cmfAsset.ts";
import {
  EASE_OUT,
  gsap,
  prefersReducedMotion,
  useGSAP,
  type CmfRevealStage,
  type StudioLighting,
} from "../motion/gsapSetup.ts";
import {
  FOLD_TELEMETRY,
  WATERBOMB_TRACES,
  findTrace,
  FEATURE_LABELS,
  type GhTrace,
  type InteractiveFeatureItem,
} from "./journeyData.ts";
import {
  activeExperiment,
  chapters,
  criteria,
  weights,
  weighted,
  decisions,
  geometryTitle,
  hypotheses,
  lightingNames,
  survey,
  reviewCsv,
} from "../review.ts";
import { download } from "../files.ts";
import { SheetStudy } from "./SheetStudy.tsx";
import { buildSheet } from "../connected.ts";
import { connectedMaxAngle, type ConnectedDesign } from "../connectedDesign.ts";
import {
  AnimatedPanel,
  BlurText,
  DecryptedMetric,
  FlipTabs,
  MagneticButton,
  ShinyBadge,
  SpotlightCard,
  StudioDock,
} from "../ui/bits/index.ts";
import "./journey.css";
const OPENINGS = [{ short: "1.00×" }, { short: "1.12×" }];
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
  const activeSketchSet = useMemo(() => new Set(activeFeature?.sketchIds ?? []), [activeFeature]);
  const hasSelection = activeSketchSet.size > 0;

  useGSAP(
    () => {
      const svg = svgRef.current;
      if (!svg) return;
      const strokes = Array.from(
        svg.querySelectorAll<SVGGeometryElement>(
          ".sketch-sheet, .sketch-fold, .sketch-valley, .sketch-window",
        ),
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
    "aria-label":
      uiText(FOLD_TELEMETRY[trace.fold].interactiveFeatures.find((f) => f.sketchIds.includes(id))?.label ?? id),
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
      aria-label={uiText("折纸折痕母型交互草图")}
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
          <circle
            {...sketchProps(elements[2])}
            className="sketch-pin sketch-interactive"
            cx="90"
            cy="75"
            r="4.6"
          />
          <circle
            {...sketchProps(elements[3])}
            className="sketch-pin sketch-interactive"
            cx="269"
            cy="75"
            r="4.6"
          />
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
    ...trace.rim
      .slice()
      .reverse()
      .map(([x, , medial]) => [x, medial]),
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
      aria-label={uiText("鞋底俯视定位，外侧在下，鞋头向右")}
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
          aria-label={uiText(`腰窗净高 ${trace.measurement.clearanceMm.toFixed(3)} 毫米`)}
        >
          <path d={`M${trace.measurement.xMm} ${-trace.measurement.yMm} l12 -21 h9`} />
          <circle cx={trace.measurement.xMm} cy={-trace.measurement.yMm} r="3.4" className="sketch-pin" />
          <rect x={trace.measurement.xMm + 20} y="-11" width="80" height="16" rx="2" />
          <text x={trace.measurement.xMm + 25} y="0">
            {uiText("腰窗")} {uiText(trace.measurement.clearanceMm.toFixed(3))} mm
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
          <span className="technical">
            X {uiText(x0.toFixed(1))}–{uiText(x1.toFixed(1))} mm
          </span>
        </div>
        <svg
          viewBox={`${x0 - 9} -50 ${x1 - x0 + 18} 54`}
          className="journey-section-svg"
          role="img"
          aria-label={uiText("追踪部位在 Y 负二十毫米的 GH 实际剖面")}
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
        <span>{uiText("GH 几何 · 腰窗净高")}</span>
        <span className="technical">
          X {probe.xMm} / Y {probe.yMm} mm
        </span>
      </div>
      <div className="journey-probe">
        <svg
          viewBox={`${from} ${cropTop} ${cropWidth} ${cropHeight}`}
          className="journey-section-svg"
          role="img"
          aria-label={uiText(`同一测点，基准净高 ${baseline.measurement!.clearanceMm.toFixed(3)} 毫米，放宽净高 ${wide.measurement!.clearanceMm.toFixed(3)} 毫米`)}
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
                <small>{uiText(OPENINGS[index].short)}</small>
                <strong className="technical">
                  {uiText(caseTrace.measurement!.clearanceMm.toFixed(3))}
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

const buildSteps = ["二维母型", "折痕运动", "几何边界", "共边阵列", "鞋底分区", "分层装配", "整鞋呈现"];
const sceneModes = [
  ["sketch", "线框"],
  ["solid", "素模"],
  ["cmf", "材质"],
] as const;
const groups = { commuter: "通勤", selected: "轻跑", racing: "实验概念" };
const durations = [9, 12, 24, 12, 12, 10];

function Decisions({
  flow,
  project,
  capture,
  editCmf,
}: {
  flow: Flow;
  project: CmfProject;
  capture: () => void;
  editCmf: () => void;
}) {
  const { review: r, patch, book, variant } = flow;
  const [panel, setPanel] = useState(0);
  const trace = findTrace(project.asset.manifest);
  const experiment = activeExperiment(project, book);
  const score = weighted(r);
  const recipe = project.variants[variant];
  return (
    <>
      <BlurText as="h2" text={uiText("方案决策")} />
      <p>
        {uiText(geometryTitle(project))} · {uiText(variant)} / {designName(recipe.name)}
      </p>
      <details>
        <summary>{uiText("通勤设计目标与证据来源")}</summary>
        <p>{uiText("低调质感 · 折纸辨识 · 易清洁。72 人访谈提示腰窗与折槽需实样检查。")}</p>
        <p>
          {uiText(project.asset.manifest.revision)} · {uiText(project.asset.manifest.sha256)}
        </p>
        <p>{uiText(r.shield ? "覆膜候选 · 防尘耐久待验证" : "未启用覆膜候选")}</p>
        {trace && (
          <>
            <p>{uiText(hypotheses[trace.fold][1])}</p>
            <p>
              {uiText(trace.measurement
                ? "腰窗净高 " + trace.measurement.clearanceMm.toFixed(3) + " mm · GH 剖面"
                : FOLD_TELEMETRY[trace.fold].primaryLever.note)}
            </p>
            <p>{uiText("实样待验证 ·")} {uiText(hypotheses[trace.fold][2])}</p>
          </>
        )}
        {experiment && (
          <>
            <p>
              {uiText("几何下压")} {uiText(experiment.travel.toFixed(2))} mm · {uiText(experiment.load)}
            </p>
            <p>{uiText("代理估算 ·")} {uiText(experiment.atssl?.materialId ?? "未计算")}</p>
            <p>
              {uiText("前掌 / 后跟堆叠")} {experiment.design.stack.forefoot} / {experiment.design.stack.heel} {uiText("mm · 每侧")}{" "}
              {experiment.design.perSide} {uiText("块")}
            </p>
          </>
        )}
      </details>
      <FlipTabs
        className="journey-decision-tabs"
        items={[
          { id: "0", label: "评审意见" },
          { id: "1", label: "验证记录" },
          { id: "2", label: "候选", badge: book.candidates.length },
        ]}
        activeId={String(panel)}
        onSelect={(id) => setPanel(Number(id))}
        variant="pill"
        ariaLabel={uiText("决策面板切换")}
      />
      {panel === 0 && (
        <>
          {(
            [
              ["reason", "设计理由"],
              ["risks", "风险与取舍"],
              ["notes", "评审意见"],
              ["next", "下一轮验证计划"],
            ] as const
          ).map(([k, label]) => (
            <label className="field" key={k}>
              {uiText(label)}
              <textarea rows={2} value={r[k]} onChange={(e) => patch({ [k]: e.target.value })} />
            </label>
          ))}
          <label className="field">
            {uiText("评审结论")}
            <select value={r.outcome} onChange={(e) => patch({ outcome: e.target.value })}>
              {decisions.map((d) => (
                <option key={d} value={d}>{uiText(d)}</option>
              ))}
            </select>
          </label>
          <details>
            <summary>{uiText("材料与实物样号")}</summary>
            {project.asset.manifest.regions.map((a) => (
              <p key={a.id}>
                {uiText(a.label)} · {recipe.assignments[a.id].materialCode || uiText("待选材")} /{" "}
                {recipe.assignments[a.id].sampleId || uiText("未制样")}
              </p>
            ))}
          </details>
        </>
      )}
      {panel === 1 && (
        <>
          <p>{uiText("填写样号、日期、实样记录或评审依据后手动评分。清洁、轻跑项目需对应实测。不同速度单独记录。")}</p>
          <details>
            <summary>{uiText("轻跑实样 · 独立工况")}</summary>
            {(["slow", "fast"] as const).map((k, i) => (
              <label key={k} className="field">
                {uiText(i ? "10" : "8")} km/h
                <textarea
                  rows={2}
                  value={r.trials?.[k] ?? ""}
                  placeholder={uiText("样号、日期、材料、载荷与实测结果")}
                  onChange={(e) =>
                    patch({
                      trials: { slow: "", fast: "", ...r.trials, [k]: e.target.value },
                      scores: r.scores.map((n, j) => (j === 3 ? null : n)),
                    })
                  }
                />
              </label>
            ))}
          </details>
          {criteria.map((c, i) => (
            <div className="rubric" key={c}>
              <strong>
                {uiText(c)} · {weights[i]}%
              </strong>
              <select
                aria-label={uiText(c + "评分")}
                disabled={!r.evidence[i].trim()}
                value={r.scores[i] ?? ""}
                onChange={(e) =>
                  patch({ scores: r.scores.map((s, j) => (i === j ? Number(e.target.value) || null : s)) })
                }
              >
                <option value="">{uiText("待验证")}</option>
                {[1, 2, 3, 4, 5].map((v) => (
                  <option key={v} value={v}>
                    {v} / 5
                  </option>
                ))}
              </select>
              <textarea
                rows={2}
                aria-label={uiText(c + "依据")}
                placeholder={uiText(i === 2 ? "样号、冲洗条件、碎石与污泥残留" : "证据来源、工况、结果")}
                value={r.evidence[i]}
                onChange={(e) => {
                  const v = e.target.value;
                  patch({
                    evidence: r.evidence.map((s, j) => (j === i ? v : s)),
                    scores: r.scores.map((s, j) => (j === i && !v.trim() ? null : s)),
                  });
                }}
              />
            </div>
          ))}
          <strong>
            {uiText(score === null ? (
              "尚未完成六项验证"
            ) : (
              <>
                {uiText("加权总分")} <DecryptedMetric value={score} decimals={1} suffix=" / 100" />
              </>
            ))}
          </strong>
        </>
      )}
      {panel === 2 && (
        <>
          {!book.candidates.length && <p>{uiText("收藏当前方案后，可在这里对照评审结果并载入快照。")}</p>}
          {book.candidates.map((c) => (
            <SpotlightCard key={c.id} className="candidate">
              {uiText(c.snapshot && (
                <img
                  className="candidate-img"
                  src={c.snapshot}
                  alt={uiText(geometryTitle(flow.library[c.sha])) + " · " + designName(c.recipe.name)}
                />
              ))}
              <b>
                {uiText(geometryTitle(flow.library[c.sha]))} · {uiText(c.variant)}
              </b>
              <p>
                {designName(c.recipe.name)} / {uiText(c.id.slice(0, 8))}
              </p>
              <div className="swatch-line">
                {Object.values(c.recipe.assignments).map((a, k) => (
                  <i key={k} style={{ background: a.color }} />
                ))}
              </div>
              <p>
                {uiText(c.review.outcome)} · {uiText(weighted(c.review) ?? "待验证")}
                <br />
                {c.review.notes} {c.review.next}
              </p>
              <details>
                <summary>{uiText("依据与风险")}</summary>
                <p>
                  {c.review.reason || uiText("尚未填写理由")} · {c.review.risks || uiText("风险待评估")}
                </p>
                {criteria.map((item, i) => (
                  <p key={item}>
                    {uiText(item)} · {uiText(c.review.scores[i] ?? "待验证")} {c.review.evidence[i]}
                  </p>
                ))}
                <small>
                  {uiText(flow.library[c.sha].asset.manifest.revision)} · {uiText(c.lighting && lightingNames[c.lighting])} ·{" "}
                  {uiText(c.sha.slice(0, 12))}
                </small>
              </details>
              <div className="candidate-actions">
                <button type="button" onClick={() => flow.restore(c)}>
                  {uiText("载入快照")}
                </button>
                <button type="button" onClick={() => flow.remove(c.id)}>
                  {uiText("移除收藏")}
                </button>
              </div>
            </SpotlightCard>
          ))}
        </>
      )}
      <div className="decision-actions">
        <MagneticButton variant="primary" className="dark-action" onClick={capture}>
          <Star size={14} /> {uiText("收藏当前版本")}
        </MagneticButton>
        <MagneticButton variant="outline" onClick={editCmf}>
          {uiText("继续编辑 CMF")}
        </MagneticButton>
      </div>
    </>
  );
}

function Survey() {
  const [detail, setDetail] = useState(0);
  return (
    <>
      <BlurText as="h2" text={uiText("全天通勤，兼顾轻跑")} />
      <p className="intro">
        {uiText("面向日常通勤，如何用克制的色彩与清晰的折面表达科技感，同时兼顾易清洁和轻跑体验？")}
      </p>
      <div className="survey-title">
        <strong>{uiText("用户需求调研")}</strong>
        <span>{uiText("72 人 · 定性访谈")}</span>
      </div>
      <div className="survey-rows">
        {survey.map(([label, n], i) => (
          <button key={label} aria-pressed={detail === i} onClick={() => setDetail(i)}>
            {uiText(label)}
            <b>{n}</b>
            <span>
              <i style={{ width: (n / 30) * 100 + "%" }} />
            </span>
          </button>
        ))}
      </div>
      <small>{uiText("按主题统计提及人数 · 可重复提及")}</small>
      <p className="takeaway">{uiText(survey[detail][2])}</p>
      <small>{uiText("来源 12.03 研讨会 / 凯度调研 406–407")}</small>
    </>
  );
}

export interface ChapterPosition {
  fraction: number;
  filter: keyof typeof groups;
  scroll: number;
  overlay: boolean;
  mode: CmfRevealStage;
  manual: boolean;
}

export function JourneyWorkbench({
  position,
  project,
  onProject,
  bindings,
  forms,
  choose,
  design,
}: {
  position?: { current: ChapterPosition | null };
  project: CmfProject;
  onProject: Dispatch<SetStateAction<CmfProject>>;
  bindings: WorkbenchBindings;
  forms: readonly FoldEntry[];
  choose: (a: CmfAsset) => void;
  design: ConnectedDesign;
}) {
  const { flow } = bindings;
  const { variant, lighting, region, review } = flow;
  const chapter = flow.chapter === 7 ? 5 : flow.chapter;
  const { asset } = project;
  const trace = findTrace(asset.manifest),study=studyFor(asset.manifest);
  const spec = trace && FOLD_TELEMETRY[trace.fold],
    story = trace && hypotheses[trace.fold];
  const lab = activeExperiment(project, flow.book);
  const { feature, setFeature } = flow;
  const [hover, setHover] = useState("");
  const resume = useRef(position?.current);
  const { presenting } = flow;
  const editor = chapterTool(chapter);
  const [playing, setPlaying] = useState(presenting);
  const [fraction, setFraction] = useState(0);
  const seek = useRef<number | null>(null);
  const [manual, setManual] = useState(false);
  const [overlay, setOverlay] = useState(resume.current?.overlay ?? false);
  const [mode, setMode] = useState<CmfRevealStage>("cmf");
  const [filter, setFilter] = useState<keyof typeof groups>(resume.current?.filter ?? "commuter");
  const [status, setStatus] = useState("载入整鞋…");
  const [showMap, setShowMap] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<CmfViewer | null>(null);
  const panel = useRef<HTMLElement>(null);
  const sheet = useMemo(() => buildSheet(design), [design]);
  const seq = chapter === 2 ? Math.min(6, Math.round(fraction * 645000) / 100000) : 0;
  const folding = chapter === 2 && seq < 4.85;
  const matching = spec?.interactiveFeatures.filter((f) => f.region === region);
  const active =
    spec?.interactiveFeatures.find((f) => f.id === (hover || feature)) ??
    (matching?.length === 1 ? matching[0] : null);
  const detail = active?.label ?? asset.manifest.regions.find((r) => r.id === region)?.label;
  const rendering = chapter === 2 && !manual ? (seq < 5.9 ? "solid" : "cmf") : mode;
  const exploded = chapter === 2 ? Math.max(0, Math.min(1, 6 - seq)) : 0;
  const highlight = !!active && rendering !== "cmf";
  const current = useRef({ project, rendering, variant, lighting, active, highlight, exploded, review });
  current.current = { project, rendering, variant, lighting, active, highlight, exploded, review };
  useEffect(() => {
    setHover("");
    let live = true;
    setStatus("载入整鞋…");
    loadCmfScene(asset)
      .then((scene) => {
        if (!live || !host.current) {
          disposeAssetScene(scene);
          return;
        }
        const s = current.current;
        const v = createCmfViewer(
          host.current,
          {
            kind: "preview",
            scene,
            variant: s.variant,
            ranges: trace?.ranges ?? [],
            detail: false,
            highlighted: s.highlight,
          },
          s.project,
        );
        viewer.current = v;
        v.restorePose(flow.camera.current);
        v.setLighting(s.lighting, { instant: true });
        v.setRevealStage(s.rendering, { instant: true });
        v.setAssembly(s.exploded);
        v.setDustShield(s.review.shield);
        setStatus("");
      })
      .catch((err) => {
        if (live) setStatus(String(err));
      });
    return () => {
      live = false;
      if (viewer.current) flow.camera.current = viewer.current.capturePose();
      viewer.current?.dispose();
      viewer.current = null;
    };
  }, [asset, trace]);
  useEffect(() => {
    viewer.current?.update(project);
  }, [project]);
  useEffect(() => {
    viewer.current?.setLighting(lighting);
  }, [lighting]);
  useEffect(() => {
    viewer.current?.setRevealStage(rendering);
  }, [rendering]);
  useEffect(() => {
    viewer.current?.setAssembly(exploded);
  }, [exploded]);
  useEffect(() => {
    viewer.current?.setDustShield(review.shield);
  }, [review.shield]);
  useEffect(() => {
    viewer.current?.setPreview(variant, highlight);
    viewer.current?.setFocusParts(active?.parts ?? null);
  }, [variant, highlight, active]);
  useEffect(() => {
    const saved = resume.current;
    if (position) position.current = null;
    resume.current = null;
    setFraction(seek.current ?? saved?.fraction ?? 0);
    seek.current = null;
    setManual(saved?.manual ?? false);
    setShowMap(false);
    setMode(saved?.mode ?? (chapter === 1 ? "sketch" : chapter === 3 ? "solid" : "cmf"));
    if (panel.current) panel.current.scrollTop = saved?.scroll ?? 0;
  }, [chapter]);
  useEffect(() => {
    if (!playing) return;
    const tick = chapter === 2 ? 40 : 100;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now(),
        elapsed = Math.min(250, now - last);
      last = now;
      if (!document.hidden) setFraction((f) => Math.min(1, f + elapsed / 1000 / durations[chapter]));
    }, tick);
    return () => clearInterval(id);
  }, [playing, chapter]);
  useEffect(() => {
    if (!playing || fraction < 1) return;
    setPlaying(false);
  }, [fraction, playing]);
  function editChapter() {
    if (!editor) return;
    if (position)
      position.current = { fraction, filter, scroll: panel.current?.scrollTop ?? 0, overlay, mode, manual };
    bindings.stages.select(editor.id);
  }
  function selectFocus(item: InteractiveFeatureItem) {
    flow.pick(variant, item.region);
    setFeature(item.id);
  }
  const findSketch = (id: string | null) =>
    spec?.interactiveFeatures.find((f) => f.sketchIds.includes(id ?? ""));
  const capture = () => {
    if (!viewer.current) {
      bindings.setNotice({ text: "请等整鞋载入后再收藏。" });
      return;
    }
    flow.pin(viewer.current.candidateImage(variant));
  };
  const slideText = presenting
    ? [
        "全天通勤，兼顾轻跑。让折面清晰、色彩克制，也便于日常清洁。",
        story ? story[0] + " · " + story[1] : study ? geometryTitle(project) : "独立装配 · " + geometryTitle(project),
        buildSteps[Math.floor(seq)] + (folding ? " · 水雷折共边芯层原理演示" : " · 整鞋分件装配示意"),
        trace?.measurement
          ? "腰窗净高 4.532 → 5.076 mm · 首次触壁行程待实测"
          : story
            ? "待验证 · " + story[2]
            : lab
              ? "实验中底 · 模拟下压 " + lab.travel.toFixed(2) + " mm"
              : "当前装配暂无对应测试",
        variant + " · " + project.variants[variant].name + (review.shield ? " · 防尘膜待验证" : ""),
        review.outcome + " · " + (review.next || story?.[2] || "记录实样验证计划"),
      ][chapter]
    : "";
  const exportReport = () =>
    download(
      "SUPER-A-评审档案.json",
      JSON.stringify(
        {
          方案: geometryTitle(project),
          版本: asset.manifest.revision,
          校验: asset.manifest.sha256,
          场景: "通勤为主 · 兼顾轻跑",
          分区: asset.manifest.regions,
          配方: project.variants,
          当前方案: variant,
          部位: region,
          项目: criteria,
          权重: weights,
          评审: review,
          估算: lab ?? null,
          候选: flow.book.candidates,
        },
        null,
        2,
      ),
      "application/json",
    );
  return (
    <WorkbenchShell
      {...bindings}
      onNavigate={() => setPlaying(false)}
      onPresent={() => {
        if (viewer.current) flow.camera.current = viewer.current.capturePose();
      }}
      mode={null}
      edition="SUPER A · 折纸鞋履"
      footer="设计主线"
      onSave={flow.save}
      exports={
        chapter === 5
          ? [
              {
                format: "csv",
                label: "分区用料 CSV",
                run: () =>
                  download("SUPER-A-用料.csv", reviewCsv(project, flow.book, getLanguage()), "text/csv;charset=utf-8"),
              },
              { format: "fold", label: "评审记录 JSON", run: exportReport },
            ]
          : []
      }
    >
      <section
        onWheelCapture={() => setPlaying(false)}
        onPointerDownCapture={(e) => {
          if (!(e.target as Element).closest(".playbar, .slide-title")) setPlaying(false);
        }}
        className="studio"
        data-night={lighting === "raking" || lighting === "dark-rim"}
      >
        {presenting ? (
          <header className="slide-title" aria-label={uiText("演示标题")} aria-live="polite">
            <strong>
              0{chapter + 1}　{uiText(chapters[chapter])}
            </strong>
            <span title={uiText(slideText)}>{uiText(slideText)}</span>
            <ThemeButton flow={flow} />
            <button onClick={flow.exitPresentation} title={uiText("退出演示 (Esc)")} aria-label={uiText("退出演示")}>
              <X size={17} />
              <span>{uiText("退出演示")}</span>
            </button>
          </header>
        ) : (
          <div className="studio-bar">
            <div className="seg">
              {forms.map((f) => (
                <button key={f.key} aria-pressed={(trace?.fold??study?.family) === f.key} onClick={() => choose(f.asset)}>
                  {uiText(f.label)}
                </button>
              ))}
              {flow.labAsset && (
                <button aria-pressed={!!lab} onClick={() => choose(flow.labAsset!)}>
                  {uiText("实验中底")}
                </button>
              )}
            </div>
            {(trace?.fold??study?.family) === "waterbomb" && (
              <div className="seg">
                {[false,true].map(w=>openingAsset(asset,w)).map((a, i) => (
                  <button
                    key={i}
                    aria-pressed={a.manifest.sha256 === asset.manifest.sha256}
                    onClick={() => choose(a)}
                  >
                    {uiText(OPENINGS[i].short)}
                  </button>
                ))}
              </div>
            )}
            <div className="bar-spacer" />
            {!folding && (
              <>
                <div className="seg">
                  {sceneModes.map(([id, label]) => (
                    <button
                      key={id}
                      aria-pressed={rendering === id}
                      onClick={() => {
                        setPlaying(false);
                        setMode(id);
                        setManual(true);
                      }}
                    >
                      {uiText(label)}
                    </button>
                  ))}
                </div>
                <select
                  aria-label={uiText("影棚灯光")}
                  value={lighting}
                  onChange={(e) => flow.setLighting(e.target.value as StudioLighting)}
                >
                  {Object.entries(lightingNames).map(([k, v]) => (
                    <option key={k} value={k}>
                      {uiText(v)}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        )}
        <div className="studio-main">
          {!presenting && (
            <div className="story-column">
              <aside data-chapter={chapter} className="story" ref={panel} aria-label={uiText(chapters[chapter])}>
                <AnimatedPanel
                  direction="left"
                  distance={10}
                  duration={0.34}
                  triggerKey={`${chapter}-${trace?.sha256 ?? "ind"}`}
                >
                  {chapter === 0 && <Survey />}
                  {chapter === 5 && (
                    <Decisions
                      flow={flow}
                      project={project}
                      capture={capture}
                      editCmf={() => bindings.stages.select("cmf")}
                    />
                  )}
                  {(chapter === 1 || chapter === 3) && trace && spec && story && (
                    <>
                      <BlurText
                        as="h2"
                        text={uiText(chapter === 1 ? story[0] : spec.foldRegionLabel)}
                        triggerKey={`${chapter}-${trace.sha256}`}
                      />
                      <p className="intro">{uiText(story[1])}</p>
                      {chapter === 1 && (
                        <div className="choice-reason">
                          <ShinyBadge active={trace.fold === "yoshimura"}>
                            {uiText(trace.fold === "yoshimura"
                              ? "通勤主选"
                              : trace.fold === "waterbomb"
                                ? "结构推导样例"
                                : "轻跑对照")}
                          </ShinyBadge>
                          <span>
                            {uiText(trace.fold === "yoshimura"
                              ? "封闭菱形壁让折面连续，先评审侧面秩序与上下协调。"
                              : trace.fold === "waterbomb"
                                ? "两档腰窗可直接对照，为后跟压缩试验选样。"
                                : "跟踪前掌三段斜折带，比较过渡和斜槽积泥风险。")}
                          </span>
                        </div>
                      )}
                      {chapter === 1 ? (
                        <>
                          <SpotlightCard className="diagram">
                            <FoldSketch
                              trace={trace}
                              step="sketch"
                              activeFeature={active}
                              onSelectSketch={(id) => {
                                const f = findSketch(id);
                                if (f) selectFocus(f);
                              }}
                              onHoverSketch={(id) => setHover(findSketch(id)?.id ?? "")}
                            />
                          </SpotlightCard>
                          <small>{uiText("母型示意 橙线为山折 · 蓝线为谷折")}</small>
                        </>
                      ) : (
                        <SpotlightCard className="diagram">
                          <SectionPlot trace={trace} activeFeature={active} />
                        </SpotlightCard>
                      )}
                      <div className="features">
                        {spec.interactiveFeatures.map((f) => (
                          <button
                            type="button"
                            key={f.id}
                            aria-pressed={active?.id === f.id}
                            onClick={() => selectFocus(f)}
                          >
                            {uiText(f.label)}
                          </button>
                        ))}
                      </div>
                      {(chapter === 1 || active) && (
                        <p>{uiText(active?.detail ?? FEATURE_LABELS[trace.fold].summary)}</p>
                      )}
                      {chapter === 1 ? (
                        <>
                          <SpotlightCard className="diagram">
                            <Footprint trace={trace} />
                          </SpotlightCard>
                          <p>{uiText(story[3])}</p>
                        </>
                      ) : (
                        <>
                          <h3>{uiText("几何结果 · GH")}</h3>
                          {trace.measurement ? (
                            <>
                              <strong className="figure">
                                <DecryptedMetric value={trace.measurement.clearanceMm} decimals={3} suffix=" mm" />
                              </strong>
                              <p>{uiText("1.00× → 1.12× 同一测点增加 0.544 mm，首次触壁的变化仍需试验。")}</p>
                            </>
                          ) : (
                            <p>
                              {uiText(spec.primaryLever.label)} {spec.primaryLever.nominalValue}
                              {uiText(spec.primaryLever.unit)} · {uiText(spec.openingSummary)}
                            </p>
                          )}
                          <h3>{uiText("实样待验证")}</h3>
                          <p>
                            {uiText(story[2])}
                            {uiText(story[3])}
                          </p>
                        </>
                      )}
                      <details>
                        <summary>{uiText("工程详情与几何校验")}</summary>
                        <p>
                          {uiText(trace.revision)} · {spec.closedBreps} {uiText("个闭合实体 ·")} {spec.seatingProbes} {uiText("个探针 ·")}{" "}
                          {spec.foldFaces} {uiText("个折面")}
                        </p>
                        <p>
                          GH {uiText(trace.feature.parts.join(" / "))}
                          <br />
                          {uiText("整鞋 SHA-256")}　{uiText(trace.sha256)}
                          <br />
                          {uiText("鞋底 SHA-256")}　{uiText(trace.soleSha256)}
                          <br />
                          GH SHA-256　{uiText(trace.sourceSha256)}
                        </p>
                        {trace.ranges.map((r, i) => (
                          <small key={i}>
                            {uiText(Object.values(r).join(" · "))}
                            <br />
                          </small>
                        ))}
                      </details>
                    </>
                  )}
                  {study&&(
                    <>
                      {chapter!==2&&<BlurText as="h2" text={uiText(geometryTitle(project))}/>}
                      <p>{chapter===2?uiText("共边芯层仅供独立实验。当前鞋底的生成方法见原案与推导。"):originStory(study.family).placement}</p>
                      {chapter!==2&&<p>{originStory(study.family).test}</p>}
                      <OriginButton open={()=>flow.origins(study.family,study.wide||flow.wide)}/>
                    </>
                  )}
                  {(chapter === 1 || chapter === 3) && !trace && !study && (
                    <>
                      <BlurText as="h2" text={uiText("独立装配")} />
                      <p>{uiText(geometryTitle(project))}</p>
                      <p>
                        {uiText(asset.manifest.revision)} · {asset.manifest.regions.length} {uiText("个分区")}
                      </p>
                      {lab && (
                        <>
                          <h3>{uiText("几何工况")}</h3>
                          <p>
                            {uiText(lab.load)} {uiText("· 实际下压")} {uiText(lab.travel.toFixed(2))} mm
                          </p>
                          <h3>{uiText("代理模型估算")}</h3>
                          <p>
                            {uiText(lab.atssl
                              ? lab.atssl.materialId + " · 回弹 " + lab.atssl.energyReturnPct + "%"
                              : "无对应估算")}
                          </p>
                        </>
                      )}
                      <p>{uiText("该模型独立于三款 GH 底型。请选择上方构型查看对应的设计推导。")}</p>
                    </>
                  )}
                  {chapter === 2 && (
                    <>
                      <BlurText as="h2" text={uiText(buildSteps[Math.floor(seq)])} triggerKey={Math.floor(seq)} />
                      <p>
                        {uiText(seq < 4.85
                          ? "水雷折共边芯层 · 独立原理演示。使用当前折角、节距与分区计算。"
                          : "当前整鞋的分件装配示意。芯层与整鞋拓扑不同，未直接转换。")}
                      </p>
                      <div className="build-list">
                        {buildSteps.map((name, i) => (
                          <button
                            type="button"
                            key={i}
                            aria-pressed={Math.floor(seq) === i}
                            onClick={() => {
                              setPlaying(false);
                              setManual(false);
                              setFraction(i / 6.45);
                            }}
                          >
                            <span className="build-step-idx">0{i + 1}</span>
                            {uiText(name)}
                          </button>
                        ))}
                      </div>
                      <p className="journey-spec-note">
                        {uiText("参考折角")} <DecryptedMetric value={design.angle} decimals={0} suffix="°" /> {uiText("/ 上限")}{" "}
                        <DecryptedMetric value={connectedMaxAngle(design)} decimals={1} suffix="°" />
                        <br />
                        {uiText("芯层高度")} <DecryptedMetric value={sheet.initialHeight} decimals={2} suffix=" mm" /> {uiText("· 理想薄面")}
                      </p>
                      {folding && (
                        <button type="button" aria-pressed={overlay} onClick={() => setOverlay(!overlay)}>
                          {uiText("叠加装配位置")}
                        </button>
                      )}
                    </>
                  )}
                  {chapter === 4 && (
                    <>
                      <BlurText as="h2" text={uiText("材质与配色")} />
                      <p>
                        {uiText("当前编辑")} {uiText(variant)} · {designName(project.variants[variant].name)}
                      </p>
                      <div className="seg">
                        {(["A", "B"] as const).map((v) => (
                          <button
                            type="button"
                            key={v}
                            aria-pressed={variant === v}
                            onClick={() => flow.pick(v, region)}
                          >
                            {uiText("方案")} {uiText(v)}
                          </button>
                        ))}
                      </div>
                      <div className="features">
                        {Object.entries(groups).map(([id, label]) => (
                          <button
                            type="button"
                            key={id}
                            aria-pressed={filter === id}
                            onClick={() => setFilter(id as keyof typeof groups)}
                          >
                            {uiText(label)}
                          </button>
                        ))}
                      </div>
                      {CMF_PALETTE_PRESETS.filter((p) => p.category === filter).map((p) => (
                        <button
                          type="button"
                          key={p.id}
                          className="swatch-row"
                          aria-pressed={project.variants[variant].name === p.name}
                          onClick={() => {
                            flow.patch({ shield: !!(trace||study) && p.recommendedDustShield });
                            onProject((prev) => ({
                              ...prev,
                              variants: {
                                ...prev.variants,
                                [variant]: applyPalettePreset(prev.variants[variant], p.id, trace?.fold??study?.family),
                              },
                            }));
                          }}
                        >
                          <span className="swatch-line">
                            {p.swatches.map((c, j) => (
                              <i key={j} style={{ background: c }} />
                            ))}
                          </span>
                          {uiText(p.shortName)}
                        </button>
                      ))}
                      <h3>{uiText("追踪分区")}</h3>
                      <select
                        aria-label={uiText("追踪分区")}
                        value={region}
                        onChange={(e) => {
                          flow.pick(variant, e.target.value);
                          setFeature("");
                        }}
                      >
                        {asset.manifest.regions.map((r) => (
                          <option key={r.id} value={r.id}>
                            {uiText(r.label)}
                          </option>
                        ))}
                      </select>
                      <p>{uiText(story?.[3] ?? "以实际装配版本为准。")}</p>
                      <MagneticButton variant="outline" onClick={capture}>
                        {uiText("收藏")} {uiText(variant)}
                      </MagneticButton>
                    </>
                  )}
                </AnimatedPanel>
              </aside>
              {editor && (
                <div className="stage-editor">
                  <MagneticButton variant="primary" className="dark-action" title={uiText(editor.hint)} onClick={editChapter}>
                    <PencilLine size={15} /> {uiText(editor.label)} <ArrowRight size={15} />
                  </MagneticButton>
                </div>
              )}
            </div>
          )}
          <div className="stage-view">
            <div
              className="studio-canvas"
              ref={host}
              style={{ visibility: folding ? "hidden" : "visible" }}
            />
            {folding ? (
              <SheetStudy sheet={sheet} progress={seq} overlay={overlay} />
            ) : (
              <>
                <div className="model-caption">
                  {uiText(geometryTitle(project))} <em>/</em> {uiText(detail)}
                </div>
                {uiText(status && (
                  <div className="stage-msg" role="status">
                    {uiText(status)}
                  </div>
                ))}
                {!presenting && (
                  <>
                    <div className="view-tools">
                      <button aria-label={uiText("重置视角")} onClick={() => viewer.current?.resetView()}>
                        <RotateCcw size={16} />
                      </button>
                      {trace && (
                        <button
                          aria-label={uiText("局部剖面")}
                          aria-pressed={showMap}
                          onClick={() => setShowMap(!showMap)}
                        >
                          <Box size={18} />
                        </button>
                      )}
                    </div>
                    {trace && showMap && (
                      <SpotlightCard className="float-section diagram">
                        <SectionPlot trace={trace} activeFeature={active} />
                      </SpotlightCard>
                    )}
                    <div className="journey-camera-dock">
                      <StudioDock
                        items={CMF_VIEWS.map((v) => ({
                          id: v.id,
                          label: v.label,
                          active: v.id === project.view,
                          onClick: () =>
                            v.id === project.view
                              ? viewer.current?.setView(v.id)
                              : onProject((prev) => ({ ...prev, view: v.id })),
                        }))}
                        magnification={1.12}
                        distance={84}
                        ariaLabel={uiText("工程视口机位")}
                      />
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </div>
        <div className="playbar eng-play">
          {chapter === 2 ? (
            <>
              <button
                className="dark-action"
                onClick={() => {
                  if (fraction === 1) setFraction(0);
                  setManual(false);
                  setPlaying(!playing);
                }}
                aria-label={uiText(playing ? "暂停" : "播放折纸演变")}
              >
                {playing ? <Pause size={17} /> : <Play size={17} />}
              </button>
              <button
                aria-label={uiText("上一步")}
                onClick={() => {
                  setPlaying(false);
                  setFraction(Math.max(0, (Math.ceil(seq) - 1) / 6.45));
                }}
              >
                <ChevronLeft size={16} />
              </button>
              <strong>{uiText(buildSteps[Math.floor(seq)])}</strong>
              <input
                type="range"
                aria-label={uiText("折纸演变")}
                min={0}
                max={1}
                step={0.001}
                value={fraction}
                onChange={(e) => {
                  setPlaying(false);
                  setFraction(+e.target.value);
                }}
              />
              <button
                aria-label={uiText("下一步")}
                onClick={() => {
                  setPlaying(false);
                  setFraction(Math.min(1, (Math.floor(seq) + 1) / 6.45));
                }}
              >
                <ChevronRight size={16} />
              </button>
            </>
          ) : (
            <strong>{uiText("工程工具")}　{uiText(chapter === 5 ? "六维评价与历史证据" : chapters[chapter])}</strong>
          )}
          <MagneticButton variant="primary" className="dark-action" onClick={() => flow.go(4)}>
            {uiText("返回 CMF 设计")}
          </MagneticButton>
        </div>
      </section>
    </WorkbenchShell>
  );
}
