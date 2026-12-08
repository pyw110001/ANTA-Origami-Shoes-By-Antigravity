import { clamp, type Point2, type Point3 } from "../design.ts";
import { meshBounds, type SolidPart } from "../solidMesh.ts";
import { crossesContour, insideContour, orient } from "../trim.ts";
import { vecAdd, vecCross, vecDot, vecLen, vecNorm, vecScale, vecSub } from "./families.ts";
import type { ConvexPanel } from "./registry.ts";

// ---------------------------------------------------------------------------
// AABB Helpers
// ---------------------------------------------------------------------------

function aabbSeparated(
  a: { min: Point3; max: Point3 },
  b: { min: Point3; max: Point3 },
  tol = 0,
): boolean {
  return (
    a.max[0] + tol < b.min[0] ||
    b.max[0] + tol < a.min[0] ||
    a.max[1] + tol < b.min[1] ||
    b.max[1] + tol < a.min[1] ||
    a.max[2] + tol < b.min[2] ||
    b.max[2] + tol < a.min[2]
  );
}

function aabbDistance(
  a: { min: Point3; max: Point3 },
  b: { min: Point3; max: Point3 },
): number {
  const dx = Math.max(0, a.min[0] - b.max[0], b.min[0] - a.max[0]);
  const dy = Math.max(0, a.min[1] - b.max[1], b.min[1] - a.max[1]);
  const dz = Math.max(0, a.min[2] - b.max[2], b.min[2] - a.max[2]);
  return Math.hypot(dx, dy, dz);
}

// ---------------------------------------------------------------------------
// 1. Exact 3D Separating Axis Theorem (SAT) for Convex Prism Panels
// ---------------------------------------------------------------------------

function projectRange(vertices: readonly Point3[], axis: Point3): readonly [min: number, max: number] {
  let lo = Infinity;
  let hi = -Infinity;
  const ax = axis[0];
  const ay = axis[1];
  const az = axis[2];
  for (let i = 0; i < vertices.length; i++) {
    const v = vertices[i];
    const p = v[0] * ax + v[1] * ay + v[2] * az;
    if (p < lo) lo = p;
    if (p > hi) hi = p;
  }
  return [lo, hi];
}

function uniquePanelDirections(panel: ConvexPanel): Point3[] {
  // Unique edge directions of a convex prism: the extrusion normal + each polygon edge direction
  const dirs: Point3[] = [panel.normal];
  const poly = panel.polygon;
  for (let i = 0; i < poly.length; i++) {
    const edge = vecSub(poly[(i + 1) % poly.length], poly[i]);
    if (vecLen(edge) > 1e-10) dirs.push(vecNorm(edge));
  }
  return dirs;
}

function uniqueFaceNormals(panel: ConvexPanel): Point3[] {
  // Plane 0 is +normal, Plane 1 is -normal (redundant), Planes 2..m+1 are side normals
  const normals: Point3[] = [panel.normal];
  for (let i = 2; i < panel.planes.length; i++) {
    normals.push(panel.planes[i].normal);
  }
  return normals;
}

export interface SATResult {
  intersects: boolean;
  depth: number;
  normal: Point3;
  point: Point3;
}

function pointInsideConvexPanel(p: Point3, panel: ConvexPanel, tol = 1e-6): boolean {
  for (let i = 0; i < panel.planes.length; i++) {
    const { normal, offset } = panel.planes[i];
    if (vecDot(normal, p) > offset + tol) return false;
  }
  return true;
}

/**
 * Exact 3D Separating Axis Theorem test across all face normals and edge-edge cross products
 * between two convex prism panels, returning penetration depth & contact point on intersection.
 */
