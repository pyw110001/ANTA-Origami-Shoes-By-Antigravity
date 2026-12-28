import { useEffect, useRef, useState } from "react";
import { Play, Pause, RotateCcw, ArrowRight } from "lucide-react";
import type { ShoeFold } from "../cmf/cmfProject.ts";
import {
  foldSpec,
  paper,
  paperError,
  moldFan,
  miuraNode,
  yoshimuraNode,
  type Net,
  type Pt,
} from "./folds.ts";
import { tr } from "./story.ts";
export const degreeLabel = (fold: ShoeFold) =>
  fold === "waterbomb"
    ? tr("对折角 q", "Fold angle q")
    : fold === "miura"
      ? tr("面倾角 θ", "Facet angle θ")
      : tr("圆心半角 α", "Half-angle α");
function project(pts: Pt[], angle: number, pitch: number) {
  const a = (angle * Math.PI) / 180,
    q = (pitch * Math.PI) / 180;
  const C = Math.cos(a),
    S = Math.sin(a),
    c = Math.cos(q),
    s = Math.sin(q);
  return pts.map(
    ([x, y, z]): Pt => [x * C + z * S, -y * c + (-x * S + z * C) * s, y * s + (-x * S + z * C) * c],
  );
}
function bounds(pts: Pt[]) {
  const x = pts.map((p) => p[0]),
    y = pts.map((p) => p[1]);
  const w = Math.max(...x) - Math.min(...x),
    h = Math.max(...y) - Math.min(...y);
  return { x: Math.min(...x) + w / 2, y: Math.min(...y) + h / 2, w, h };
}
function shade([a, b, c]: Pt[]) {
  const u = b.map((v, i) => v - a[i]),
    v = c.map((q, i) => q - a[i]);
  const x = u[1] * v[2] - u[2] * v[1],
    y = u[2] * v[0] - u[0] * v[2],
    z = u[0] * v[1] - u[1] * v[0];
  return Math.max(0.05, Math.abs((-0.29 * x - 0.62 * y + 0.72 * z) / Math.max(0.00001, Math.hypot(x, y, z))));
}
export function PaperPlot({
  net,
  label,
  folded,
  angle,
  pitch,
  hover,
  setHover,
}: {
  net: Net;
  label: string;
  folded?: boolean;
  angle: number;
  pitch: number;
  hover: number;
  setHover: (i: number) => void;
}) {
  const pts = project(net.points, angle, pitch);
  const box = bounds(pts),
    k = Math.min(294 / box.w, 220 / box.h);
  const pos = (i: number) => [(pts[i][0] - box.x) * k + 163, (pts[i][1] - box.y) * k + 127];
  const panels = net.faces
    .map((f, i) => ({ f, i, z: f.reduce((sum, j) => sum + pts[j][2], 0) / f.length }))
    .sort((a, b) => a.z - b.z);
  return (
    <svg
      className="study-plot"
      viewBox="0 0 326 254"
      aria-label={label}
      role="img"
      onPointerLeave={() => setHover(-1)}
    >
      {panels.map(({ f, i }) => {
        const color =
          hover === i
            ? "#49c9b9"
            : folded
              ? "hsl(187 21% " + (38 + 57 * shade(f.map((j) => pts[j]))) + "%)"
              : "var(--paper-face)";
        return (
          <g key={i} onPointerEnter={() => setHover(i)}>
            <polygon
              points={f.map((v) => pos(v).join(",")).join(" ")}
              fill={color}
              stroke="var(--paper-line)"
              strokeWidth=".65"
              strokeLinejoin="round"
            />
            {f.map((id, j) => {
              const to = f[(j + 1) % f.length],
                edge = net.creases.find(([a, b]) => (a === id && b === to) || (b === id && a === to));
              const [x, y] = pos(id),
                [x2, y2] = pos(to);
              return (
                <line
                  key={j}
                  x1={x}
                  y1={y}
                  x2={x2}
                  y2={y2}
                  stroke={
                    edge?.[2] === "M"
                      ? "var(--ridge)"
                      : edge?.[2] === "V"
                        ? "var(--valley)"
                        : "var(--paper-line)"
                  }
                  strokeWidth={edge?.[2] === "B" ? 1.05 : 1.65}
                  strokeDasharray={edge?.[2] === "V" ? "4 3" : ""}
                />
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}
export function PaperStep({ family }: { family: ShoeFold }) {
  const spec = foldSpec[family],
    angle = spec.degrees;
  const [q, change] = useState<number>(angle),
    [play, setPlay] = useState(false),
    [hover, hilite] = useState(-1);
  const [yaw, setYaw] = useState(family === "yoshimura" ? 22 : -26),
    [tilt, setTilt] = useState(-31);
  const drag = useRef<{ x: number; y: number; a: number; b: number } | null>(null);
  const ref = useRef(q);
  function set(q: number) {
    ref.current = q;
    change(q);
  }
  useEffect(() => {
    if (!play) return;
    let id = 0,
      prev = performance.now(),
      dir = ref.current >= angle ? -1 : 1;
    const tick = (t: number) => {
      const v = ref.current + (dir * angle * Math.min(80, t - prev)) / 3000;
      prev = t;
      if (v >= angle && dir > 0) {
        set(angle);
        setPlay(false);
        return;
      }
      set(Math.max(0, v));
      if (v <= 0) dir = 1;
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [play, angle]);
  const flat = paper(family, 0),
    live = paper(family, q),
    drift = paperError(family, q);
  const labels =
    family === "waterbomb"
      ? [tr("折深", "Relief"), tr("半收口", "Half waist")]
      : family === "miura"
        ? [tr("折高", "Height"), tr("行错移", "Row shift")]
        : [tr("弦高", "Sag"), tr("行距", "Row rise")];
  return (
    <div className="study-paper">
      <div className="paper-pair">
        <div>
          <span>{tr("展开图", "Flat pattern")}</span>
          <PaperPlot
            label={tr("展开折痕", "Flat creases")}
            net={flat}
            angle={0}
            pitch={0}
            hover={hover}
            setHover={hilite}
          />
        </div>
        <ArrowRight size={21} aria-hidden />
        <div
          className="paper-live"
          onPointerDown={(e) => {
            drag.current = { x: e.clientX, y: e.clientY, a: yaw, b: tilt };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const cur = drag.current;
            if (cur) {
              setYaw(cur.a + (e.clientX - cur.x) * 0.55);
              setTilt(Math.max(-85, Math.min(85, cur.b + (e.clientY - cur.y) * 0.55)));
            }
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        >
          <span>{tr("折叠纸样 · 拖动旋转", "Folded paper · drag to rotate")}</span>
          <PaperPlot
            label={tr("折叠纸样", "Folded paper")}
            net={live}
            angle={yaw}
            pitch={tilt}
            folded
            hover={hover}
            setHover={hilite}
          />
        </div>
      </div>
      <div className="study-legend">
        {["M", "V", "B"].map((v, i) => (
          <span key={v} data-line={v}>
            {[tr("山折", "Mountain"), tr("谷折", "Valley"), tr("裁边", "Boundary")][i]}
          </span>
        ))}
      </div>
      <div className="study-metrics">
        {[
          [labels[0], live.height.toFixed(2)],
          [labels[1], live.offset.toFixed(2)],
          [tr("最大边长误差", "Max edge error"), drift < 0.0001 ? "< 0.0001" : drift.toFixed(4)],
        ].map(([label, v]) => (
          <div key={label}>
            {label}
            <b>
              {v} <small>mm</small>
            </b>
          </div>
        ))}
      </div>
      <div className="study-scrub">
        <button
          aria-label={play ? tr("暂停", "Pause") : tr("演示折叠", "Play fold")}
          onClick={() => setPlay(!play)}
        >
          {play ? <Pause size={17} /> : <Play size={17} />}
        </button>
        <label>
          {degreeLabel(family)}
          <input
            aria-label={degreeLabel(family)}
            type="range"
            min={0}
            max={spec.max}
            step={0.1}
            value={q}
            onChange={(e) => {
              setPlay(false);
              set(+e.target.value);
            }}
          />
        </label>
        <output>{q.toFixed(1)}°</output>
        <button
          title={tr("还原生成角度", "Restore build angle")}
          aria-label={tr("还原生成角度", "Restore build angle")}
          onClick={() => {
            setPlay(false);
            set(angle);
            setYaw(family === "yoshimura" ? 22 : -26);
            setTilt(-31);
          }}
        >
          <RotateCcw size={17} />
        </button>
      </div>
    </div>
  );
}

// Diagram of the actual non-rigid cut operation. Same normalized stations as
// buildSole. The two independent coordinate systems are labelled explicitly.
export function MouldSketch({ family, zone }: { family: ShoeFold; zone?: string }) {
  let verts: Pt[] = [],
    faces: number[][] = [],
    cut: number[] = [];
  if (family === "waterbomb") {
    verts = moldFan().map(([x, y, z]) => [x * 0.42 + 0.5, y, z]);
    faces = paper(family).faces;
  } else if (family === "miura") {
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) verts.push(miuraNode(i, j, 2));
    faces = [
      [0, 1, 4, 3],
      [1, 2, 5, 4],
      [3, 4, 7, 6],
      [4, 5, 8, 7],
    ];
    cut = [0, 2];
  } else {
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < (j === 1 ? 2 : 3); i++) verts.push(yoshimuraNode(i, j, 2));
    faces = [
      [0, 1, 3],
      [1, 2, 4],
      [3, 1, 4],
      [3, 4, 6],
      [3, 6, 5],
      [4, 7, 6],
    ];
    cut = [0, 5];
    if (zone) {
      // Each paint band owns one vertical pair plus the adjacent shared diamond.
      const ordinal = Number(zone.slice(1));
      const last = ordinal === 3 || ordinal === 8;
      faces = last ? [faces[0], faces[4]] : [faces[0], faces[4], faces[2], faces[3]];
      cut = [[1, 3, 4, 6, 8].includes(ordinal) ? 0 : 1];
      const xmax = last ? 0.5 : 0.75;
      verts = verts.map(([x, y, z]) => [x / xmax, y, z]);
    }
  }
  const pos = (i: number) => [117 - verts[i][0] * 104, 77 - verts[i][1] * 67];
  return (
    <svg
      className="study-mold"
      viewBox="0 0 130 88"
      aria-label={tr("成型单元平视图", "Moulded cell elevation")}
      role="img"
    >
      {faces.map((f, i) => {
        const p = f.map(pos),
          c = p.reduce(([x, y], [u, v]) => [x + u / p.length, y + v / p.length], [0, 0]);
        return (
          <g key={i}>
            <polygon
              points={p.map((a) => a.join(",")).join(" ")}
              fill={i % 2 ? "var(--unit-a)" : "var(--unit-b)"}
              stroke="var(--unit-stroke)"
              strokeWidth=".8"
            />
            {cut.includes(i) && (
              <polygon
                points={p.map((a) => a.map((v, j) => c[j] + (v - c[j]) * 0.52).join(",")).join(" ")}
                fill="var(--study-bg)"
                stroke="var(--unit-stroke)"
                strokeWidth=".9"
              />
            )}
          </g>
        );
      })}
      {[10, 77].map((y) => (
        <line
          key={y}
          x1={3}
          x2={127}
          y1={y}
          y2={y}
          stroke="var(--unit-stroke)"
          strokeWidth="1.1"
          strokeDasharray="3 2"
        />
      ))}
    </svg>
  );
}
