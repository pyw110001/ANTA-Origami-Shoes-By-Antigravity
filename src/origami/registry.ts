import type { Point2, Point3 } from "../design.ts";
import type { PartRole, SolidPart } from "../solidMesh.ts";
import {
  ALL_ORIGAMI_FAMILIES,
  AUXETIC_HEX_12_FAMILY,
  CLASSIC_WATERBOMB_FAMILY,
  ORIGAMI_FAMILY_BY_ID,
  QUAD_WATERBOMB_FAMILY,
  SOLID_FOAM_01_FAMILY,
  SQUARE_TWIST_T3_FAMILY,
} from "./families.ts";
import type { SeatFitReport } from "./satContact.ts";

// ---------------------------------------------------------------------------
// Core Multi-Morphology Origami Types
// ---------------------------------------------------------------------------

export type OrigamiFamilyId =
  | "classic-waterbomb"
  | "square-twist-t3"
  | "quad-waterbomb"
  | "auxetic-hex-12"
  | "solid-foam-01";

export type CreaseAssignment = "M" | "V" | "B";

export interface OrigamiCrease {
  a: number;
  b: number;
  kind: CreaseAssignment;
  restLength: number;
  dihedralDeg?: number;
}

export interface OrigamiUnitParams {
  /** Classic / Quad Waterbomb longitudinal half-span (mm) */
  a?: number;
  /** Classic / Quad Waterbomb transverse half-span (mm) */
  b?: number;
  /** Square Twist central square side length (mm) */
  side?: number;
  /** Square Twist twist angle alpha (deg) */
  alphaDeg?: number;
  /** Square Twist wing-to-side ratio */
  wingRatio?: number;
  /** Panel wall thickness (mm) */
  thicknessMm?: number;
  /** Inward Sutherland-Hodgman hinge-relief setback (mm) */
  reliefMm?: number;
  /** Cell width along X for auxetic-hex-12 / solid-foam-01 (mm) */
  cellWidthMm?: number;
  /** Cell depth along Y for auxetic-hex-12 / solid-foam-01 (mm) */
  cellDepthMm?: number;
  /** Cell rest height along Z for auxetic-hex-12 / solid-foam-01 (mm) */
  cellHeightMm?: number;
}

export interface RigidOrigamiState {
  family: OrigamiFamilyId;
  foldDeg: number;
  vertices: Point3[];
  faces: number[][];
  edges: OrigamiCrease[];
  edgeRestLengths: number[];
  maxEdgeError: number;
  bounds: { min: Point3; max: Point3 };
}

export interface PanelPlane {
  /** Unit outward-pointing plane normal */
  normal: Point3;
  /** Plane offset d such that dot(normal, p) <= d inside the convex prism */
  offset: number;
}

export interface ConvexPanel {
  faceIndex: number;
  /** 3D clipped mid-plane polygon vertices in CCW order around `normal` */
  polygon: Point3[];
  /** Unit face normal */
  normal: Point3;
  /** Mid-plane polygon centroid (local frame origin for contact-slip tracking) */
  origin: Point3;
  /** Orthonormal tangent X in panel plane */
  uAxis: Point3;
  /** Orthonormal tangent Y in panel plane */
  vAxis: Point3;
  /** Panel thickness in mm */
  thickness: number;
  /** All 2*N convex prism corner vertices (bottom ring + top ring) */
  vertices: Point3[];
  /** Watertight outward-facing closed prism mesh compatible with viewer.ts */
  part: SolidPart;
  /** Convex half-space planes (top, bottom, + side planes) */
  planes: PanelPlane[];
  /** Unique 3D prism edges for SAT and exact polyhedral clearance */
  edges: readonly [Point3, Point3][];
  bounds: { min: Point3; max: Point3 };
}

export type HeelSlotMode = "single-L-H1" | "heel-4";

export interface OrigamiFamily {
  id: OrigamiFamilyId;
  name: string;
  labelZh: string;
  description: string;
  /** True for rigid-foldable / rigid-strut mechanisms; false for continuum foam baseline */
  isRigidOrigami: boolean;
  defaultParams: Required<Pick<OrigamiUnitParams, "thicknessMm" | "reliefMm">> & OrigamiUnitParams;
  /** [startDeg (rest/tall), endDeg (compressed/short)] */
  qRangeDeg: readonly [startDeg: number, endDeg: number];
  /** +1 if height decreases as q increases; -1 if height decreases as q decreases */
  compressDirection: 1 | -1;
  defaultSlotMode: HeelSlotMode;
  evaluate: (foldDeg: number, params?: OrigamiUnitParams) => RigidOrigamiState;
  buildPanels: (
    state: RigidOrigamiState,
    options?: { reliefMm?: number; thicknessMm?: number; idPrefix?: string; role?: PartRole },
  ) => ConvexPanel[];
}

