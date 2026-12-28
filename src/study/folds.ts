// Model space in the paper study is millimetres. X follows the shoe from heel to toe,
// Y is height and Z projects out of the page. Only the *paper* transforms preserve lengths.
import type { ShoeFold } from "../cmf/cmfProject.ts";
import { evaluateClassicWaterbomb } from "../origami/families.ts";

export type Pt = [number, number, number];
export interface Net {
  points: Pt[];
  faces: number[][];
  creases: [number, number, "M" | "V" | "B"][];
  height: number;
  pitch: number;
  offset: number;
}
export const foldSpec = {
  waterbomb: { degrees: 64, min: 0, max: 94, a: 15, b: 12 },
  miura: { degrees: 34, min: 0, max: 65, a: 18, b: 15, sector: 61 },
  yoshimura: { degrees: 36, min: 0, max: 42, a: 22, b: 13 },
} as const;
const rad = Math.PI / 180;

function net(
  points: Pt[],
  faces: number[][],
  height: number,
  pitch: number,
  offset: number,
  assignment?: (a: number, b: number) => "M" | "V",
): Net {
  const edges = new Map<string, [number, number, number]>();
  for (const f of faces)
    for (let j = 0; j < f.length; j++) {
      const a = f[j],
        b = f[(j + 1) % f.length],
        k = Math.min(a, b) + "-" + Math.max(a, b);
      if (edges.has(k)) edges.get(k)![2]++;
      else edges.set(k, [a, b, 1]);
    }
  return {
    points,
    faces,
    height,
    pitch,
    offset,
    creases: Array.from(edges.values(), ([a, b, n]) => {
      if (n === 1) return [a, b, "B"];
      if (assignment) return [a, b, assignment(a, b)];
      return [a, b, "V"];
    }),
  };
}
// Schenk & Guest, PNAS 110 (2013), Fig. 1, equations 1–4.
// Every quadrangle has edge lengths a,b and a sector angle gamma or pi-gamma.
export function miuraDimensions(deg: number) {
  const { a, b, sector } = foldSpec.miura;
  const theta = deg * rad,
    gamma = sector * rad;
  const H = a * Math.sin(theta) * Math.sin(gamma),
    L = Math.sqrt(a * a - H * H);
  const V = (b * a * Math.cos(gamma)) / L,
    S = Math.sqrt(b * b - V * V);
  return { L, V, S, H };
}
// A staggered triangular strip on a circular arc. The half-chord sag is the
// extra transverse distance traversed by a diagonal; shorten the rise accordingly.
export function yoshimuraDimensions(deg: number) {
  const { a, b } = foldSpec.yoshimura;
  const alpha = deg * rad;
  const sag = a * 0.5 * Math.tan(alpha / 2);
  return { sag, rise: Math.sqrt(b * b - sag * sag), step: a, alpha };
}
export function paper(fold: ShoeFold, deg: number = foldSpec[fold].degrees): Net {
  const q = Math.max(0, Math.min(foldSpec[fold].max, deg));
  if (fold === "waterbomb") {
    const { a, b } = foldSpec.waterbomb;
    const raw = evaluateClassicWaterbomb(q, { a, b });
    const points: Pt[] = raw.vertices.map(([z, x, y]) => [x, y, z]);
    // The source is wound toward -X. Face the same +Z side as the other nets.
    return net(
      points,
      raw.faces.map(([a, b, c]) => [a, c, b]),
      Math.abs(points[2][2] - points[0][2]),
      2 * b,
      Math.abs(points[2][0]),
      (i, j) => ([2, 5].includes(i + j) ? "M" : "V"),
    );
  }
  const points: Pt[] = [],
    faces: number[][] = [];
  if (fold === "miura") {
    const { L, V, S, H } = miuraDimensions(q);
    for (let row = 0; row < 3; row++)
      for (let k = 0; k < 5; k++) {
        const n = points.length;
        points.push([(k - 2) * L + ((row % 2) - 0.5) * V, (row - 1) * S, ((k % 2) - 0.5) * H]);
        if (row && k) faces.push([n - 6, n - 5, n, n - 1]);
      }
    return net(points, faces, H, L, V, (a, b) =>
      Math.abs(a - b) === 5 ? ((a % 5) % 2 ? "M" : "V") : Math.min(a, b) % 2 ? "V" : "M",
    );
  }
  const { sag, rise, step, alpha } = yoshimuraDimensions(q);
  const xAt = (n: number): Pt => {
    const angle = n * alpha;
    if (alpha === 0) return [(n * step) / 2, 0, 0];
    const r = step / (2 * Math.sin(alpha));
    return [r * Math.sin(angle), 0, r * (Math.cos(angle) - 1)];
  };
  // Four pitches, clipped at both ends. Limit the total sweep to 336 degrees. Consecutive rows share identical vertices.
  const rows: number[][] = [];
  for (let row = 0; row < 3; row++) {
    const ids = [];
    for (let k = -4 + (row % 2); k <= 4; k += 2) {
      const pt = xAt(k);
      pt[1] = (row - 1) * rise;
      ids.push(points.length);
      points.push(pt);
    }
    rows.push(ids);
  }
  for (let i = 0; i < 4; i++) {
    const [r, s, t] = rows;
    faces.push([r[i], r[i + 1], s[i]], [s[i], t[i + 1], t[i]]);
    if (i < 3) faces.push([s[i], r[i + 1], s[i + 1]], [s[i], s[i + 1], t[i + 1]]);
  }
  return net(points, faces, sag, step, rise, (a, b) => (points[a][1] === points[b][1] ? "V" : "M"));
}
export function paperError(f: ShoeFold, q: number) {
  const start = paper(f, 0),
    sample = paper(f, q);
  const dist = (p: Pt, b: Pt) => Math.hypot(p[0] - b[0], p[1] - b[1], p[2] - b[2]);
  return Math.max(
    ...sample.creases.map(([i, j]) =>
      Math.abs(dist(start.points[i], start.points[j]) - dist(sample.points[i], sample.points[j])),
    ),
  );
}

