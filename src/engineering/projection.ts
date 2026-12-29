import {
  chains,
  distance,
  project,
  views,
  type Drawing,
  type Part,
  type Segment,
  type Stroke,
  type V2,
  type V3,
  type View,
} from "./geometry.ts";

interface Face {
  a: V3;
  b: V3;
  c: V3;
  normal: V3;
  area: number;
  maxD: number;
  stamp: number;
}
interface Edge {
  a: V3;
  b: V3;
  first: Face;
  other?: Face;
  reversed: boolean;
  part: string;
  zone?: string;
}
const cross = (a: V3, b: V3, p: V3) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const mix = (a: V3, b: V3, t: number): V2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const cell = (n: number) => Math.floor(n / 3);
function face(a: V3, b: V3, c: V3): Face | undefined {
  const x = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
  const y = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  const z = cross(a, b, c);
  const l = Math.hypot(x, y, z);
  if (l < 1e-10) return;
  return { a, b, c, area: z, normal: [x / l, y / l, z / l], maxD: Math.max(a[2], b[2], c[2]), stamp: 0 };
}

// Clip a candidate edge against a triangle's three projected half-planes
// and then against its depth plane. The surviving interval is *occluded*.
// No screen buffer, camera perspective or export resolution is involved.
function hidden(p: V3, q: V3, f: Face): V2 | undefined {
  const { a, b, c, area } = f;
  const u0 = cross(b, c, p) / area,
    u1 = cross(b, c, q) / area;
  if (u0 < -1e-8 && u1 < -1e-8) return;
  const v0 = cross(c, a, p) / area,
    v1 = cross(c, a, q) / area;
  if (v0 < -1e-8 && v1 < -1e-8) return;
  const w0 = 1 - u0 - v0,
    w1 = 1 - u1 - v1;
  if (w0 < -1e-8 && w1 < -1e-8) return;
  const d0 = u0 * a[2] + v0 * b[2] + w0 * c[2] - p[2] - 0.001;
  const d1 = u1 * a[2] + v1 * b[2] + w1 * c[2] - q[2] - 0.001;
  if (d0 <= 0 && d1 <= 0) return;
  let lo = 0,
    hi = 1;
  for (const [s, e] of [
    [u0, u1],
    [v0, v1],
    [w0, w1],
    [d0, d1],
  ]) {
    if (s < 0 && e < 0) return;
    if (s < 0) lo = Math.max(lo, s / (s - e));
    else if (e < 0) hi = Math.min(hi, s / (s - e));
    if (lo >= hi) return;
  }
  return [lo, hi];
}

function classify(edge: Edge): Stroke["kind"] | undefined {
  const { first, other, reversed, part } = edge;
  if (!other) return "outline";
  const n = first.normal,
    m = other.normal;
  const sign = reversed ? 1 : -1;
  if (n[2] * sign * m[2] <= 0 && Math.max(Math.abs(n[2]), Math.abs(m[2])) > 1e-8) return "outline";
  const cosine = (n[0] * m[0] + n[1] * m[1] + n[2] * m[2]) * sign;
  const threshold = part.endsWith("_folds") ? 0.982 : part.startsWith("cmf_upper") ? 0.78 : 0.92;
  if (cosine < threshold) return "detail";
}

// Weld the UV and hard-normal seams per part. Fold-zone IDs are the original
// GLB triangle ranges from the study registry, never inferred from distance.
export function orthographic(parts: Part[], view: View): Stroke[] {
  const cells = new Map<number, Face[]>();
  const candidates: Edge[] = [];
  for (const part of parts) {
    const vertices = part.vertices.map((v) => project(v, view));
    const weld = new Map<string, number>();
    const ids = vertices.map((p, i) => {
      const key = p.map((x) => Math.round(x * 1e4)).join(",");
      if (!weld.has(key)) weld.set(key, i);
      return weld.get(key)!;
    });
    const edges = new Map<number, Edge>();
    const ii = part.indices;
    for (let i = 0; i < ii.length; i += 3) {
      const ia = ids[ii[i]],
        ib = ids[ii[i + 1]],
        ic = ids[ii[i + 2]];
      const a = vertices[ia],
        b = vertices[ib],
        c = vertices[ic];
      const f = face(a, b, c);
      if (!f) continue;
      if (Math.abs(f.area) > 1e-9) {
        const x0 = cell(Math.min(a[0], b[0], c[0])),
          x1 = cell(Math.max(a[0], b[0], c[0]));
        const y0 = cell(Math.min(a[1], b[1], c[1])),
          y1 = cell(Math.max(a[1], b[1], c[1]));
        for (let x = x0; x <= x1; x++)
          for (let y = y0; y <= y1; y++) {
            const k = x * 1024 + y;
            if (!cells.has(k)) cells.set(k, []);
            cells.get(k)!.push(f);
          }
      }
      const zone = part.zones?.find((z) => i / 3 >= z.first && i / 3 < z.first + z.count)?.id;
      for (const [u, v] of [
        [ia, ib],
        [ib, ic],
        [ic, ia],
      ]) {
        const key = Math.min(u, v) * vertices.length + Math.max(u, v);
        const existing = edges.get(key);
        if (existing) {
          existing.other = f;
          existing.reversed = existing.b === vertices[u];
        } else {
          edges.set(key, { a: vertices[u], b: vertices[v], first: f, reversed: false, part: part.name, zone });
        }
      }
    }
    for (const e of edges.values()) if (classify(e)) candidates.push(e);
  }

  const buckets = new Map<string, { stroke: Stroke; segments: Segment[] }>();
  let stamp = 0;
  for (const e of candidates) {
    const kind = classify(e)!;
    const { a, b, part, zone } = e;
    const size = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (size < 0.006) continue;
    const x0 = cell(Math.min(a[0], b[0])),
      x1 = cell(Math.max(a[0], b[0]));
    const y0 = cell(Math.min(a[1], b[1])),
      y1 = cell(Math.max(a[1], b[1]));
    const minD = Math.min(a[2], b[2]);
    const blocked: V2[] = [];
    let fullyBlocked = false;
    stamp++;
    search: for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const faces = cells.get(x * 1024 + y);
        if (!faces) continue;
        for (const f of faces) {
          if (f.stamp === stamp || f === e.first || f === e.other || f.maxD < minD) continue;
          f.stamp = stamp;
          const t = hidden(a, b, f);
          if (!t) continue;
          if (t[0] <= 1e-9 && t[1] >= 1 - 1e-9) {
            fullyBlocked = true;
            break search;
          }
          blocked.push(t);
        }
      }
    if (fullyBlocked) continue;
    const draw = (s: number, t: number) => {
      if ((t - s) * size < 0.006) return;
      const p = mix(a, b, s),
        q = mix(a, b, t);
      if (distance(p, q) < 0.006) return;
      const key = [part, zone, kind].join("/");
      if (!buckets.has(key)) buckets.set(key, { stroke: { part, zone, kind, d: "" }, segments: [] });
      buckets.get(key)!.segments.push([p, q]);
    };
    let at = 0;
    for (const [lo, hi] of blocked.sort((p, q) => p[0] - q[0])) {
      draw(at, lo);
      at = Math.max(at, hi);
      if (at >= 1) break;
    }
    draw(at, 1);
  }
  return Array.from(buckets.values(), ({ stroke, segments }) => {
    const { closed, open } = chains(segments);
    return { ...stroke, d: closed + open };
  });
}
export function threeViews(parts: Part[]): Drawing {
  return Object.fromEntries(views.map((v) => [v, orthographic(parts, v)])) as Drawing;
}
