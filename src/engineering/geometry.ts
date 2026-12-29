// Engineering coordinates are millimetres in the verified study-07 frame.
// X runs heel → toe, Y is height above the design datum, -Z is lateral.
// All three projections share the same X ruler. The inside view is unfolded
// (mirrored on paper), but the occlusion calculation looks from +Z.
export type V2 = [number, number];
export type V3 = [number, number, number];
export type View = "outer" | "bottom" | "inner";
export type Station = "C" | "E";
export const views: View[] = ["outer", "bottom", "inner"];
export const stations: Station[] = ["C", "E"];
export const baseline = { outer: 136, bottom: 210, inner: 410 };
export const refLength = 280;
export const round = (x: number, digits = 3) => +x.toFixed(digits);
export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const distance = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export function project([x, y, z]: V3, view: View): V3 {
  return [refLength - x, view === "bottom" ? z : -y, view === "outer" ? -z : view === "inner" ? z : -y];
}
export function viewAt(y: number): View {
  return y < 146 ? "outer" : y < 275 ? "bottom" : "inner";
}
export function stationX(key: Station, x: number) {
  return round(key === "C" ? clamp(x, 130, 260) : clamp(x, 10, 125), 2);
}
export interface Part {
  name: string;
  vertices: V3[];
  indices: Uint32Array;
  zones?: { id: string; first: number; count: number }[];
}
export interface Stroke {
  part: string;
  zone?: string;
  kind: "outline" | "detail";
  d: string;
}
export type Drawing = Record<View, Stroke[]>;
export type Segment = [V2, V2];
export interface Section {
  x: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  paths: { part: string; closed: string; open: string }[];
}
export const isSole = (name: string) => /^cmf_(midsole|outsole)_/.test(name);
export const pointString = (p: V2) => round(p[0]) + "," + round(p[1]);

// Join real mesh edges only. Never close a gap in an open shell to invent a wall.
export function chains(lines: Segment[]) {
  const graph = new Map<string, Set<string>>();
  const edge = (a: string, b: string) => {
    if (!graph.has(a)) graph.set(a, new Set());
    graph.get(a)!.add(b);
  };
  for (const [a, b] of lines) {
    const u = pointString(a),
      v = pointString(b);
    if (u === v) continue;
    edge(u, v);
    edge(v, u);
  }
  const result = { closed: "", open: "" };
  function trace(start: string) {
    const points = [start];
    let at = start;
    while (graph.get(at)!.size) {
      const next = graph.get(at)!.values().next().value!;
      graph.get(next)!.delete(at);
      graph.get(at)!.delete(next);
      at = next;
      if (at === start) break;
      points.push(at);
      if (graph.get(at)!.size !== 1) break;
    }
    const d = "M" + points.join("L");
    if (at === start) result.closed += d + "Z";
    else result.open += d;
  }
  for (const [p, adj] of graph) if (adj.size !== 2) while (adj.size) trace(p);
  for (const [p, adj] of graph) if (adj.size) trace(p);
  return result;
}

// Exact plane/triangle intersections, not sampled from the 2D projection.
// Half-open interval makes vertices coincident with a cut deterministic.
export function slice(parts: Part[], x: number): Section {
  let minZ = Infinity,
    maxZ = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  const paths: Section["paths"] = [];
  for (const { name, vertices: v, indices: ii } of parts) {
    if (!isSole(name)) continue;
    const segments: Segment[] = [];
    const crossing = (a: V3, b: V3): V2 => {
      const t = (x - a[0]) / (b[0] - a[0]);
      return [a[2] + t * (b[2] - a[2]), -a[1] - t * (b[1] - a[1])];
    };
    for (let i = 0; i < ii.length; i += 3) {
      const a = v[ii[i]],
        b = v[ii[i + 1]],
        c = v[ii[i + 2]];
      const A = a[0] <= x,
        B = b[0] <= x,
        C = c[0] <= x;
      if (A === B && B === C) continue;
      const p = A !== B ? crossing(a, b) : crossing(b, c);
      const q = A !== C ? crossing(a, c) : crossing(b, c);
      if (distance(p, q) < 0.00001) continue;
      segments.push([p, q]);
      minZ = Math.min(minZ, p[0], q[0]);
      maxZ = Math.max(maxZ, p[0], q[0]);
      minY = Math.min(minY, -p[1], -q[1]);
      maxY = Math.max(maxY, -p[1], -q[1]);
    }
    if (segments.length) paths.push({ part: name, ...chains(segments) });
  }
  if (!paths.length) throw new Error("Empty sole section");
  return { x, paths, minZ, maxZ, minY, maxY, width: maxZ - minZ, height: maxY - minY };
}