// Shoe construction stations inferred from the proportions in pp. 24–30; not dimensions from the client.
// Three front windows / single rear window. All arrays run heel to toe.
export const bridge = { center: 105, foot: [78.8, 131.2], apex: 37.6, clear: [17.6, 30.6] };
export const waterbombStations = [
  { id: "W00", x: 19.2, r: 18.55, label: "后跟分岔尾翼", en: "Split heel fin" },
  { id: "W01", x: 68, r: 13.1, label: "后掌折心", en: "Rear junction" },
  { id: "W02", x: 144, r: 12.5, label: "前掌根部折心", en: "Forefoot root" },
  { id: "W03", x: 184, r: 10.9, label: "前掌中段折心", en: "Forefoot center" },
  { id: "W04", x: 218, r: 8.8, label: "前掌外展折心", en: "Forefoot flex" },
  { id: "W05", x: 245, r: 6.7, label: "趾端折心", en: "Toe junction" },
] as const;
export const waterbombBays = [
  { id: "H1", from: 0, to: 1, start: 4, x: 47, clear: 8.2, span: 13.8 },
  { id: "F1", from: 2, to: 3, x: 164.5, clear: 7.0, span: 13 },
  { id: "F2", from: 3, to: 4, x: 202, clear: 6.0, span: 10.5 },
  { id: "F3", from: 4, to: 5, x: 231.8, clear: 4.5, span: 8.1 },
] as const;
export const miuraBands = [
  { start: 9, end: 78, columns: 4 },
  { start: 132, end: 247, columns: 6 },
] as const;
export const yoshimuraBands = [
  { start: 8, end: 79, columns: 3 },
  { start: 131, end: 248, columns: 5 },
] as const;
// Same dimensionless stations drive the paper-to-mold illustrations and the mesh builder.
export function miuraNode(i: number, j: number, n: number, deg: number = foldSpec.miura.degrees): Pt {
  const { L, V, H } = miuraDimensions(deg);
  const offset = V / L;
  return [(i + (j % 2) * offset) / (n + offset), j / 2, (i % 2) * H];
}
export function yoshimuraNode(i: number, j: number, n: number, deg: number = foldSpec.yoshimura.degrees): Pt {
  const { sag } = yoshimuraDimensions(deg);
  return [(i + (j % 2) * 0.5) / n, j / 2, (j % 2) * sag];
}
// The two short hinge tips are retained at mid-height. Trim the four shoulders
// to meet the upper / lower rails. This is a molded derivative, not rigid folding.
export function moldFan(deg: number = foldSpec.waterbomb.degrees): Pt[] {
  const n = paper("waterbomb", deg);
  const { a, b } = foldSpec.waterbomb;
  const half = a * Math.cos((deg * rad) / 2);
  const end = n.offset / b;
  return n.points.map(([x, y, z], i) => {
    if (i === 0) return [0, 0.5, 0.86 * n.height];
    const hinge = i === 2 || i === 5;
    return [
      Math.sign(x) * (hinge ? 1 : 0.24 * end),
      0.5 + (0.5 * y) / half,
      hinge ? n.height * 0.8 : (z - n.points[0][2]) * 0.25,
    ];
  });
}
