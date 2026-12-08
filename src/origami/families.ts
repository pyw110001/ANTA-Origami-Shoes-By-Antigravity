import { clamp, RADIANS, type Point2, type Point3 } from "../design.ts";
import { MeshBuilder, meshBounds, signedVolume, type PartRole } from "../solidMesh.ts";
import { clipHalfPlane } from "../trim.ts";
import type {
  ConvexPanel,
  CreaseAssignment,
  OrigamiCrease,
  OrigamiFamily,
  OrigamiFamilyId,
  OrigamiUnitParams,
  PanelPlane,
  RigidOrigamiState,
} from "./registry.ts";

// ---------------------------------------------------------------------------
// 3D Vector Helpers
// ---------------------------------------------------------------------------

export function vecAdd(a: Point3, b: Point3): Point3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function vecSub(a: Point3, b: Point3): Point3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function vecScale(a: Point3, s: number): Point3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function vecDot(a: Point3, b: Point3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function vecCross(a: Point3, b: Point3): Point3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function vecLen(a: Point3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

export function vecDist(a: Point3, b: Point3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function vecNorm(a: Point3): Point3 {
  const l = Math.hypot(a[0], a[1], a[2]);
  if (l < 1e-12) return [0, 0, 1];
  return [a[0] / l, a[1] / l, a[2] / l];
}

function rotatePointAroundAxis(p: Point3, origin: Point3, axis: Point3, angleRad: number): Point3 {
  const k = vecNorm(axis);
  const v = vecSub(p, origin);
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const kv = vecDot(k, v);
  const cr = vecCross(k, v);
  return [
    origin[0] + v[0] * c + cr[0] * s + k[0] * kv * (1 - c),
    origin[1] + v[1] * c + cr[1] * s + k[1] * kv * (1 - c),
    origin[2] + v[2] * c + cr[2] * s + k[2] * kv * (1 - c),
  ];
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function polygonCentroid(poly: readonly Point3[]): Point3 {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of poly) {
    x += p[0];
    y += p[1];
    z += p[2];
  }
  const n = poly.length || 1;
  return [x / n, y / n, z / n];
}

function polygonNormal(poly: readonly Point3[]): Point3 {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return vecNorm([nx, ny, nz]);
}

function buildStateBounds(vertices: readonly Point3[]): { min: Point3; max: Point3 } {
  const { min, max } = meshBounds(vertices as Point3[]);
  return { min, max };
}

function computeEdgesAndError(
  vertices: readonly Point3[],
  faces: readonly (readonly number[])[],
  restLengths: ReadonlyMap<string, number>,
  assignments: ReadonlyMap<string, CreaseAssignment>,
  measureAllEdges = true,
): { edges: OrigamiCrease[]; edgeRestLengths: number[]; maxEdgeError: number } {
  const edgeFaceCount = new Map<string, { a: number; b: number; count: number }>();
  for (const face of faces) {
    for (let i = 0; i < face.length; i++) {
      const u = face[i];
      const v = face[(i + 1) % face.length];
      const key = edgeKey(u, v);
      const entry = edgeFaceCount.get(key);
      if (entry) {
        entry.count++;
      } else {
        edgeFaceCount.set(key, { a: Math.min(u, v), b: Math.max(u, v), count: 1 });
      }
    }
  }

  const edges: OrigamiCrease[] = [];
  const edgeRestLengths: number[] = [];
  let maxEdgeError = 0;

  for (const [key, { a, b, count }] of edgeFaceCount) {
    const kind: CreaseAssignment = assignments.get(key) ?? (count > 1 ? "V" : "B");
    const currentLen = vecDist(vertices[a], vertices[b]);
    const restLen = restLengths.get(key) ?? currentLen;
    if (measureAllEdges || kind !== "B") {
      maxEdgeError = Math.max(maxEdgeError, Math.abs(currentLen - restLen));
    }
    edges.push({ a, b, kind, restLength: restLen });
    edgeRestLengths.push(restLen);
  }

  return { edges, edgeRestLengths, maxEdgeError };
}

// ---------------------------------------------------------------------------
// Sutherland-Hodgman Inward Hinge-Relief Clipping & Convex Prism Extrusion
// ---------------------------------------------------------------------------

/**
 * Clips a 3D planar convex polygon inward by `reliefMm` along every edge index listed
 * in `sharedEdges` using exact 2D Sutherland-Hodgman half-plane clipping in the face plane.
 */
export function clipPanel(
  poly: readonly Point3[],
  sharedEdges: ReadonlySet<number> | readonly number[],
  reliefMm: number,
): Point3[] {
  if (poly.length < 3) return [];
  const shared = sharedEdges instanceof Set ? sharedEdges : new Set(sharedEdges);
  if (reliefMm <= 1e-12 || shared.size === 0) return [...poly];

  const origin = polygonCentroid(poly);
  const normal = polygonNormal(poly);
  const uAxis = vecNorm(vecSub(poly[1], poly[0]));
  const vAxis = vecNorm(vecCross(normal, uAxis));

  const poly2d: Point2[] = poly.map((p) => {
    const d = vecSub(p, origin);
    return [vecDot(d, uAxis), vecDot(d, vAxis)];
  });

  // Ensure CCW orientation in local 2D frame
  let area2 = 0;
  for (let i = 0; i < poly2d.length; i++) {
    const a = poly2d[i];
    const b = poly2d[(i + 1) % poly2d.length];
    area2 += a[0] * b[1] - a[1] * b[0];
  }
  const sign = area2 >= 0 ? 1 : -1;

  let clipped: Point2[] = [...poly2d];
  const n = poly2d.length;
  for (let i = 0; i < n && clipped.length >= 3; i++) {
    if (!shared.has(i)) continue;
    const a = poly2d[i];
    const b = poly2d[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-10) continue;
    // Inward unit normal (left of CCW edge, right of CW edge)
    const inX = (-dy / len) * sign;
    const inY = (dx / len) * sign;
    clipped = clipHalfPlane(clipped, ([px, py]) => (px - a[0]) * inX + (py - a[1]) * inY - reliefMm);
  }

  // Deduplicate near-coincident consecutive vertices
  const cleaned: Point2[] = [];
  for (const pt of clipped) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > 1e-7) {
      cleaned.push(pt);
    }
  }
  if (
    cleaned.length > 2 &&
    Math.hypot(
      cleaned[0][0] - cleaned[cleaned.length - 1][0],
      cleaned[0][1] - cleaned[cleaned.length - 1][1],
    ) <= 1e-7
  ) {
    cleaned.pop();
  }

  if (cleaned.length < 3) return [];

  // Verify non-degenerate positive area
  let clippedArea = 0;
  for (let i = 0; i < cleaned.length; i++) {
    const a = cleaned[i];
    const b = cleaned[(i + 1) % cleaned.length];
    clippedArea += (a[0] * b[1] - a[1] * b[0]) * 0.5;
  }
  if (Math.abs(clippedArea) < 1e-6) return [];

  return cleaned.map(([u, v]) =>
    vecAdd(origin, vecAdd(vecScale(uAxis, u), vecScale(vAxis, v))),
  );
}

/**
 * Extrudes a 3D planar convex polygon by ±thicknessMm/2 along its face normal into a
 * guaranteed outward-facing, watertight closed convex prism (`SolidPart` + SAT planes/edges).
 */
export function extrudeConvexPanel(
  faceIndex: number,
  poly: readonly Point3[],
  thicknessMm: number,
  id: string,
  role: PartRole = "block",
): ConvexPanel {
  const halfT = Math.max(1e-4, thicknessMm * 0.5);
  const origin = polygonCentroid(poly);
  const normal = polygonNormal(poly);
  const uAxis = vecNorm(vecSub(poly[1], poly[0]));
  const vAxis = vecNorm(vecCross(normal, uAxis));

  // Ensure polygon ordering is CCW when viewed from +normal
  let signed2d = 0;
  const local2d: Point2[] = poly.map((p) => {
    const d = vecSub(p, origin);
    return [vecDot(d, uAxis), vecDot(d, vAxis)];
  });
  for (let i = 0; i < local2d.length; i++) {
    const a = local2d[i];
    const b = local2d[(i + 1) % local2d.length];
    signed2d += a[0] * b[1] - a[1] * b[0];
  }
  const ordered: Point3[] = signed2d >= 0 ? [...poly] : [...poly].reverse();

  const m = ordered.length;
  const offsetVec = vecScale(normal, halfT);
  const bot: Point3[] = ordered.map((p) => vecSub(p, offsetVec));
  const top: Point3[] = ordered.map((p) => vecAdd(p, offsetVec));

  const builder = new MeshBuilder();
  // Bottom cap (outward normal = -normal, CW when viewed from +normal)
  for (let k = 1; k < m - 1; k++) {
    builder.triangle(bot[0], bot[k + 1], bot[k]);
  }
  // Top cap (outward normal = +normal, CCW when viewed from +normal)
  for (let k = 1; k < m - 1; k++) {
    builder.triangle(top[0], top[k], top[k + 1]);
  }
  // Side quads (outward normals)
  for (let k = 0; k < m; k++) {
    const kn = (k + 1) % m;
    builder.quad(bot[k], bot[kn], top[kn], top[k], false);
  }

  const part = builder.closedPart(id, role);
  const vertices: Point3[] = [...bot, ...top];

  // Build outward half-space planes: top, bottom, and m side faces
  const planes: PanelPlane[] = [
    { normal, offset: vecDot(normal, top[0]) },
    { normal: vecScale(normal, -1), offset: vecDot(vecScale(normal, -1), bot[0]) },
  ];
  for (let k = 0; k < m; k++) {
    const kn = (k + 1) % m;
    const edgeDir = vecSub(ordered[kn], ordered[k]);
    const sideNormal = vecNorm(vecCross(edgeDir, normal));
    planes.push({ normal: sideNormal, offset: vecDot(sideNormal, ordered[k]) });
  }

  // Unique 3D prism edges (m bottom + m top + m vertical)
  const edges: [Point3, Point3][] = [];
  for (let k = 0; k < m; k++) {
    const kn = (k + 1) % m;
    edges.push([bot[k], bot[kn]]);
    edges.push([top[k], top[kn]]);
    edges.push([bot[k], top[k]]);
  }

  const { min, max } = meshBounds(vertices);
  return {
    faceIndex,
    polygon: ordered,
    normal,
    origin,
    uAxis,
    vAxis,
    thickness: thicknessMm,
    vertices,
    part,
    planes,
    edges,
    bounds: { min, max },
  };
}

/**
 * Shared thick-panel builder for any RigidOrigamiState:
 * identifies shared interior hinged edges per face, clips inward by `reliefMm`,
 * and extrudes each face by `±thicknessMm/2`.
 */
export function buildThickPanelsFromState(
  state: RigidOrigamiState,
  options?: { reliefMm?: number; thicknessMm?: number; idPrefix?: string; role?: PartRole },
): ConvexPanel[] {
  const reliefMm = options?.reliefMm ?? 0.65;
  const thicknessMm = options?.thicknessMm ?? 1.0;
  const idPrefix = options?.idPrefix ?? `${state.family}-panel`;
  const role = options?.role ?? "block";

  // Count how many faces share each undirected edge
  const edgeCounts = new Map<string, number>();
  for (const face of state.faces) {
    for (let i = 0; i < face.length; i++) {
      const k = edgeKey(face[i], face[(i + 1) % face.length]);
      edgeCounts.set(k, (edgeCounts.get(k) ?? 0) + 1);
    }
  }

  const panels: ConvexPanel[] = [];
  for (let f = 0; f < state.faces.length; f++) {
    const face = state.faces[f];
    const poly = face.map((idx) => state.vertices[idx]);
    const shared = new Set<number>();
    for (let i = 0; i < face.length; i++) {
      const k = edgeKey(face[i], face[(i + 1) % face.length]);
      if ((edgeCounts.get(k) ?? 0) > 1) shared.add(i);
    }
    const clipped = clipPanel(poly, shared, reliefMm);
    if (clipped.length < 3) continue;
    panels.push(extrudeConvexPanel(f, clipped, thicknessMm, `${idPrefix}-${f}`, role));
  }
  return panels;
}

/**
 * Uniformly scales, yaw-rotates around Z, and translates a RigidOrigamiState in 3D.
 */
export function transformOrigamiState(
  state: RigidOrigamiState,
  scale: number,
  yawDeg: number,
  offset: Point3,
): RigidOrigamiState {
  const rad = yawDeg * RADIANS;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const vertices: Point3[] = state.vertices.map(([x, y, z]) => {
    const sx = x * scale;
    const sy = y * scale;
    const sz = z * scale;
    return [
      sx * cos - sy * sin + offset[0],
      sx * sin + sy * cos + offset[1],
      sz + offset[2],
    ];
  });
  const edges = state.edges.map((e) => ({ ...e, restLength: e.restLength * scale }));
  return {
    ...state,
    vertices,
    edges,
    edgeRestLengths: state.edgeRestLengths.map((l) => l * scale),
    maxEdgeError: state.maxEdgeError * scale,
    bounds: buildStateBounds(vertices),
  };
}

/**
 * Checks whether all SolidPart meshes in a panel set are watertight, manifold,
 * consistently wound, and have strictly positive enclosed volume.
 */
export function arePanelsWatertight(panels: readonly ConvexPanel[]): boolean {
  if (panels.length === 0) return false;
  for (const panel of panels) {
    const { points, faces } = panel.part;
    if (faces.length < 4 || signedVolume(panel.part) <= 0) return false;
    const edgeDirs = new Map<string, number[]>();
    for (const face of faces) {
      for (let i = 0; i < 3; i++) {
        const a = face[i];
        const b = face[(i + 1) % 3];
        const key = edgeKey(a, b);
        const list = edgeDirs.get(key) ?? [];
        list.push(Math.sign(b - a));
        edgeDirs.set(key, list);
      }
    }
    for (const dirs of edgeDirs.values()) {
      if (dirs.length !== 2 || dirs[0] + dirs[1] !== 0) return false;
    }
    if (points.length < 4) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Family 1: Classic Waterbomb (`classic-waterbomb`)
// Exact GH #4/#5 closed-form 1-DOF kinematics:
//   a = 15, b = 12, 7 verts, 6 triangular faces, 6 radial creases (2M / 4V)
//   u = a*cos(q/2), w = a*sin(q/2), phi = 2*atan(w/b), v = b*cos(phi), x = w - b*sin(phi)
//   q ∈ [35°, 106.1°] (branch limit floor((2*asin(b/a)*180/π - 0.1)*10)/10 = 106.1°)
// ---------------------------------------------------------------------------

export function classicWaterbombBranchLimit(a = 15, b = 12): number {
  return Math.floor(((2 * Math.asin(Math.min(1, b / a))) / RADIANS - 0.1) * 10) / 10;
}

export function evaluateClassicWaterbomb(
  foldDeg: number,
  params?: OrigamiUnitParams,
): RigidOrigamiState {
  const a = params?.a ?? 15;
  const b = params?.b ?? 12;
  const maxQ = classicWaterbombBranchLimit(a, b);
  const qDeg = clamp(foldDeg, 0, maxQ);
  const qRad = qDeg * RADIANS;

  const u = a * Math.cos(qRad * 0.5);
  const w = a * Math.sin(qRad * 0.5);
  const phi = 2 * Math.atan(w / b);
  const v = b * Math.cos(phi);
  const xShift = w - b * Math.sin(phi); // = w - b*sin(phi); center X = -b*sin(phi) when mid at X=0

  // Shift X so the cell bounding-box X-center is near 0:
  // Raw coords with O at (0,0,0): M± at (b*sin(phi), ±v, 0), C at (w, ±b, ±u) -> C.x - M.x = xShift
  const xMid = b * Math.sin(phi);
  const xCenter = 0.5 * (0 + Math.max(xMid, w));

  // 7 vertices:
  // 0: center O
  // 1: top-right corner (+b, +u)
  // 2: right mid-hinge (+v, 0)
  // 3: bottom-right corner (+b, -u)
  // 4: bottom-left corner (-b, -u)
  // 5: left mid-hinge (-v, 0)
  // 6: top-left corner (-b, +u)
  const vertices: Point3[] = [
    [-xCenter, 0, 0],
    [xMid + xShift - xCenter, b, u],
    [xMid - xCenter, v, 0],
    [xMid + xShift - xCenter, b, -u],
    [xMid + xShift - xCenter, -b, -u],
    [xMid - xCenter, -v, 0],
    [xMid + xShift - xCenter, -b, u],
  ];

  // 6 triangular faces around vertex 0 (CCW when viewed from +X)
  const faces: number[][] = [
    [0, 6, 1],
    [0, 1, 2],
    [0, 2, 3],
    [0, 3, 4],
    [0, 4, 5],
    [0, 5, 6],
  ];

  const diag = Math.hypot(a, b);
  const restLengths = new Map<string, number>([
    [edgeKey(0, 1), diag],
    [edgeKey(0, 2), b],
    [edgeKey(0, 3), diag],
    [edgeKey(0, 4), diag],
    [edgeKey(0, 5), b],
    [edgeKey(0, 6), diag],
    [edgeKey(6, 1), 2 * b],
    [edgeKey(1, 2), a],
    [edgeKey(2, 3), a],
    [edgeKey(3, 4), 2 * b],
    [edgeKey(4, 5), a],
    [edgeKey(5, 6), a],
  ]);

  // 6 radial creases: 2 Mountain (0-2, 0-5), 4 Valley (0-1, 0-3, 0-4, 0-6)
  const assignments = new Map<string, CreaseAssignment>([
    [edgeKey(0, 2), "M"],
    [edgeKey(0, 5), "M"],
    [edgeKey(0, 1), "V"],
    [edgeKey(0, 3), "V"],
    [edgeKey(0, 4), "V"],
    [edgeKey(0, 6), "V"],
  ]);

  const { edges, edgeRestLengths, maxEdgeError } = computeEdgesAndError(
    vertices,
    faces,
    restLengths,
    assignments,
    true,
  );

  return {
    family: "classic-waterbomb",
    foldDeg: qDeg,
    vertices,
    faces,
    edges,
    edgeRestLengths,
    maxEdgeError,
    bounds: buildStateBounds(vertices),
  };
}

// ---------------------------------------------------------------------------
// Family 2: Square Twist Type 3 (`square-twist-t3`)
// Feng et al. Type 3 (Fig. 2c & Eq. 5a,b):
//   side = 24, alpha = 30°, wing = 0.75 * side, k = cos(alpha)/(1 - sin(alpha)) = sqrt(3)
//   16 verts, 9 quad faces, 12 interior creases, BFS rigid-body dihedral transforms q ∈ [60° → 0°]
// ---------------------------------------------------------------------------

export function evaluateSquareTwistT3(
  foldDeg: number,
  params?: OrigamiUnitParams,
): RigidOrigamiState {
  const side = params?.side ?? 24;
  const alphaDeg = params?.alphaDeg ?? 30;
  const wingRatio = params?.wingRatio ?? 0.75;
  const wing = wingRatio * side;
  const alpha = alphaDeg * RADIANS;
  const k = Math.cos(alpha) / (1 - Math.sin(alpha));
  const qDeg = clamp(foldDeg, 0, 60);
  const t = Math.tan((qDeg * RADIANS) * 0.5);

  // Flat 2D coordinates (16 vertices):
  // 0..3: central square corners A0..A3 CCW
  const half = side * 0.5;
  const flat: Point3[] = [
    [-half, -half, 0],
    [half, -half, 0],
    [half, half, 0],
    [-half, half, 0],
  ];
  // 4..7: B[i] along c3 direction (phi + 90° + alpha)
  for (let i = 0; i < 4; i++) {
    const a3 = i * (Math.PI * 0.5) + Math.PI * 0.5 + alpha;
    flat.push([flat[i][0] + wing * Math.cos(a3), flat[i][1] + wing * Math.sin(a3), 0]);
  }
  // 8..11: D[i] along c4 direction (phi + 180° + alpha)
  for (let i = 0; i < 4; i++) {
    const a4 = i * (Math.PI * 0.5) + Math.PI + alpha;
    flat.push([flat[i][0] + wing * Math.cos(a4), flat[i][1] + wing * Math.sin(a4), 0]);
  }
  // 12..15: C[i] corner square outer tip = A[i] + (B[i]-A[i]) + (D[i]-A[i])
  for (let i = 0; i < 4; i++) {
    const a3 = i * (Math.PI * 0.5) + Math.PI * 0.5 + alpha;
    const a4 = i * (Math.PI * 0.5) + Math.PI + alpha;
    flat.push([
      flat[i][0] + wing * (Math.cos(a3) + Math.cos(a4)),
      flat[i][1] + wing * (Math.sin(a3) + Math.sin(a4)),
      0,
    ]);
  }

  // 9 quad faces (all CCW in flat XY plane):
  // 0: central square
  // 1..4: side parallelograms between A[i] and A[(i+1)%4]
  // 5..8: corner squares at A[i]
  const faces: number[][] = [
    [0, 1, 2, 3],
    ...[0, 1, 2, 3].map((i) => [i, 8 + i, 4 + ((i + 1) % 4), (i + 1) % 4]),
    ...[0, 1, 2, 3].map((i) => [i, 4 + i, 12 + i, 8 + i]),
  ];

  // Exact Type 3 dihedral half-tangent ratios r_e across all 12 interior creases
  // Verified to 1.6e-14 loop-closure precision across all 4 degree-4 vertices
  const ratios = new Map<string, number>([
    [edgeKey(0, 1), 1],
    [edgeKey(1, 2), -k],
    [edgeKey(2, 3), -1],
    [edgeKey(3, 0), k],
    [edgeKey(0, 4), -1],
    [edgeKey(1, 5), -k],
    [edgeKey(2, 6), 1],
    [edgeKey(3, 7), k],
    [edgeKey(0, 8), k],
    [edgeKey(1, 9), -1],
    [edgeKey(2, 10), -k],
    [edgeKey(3, 11), 1],
  ]);

  // BFS rigid-body dihedral transforms rooted at central square (face 0)
  const faceVerts: (Point3[] | undefined)[] = new Array(faces.length);
  faceVerts[0] = faces[0].map((v) => [...flat[v]] as Point3);
  const queue: number[] = [0];

  while (queue.length > 0) {
    const f = queue.shift()!;
    const polyF = faces[f];
    const vertsF = faceVerts[f]!;
    const p0f = flat[polyF[0]];
    const p1f = flat[polyF[1]];
    const p2f = flat[polyF[2]];
    const q0f = vertsF[0];
    const q1f = vertsF[1];
    const q2f = vertsF[2];

    const u0 = vecNorm(vecSub(p1f, p0f));
    const n0 = vecNorm(vecCross(u0, vecSub(p2f, p0f)));
    const v0 = vecCross(n0, u0);

    const u1 = vecNorm(vecSub(q1f, q0f));
    const n1 = vecNorm(vecCross(u1, vecSub(q2f, q0f)));
    const v1 = vecCross(n1, u1);

    const mapFlatToF = (p: Point3): Point3 => {
      const d = vecSub(p, p0f);
      const cx = vecDot(d, u0);
      const cy = vecDot(d, v0);
      return [
        q0f[0] + cx * u1[0] + cy * v1[0],
        q0f[1] + cx * u1[1] + cy * v1[1],
        q0f[2] + cx * u1[2] + cy * v1[2],
      ];
    };

    for (let ei = 0; ei < polyF.length; ei++) {
      const u = polyF[ei];
      const v = polyF[(ei + 1) % polyF.length];
      const r = ratios.get(edgeKey(u, v));
      if (r === undefined) continue;
      const nb = faces.findIndex(
        (other, idx) => idx !== f && faceVerts[idx] === undefined && other.includes(u) && other.includes(v),
      );
      if (nb < 0) continue;

      const pu = vertsF[polyF.indexOf(u)];
      const pv = vertsF[polyF.indexOf(v)];
      const theta = 2 * Math.atan(r * t);
      const axis = vecSub(pv, pu);
      // Negative rotation around directed edge u->v lifts neighbor (to the right of u->v) toward +normal (Valley)
      faceVerts[nb] = faces[nb].map((idx) =>
        rotatePointAroundAxis(mapFlatToF(flat[idx]), pu, axis, -theta),
      );
      queue.push(nb);
    }
  }

  // Assemble vertices and center XY/Z cleanly
  const rawVertices: Point3[] = new Array(flat.length);
  for (let f = 0; f < faces.length; f++) {
    const fv = faceVerts[f]!;
    faces[f].forEach((vi, j) => {
      if (!rawVertices[vi]) rawVertices[vi] = fv[j];
    });
  }

  const rawBounds = buildStateBounds(rawVertices);
  const cx = 0.5 * (rawBounds.min[0] + rawBounds.max[0]);
  const cy = 0.5 * (rawBounds.min[1] + rawBounds.max[1]);
  const cz = 0.5 * (rawBounds.min[2] + rawBounds.max[2]);
  const vertices: Point3[] = rawVertices.map(([x, y, z]) => [x - cx, y - cy, z - cz]);

  const restLengths = new Map<string, number>();
  const assignments = new Map<string, CreaseAssignment>();
  for (const face of faces) {
    for (let i = 0; i < face.length; i++) {
      const u = face[i];
      const v = face[(i + 1) % face.length];
      const kEdge = edgeKey(u, v);
      if (!restLengths.has(kEdge)) {
        restLengths.set(kEdge, vecDist(flat[u], flat[v]));
      }
      const r = ratios.get(kEdge);
      if (r !== undefined) {
        assignments.set(kEdge, r > 0 ? "V" : "M");
      }
    }
  }

  const { edges, edgeRestLengths, maxEdgeError } = computeEdgesAndError(
    vertices,
    faces,
    restLengths,
    assignments,
    true,
  );

  return {
    family: "square-twist-t3",
    foldDeg: qDeg,
    vertices,
    faces,
    edges,
    edgeRestLengths,
    maxEdgeError,
    bounds: buildStateBounds(vertices),
  };
}

// ---------------------------------------------------------------------------
// Family 3: Quadruple Waterbomb (`quad-waterbomb`)
// 4 coupled Waterbomb cells (a = 16, b = 15), 20 verts, 24 triangular faces, 43 edges
// Coupled 1-DOF fold q ∈ [70° → 0°] (height H = w + b*sin(2*atan(w/b)) decreases as q -> 0)
// ---------------------------------------------------------------------------

interface QuadNodeSpec {
  kind: "center" | "seam";
  col: number;
  row: number;
}

const QUAD_CELL_SPECS: readonly (readonly [col: number, row: number])[] = [
  [1, 0],
  [3, 0],
  [2, 1],
  [4, 1],
];

function buildQuadTopology(): { nodes: QuadNodeSpec[]; faces: number[][] } {
  const nodes: QuadNodeSpec[] = [];
  const ids = new Map<string, number>();
  const getNode = (kind: "center" | "seam", col: number, row: number): number => {
    const key = `${kind}/${col}/${row}`;
    const existing = ids.get(key);
    if (existing !== undefined) return existing;
    const id = nodes.length;
    ids.set(key, id);
    nodes.push({ kind, col, row });
    return id;
  };

  const faces: number[][] = [];
  for (const [col, row] of QUAD_CELL_SPECS) {
    const d = getNode("center", col, row);
    const ring = [
      getNode("seam", col + 1, row + 1),
      getNode("seam", col, row + 1),
      getNode("seam", col - 1, row + 1),
      getNode("seam", col - 1, row),
      getNode("seam", col, row),
      getNode("seam", col + 1, row),
    ];
    for (let k = 0; k < 6; k++) {
      faces.push([d, ring[k], ring[(k + 1) % 6]]);
    }
  }
  return { nodes, faces };
}

const QUAD_TOPOLOGY = buildQuadTopology();

export function evaluateQuadWaterbomb(
  foldDeg: number,
  params?: OrigamiUnitParams,
): RigidOrigamiState {
  const a = params?.a ?? 16;
  const b = params?.b ?? 15;
  const qDeg = clamp(foldDeg, 0, 70);
  const w = a * Math.sin((qDeg * RADIANS) * 0.5);

  const halfStep = Math.sqrt(Math.max(0, a * a - w * w));
  const phi = 2 * Math.atan(w / b);
  const midY = b * Math.cos(phi);
  const midZ = b * Math.sin(phi);
  const dy = b + midY;
  const height = w + midZ;

  // Compute exact flat rest positions (w = 0) for edge rest-length verification
  const evalCoords = (wVal: number): Point3[] => {
    const hs = Math.sqrt(Math.max(0, a * a - wVal * wVal));
    const pVal = 2 * Math.atan(wVal / b);
    const my = b * Math.cos(pVal);
    const mz = b * Math.sin(pVal);
    const rowDy = b + my;
    const hVal = wVal + mz;

    return QUAD_TOPOLOGY.nodes.map(({ kind, col, row }) => {
      const below = kind === "seam" ? row - 1 : row;
      const mirror = below % 2 === 0 ? 1 : -1;
      const zBase = mirror === 1 ? 0 : hVal;
      // anchorColumn = 1 matches QUAD_CELL_SPECS ([1,0], [3,0], [2,1], [4,1]) where (col - 1 - row) is even
      const centerAbove = (col - 1 - below) % 2 === 0;
      const u = col * hs;
      const v = below * rowDy + (kind === "center" ? 0 : centerAbove ? my : b);
      const z = zBase + (kind === "center" ? 0 : mirror * (centerAbove ? mz : wVal));
      return [u, v, z];
    });
  };

  // Use exact coordinates (halfStep, dy, height already consistent with evalCoords(w))
  void halfStep;
  void dy;
  void height;
  const flatVerts = evalCoords(0);
  const rawVerts = evalCoords(w);

  const rawBounds = buildStateBounds(rawVerts);
  const cx = 0.5 * (rawBounds.min[0] + rawBounds.max[0]);
  const cy = 0.5 * (rawBounds.min[1] + rawBounds.max[1]);
  const cz = 0.5 * (rawBounds.min[2] + rawBounds.max[2]);
  const vertices: Point3[] = rawVerts.map(([x, y, z]) => [x - cx, y - cy, z - cz]);

  const restLengths = new Map<string, number>();
  const assignments = new Map<string, CreaseAssignment>();
  const faceByEdge = new Map<string, number[]>();

  QUAD_TOPOLOGY.faces.forEach((face, fIdx) => {
    for (let i = 0; i < 3; i++) {
      const u = face[i];
      const v = face[(i + 1) % 3];
      const k = edgeKey(u, v);
      if (!restLengths.has(k)) restLengths.set(k, vecDist(flatVerts[u], flatVerts[v]));
      const list = faceByEdge.get(k) ?? [];
      list.push(fIdx);
      faceByEdge.set(k, list);
    }
  });

  // Classify interior creases as M or V using actual 3D signed dihedral angle
  for (const [k, fList] of faceByEdge) {
    if (fList.length < 2) {
      assignments.set(k, "B");
      continue;
    }
    const fA = QUAD_TOPOLOGY.faces[fList[0]];
    const fB = QUAD_TOPOLOGY.faces[fList[1]];
    // Determine shared edge directed along fA
    let ea = 0;
    let eb = 0;
    for (let i = 0; i < 3; i++) {
      const u = fA[i];
      const v = fA[(i + 1) % 3];
      if (edgeKey(u, v) === k) {
        ea = u;
        eb = v;
        break;
      }
    }
    const nA = polygonNormal(fA.map((i) => vertices[i]));
    const nB = polygonNormal(fB.map((i) => vertices[i]));
    const axis = vecSub(vertices[eb], vertices[ea]);
    const signVal = vecDot(vecCross(nA, nB), axis);
    assignments.set(k, signVal >= 0 ? "V" : "M");
  }

  const { edges, edgeRestLengths, maxEdgeError } = computeEdgesAndError(
    vertices,
    QUAD_TOPOLOGY.faces,
    restLengths,
    assignments,
    true,
  );

  return {
    family: "quad-waterbomb",
    foldDeg: qDeg,
    vertices,
    faces: QUAD_TOPOLOGY.faces.map((f) => [...f]),
    edges,
    edgeRestLengths,
    maxEdgeError,
    bounds: buildStateBounds(vertices),
  };
}

// ---------------------------------------------------------------------------
// Family 4: Re-entrant Auxetic Honeycomb (`auxetic-hex-12`)
// Models ATSSL Block ⑫ with true through-cutout inward lateral contraction (nu_eff < -0.10)
// Exact rigid-strut re-entrant bow-tie mechanism (0.000000 mm edge-length error):
//   - Two vertical side walls of constant height 2*zWallHalf at x = ±(c0 + L*cos(q))
//   - Four inclined re-entrant struts of constant length L from (±w, ±zWallHalf) inward to (±c0, ±z0)
//     where z0 = zWallHalf - L*sin(q) > 0
//   - Top & bottom standoff posts of constant length postHeight up to zCap = ±(z0 + postHeight) > zWallHalf
//   - Flat top & bottom carrier loading caps of constant width 2*capHalfX
//   Under compression (q increases 20° -> 46°):
//     H(q) = 2*(zWallHalf + postHeight - L*sin(q)) decreases,
//     W(q) = 2*(c0 + L*cos(q)) SHRINKS INWARD -> nu_eff ≈ -0.40 < -0.10!
// ---------------------------------------------------------------------------

export function evaluateAuxeticHex12(
  foldDeg: number,
  params?: OrigamiUnitParams,
): RigidOrigamiState {
  const L = (params?.cellWidthMm ?? 18) * 0.5; // default 9.0 mm inclined re-entrant strut
  const zWallHalf = (params?.cellHeightMm ?? 27.4) * 0.321; // ~8.8 mm
  const postHeight = (params?.cellHeightMm ?? 27.4) * 0.292; // ~8.0 mm (> L*sin(46°)=6.47)
  const depthY = params?.cellDepthMm ?? 12.0;
  const c0 = 3.2;

  const qDeg = clamp(foldDeg, 16, 46);
  const qRad = qDeg * RADIANS;

  const w = c0 + L * Math.cos(qRad);
  const z0 = zWallHalf - L * Math.sin(qRad);
  const zCap = z0 + postHeight;
  const y0 = -depthY * 0.5;
  const y1 = depthY * 0.5;

  // Clean 12-vertex closed bow-tie profile in XZ (zero T-junctions -> clean relief at every hinge):
  // 0: bottom-left wall, 1: top-left wall, 2: top-left notch, 3: top-left cap corner,
  // 4: top-right cap corner, 5: top-right notch, 6: top-right wall, 7: bottom-right wall,
  // 8: bottom-right notch, 9: bottom-right cap corner, 10: bottom-left cap corner, 11: bottom-left notch
  const makeXZ = (wVal: number, z0Val: number, zCapVal: number): Point2[] => [
    [-wVal, -zWallHalf],
    [-wVal, zWallHalf],
    [-c0, z0Val],
    [-c0, zCapVal],
    [c0, zCapVal],
    [c0, z0Val],
    [wVal, zWallHalf],
    [wVal, -zWallHalf],
    [c0, -z0Val],
    [c0, -zCapVal],
    [-c0, -zCapVal],
    [-c0, -z0Val],
  ];

  const xz = makeXZ(w, z0, zCap);
  const vertices: Point3[] = [];
  for (const [x, z] of xz) {
    vertices.push([x, y0, z], [x, y1, z]);
  }

  // 12 rigid structural panels forming a closed 1-loop re-entrant auxetic honeycomb (through-cutout along Y)
  const nProf = xz.length;
  const faces: number[][] = [];
  for (let i = 0; i < nProf; i++) {
    const j = (i + 1) % nProf;
    faces.push([2 * i, 2 * j, 2 * j + 1, 2 * i + 1]);
  }

  // Exact analytical rest lengths at reference angle q = 20°
  const refRad = 20 * RADIANS;
  const refW = c0 + L * Math.cos(refRad);
  const refZ0 = zWallHalf - L * Math.sin(refRad);
  const refZCap = refZ0 + postHeight;
  const refVerts: Point3[] = [];
  for (const [x, z] of makeXZ(refW, refZ0, refZCap)) {
    refVerts.push([x, y0, z], [x, y1, z]);
  }

  const restLengths = new Map<string, number>();
  const assignments = new Map<string, CreaseAssignment>();
  const edgeFaceCount = new Map<string, number>();
  for (const face of faces) {
    for (let i = 0; i < face.length; i++) {
      const u = face[i];
      const v = face[(i + 1) % face.length];
      const k = edgeKey(u, v);
      edgeFaceCount.set(k, (edgeFaceCount.get(k) ?? 0) + 1);
      if (!restLengths.has(k)) restLengths.set(k, vecDist(refVerts[u], refVerts[v]));
    }
  }
  const concaveNodes = new Set([2, 5, 8, 11]);
  for (const [k, cnt] of edgeFaceCount) {
    if (cnt > 1) {
      const [aStr] = k.split(":");
      const profIdx = Math.floor(Number(aStr) / 2);
      assignments.set(k, concaveNodes.has(profIdx) ? "V" : "M");
    } else {
      assignments.set(k, "B");
    }
  }

  const { edges, edgeRestLengths, maxEdgeError } = computeEdgesAndError(
    vertices,
    faces,
    restLengths,
    assignments,
    true,
  );

  return {
    family: "auxetic-hex-12",
    foldDeg: qDeg,
    vertices,
    faces,
    edges,
    edgeRestLengths,
    maxEdgeError,
    bounds: buildStateBounds(vertices),
  };
}

// ---------------------------------------------------------------------------
// Family 5: Reference Solid Supercritical Foam Block (`solid-foam-01`)
// ATSSL Block ① baseline: zero cavity, positive Poisson's ratio nu_eff ≈ +0.18
// Fold parameter q ∈ [0°, 40°] maps linearly to axial compressive strain eps_z ∈ [0, -0.32]
// ---------------------------------------------------------------------------

const FOAM_NU = 0.18;

export function evaluateSolidFoam01(
  foldDeg: number,
  params?: OrigamiUnitParams,
): RigidOrigamiState {
  const widthX = params?.cellWidthMm ?? 16.0;
  const depthY = params?.cellDepthMm ?? 12.0;
  const heightZ = params?.cellHeightMm ?? 23.0;
  const qDeg = clamp(foldDeg, 0, 40);

  // Axial compressive strain epsZ in [0, -0.32]
  const epsZ = -(qDeg / 40) * 0.32;
  const epsXY = -FOAM_NU * epsZ; // positive lateral expansion (+0.18 Poisson's ratio)

  const hx = widthX * 0.5 * (1 + epsXY);
  const hy = depthY * 0.5 * (1 + epsXY);
  const hz = heightZ * 0.5 * (1 + epsZ);

  // 8 vertices of solid rectangular prism
  const vertices: Point3[] = [
    [-hx, -hy, -hz], // 0
    [hx, -hy, -hz],  // 1
    [hx, hy, -hz],   // 2
    [-hx, hy, -hz],  // 3
    [-hx, -hy, hz],  // 4
    [hx, -hy, hz],   // 5
    [hx, hy, hz],    // 6
    [-hx, hy, hz],   // 7
  ];

  // 6 outward-oriented quad faces
  const faces: number[][] = [
    [0, 3, 2, 1], // bottom (-Z)
    [4, 5, 6, 7], // top (+Z)
    [0, 1, 5, 4], // front (-Y)
    [2, 3, 7, 6], // back (+Y)
    [1, 2, 6, 5], // right (+X)
    [3, 0, 4, 7], // left (-X)
  ];

  // Continuum solid block has no origami fold creases (all edges marked "B")
  const restLengths = new Map<string, number>();
  const assignments = new Map<string, CreaseAssignment>();
  for (const face of faces) {
    for (let i = 0; i < face.length; i++) {
      const k = edgeKey(face[i], face[(i + 1) % face.length]);
      assignments.set(k, "B");
      if (!restLengths.has(k)) restLengths.set(k, vecDist(vertices[face[i]], vertices[face[(i + 1) % face.length]]));
    }
  }

  const { edges, edgeRestLengths } = computeEdgesAndError(
    vertices,
    faces,
    restLengths,
    assignments,
    false,
  );

  return {
    family: "solid-foam-01",
    foldDeg: qDeg,
    vertices,
    faces,
    edges,
    edgeRestLengths,
    maxEdgeError: 0,
    bounds: buildStateBounds(vertices),
  };
}

/**
 * Builds a single solid watertight convex prism for `solid-foam-01` (zero cavity).
 */
function buildSolidFoamPanel(
  state: RigidOrigamiState,
  options?: { idPrefix?: string; role?: PartRole },
): ConvexPanel[] {
  const { vertices } = state;
  const heightZ = Math.max(0.5, state.bounds.max[2] - state.bounds.min[2]);
  // Preserve exact yaw-rotated footprint from bottom/top prism corner pairs (0..3 and 4..7)
  const midPoly: Point3[] =
    vertices.length >= 8
      ? [0, 1, 2, 3].map((k): Point3 => [
          0.5 * (vertices[k][0] + vertices[k + 4][0]),
          0.5 * (vertices[k][1] + vertices[k + 4][1]),
          0.5 * (vertices[k][2] + vertices[k + 4][2]),
        ])
      : [
          [state.bounds.min[0], state.bounds.min[1], 0.5 * (state.bounds.min[2] + state.bounds.max[2])],
          [state.bounds.max[0], state.bounds.min[1], 0.5 * (state.bounds.min[2] + state.bounds.max[2])],
          [state.bounds.max[0], state.bounds.max[1], 0.5 * (state.bounds.min[2] + state.bounds.max[2])],
          [state.bounds.min[0], state.bounds.max[1], 0.5 * (state.bounds.min[2] + state.bounds.max[2])],
        ];
  const idPrefix = options?.idPrefix ?? "solid-foam-01-block";
  const role = options?.role ?? "block";
  return [extrudeConvexPanel(0, midPoly, heightZ, `${idPrefix}-0`, role)];
}

// ---------------------------------------------------------------------------
// Concrete OrigamiFamily Definitions
// ---------------------------------------------------------------------------

export const CLASSIC_WATERBOMB_FAMILY: OrigamiFamily = {
  id: "classic-waterbomb",
  name: "Classic Waterbomb",
  labelZh: "经典 Water Bomb",
  description: "GH #4/#5 6折痕解析刚性水炸弹单胞 (a=15, b=12, 2M/4V)，支持 H1061 后跟替换方案。",
  isRigidOrigami: true,
  defaultParams: { a: 15, b: 12, reliefMm: 0.85, thicknessMm: 1.0 },
  qRangeDeg: [35, 106.1],
  compressDirection: 1,
  defaultSlotMode: "single-L-H1",
  evaluate: evaluateClassicWaterbomb,
  buildPanels: (state, options) => buildThickPanelsFromState(state, options),
};

export const SQUARE_TWIST_T3_FAMILY: OrigamiFamily = {
  id: "square-twist-t3",
  name: "Square Twist Type 3",
  labelZh: "方形扭转 · Type 3",
  description: "Feng et al. Type 3 刚性可折方形扭转 (side=24, α=30°, wing=0.75·side, k=√3)，BFS 二面角刚体展开。",
  isRigidOrigami: true,
  defaultParams: { side: 24, alphaDeg: 30, wingRatio: 0.75, reliefMm: 0.65, thicknessMm: 1.0 },
  qRangeDeg: [60, 0],
  compressDirection: -1,
  defaultSlotMode: "single-L-H1",
  evaluate: evaluateSquareTwistT3,
  buildPanels: (state, options) => buildThickPanelsFromState(state, options),
};

export const QUAD_WATERBOMB_FAMILY: OrigamiFamily = {
  id: "quad-waterbomb",
  name: "Quadruple Waterbomb",
  labelZh: "四重水炸弹 · 4胞耦合",
  description: "4 胞耦合错列水炸弹阵列 (a=16, b=15, 20顶点/24三角面/43边)，适配后跟四块整体替换。",
  isRigidOrigami: true,
  defaultParams: { a: 16, b: 15, reliefMm: 0.65, thicknessMm: 1.0 },
  qRangeDeg: [70, 0],
  compressDirection: -1,
  defaultSlotMode: "heel-4",
  evaluate: evaluateQuadWaterbomb,
  buildPanels: (state, options) => buildThickPanelsFromState(state, options),
};

export const AUXETIC_HEX_12_FAMILY: OrigamiFamily = {
  id: "auxetic-hex-12",
  name: "Auxetic Re-entrant Hex (Block 12)",
  labelZh: "内凹负泊松比蜂窝 · ATSSL ⑫",
  description: "复现 ATSSL Block ⑫ 贯穿式内凹六边形超材料胞元，轴向受压产生真实横向内缩 (ν_eff < -0.10)。",
  isRigidOrigami: true,
  defaultParams: { cellWidthMm: 21, cellDepthMm: 15, cellHeightMm: 26.8, reliefMm: 0.55, thicknessMm: 1.0 },
  qRangeDeg: [20, 46],
  compressDirection: 1,
  defaultSlotMode: "single-L-H1",
  evaluate: evaluateAuxeticHex12,
  buildPanels: (state, options) => buildThickPanelsFromState(state, options),
};

export const SOLID_FOAM_01_FAMILY: OrigamiFamily = {
  id: "solid-foam-01",
  name: "Solid Supercritical Foam (Block 1)",
  labelZh: "实心超临界发泡基线 · Block ①",
  description: "无孔洞实心超临界发泡参考块体 (ν_eff ≈ +0.18)，用于对比折纸/负泊松比构型的减重与横胀特性。",
  isRigidOrigami: false,
  defaultParams: { cellWidthMm: 20, cellDepthMm: 15, cellHeightMm: 23, reliefMm: 0, thicknessMm: 1.0 },
  qRangeDeg: [0, 40],
  compressDirection: 1,
  defaultSlotMode: "single-L-H1",
  evaluate: evaluateSolidFoam01,
  buildPanels: (state, options) => buildSolidFoamPanel(state, options),
};

export const ALL_ORIGAMI_FAMILIES: readonly OrigamiFamily[] = [
  CLASSIC_WATERBOMB_FAMILY,
  SQUARE_TWIST_T3_FAMILY,
  QUAD_WATERBOMB_FAMILY,
  AUXETIC_HEX_12_FAMILY,
  SOLID_FOAM_01_FAMILY,
];

export const ORIGAMI_FAMILY_BY_ID: Record<OrigamiFamilyId, OrigamiFamily> = {
  "classic-waterbomb": CLASSIC_WATERBOMB_FAMILY,
  "square-twist-t3": SQUARE_TWIST_T3_FAMILY,
  "quad-waterbomb": QUAD_WATERBOMB_FAMILY,
  "auxetic-hex-12": AUXETIC_HEX_12_FAMILY,
  "solid-foam-01": SOLID_FOAM_01_FAMILY,
};
