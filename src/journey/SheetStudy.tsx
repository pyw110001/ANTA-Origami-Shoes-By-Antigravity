import { uiText } from "../i18n.ts";
import { memo, useMemo, useState, type MouseEvent } from "react";
import { branchHeight } from "../connectedDesign.ts";
import { edgeOutlineStatus, sheetPose, type Sheet } from "../connected.ts";
import { REGION_NAME, type Point3 } from "../design.ts";
import { DecryptedMetric, SpotlightCard } from "../ui/bits/index.ts";

const ink = {
  B: "var(--sheet-boundary)",
  M: "var(--sheet-mountain)",
  V: "var(--sheet-valley)",
  F: "var(--sheet-seam)",
};
const labels = { B: "裁切边界", M: "山折", V: "谷折", F: "共面连接" };
export const SheetStudy = memo(function SheetStudy({
  sheet,
  progress,
  index,
  onPick,
  compact = false,
  overlay = false,
}: {
  sheet: Sheet;
  progress: number;
  index?: number;
  onPick?: (id: string) => void;
  compact?: boolean;
  overlay?: boolean;
}) {
  const [angle, setAngle] = useState(20),
    [zoom, setZoom] = useState(1),
    [selected, setSelected] = useState(-1);
  const t = Math.min(progress / 2, 1);
  const pose = useMemo(
    () => sheetPose(sheet, sheet.initialHeight - branchHeight(sheet.lattice.b, sheet.initialParameter * t)),
    [sheet, t],
  );
  const i =
    index ?? sheet.cells.reduce((best, c, k) => (c.projectedArea > sheet.cells[best].projectedArea ? k : best), 0);
  const cell = sheet.cells[i];
  const count =
    progress < 2
      ? 1
      : progress < 3
        ? 1 + Math.floor((progress - 2) * (sheet.cells.length - 1))
        : sheet.cells.length;
  const order = sheet.cells
    .map((c, k) => ({ k, d: Math.hypot(c.center[0] - cell.center[0], c.center[1] - cell.center[1]) }))
    .sort((a, b) => a.d - b.d);
  const visible = new Set(order.slice(0, count).map((o) => o.k));
  const edges = sheet.edges.flatMap((e, k) => {
    const match = e.faces.find((j) => visible.has(sheet.faces[j].cell));
    if (match === undefined) return [];
    const shared = e.faces.length === 2 && sheet.faces[e.faces[0]].cell !== sheet.faces[e.faces[1]].cell;
    return [{ e, k, cell: sheet.faces[match].cell, shared }];
  });
  const edge = edges.find(({ k }) => k === selected)?.e;
  const choose = (id: number) => {
    const item = edges.find(({ k }) => k === id);
    if (!item) return;
    setSelected(id);
    onPick?.(sheet.cells[item.cell].id);
  };
  const bad = edgeOutlineStatus(sheet, pose.points);
  function drawing(flat: boolean) {
    const r = flat ? 0 : (angle * Math.PI) / 180;
    const a = flat ? 0 : Math.min(1, t * 2) * 1.04;
    const project = ([x, y, z]: Point3) => [
      x * Math.cos(r) + y * Math.sin(r),
      (x * Math.sin(r) - y * Math.cos(r)) * Math.cos(a) - z * Math.sin(a),
      z * Math.cos(a) + (x * Math.sin(r) - y * Math.cos(r)) * Math.sin(a),
    ];
    const rest = overlay && !flat ? sheet.assembled.map(project) : [];
    const points = (flat ? sheet.flat : pose.points).map(project);
    const faces = sheet.faces
      .filter((f) => visible.has(f.cell))
      .sort(
        (u, v) =>
          u.vertices.reduce((sum, j) => sum + points[j][2], 0) -
          v.vertices.reduce((sum, j) => sum + points[j][2], 0),
      );
    const verts = faces.flatMap((f) => f.vertices.map((j) => points[j]));
    const x = verts.map((v) => v[0]),
      y = verts.map((v) => v[1]);
    const w = (Math.max(...x) - Math.min(...x) + 8) / (flat ? 1 : zoom),
      h = (Math.max(...y) - Math.min(...y) + 8) / (flat ? 1 : zoom);
    // Batch the linework. Hit-test projected segments in SVG coordinates, including after zoom.
    const point = (v: number, pts = points) => pts[v][0].toFixed(3) + "," + pts[v][1].toFixed(3);
    const line = ([a, b]: readonly number[], pts = points) => "M" + point(a, pts) + "L" + point(b, pts);
    const bands: Record<string, string[]> = {};
    const ghost: string[] = [];
    for (const { e, shared } of edges) {
      const color = shared ? "var(--sheet-shared)" : ink[e.assignment];
      (bands[color] ??= []).push(line(e.vertices));
      if (rest.length) ghost.push(line(e.vertices, rest));
    }
    function locate(ev: MouseEvent<SVGSVGElement>) {
      const m = ev.currentTarget.getScreenCTM();
      if (!m) return;
      const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
      let best = 9 / Math.abs(m.a),
        id = -1;
      for (const { e, k } of edges) {
        const [a, b] = e.vertices,
          [ax, ay] = points[a],
          dx = points[b][0] - ax,
          dy = points[b][1] - ay;
        const u = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy || 1)));
        const d = Math.hypot(p.x - ax - u * dx, p.y - ay - u * dy);
        if (d < best) {
          id = k;
          best = d;
        }
      }
      choose(id);
    }
    const fills: Record<string, string[]> = {};
    for (const f of faces) {
      const fill = flat
        ? "var(--sheet-flat-fill)"
        : progress >= 4
          ? {
              heel: "var(--sheet-heel)",
              midfoot: "var(--sheet-midfoot)",
              forefoot: "var(--sheet-forefoot)",
            }[sheet.cells[f.cell].region]
          : f.parent % 2
            ? "var(--sheet-fold-a)"
            : "var(--sheet-fold-b)";
      (fills[fill] ??= []).push("M" + f.vertices.map((v) => point(v)).join("L") + "Z");
    }
    return (
      <svg
        role="img"
        aria-label={uiText(flat ? "二维展开折痕" : "三维折叠投影")}
        onClick={locate}
        viewBox={[(Math.min(...x) + Math.max(...x) - w) / 2, (Math.min(...y) + Math.max(...y) - h) / 2, w, h].join(
          " ",
        )}
      >
        {Object.entries(fills).map(([fill, paths]) => (
          <path key={fill} fill={fill} d={paths.join("")} />
        ))}
        <g fill="none" strokeWidth={count > 10 ? 0.42 : 0.18}>
          {Object.entries(bands).map(([stroke, paths]) => (
            <path
              key={stroke}
              stroke={stroke}
              d={paths.join("")}
              strokeDasharray={stroke === ink.V ? "1 .6" : undefined}
            />
          ))}
          {rest.length > 0 && <path d={ghost.join("")} stroke="var(--sheet-ghost)" opacity=".55" />}
          {edge && (
            <path d={line(edge.vertices)} stroke="var(--sheet-selected)" strokeWidth={count > 10 ? 1.4 : 0.65} />
          )}
        </g>
      </svg>
    );
  }
  return (
    <div className={"sheet-study" + (compact ? " compact" : "")}>
      {!compact && (
        <div className="projection-head">
          <strong>{uiText("母型展开 · 2D CREASE")}</strong>
          <strong>{uiText("折叠投影 · 3D FOLD")}</strong>
        </div>
      )}
      <SpotlightCard className="sheet-pair-frame">
        <div className="sheet-pair">
          {drawing(true)}
          {!compact && drawing(false)}
        </div>
      </SpotlightCard>
      <div className="sheet-caption">
        <b>{uiText("山折")}</b>
        <b>{uiText("谷折")}</b>
        <b>{uiText("共边")}</b>
        <span className="sheet-legend-bound">{uiText("边界")}</span>
        <button
          type="button"
          className="tool-mini"
          aria-label={uiText("上一条折痕")}
          onClick={() =>
            choose(edges[(edges.findIndex((v) => v.k === selected) - 1 + edges.length) % edges.length].k)
          }
        >
          ‹
        </button>
        <button
          type="button"
          className="tool-mini"
          aria-label={uiText("下一条折痕")}
          onClick={() => choose(edges[(edges.findIndex((v) => v.k === selected) + 1) % edges.length].k)}
        >
          ›
        </button>
        {edge && (
          <span className="sheet-edge-info" aria-live="polite">
            {uiText(labels[edge.assignment])} · {uiText(edge.faces.map((f) => sheet.cells[sheet.faces[f].cell].id).join(" / "))} ·{" "}
            {uiText(REGION_NAME[sheet.cells[sheet.faces[edge.faces[0]].cell].region])}
          </span>
        )}
      </div>
      {!compact && (
        <div className="sheet-tools">
          <label>
            {uiText("旋转")} <input type="range" min="-90" max="90" value={angle} onChange={(e) => setAngle(+e.target.value)} />
          </label>
          <label>
            {uiText("放大")}{" "}
            <input type="range" min="1" max="3" step=".1" value={zoom} onChange={(e) => setZoom(+e.target.value)} />
          </label>
          <span className="sheet-metrics">
            {uiText("高度")} <DecryptedMetric value={pose.height} decimals={1} suffix=" mm" /> {uiText("· 展宽")}{" "}
            <DecryptedMetric value={pose.width} decimals={1} suffix=" mm" /> ·{" "}
            <DecryptedMetric value={bad.length} decimals={0} suffix={uiText(" 条越界边")} />
          </span>
        </div>
      )}
    </div>
  );
});
