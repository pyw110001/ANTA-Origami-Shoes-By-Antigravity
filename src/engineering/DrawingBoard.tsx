import { memo, useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  Crosshair,
  Hand,
  Maximize,
  MessageSquareText,
  Minus,
  MousePointer2,
  Plus,
  Ruler,
  Undo2,
  Redo2,
  Move,
} from "lucide-react";
import {
  baseline,
  clamp,
  distance,
  isSole,
  round,
  stationX,
  stations,
  viewAt,
  views,
  type Drawing,
  type Station,
  type V2,
  type View,
} from "./geometry.ts";
import {
  constrainPoint,
  keelPoints,
  markId,
  measure,
  placeDatum,
  platePoint,
  plateTransform,
  signed,
  sourcePixel,
  type Change,
  type Mark,
  type Sheet,
  type Tool,
} from "./model.ts";
import { tr, viewName } from "./work.ts";
import { Icon } from "./controls.tsx";

export type Frame = { center: V2; zoom: number; row?: View };
export const fit: Frame = { center: [140, 197.5], zoom: 1 };
export const focusRow = (v: View): Frame => ({
  center: [125, baseline[v] - (v === "bottom" ? 0 : 63)],
  row: v,
  zoom: 1,
});
type Options = {
  probe?: { id: string; x: number; z: number; top: number; bottom: number; height: number };
  drawing: Drawing;
  baseDrawing?: Drawing;
  sheet: Sheet;
  change: Change;
  tool: Tool;
  setTool: (t: Tool) => void;
  view: View;
  setView: (v: View) => void;
  focus: string;
  pick: (z: string) => void;
  frame: Frame;
  setFrame: (x: Frame) => void;
  active?: number;
  edit: (m: Mark) => void;
  calibrating: (a: V2, b: V2) => void;
  feedback: (s: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
};
type Drag = { start: V2; id: number; kind: Station | "pan" | "move"; origin: V2; changed: boolean };
const Vectors = memo(function Vectors({
  drawing,
  v,
  layers,
  focus,
  pick,
  ghost,
}: {
  drawing: Drawing;
  v: View;
  layers: Sheet["layers"];
  focus: string;
  pick: (id: string) => void;
  ghost?: boolean;
}) {
  return (
    <g strokeLinecap="round" strokeLinejoin="round" fill="none" className={ghost ? "eg-ghost" : "eg-vectors"}>
      {drawing[v].map((s) => {
        const active = !ghost && s.zone === focus;
        if (!layers[s.kind] || (!layers.upper && !isSole(s.part))) return null;
        return (
          <path
            key={[s.part, s.zone, s.kind].join("-")}
            data-part={s.part}
            data-zone={s.zone}
            d={s.d}
            stroke={ghost ? "#a87331" : active ? "#008c78" : s.kind === "outline" ? "#142024" : "#485558"}
            strokeWidth={ghost ? 0.35 : active ? 0.66 : s.kind === "outline" ? 0.51 : 0.29}
            onClick={s.zone && !ghost ? () => pick(s.zone!) : undefined}
          />
        );
      })}
    </g>
  );
});
const ProjectionMark = memo(function ProjectionMark({
  m,
  active,
  onEdit,
  unit,
}: {
  m: Mark;
  active: boolean;
  onEdit: (m: Mark) => void;
  unit: number;
}) {
  const [u, v] = m.at;
  const color = active
    ? "#005e53"
    : m.status === "checked"
      ? "#00806f"
      : m.status === "changed"
        ? "#386cb6"
        : "#b95620";
  const text = markId(m) + (m.end ? "  " + measure(m) : m.delta !== undefined ? "  " + signed(m.delta) : "");
  const w = (text.length * 4.1 + 5) * unit,
    h = 11.2 * unit;
  const tx = clamp(
    m.end ? (u + m.end[0]) / 2 : u + (u > 200 ? -1 : 1) * (w / 2 + 9 * unit),
    -9 + w / 2,
    289 - w / 2,
  );
  const ty = clamp(
    (m.end ? (v + m.end[1]) / 2 : v) - (v < -102 ? -1 : 1) * 12 * unit,
    m.view === "bottom" ? -57 : -124,
    m.view === "bottom" ? 59 : 1,
  );
  const p = m.end ? [(u + m.end[0]) / 2, (v + m.end[1]) / 2] : m.at;
  return (
    <g
      data-mark={m.id}
      className="eg-mark"
      onClick={(e) => {
        e.stopPropagation();
        onEdit(m);
      }}
    >
      <title>{text + " " + m.body}</title>
      <g stroke={color} fill="none" strokeWidth={0.8 * unit}>
        <path d={`M${p[0]} ${p[1]}L${tx} ${ty}`} />
        {m.end && <path d={`M${u} ${v}L${m.end.join(" ")}`} />}
      </g>
      {[m.at, m.end].map(
        (pt, i) =>
          pt && (
            <circle
              key={i}
              cx={pt[0]}
              cy={pt[1]}
              r={1.8 * unit}
              fill={color}
              stroke="#fff"
              strokeWidth={0.6 * unit}
            />
          ),
      )}
      <rect
        x={tx - w / 2}
        y={ty - h / 2}
        width={w}
        height={h}
        rx={2 * unit}
        fill={color}
        stroke="white"
        strokeWidth={0.7 * unit}
      />
      <text
        x={tx}
        y={ty + 0.25 * unit}
        fill="#fff"
        fontSize={6.55 * unit}
        textAnchor="middle"
        dominantBaseline="middle"
      >
        {text}
      </text>
    </g>
  );
});
export function DrawingBoard(o: Options) {
  const {
    drawing,
    baseDrawing,
    sheet,
    tool,
    setTool,
    frame,
    setFrame,
    view,
    change,
    focus,
    pick,
    edit,
    probe,
  } = o;
  const { layers, plates, cuts } = sheet;
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [first, setFirst] = useState<{ v: View; at: V2 }>();
  const [hover, setHover] = useState<V2>();
  const [size, setSize] = useState([650, 650]);
  const prefix = useId().replaceAll(":", "");
  const aspect = size[0] / size[1];
  const fitHeight = Math.max(493, 380 / aspect);
  const zoom = frame.row ? fitHeight / Math.max(213, 353 / aspect) : frame.zoom;
  const height = fitHeight / zoom,
    width = height * aspect;
  const center: V2 = [
    frame.center[0],
    frame.center[1] +
      (frame.row === "outer" ? 1 : frame.row === "inner" ? -1 : 0) * Math.max(0, (height - 218) * 0.34),
  ];
  const unit = clamp((height / size[1]) * 1.62, 0.28, 1.72);
  const plate = plates[view];
  const editing = !!plate && ["move", "calibrate", "heel", "toe", "ground", "keel"].includes(tool);
  const zoomTo = (k: number, at = center) => {
    const z = clamp(k, 0.32, 18);
    setFrame({
      zoom: z,
      center: [at[0] + ((center[0] - at[0]) * zoom) / z, at[1] + ((center[1] - at[1]) * zoom) / z],
    });
  };
  const zoomRef = useRef(zoomTo);
  zoomRef.current = zoomTo;
  function coords(e: { clientX: number; clientY: number }): V2 {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [p.x, p.y];
  }
  useEffect(() => {
    const el = svg.current!;
    const ob = new ResizeObserver(() => setSize([Math.max(1, el.clientWidth), Math.max(1, el.clientHeight)]));
    ob.observe(el);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomRef.current(
        (Number(el.dataset.zoom) || 1) * Math.exp(-clamp(e.deltaY, -180, 180) * 0.0017),
        coords(e),
      );
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      ob.disconnect();
      el.removeEventListener("wheel", wheel);
    };
  }, []);
  useEffect(() => {
    setFirst(undefined);
    drag.current = null;
  }, [tool, view, sheet.sha256]);
  function down(e: ReactPointerEvent<SVGSVGElement>) {
    if (!e.isPrimary || e.button === 2) return;
    const pos = coords(e),
      el = e.target as SVGElement;
    const cut = el.closest<SVGElement>("[data-station]")?.dataset.station as Station | undefined;
    const kind =
      e.button === 1 || tool === "pan"
        ? "pan"
        : tool === "select" && cut
          ? cut
          : tool === "move" && plate
            ? "move"
            : null;
    if (kind) {
      e.preventDefault();
      svg.current!.setPointerCapture(e.pointerId);
      drag.current = {
        start: pos,
        kind,
        id: e.pointerId,
        changed: false,
        origin: kind === "pan" ? [e.clientX, e.clientY] : kind === "move" ? [plate!.x, plate!.y] : [0, 0],
      };
      return;
    }
    if (tool === "select") return;
    const v = editing ? view : viewAt(pos[1]);
    let at: V2 = [pos[0], pos[1] - baseline[v]];
    if (editing && plate) {
      const px = sourcePixel(plate, at);
      if (px[0] < 0 || px[0] > plate.w || px[1] < 0 || px[1] > plate.h) {
        o.feedback(tr("请点在所选底图内", "Pick inside the active underlay"));
        return;
      }
      if (tool === "heel" || tool === "toe" || tool === "ground") {
        change({ plates: { ...plates, [v]: placeDatum(plate, at, tool) } });
        setTool("select");
        return;
      }
      if (tool === "keel" && plate.calibration && v !== "bottom") {
        if (at[0] < -12 || at[0] > 292 || at[1] > 7 || at[1] < -133) {
          o.feedback(tr("请在侧视图范围内描线", "Trace within the side view"));
          return;
        }
        if ((plate.keel?.length ?? 0) >= 300) {
          o.feedback(tr("已达到 300 点", "300 point limit"));
          return;
        }
        change({
          plates: { ...plates, [v]: { ...plate, keel: [...(plate.keel ?? []), px] } },
          layers: { ...layers, keel: true },
        });
      }
      if (tool === "calibrate") {
        if (!first) setFirst({ v, at });
        else {
          const a = sourcePixel(plate, first.at);
          if (distance(a, px) < 1) {
            o.feedback(tr("请选两个不同的点", "Pick two distinct points"));
            return;
          }
          o.calibrating(a, px);
          setFirst(undefined);
        }
      }
      return;
    }
    if (tool !== "ruler" && tool !== "note") return;
    if (at[0] < -12 || at[0] > 292 || Math.abs(at[1] - constrainPoint(at, v)[1]) > 0.01) {
      o.feedback(tr("请点在视图范围内", "Pick inside a view"));
      return;
    }
    at = constrainPoint(at, v);
    const mark: Mark = { id: sheet.nextId, view: v, at, region: focus, body: "", status: "open" };
    if (tool === "ruler") {
      if (!first) {
        setFirst({ v, at });
        return;
      }
      if (v !== first.v) {
        o.feedback(tr("两点须在同一视图", "Use two points in the same view"));
        return;
      }
      if (e.shiftKey) at = axis(first.at, at);
      if (distance(first.at, at) < 0.01) return;
      mark.at = first.at;
      mark.end = at;
      setFirst(undefined);
    }
    edit(mark);
  }
  function axis(a: V2, b: V2): V2 {
    return Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? [b[0], a[1]] : [a[0], b[1]];
  }
  function move(e: ReactPointerEvent<SVGSVGElement>) {
    if (!e.isPrimary) return;
    const p = coords(e),
      g = drag.current;
    if (!g) {
      if (first && tool === "ruler" && e.shiftKey) {
        const t = baseline[first.v];
        const a = axis(first.at, [p[0], p[1] - t]);
        setHover([a[0], a[1] + t]);
      } else setHover(p);
      return;
    }
    if (g.id !== e.pointerId) return;
    if (g.kind === "pan") {
      const dx = ((e.clientX - g.origin[0]) * width) / size[0],
        dy = ((e.clientY - g.origin[1]) * height) / size[1];
      setFrame({
        zoom,
        center: [
          g.start[0] -
            ((g.origin[0] - svg.current!.getBoundingClientRect().left - size[0] / 2) * width) / size[0] -
            dx,
          g.start[1] -
            ((g.origin[1] - svg.current!.getBoundingClientRect().top - size[1] / 2) * height) / size[1] -
            dy,
        ],
      });
    } else if (g.kind === "move") {
      if (plate)
        change(
          {
            plates: {
              ...plates,
              [view]: { ...plate, x: g.origin[0] + p[0] - g.start[0], y: g.origin[1] + p[1] - g.start[1] },
            },
          },
          g.changed,
        );
    } else {
      const x = stationX(g.kind, 280 - p[0]);
      if (x === cuts[g.kind]) return;
      change({ cuts: { ...cuts, [g.kind]: x } }, g.changed);
    }
    g.changed = true;
  }
  function finish() {
    drag.current = null;
  }
  const hint = {
    select: tr("拖动 C / E 剖线，点选折心", "Drag C / E or pick a fold"),
    pan: tr("拖动平移，滚轮缩放", "Drag to pan, scroll to zoom"),
    note: tr("点击图纸添加批注", "Pick an annotation point"),
    ruler: first
      ? tr("选终点，按 Shift 锁定水平或垂直", "End point · Shift to constrain")
      : tr("在同一视图选取两点", "Pick two points in one view"),
    move: tr("拖动所选底图", "Drag the active underlay"),
    keel: tr("沿龙骨线逐点描线，点此结束", "Pick last-bottom points. Click here to finish."),
    calibrate: first
      ? tr("选择已知尺寸的第二点", "Pick the second reference point")
      : tr("选择已知尺寸的第一点", "Pick the first reference point"),
    heel: tr("点选底图后跟基准，水平对齐 X = 0", "Pick heel to align X = 0"),
    toe: tr("点选底图前端基准，水平对齐 X = 280", "Pick toe datum to align X = 280"),
    ground:
      view === "bottom"
        ? tr("点选底图中线 Z = 0", "Pick centreline at Z = 0")
        : tr("点选底图地面线 Y = 0", "Pick ground at Y = 0"),
  }[tool];
  function imageLayer(v: View, free = false) {
    const bg = plates[v];
    if (!bg || !layers.base) return;
    return (
      <g transform={`translate(0,${baseline[v]})`} clipPath={free ? undefined : `url(#${prefix}${v})`}>
        <g transform={plateTransform(bg)}>
          <image href={bg.url} width={bg.w} height={bg.h} opacity={bg.opacity} />
          {free && (
            <rect
              width={bg.w}
              height={bg.h}
              stroke="#178bba"
              strokeDasharray="6 3"
              vectorEffect="non-scaling-stroke"
              fill="none"
            />
          )}
        </g>
        {free &&
          bg.calibration &&
          [bg.calibration.a, bg.calibration.b].map((pt, i) => {
            const [x, y] = platePoint(bg, pt);
            return (
              <circle
                key={i}
                cx={x}
                cy={y}
                fill="none"
                r={3 * unit}
                strokeWidth={0.72 * unit}
                stroke="#0573a5"
              />
            );
          })}
      </g>
    );
  }
  const current = hover && (editing ? view : viewAt(hover[1]));
  const distanceX = cuts.C - cuts.E;
  const firstPos: V2 | undefined = first && [first.at[0], first.at[1] + baseline[first.v]];
  return (
    <section className="eg-board">
      <div className="eg-tools">
        {(
          [
            ["select", MousePointer2, tr("选择", "Select")],
            ["pan", Hand, tr("平移", "Pan")],
            ["ruler", Ruler, tr("两点量测", "Measure")],
            ["note", MessageSquareText, tr("添加批注", "Add note")],
            ...(plate ? ([["move", Move, tr("移动底图", "Move underlay")]] as const) : []),
          ] as const
        ).map(([t, G, name]) => (
          <Icon title={name} key={t} pressed={tool === t} action={() => setTool(t)}>
            <G />
          </Icon>
        ))}
        <i />
        <Icon title={tr("撤销", "Undo")} disabled={!o.canUndo} action={o.undo}>
          <Undo2 />
        </Icon>
        <Icon title={tr("重做", "Redo")} disabled={!o.canRedo} action={o.redo}>
          <Redo2 />
        </Icon>
        <i />
        <Icon title={tr("缩小", "Zoom out")} action={() => zoomTo(zoom / 1.24)}>
          <Minus />
        </Icon>
        <Icon title={tr("适合窗口", "Fit drawing")} action={() => setFrame(fit)}>
          <Maximize />
        </Icon>
        <Icon title={tr("放大", "Zoom in")} action={() => zoomTo(zoom * 1.24)}>
          <Plus />
        </Icon>
      </div>
      <svg
        ref={svg}
        className="eg-paper"
        aria-label={tr("三视图工程图", "Engineering projections")}
        data-tool={tool}
        data-zoom={zoom}
        viewBox={`${center[0] - width / 2} ${center[1] - height / 2} ${width} ${height}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        onPointerLeave={() => setHover(undefined)}
      >
        <defs>
          <pattern id={prefix + "grid"} width="10" height="10" patternUnits="userSpaceOnUse">
            <path
              d="M0 10V0H10"
              fill="none"
              stroke="#e7ebed"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          </pattern>
          {views.map((v) => (
            <clipPath id={prefix + v} key={v}>
              <rect x="-12" y={v === "bottom" ? -64 : -133} width="304" height={v === "bottom" ? 127 : 140} />
            </clipPath>
          ))}
        </defs>
        {layers.grid && (
          <rect
            x={center[0] - width / 2}
            y={center[1] - height / 2}
            width={width}
            height={height}
            fill={`url(#${prefix}grid)`}
          />
        )}
        {views.map((v) => (
          <g key={v}>{(!editing || view !== v) && imageLayer(v)}</g>
        ))}
        {editing && imageLayer(view, true)}
        {views.map((v) => (
          <g key={v} data-view={v} transform={`translate(0,${baseline[v]})`}>
            {layers.datum && (
              <path
                d={`M-10 0H290 M0 ${v === "bottom" ? -60 : -130}V${v === "bottom" ? 60 : 5} M280 ${v === "bottom" ? -60 : -130}V${v === "bottom" ? 60 : 5}`}
                stroke="#7793a4"
                strokeWidth=".48"
                strokeDasharray="6 2 1 2"
                fill="none"
              />
            )}
            {baseDrawing && <Vectors drawing={baseDrawing} v={v} layers={layers} focus="" pick={pick} ghost />}
            <Vectors drawing={drawing} v={v} layers={layers} focus={probe ? "" : focus} pick={pick} />
            {layers.keel && v !== "bottom" && (
              <g clipPath={`url(#${prefix}${v})`} pointerEvents="none">
                <polyline
                  points={keelPoints(sheet, v)
                    .map((p) => p.join(","))
                    .join(" ")}
                  stroke="#2065c1"
                  fill="none"
                  strokeWidth={unit * 1.2}
                />
                {keelPoints(sheet, v).map((p, i) => (
                  <circle
                    key={i}
                    cx={p[0]}
                    cy={p[1]}
                    r={unit * (tool === "keel" ? 2.3 : 1.25)}
                    fill="#2065c1"
                    stroke="#fff"
                    strokeWidth={0.4 * unit}
                  />
                ))}
              </g>
            )}
            <g
              className="eg-tag"
              transform={`translate(-26,${v === "bottom" ? 0 : -63})`}
              role="button"
              tabIndex={0}
              onClick={() => {
                o.setView(v);
                setFrame(focusRow(v));
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  o.setView(v);
                  setFrame(focusRow(v));
                }
              }}
            >
              <rect
                x="-16"
                y="-8"
                width="32"
                height="16"
                rx="1.8"
                fill="#fff"
                stroke="#bec7c9"
                strokeWidth=".5"
              />
              <text
                y=".4"
                textAnchor="middle"
                dominantBaseline="central"
                fontWeight="650"
                fontSize={tr("8", "6.4")}
              >
                {viewName(v)}
              </text>
            </g>
          </g>
        ))}
        {layers.cuts && (
          <g className="eg-cut-lines">
            {stations.map((k) => (
              <g
                key={k}
                data-station={k}
                transform={`translate(${280 - cuts[k]},0)`}
                role="slider"
                tabIndex={0}
                aria-label={k + " X"}
                aria-valuenow={cuts[k]}
                aria-valuemin={k === "C" ? 130 : 10}
                aria-valuemax={k === "C" ? 260 : 125}
                onKeyDown={(e) => {
                  if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
                    e.preventDefault();
                    change({
                      cuts: {
                        ...cuts,
                        [k]: stationX(k, cuts[k] + (e.key === "ArrowLeft" ? 1 : -1) * (e.shiftKey ? 0.1 : 1)),
                      },
                    });
                  }
                }}
              >
                <title>{k + "–" + k + "′   X = " + cuts[k] + " mm"}</title>
                <path d="M0 1V428" stroke="transparent" strokeWidth={10 * unit} />
                <path
                  d="M0 1V428"
                  stroke="#008c78"
                  strokeWidth={Math.min(1.12, unit * 0.94)}
                  strokeDasharray="5 2.5"
                />
                {[0, 428].map((y) => (
                  <g key={y} transform={`translate(0,${y})`}>
                    <circle r={7 * unit} fill="#008d79" stroke="#fff" strokeWidth={unit} />
                    <text
                      y=".35"
                      fontSize={8 * unit}
                      textAnchor="middle"
                      fontWeight="700"
                      dominantBaseline="central"
                      fill="white"
                    >
                      {k}
                      {y ? "" : "′"}
                    </text>
                  </g>
                ))}
              </g>
            ))}
            {distanceX > 49 * unit && (
              <g transform={`translate(${280 - cuts.C} 428)`} pointerEvents="none">
                <path d={`M${9 * unit} 0H${distanceX - 9 * unit}`} stroke="#354749" strokeWidth=".5" />
                <path d={`M${9 * unit} 0l4 -1.5v3z M${distanceX - 9 * unit} 0l-4 -1.5v3z`} fill="#354749" />
                <text
                  x={distanceX / 2}
                  y={-2.7 * unit}
                  textAnchor="middle"
                  fill="#1d2b30"
                  fontSize={6.8 * unit}
                >
                  {round(distanceX, 2)} mm
                </text>
              </g>
            )}
          </g>
        )}
        {probe && (
          <g pointerEvents="none">
            {views.map((v) => (
              <g key={v} transform={`translate(${280 - probe.x},${baseline[v]})`}>
                {v === "bottom" ? (
                  <circle cx={0} cy={probe.z} r={3 * unit} fill="white" stroke="#007b63" strokeWidth={unit} />
                ) : (
                  <>
                    <path
                      d={`M-3 ${-probe.top}h6 M0 ${-probe.top}V${-probe.bottom} M-3 ${-probe.bottom}h6`}
                      stroke="#00816d"
                      strokeWidth={1.14 * unit}
                      fill="none"
                    />
                    <text
                      x={5 * unit}
                      y={-probe.top - 4 * unit}
                      fontSize={7 * unit}
                      fontWeight={650}
                      fill="#006657"
                      stroke="white"
                      strokeWidth={2.2 * unit}
                      paintOrder="stroke"
                    >
                      {probe.id} · {probe.height.toFixed(3)}
                    </text>
                  </>
                )}
              </g>
            ))}
          </g>
        )}
        {layers.marks &&
          sheet.marks.map((m) => (
            <g key={m.id} transform={`translate(0 ${baseline[m.view]})`}>
              <ProjectionMark m={m} active={o.active === m.id} onEdit={edit} unit={unit} />
            </g>
          ))}
        {firstPos && (
          <g stroke="#b9531d" strokeWidth={unit * 0.75} fill="none">
            <circle cx={firstPos[0]} cy={firstPos[1]} r={2 * unit} />
            {hover && (
              <>
                <path d={`M${firstPos.join(" ")}L${hover.join(" ")}`} strokeDasharray="3 2" />
                {tool === "ruler" && (
                  <text
                    x={hover[0] + 5 * unit}
                    y={hover[1] - 4 * unit}
                    fill="#9a3406"
                    fontSize={7 * unit}
                    stroke="white"
                    strokeWidth={2 * unit}
                    paintOrder="stroke"
                  >
                    {distance(firstPos, hover).toFixed(2)} mm
                  </text>
                )}
              </>
            )}
          </g>
        )}
      </svg>
      {tool !== "select" && (
        <button className="eg-hint" onClick={() => setTool("select")}>
          {hint} <b>Esc</b>
        </button>
      )}
      <footer className="eg-status">
        <span>
          <Crosshair size={14} />
          {current && hover
            ? viewName(current) +
              "   X " +
              (280 - hover[0]).toFixed(2) +
              "   " +
              (current === "bottom" ? "Z " : "Y ") +
              ((hover[1] - baseline[current]) * (current === "bottom" ? 1 : -1)).toFixed(2)
            : hint}
        </span>
        <span>{layers.grid && tr("网格 10 mm", "10 mm grid")}</span>
        <button onClick={() => setFrame(fit)}>{Math.round(zoom * 100)}%</button>
      </footer>
    </section>
  );
}