// ---------------------------------------------------------------------------
// Hybrid Heel-Swap Configuration & Result Types (GH #5 Parity)
// ---------------------------------------------------------------------------

export interface HeelSwapConfig {
  enabled: boolean;
  family: OrigamiFamilyId;
  slotMode: HeelSlotMode;
  startDeg: number;
  reliefMm: number;
  yawDeg: number;
  dxMm: number;
  dyMm: number;
  thicknessMm: number;
  unitParams?: OrigamiUnitParams;
}

export type HeelContactKind =
  | "branch-limit"
  | "panel-sat"
  | "neighbor-block"
  | "central-spine"
  | "heel-transition"
  | "seat-boundary"
  | "stock-block";

export const HEEL_CONTACT_LABEL: Record<HeelContactKind, string> = {
  "branch-limit": "折展支路终点",
  "panel-sat": "面板首碰 (SAT)",
  "neighbor-block": "邻块接触",
  "central-spine": "侵入中央支撑带",
  "heel-transition": "端部过渡接触",
  "seat-boundary": "安装边界越界",
  "stock-block": "保留 v4 块接触",
};

export interface AuxeticMetrics {
  /** Longitudinal X strain in % (negative = inward auxetic contraction) */
  dxPct: number;
  /** Transverse Y strain in % (negative = inward auxetic contraction) */
  dyPct: number;
  /** Effective Poisson's ratio: -0.5 * (epsX + epsY) / epsZ (< 0 for auxetic) */
  nuEff: number;
}

export interface HeelSwapResult {
  config: HeelSwapConfig;
  /** Mounted thick-panel prisms ready for Three.js viewer.ts rendering */
  panels: SolidPart[];
  /** Full convex panel metadata (planes, edges, local frames) for overlays & cross-sections */
  convexPanels: ConvexPanel[];
  /** Cavity rest height matched by alignHeelModule (mm) */
  restHeightMm: number;
  /** Residual seating gap |Top + Bottom| at rest/current pose (mm, target ≤ 2e-5) */
  seatErrorMm: number;
  /** Peak tangential XY sliding displacement at carrier contacts (mm) */
  contactSlipMm: number;
  /** Minimum 3D polyhedral gap between disjoint origami panels (mm) */
  minGapMm: number;
  /** Exact 3D closest-point line segment for GapLine overlay */
  gapSegment: [Point3, Point3] | null;
  /** Maximum safe compression stroke before first of 7 contact modes (mm) */
  limitTravelMm: number;
  /** Classification of the limiting contact event (null if clear through horizon) */
  firstContactKind: HeelContactKind | null;
  /** 3D coordinates of the first limiting contact event */
  firstContactPoint: Point3 | null;
  /** Lateral expansion / auxetic contraction metrics */
  auxetic: AuxeticMetrics;
  /** Maximum rigid edge-length discrepancy across all edges (mm) */
  maxEdgeErrorMm: number;
  /** True iff all panel SolidParts are closed, manifold, outward-oriented with volume > 0 */
  watertight: boolean;
  /** IDs of v4 midsole blocks replaced by this origami module (e.g. ["L-H1"] or heel 4) */
  replacedBlockIds: string[];
  /** Current solved fold angle q (deg) */
  foldDeg: number;
  /** Uniform rest-calibrated scale factor */
  scale: number;
  /** Evaluated stroke depth (mm) */
  travelMm: number;
  /** 2D convex hull seat & central-spine clearance report */
  seatFit: SeatFitReport;
}

export interface HeelSweepCandidate {
  config: HeelSwapConfig;
  limitTravelMm: number;
  minGapMm: number;
  contactSlipMm: number;
  seatErrorMm: number;
  firstContactKind: HeelContactKind | null;
  auxetic: AuxeticMetrics;
  score: number;
}

export interface HeelPresetMeta {
  id: string;
  label: string;
  labelZh: string;
  description: string;
  config: HeelSwapConfig;
}

// ---------------------------------------------------------------------------
// Curated GH #4 / #5 & ATSSL Presets
// ---------------------------------------------------------------------------

/** Validated GH #5 Winner `H1061`: Classic Waterbomb replacing L-H1 */
export const H1061_PRESET: HeelSwapConfig = {
  enabled: true,
  family: "classic-waterbomb",
  slotMode: "single-L-H1",
  startDeg: 40,
  reliefMm: 0.85,
  yawDeg: 225,
  dxMm: 2,
  dyMm: 0,
  thicknessMm: 1.0,
};