export function panelPenetrationSAT(
  a: ConvexPanel,
  b: ConvexPanel,
  tolerance = 1e-7,
): SATResult | null {
  if (aabbSeparated(a.bounds, b.bounds, tolerance)) return null;

  const axes: Point3[] = [...uniqueFaceNormals(a), ...uniqueFaceNormals(b)];
  const dirsA = uniquePanelDirections(a);
  const dirsB = uniquePanelDirections(b);
  for (let i = 0; i < dirsA.length; i++) {
    for (let j = 0; j < dirsB.length; j++) {
      const cr = vecCross(dirsA[i], dirsB[j]);
      const len = vecLen(cr);
      if (len > 1e-9) {
        axes.push([cr[0] / len, cr[1] / len, cr[2] / len]);
      }
    }
  }

  let minOverlap = Infinity;
  let bestAxis: Point3 = [0, 0, 1];

  for (let i = 0; i < axes.length; i++) {
    const axis = axes[i];
    const [minA, maxA] = projectRange(a.vertices, axis);
    const [minB, maxB] = projectRange(b.vertices, axis);
    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap < -tolerance) {
      return null; // Separating axis found -> disjoint
    }
    if (overlap < minOverlap) {
      minOverlap = overlap;
      bestAxis = axis;
    }
  }

  // Estimate representative 3D contact point inside the overlap region
  const hits: Point3[] = [];
  for (const v of a.vertices) {
    if (pointInsideConvexPanel(v, b, Math.max(tolerance, 1e-4))) hits.push(v);
  }
  for (const v of b.vertices) {
    if (pointInsideConvexPanel(v, a, Math.max(tolerance, 1e-4))) hits.push(v);
  }

  let point: Point3;
  if (hits.length > 0) {
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const h of hits) {
      sx += h[0];
      sy += h[1];
      sz += h[2];
    }
    point = [sx / hits.length, sy / hits.length, sz / hits.length];
  } else {
    // Fallback for pure edge-edge crossing: midpoint of closest edge pair
    const { segment } = panelPairGap(a, b);
    point = [
      0.5 * (segment[0][0] + segment[1][0]),
      0.5 * (segment[0][1] + segment[1][1]),
      0.5 * (segment[0][2] + segment[1][2]),
    ];
  }

  return {
    intersects: true,
    depth: Math.max(0, minOverlap),
    normal: bestAxis,
    point,
  };
}

/**
 * Exact 3D Separating Axis Theorem intersection test between two convex prism panels.
 */
export function panelsIntersectSAT(
  a: ConvexPanel,
  b: ConvexPanel,
  tolerance = 1e-7,
): boolean {
  return panelPenetrationSAT(a, b, tolerance) !== null;
}

// ---------------------------------------------------------------------------
// 2. Exact Disjoint Polyhedral Minimum Distance (Vertex-Triangle + Edge-Edge)
// ---------------------------------------------------------------------------

/**
 * Exact closest point on 3D triangle (a, b, c) to query point p (Ericson, Real-Time Collision Detection).
 */
export function closestPointOnTriangle(p: Point3, a: Point3, b: Point3, c: Point3): Point3 {
  const ab = vecSub(b, a);
  const ac = vecSub(c, a);
  const ap = vecSub(p, a);

  const d1 = vecDot(ab, ap);
  const d2 = vecDot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;

  const bp = vecSub(p, b);
  const d3 = vecDot(ab, bp);
  const d4 = vecDot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return vecAdd(a, vecScale(ab, v));
  }

  const cp = vecSub(p, c);
  const d5 = vecDot(ab, cp);
  const d6 = vecDot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return vecAdd(a, vecScale(ac, w));
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return vecAdd(b, vecScale(vecSub(c, b), w));
  }

  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  return vecAdd(a, vecAdd(vecScale(ab, v), vecScale(ac, w)));
}

/**
 * Exact closest pair of points between two 3D line segments [p1, q1] and [p2, q2].
 */
export function closestPointsOnSegments(
  p1: Point3,
  q1: Point3,
  p2: Point3,
  q2: Point3,
): { distSq: number; a: Point3; b: Point3 } {
  const d1 = vecSub(q1, p1);
  const d2 = vecSub(q2, p2);
  const r = vecSub(p1, p2);
  const a = vecDot(d1, d1);
  const e = vecDot(d2, d2);
  const f = vecDot(d2, r);

  let s = 0;
  let t = 0;

  if (a <= 1e-14 && e <= 1e-14) {
    return { distSq: vecDot(r, r), a: p1, b: p2 };
  }
  if (a <= 1e-14) {
    t = clamp(f / e, 0, 1);
  } else {
    const c = vecDot(d1, r);
    if (e <= 1e-14) {
      s = clamp(-c / a, 0, 1);
    } else {
      const b = vecDot(d1, d2);
      const denom = a * e - b * b;
      s = denom > 1e-14 ? clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }

  const ptA = vecAdd(p1, vecScale(d1, s));
  const ptB = vecAdd(p2, vecScale(d2, t));
  const diff = vecSub(ptA, ptB);
  return { distSq: vecDot(diff, diff), a: ptA, b: ptB };
}

function panelPairGap(
  a: ConvexPanel,
  b: ConvexPanel,
): { gap: number; segment: [Point3, Point3] } {
  let bestSq = Infinity;
  let bestA: Point3 = a.origin;
  let bestB: Point3 = b.origin;

  // 1. Vertices of A to triangles of B
  const bPts = b.part.points;
  for (let i = 0; i < a.vertices.length; i++) {
    const va = a.vertices[i];
    for (let f = 0; f < b.part.faces.length; f++) {
      const [i0, i1, i2] = b.part.faces[f];
      const cp = closestPointOnTriangle(va, bPts[i0], bPts[i1], bPts[i2]);
      const diff = vecSub(va, cp);
      const dSq = vecDot(diff, diff);
      if (dSq < bestSq) {
        bestSq = dSq;
        bestA = va;
        bestB = cp;
      }
    }
  }

  // 2. Vertices of B to triangles of A
  const aPts = a.part.points;
  for (let i = 0; i < b.vertices.length; i++) {
    const vb = b.vertices[i];
    for (let f = 0; f < a.part.faces.length; f++) {
      const [i0, i1, i2] = a.part.faces[f];
      const cp = closestPointOnTriangle(vb, aPts[i0], aPts[i1], aPts[i2]);
      const diff = vecSub(cp, vb);
      const dSq = vecDot(diff, diff);
      if (dSq < bestSq) {
        bestSq = dSq;
        bestA = cp;
        bestB = vb;
      }
    }
  }

  // 3. Skew / parallel edges of A to edges of B
  for (let i = 0; i < a.edges.length; i++) {
    const [a0, a1] = a.edges[i];
    for (let j = 0; j < b.edges.length; j++) {
      const [b0, b1] = b.edges[j];
      const res = closestPointsOnSegments(a0, a1, b0, b1);
      if (res.distSq < bestSq) {
        bestSq = res.distSq;
        bestA = res.a;
        bestB = res.b;
      }
    }
  }

  return { gap: Math.sqrt(Math.max(0, bestSq)), segment: [bestA, bestB] };
}

export interface PanelGapResult {
  gap: number;
  segment: [Point3, Point3] | null;
  pair: [number, number] | null;
}

/**
 * Exact minimum Euclidean distance across all convex prism panel pairs.
 * Returns `{ gap, segment, pair }` for the 3D GapLine visualization.
 */
export function minPanelGap(panels: readonly ConvexPanel[]): PanelGapResult {
  if (panels.length < 2) {
    return { gap: Infinity, segment: null, pair: null };
  }

  let bestGap = Infinity;
  let bestSegment: [Point3, Point3] | null = null;
  let bestPair: [number, number] | null = null;

  for (let i = 0; i < panels.length; i++) {
    for (let j = i + 1; j < panels.length; j++) {
      const lb = aabbDistance(panels[i].bounds, panels[j].bounds);
      if (lb >= bestGap) continue;

      const hit = panelPenetrationSAT(panels[i], panels[j], 0);
      if (hit) {
        return { gap: 0, segment: [hit.point, hit.point], pair: [i, j] };
      }

      const { gap, segment } = panelPairGap(panels[i], panels[j]);
      if (gap < bestGap) {
        bestGap = gap;
        bestSegment = segment;
        bestPair = [i, j];
      }
    }
  }

  return { gap: bestGap, segment: bestSegment, pair: bestPair };
}

// ---------------------------------------------------------------------------
// 3. ConvexPanel vs Arbitrary SolidPart Mesh Intersection (Neighbor Blocks)
// ---------------------------------------------------------------------------

function triangleIntersectsConvexPanel(
  a: Point3,
  b: Point3,
  c: Point3,
  panel: ConvexPanel,
): Point3 | null {
  // Fast triangle AABB check
  const minX = Math.min(a[0], b[0], c[0]);
  const maxX = Math.max(a[0], b[0], c[0]);
  if (maxX < panel.bounds.min[0] || minX > panel.bounds.max[0]) return null;
  const minY = Math.min(a[1], b[1], c[1]);
  const maxY = Math.max(a[1], b[1], c[1]);
  if (maxY < panel.bounds.min[1] || minY > panel.bounds.max[1]) return null;
  const minZ = Math.min(a[2], b[2], c[2]);
  const maxZ = Math.max(a[2], b[2], c[2]);
  if (maxZ < panel.bounds.min[2] || minZ > panel.bounds.max[2]) return null;

  // Clip triangle against all half-spaces of the convex prism panel!
  // A triangle intersects a convex polyhedron iff the clipped polygon is non-empty!
  let poly: Point3[] = [a, b, c];
  for (let k = 0; k < panel.planes.length && poly.length > 0; k++) {
    const { normal, offset } = panel.planes[k];
    const next: Point3[] = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const dp = vecDot(normal, p) - offset;
      const dq = vecDot(normal, q) - offset;
      const inP = dp <= 1e-8;
      const inQ = dq <= 1e-8;
      if (inP) next.push(p);
      if (inP !== inQ) {
        const t = dp / (dp - dq);
        next.push([
          p[0] + (q[0] - p[0]) * t,
          p[1] + (q[1] - p[1]) * t,
          p[2] + (q[2] - p[2]) * t,
        ]);
      }
    }
    poly = next;
  }

  if (poly.length === 0) return null;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const p of poly) {
    sx += p[0];
    sy += p[1];
    sz += p[2];
  }
  return [sx / poly.length, sy / poly.length, sz / poly.length];
}