/** GH #4 Feng et al. Square Twist Type 3 single-slot preset */
export const SQUARE_TWIST_PRESET: HeelSwapConfig = {
  enabled: true,
  family: "square-twist-t3",
  slotMode: "single-L-H1",
  startDeg: 55,
  reliefMm: 0.65,
  yawDeg: 20,
  dxMm: 0,
  dyMm: 0,
  thicknessMm: 1.0,
};

/** GH #4/#5 Quadruple Waterbomb 4-block heel pocket preset */
export const QUAD_HEEL_PRESET: HeelSwapConfig = {
  enabled: true,
  family: "quad-waterbomb",
  slotMode: "heel-4",
  startDeg: 65,
  reliefMm: 0.65,
  yawDeg: 0,
  dxMm: 0,
  dyMm: 0,
  thicknessMm: 1.0,
};

/** ATSSL Block ⑫ Re-entrant Auxetic Honeycomb (negative Poisson's ratio) */
export const AUXETIC_HEX_12_PRESET: HeelSwapConfig = {
  enabled: true,
  family: "auxetic-hex-12",
  slotMode: "single-L-H1",
  startDeg: 20,
  reliefMm: 0.95,
  yawDeg: -22,
  dxMm: 2,
  dyMm: 0,
  thicknessMm: 1.0,
};

/** ATSSL Block ① Solid Supercritical Foam Baseline (nu ≈ +0.18) */
export const SOLID_FOAM_01_PRESET: HeelSwapConfig = {
  enabled: true,
  family: "solid-foam-01",
  slotMode: "single-L-H1",
  startDeg: 0,
  reliefMm: 0,
  yawDeg: -22,
  dxMm: 2,
  dyMm: -2,
  thicknessMm: 1.0,
  unitParams: { cellWidthMm: 15, cellDepthMm: 11, cellHeightMm: 23 },
};

export const HEEL_SWAP_PRESETS: readonly HeelPresetMeta[] = [
  {
    id: "H1061",
    label: "H1061 · Classic Waterbomb",
    labelZh: "H1061 · 经典水炸弹后跟替换",
    description: "GH #5 验证优选方案 (40° / 0.85 mm / 225° / DX+2 mm)，替换 L-H1 并保留其余 13 块 v4 单元。",
    config: H1061_PRESET,
  },
  {
    id: "square-twist-t3",
    label: "Square Twist · Type 3",
    labelZh: "方形扭转 · Type 3 (L-H1)",
    description: "Feng et al. Type 3 刚性扭转折纸单胞 (side=24, α=30°, k=√3)。",
    config: SQUARE_TWIST_PRESET,
  },
  {
    id: "quad-heel",
    label: "Quad Waterbomb · 4-Block Heel",
    labelZh: "四重水炸弹 · 后跟四块整区替换",
    description: "4 胞耦合水炸弹阵列整体替换 L-H1/L-H2/M-H1/M-H2 后跟区。",
    config: QUAD_HEEL_PRESET,
  },
  {
    id: "auxetic-hex-12",
    label: "ATSSL Block ⑫ · Auxetic Hex",
    labelZh: "ATSSL ⑫ 内凹负泊松比蜂窝",
    description: "贯穿式内凹六边形超材料单胞，轴向受压呈现显著负泊松比内缩 (ν_eff < -0.10)。",
    config: AUXETIC_HEX_12_PRESET,
  },
  {
    id: "solid-foam-01",
    label: "ATSSL Block ① · Solid Foam",
    labelZh: "ATSSL ① 实心超临界发泡基线",
    description: "零孔洞实心发泡参照块体 (ν_eff ≈ +0.18)，用于基线刚度与横胀对照。",
    config: SOLID_FOAM_01_PRESET,
  },
];

// ---------------------------------------------------------------------------
// Origami Family Registry Exports
// ---------------------------------------------------------------------------

export const ORIGAMI_FAMILIES: readonly OrigamiFamily[] = ALL_ORIGAMI_FAMILIES;

export const ORIGAMI_FAMILY_MAP: Record<OrigamiFamilyId, OrigamiFamily> = ORIGAMI_FAMILY_BY_ID;

export function getOrigamiFamily(id: OrigamiFamilyId): OrigamiFamily {
  return ORIGAMI_FAMILY_MAP[id];
}

export {
  CLASSIC_WATERBOMB_FAMILY,
  SQUARE_TWIST_T3_FAMILY,
  QUAD_WATERBOMB_FAMILY,
  AUXETIC_HEX_12_FAMILY,
  SOLID_FOAM_01_FAMILY,
};

export type { Point2, Point3, SeatFitReport };