/**
 * Tests exact 3D intersection between a ConvexPanel and a closed SolidPart mesh
 * (e.g., retained v4 blocks in the hybrid heel-swap assembly).
 */
export function panelIntersectsSolidPart(panel: ConvexPanel, part: SolidPart): Point3 | null {
  const partBounds = meshBounds(part.points);
  if (aabbSeparated(panel.bounds, partBounds, 0)) return null;

  for (let f = 0; f < part.faces.length; f++) {
    const [i0, i1, i2] = part.faces[f];
    const hit = triangleIntersectsConvexPanel(
      part.points[i0],
      part.points[i1],
      part.points[i2],
      panel,
    );
    if (hit) return hit;
  }
  return null;
}

// ---------------------------------------------------------------------------
// 4. 2D Convex Hull & Seat / Central-Spine Envelope Screening
// ---------------------------------------------------------------------------

/**
 * Andrew's Monotone Chain 2D Convex Hull returning CCW hull vertices.
 */
export function convexHull2D(points: readonly Point2[]): Point2[] {
  if (points.length <= 2) return [...points];
  const sorted = [...points].sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));

  const lower: Point2[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && orient(lower[lower.length - 2], lower[lower.length - 1], p) <= 1e-10) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Point2[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && orient(upper[upper.length - 2], upper[upper.length - 1], p) <= 1e-10) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

function pointToSegmentDist2D(p: Point2, a: Point2, b: Point2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  const t = lenSq > 1e-14 ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq, 0, 1) : 0;
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

export function pointToPolygonDistance2D(p: Point2, polygon: readonly Point2[]): number {
  let best = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const d = pointToSegmentDist2D(p, polygon[i], polygon[(i + 1) % polygon.length]);
    if (d < best) best = d;
  }
  return best;
}

export interface SeatFitReport {
  fitsSeat: boolean;
  spineClear: boolean;
  hull: Point2[];
  maxOverhangMm: number;
  overhangPoint: Point3 | null;
  spineHitPoint: Point3 | null;
}

/**
 * Projects thick-panel vertices to their 2D convex hull and validates:
 * 1) Full containment inside the heel/slot `seatPolygon` (no boundary overhang),
 * 2) Zero intrusion into the central `spinePolygon` (when provided).
 */
export function checkSeatFit(
  panels: readonly ConvexPanel[],
  seatPolygon: readonly Point2[],
  spinePolygon?: readonly Point2[],
  tolerance = 1e-5,
): SeatFitReport {
  const allVerts = panels.flatMap((panel) => panel.vertices);
  const allXY: Point2[] = allVerts.map(([x, y]) => [x, y]);
  const hull = convexHull2D(allXY);

  const seatArr = [...seatPolygon];
  const meanZ =
    allVerts.length > 0
      ? allVerts.reduce((sum, p) => sum + p[2], 0) / allVerts.length
      : 0;

  // Check seat containment
  let fitsSeat = true;
  let maxOverhangMm = 0;
  let overhangPoint: Point3 | null = null;

  for (const p of hull) {
    if (!insideContour(p, seatArr)) {
      const dist = pointToPolygonDistance2D(p, seatArr);
      if (dist > tolerance) {
        fitsSeat = false;
        if (dist > maxOverhangMm) {
          maxOverhangMm = dist;
          overhangPoint = [p[0], p[1], meanZ];
        }
      }
    }
  }
  if (fitsSeat) {
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i];
      const b = hull[(i + 1) % hull.length];
      if (crossesContour(a, b, seatArr)) {
        fitsSeat = false;
        overhangPoint = [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]), meanZ];
        break;
      }
    }
  }

  // Check central spine intrusion
  let spineClear = true;
  let spineHitPoint: Point3 | null = null;
  if (spinePolygon && spinePolygon.length >= 3 && hull.length >= 3) {
    const spineArr = [...spinePolygon];
    for (const p of hull) {
      if (insideContour(p, spineArr) && pointToPolygonDistance2D(p, spineArr) > tolerance) {
        spineClear = false;
        spineHitPoint = [p[0], p[1], meanZ];
        break;
      }
    }
    if (spineClear) {
      for (const s of spineArr) {
        if (insideContour(s, hull) && pointToPolygonDistance2D(s, hull) > tolerance) {
          spineClear = false;
          spineHitPoint = [s[0], s[1], meanZ];
          break;
        }
      }
    }
    if (spineClear) {
      for (let i = 0; i < hull.length; i++) {
        const a = hull[i];
        const b = hull[(i + 1) % hull.length];
        if (crossesContour(a, b, spineArr)) {
          spineClear = false;
          spineHitPoint = [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]), meanZ];
          break;
        }
      }
    }
  }

  return {
    fitsSeat,
    spineClear,
    hull,
    maxOverhangMm,
    overhangPoint,
    spineHitPoint,
  };
}
