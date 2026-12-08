import { clamp, type Point2, type Point3 } from "../design.ts";
import {
  imposedOffset,
  poseBlock,
  type Block,
  type SolidLoad,
  type SolidModel,
} from "../solid.ts";
import { PAD } from "../solidDesign.ts";
import { meshBounds, type SolidPart } from "../solidMesh.ts";
import { carrierFacets, facetsNear, spineContact, type CarrierFacet } from "../solidMount.ts";
import { orient } from "../trim.ts";
import {
  arePanelsWatertight,
  transformOrigamiState,
  vecAdd,
  vecDot,
  vecScale,
  vecSub,
} from "./families.ts";
import {
  getOrigamiFamily,
  type AuxeticMetrics,
  type ConvexPanel,
  type HeelContactKind,
  type HeelSwapConfig,
  type HeelSwapResult,
  type HeelSweepCandidate,
  type OrigamiFamily,
  type RigidOrigamiState,
} from "./registry.ts";
import {
  checkSeatFit,
  minPanelGap,
  panelIntersectsSolidPart,
  panelPenetrationSAT,
  type SeatFitReport,
} from "./satContact.ts";

const SEAT_TOLERANCE = 2e-7;
const EPS = 1e-7;

// ---------------------------------------------------------------------------
// Curved-Carrier Deck Representation (GH #5 Deck / DeckFace Parity)
// ---------------------------------------------------------------------------

interface CarrierDeck {
  facets: CarrierFacet[];
  /** Unique carrier triangle corner XY points inside the heel pocket for exact VerticalTop/Bottom rays */
  samplePoints: Point2[];
  lowerAt: (x: number, y: number) => number;
  upperAt: (x: number, y: number, travel: number) => number;
}

function findFacet(facets: readonly CarrierFacet[], x: number, y: number): CarrierFacet | undefined {
  const p: Point2 = [x, y];
  for (let i = 0; i < facets.length; i++) {
    const f = facets[i];
    const b = f.bounds;
    if (x < b.minX - EPS || x > b.maxX + EPS || y < b.minY - EPS || y > b.maxY + EPS) continue;
    const [r0, r1, r2] = f.ring;
    if (orient(r0, r1, p) >= -EPS && orient(r1, r2, p) >= -EPS && orient(r2, r0, p) >= -EPS) {
      return f;
    }
  }
  return undefined;
}

function buildCarrierDeck(model: SolidModel, load: SolidLoad, regionPoly: readonly Point2[]): CarrierDeck {
  const allFacets = carrierFacets(model.rows);
  const facets = facetsNear(allFacets, [...regionPoly], 4);

  // Deduplicate carrier triangle vertices for exact VerticalTop/VerticalBottom ray probing
  const uniqueMap = new Map<string, Point2>();
  for (const facet of facets) {
    for (const pt of facet.ring) {
      const k = `${Math.round(pt[0] * 1e5)}:${Math.round(pt[1] * 1e5)}`;
      if (!uniqueMap.has(k)) uniqueMap.set(k, pt);
    }
  }
  const samplePoints = [...uniqueMap.values()];

  const baryInterp = (
    facet: CarrierFacet,
    p: Point2,
    evalCorner: (pt: Point2) => number,
  ): number => {
    const [a, b, c] = facet.ring;
    const u = orient(b, c, p) / facet.area;
    const v = orient(c, a, p) / facet.area;
    const w = 1 - u - v;
    return u * evalCorner(a) + v * evalCorner(b) + w * evalCorner(c);
  };

  const lowerAt = (x: number, y: number): number => {
    const facet = findFacet(facets, x, y);
    if (!facet) return model.lower(clamp(x, 0, model.design.sole.length));
    return baryInterp(facet, [x, y], ([vx]) => model.lower(vx));
  };

  const upperAt = (x: number, y: number, travel: number): number => {
    const facet = findFacet(facets, x, y);
    if (!facet) {
      const xc = clamp(x, 0, model.design.sole.length);
      return model.upper(xc) - imposedOffset(load, travel, xc, y);
    }
    return baryInterp(
      facet,
      [x, y],
      ([vx, vy]) => model.upper(vx) - imposedOffset(load, travel, vx, vy),
    );
  };

  return { facets, samplePoints, lowerAt, upperAt };
}

/**
 * Exact vertical-line intersection `(x, y, z)` against a convex prism defined by half-spaces.
 * Returns `[zMin, zMax]` if the vertical ray pierces the panel, or `null` if disjoint.
 */
function verticalRayPanelZ(panel: ConvexPanel, x: number, y: number): readonly [number, number] | null {
  if (
    x < panel.bounds.min[0] - EPS ||
    x > panel.bounds.max[0] + EPS ||
    y < panel.bounds.min[1] - EPS ||
    y > panel.bounds.max[1] + EPS
  ) {
    return null;
  }

  let zMin = -Infinity;
  let zMax = Infinity;
  for (let i = 0; i < panel.planes.length; i++) {
    const { normal, offset } = panel.planes[i];
    const rhs = offset - normal[0] * x - normal[1] * y;
    const nz = normal[2];
    if (Math.abs(nz) <= 1e-10) {
      if (rhs < -1e-9) return null;
    } else if (nz > 0) {
      const lim = rhs / nz;
      if (lim < zMax) zMax = lim;
    } else {
      const lim = rhs / nz;
      if (lim > zMin) zMin = lim;
    }
    if (zMin > zMax + 1e-9) return null;
  }

  return zMin <= zMax + 1e-9 ? [zMin, zMax] : null;
}

// ---------------------------------------------------------------------------
// Cavity Selection & Seat Polygon Extraction
// ---------------------------------------------------------------------------

interface HeelCavity {
  replacedBlocks: Block[];
  replacedBlockIds: string[];
  anchor: Point2;
  seatPolygon: Point2[];
  spinePolygon?: Point2[];
}

function buildBandPolygon(
  rows: SolidModel["rows"],
  bandA: number,
  bandB: number,
  xMin: number,
  xMax: number,
  model: SolidModel,
): Point2[] {
  const xs = [
    xMin,
    ...rows.filter((r) => r.x > xMin + 1e-6 && r.x < xMax - 1e-6).map((r) => r.x),
    xMax,
  ];
  const sampled = xs.map((x) => model.yBounds(clamp(x, 0, model.design.sole.length)));
  return [
    ...sampled.map((r): Point2 => [r.x, r.ys[bandA]]),
    ...sampled.slice().reverse().map((r): Point2 => [r.x, r.ys[bandB]]),
  ];
}

function resolveHeelCavity(model: SolidModel, config: HeelSwapConfig): HeelCavity {
  const heelBlocks = model.blocks.filter((b) => b.region === "heel");

  if (config.slotMode === "heel-4") {
    const replacedBlocks = heelBlocks.length > 0 ? heelBlocks : model.blocks.slice(0, 4);
    const xMin = Math.max(model.backEnd, Math.min(...replacedBlocks.map((b) => b.xMin)));
    const xMax = Math.max(...replacedBlocks.map((b) => b.xMax));
    const seatPolygon = buildBandPolygon(model.rows, 1, 7, xMin, xMax, model);
    const midX = 0.5 * (xMin + xMax);
    const midStation = model.yBounds(midX);
    const midY = 0.5 * (midStation.ys[1] + midStation.ys[7]);
    return {
      replacedBlocks,
      replacedBlockIds: replacedBlocks.map((b) => b.id),
      anchor: [midX + config.dxMm, midY + config.dyMm],
      seatPolygon,
      // In full 4-block heel swap, the origami array spans the entire heel pocket
      spinePolygon: undefined,
    };
  }

  // single-L-H1 mode: replace L-H1 (first lateral heel block)
  const target =
    model.blocks.find((b) => b.id === "L-H1") ??
    heelBlocks.find((b) => b.side === "lateral") ??
    model.blocks[0];

  const lateralBlocks = model.blocks
    .filter((b) => b.side === target.side && b.id !== target.id && b.xMin > target.xMin)
    .sort((a, b) => a.xMin - b.xMin);
  const nextXMin = lateralBlocks.length > 0 ? lateralBlocks[0].xMin - 0.4 : target.xMax + 2;
  const xMin = Math.max(model.backEnd + 0.1, target.xMin - 1.2);
  const xMax = Math.max(target.xMax, nextXMin);

  // Open lateral heel lane from outer inset ys[1] to central spine edge ys[3]
  const bandA = target.side === "lateral" ? 1 : 5;
  const bandB = target.side === "lateral" ? 3 : 7;
  const seatPolygon = buildBandPolygon(model.rows, bandA, bandB, xMin, xMax, model);

  return {
    replacedBlocks: [target],
    replacedBlockIds: [target.id],
    anchor: [target.center[0] + config.dxMm, target.center[1] + config.dyMm],
    seatPolygon,
    spinePolygon: model.spine,
  };
}

// ---------------------------------------------------------------------------
// Contact-Point Evaluation & Reserve Calculation
// ---------------------------------------------------------------------------

interface ContactMarker {
  panelIndex: number;
  localUV: Point2;
  worldPoint: Point3;
}

interface ClearanceEval {
  minBottom: number;
  minTop: number;
  reserve: number;
  topContact: ContactMarker;
  bottomContact: ContactMarker;
}

function projectToPanelUV(panel: ConvexPanel, point: Point3): Point2 {
  const d = vecSub(point, panel.origin);
  return [vecDot(d, panel.uAxis), vecDot(d, panel.vAxis)];
}

function evalPanelPointFromUV(panel: ConvexPanel, uv: Point2): Point3 {
  return vecAdd(
    panel.origin,
    vecAdd(vecScale(panel.uAxis, uv[0]), vecScale(panel.vAxis, uv[1])),
  );
}

/**
 * Evaluates exact bottom and top carrier clearances (including GH #5 VerticalTop / VerticalBottom
 * rays at carrier triangle corners) for a set of panels.
 */
function evaluateCarrierClearance(
  panels: readonly ConvexPanel[],
  deck: CarrierDeck,
  travel: number,
): ClearanceEval {
  let minBottom = Infinity;
  let minTop = Infinity;
  let botPanelIdx = 0;
  let topPanelIdx = 0;
  let botPoint: Point3 = panels[0]?.origin ?? [0, 0, 0];
  let topPoint: Point3 = panels[0]?.origin ?? [0, 0, 0];

  // 1. Evaluate all convex prism corner vertices against lower and upper carriers
  for (let pIdx = 0; pIdx < panels.length; pIdx++) {
    const panel = panels[pIdx];
    for (let vIdx = 0; vIdx < panel.vertices.length; vIdx++) {
      const v = panel.vertices[vIdx];
      const gapB = v[2] - deck.lowerAt(v[0], v[1]);
      if (gapB < minBottom) {
        minBottom = gapB;
        botPanelIdx = pIdx;
        botPoint = v;
      }
      const gapT = deck.upperAt(v[0], v[1], travel) - v[2];
      if (gapT < minTop) {
        minTop = gapT;
        topPanelIdx = pIdx;
        topPoint = v;
      }
    }
  }

  // 2. GH #5 VerticalTop / VerticalBottom: cast vertical rays at carrier vertices through convex prisms
  for (let sIdx = 0; sIdx < deck.samplePoints.length; sIdx++) {
    const [sx, sy] = deck.samplePoints[sIdx];
    let zLowCached: number | undefined;
    let zHighCached: number | undefined;
    for (let pIdx = 0; pIdx < panels.length; pIdx++) {
      const panel = panels[pIdx];
      const zSpan = verticalRayPanelZ(panel, sx, sy);
      if (!zSpan) continue;
      if (zLowCached === undefined) zLowCached = deck.lowerAt(sx, sy);
      if (zHighCached === undefined) zHighCached = deck.upperAt(sx, sy, travel);

      const gapB = zSpan[0] - zLowCached;
      if (gapB < minBottom) {
        minBottom = gapB;
        botPanelIdx = pIdx;
        botPoint = [sx, sy, zSpan[0]];
      }
      const gapT = zHighCached - zSpan[1];
      if (gapT < minTop) {
        minTop = gapT;
        topPanelIdx = pIdx;
        topPoint = [sx, sy, zSpan[1]];
      }
    }
  }

  return {
    minBottom,
    minTop,
    reserve: minBottom + minTop,
    topContact: {
      panelIndex: topPanelIdx,
      localUV: projectToPanelUV(panels[topPanelIdx], topPoint),
      worldPoint: topPoint,
    },
    bottomContact: {
      panelIndex: botPanelIdx,
      localUV: projectToPanelUV(panels[botPanelIdx], botPoint),
      worldPoint: botPoint,
    },
  };
}

function buildPlacedModule(
  family: OrigamiFamily,
  config: HeelSwapConfig,
  foldDeg: number,
  scale: number,
  anchor: Point2,
  zLift: number,
): { state: RigidOrigamiState; localState: RigidOrigamiState; panels: ConvexPanel[] } {
  const localState = family.evaluate(foldDeg, config.unitParams);
  const state = transformOrigamiState(localState, scale, config.yawDeg, [anchor[0], anchor[1], zLift]);
  const panels = family.buildPanels(state, {
    reliefMm: config.reliefMm,
    thicknessMm: config.thicknessMm,
    idPrefix: `ORIGAMI_${config.family}`,
    role: "block",
  });
  return { state, localState, panels };
}

// ---------------------------------------------------------------------------
// 1. alignHeelModule (GH #5 Mount.Align — Exact Rest Seating ≤ 2e-5 mm)
// ---------------------------------------------------------------------------

export interface AlignedHeelModule {
  config: HeelSwapConfig;
  family: OrigamiFamily;
  scale: number;
  restFoldDeg: number;
  restLiftMm: number;
  restHeightMm: number;
  seatErrorMm: number;
  anchor: Point2;
  replacedBlockIds: string[];
  seatPolygon: Point2[];
  spinePolygon?: Point2[];
  deck: CarrierDeck;
  restPanels: ConvexPanel[];
  restState: RigidOrigamiState;
  restLocalState: RigidOrigamiState;
  restTopContact: ContactMarker;
  restBottomContact: ContactMarker;
}

/**
 * Calibrates uniform module scale so that the thick-panel origami unit seats with
 * `Reserve = Top + Bottom = 0` (`|seatErrorMm| <= 2e-5 mm`, targeting `2e-7 mm`)
 * inside the curved lower/upper carriers at rest (`travel = 0`).
 */
export function alignHeelModule(
  model: SolidModel,
  config: HeelSwapConfig,
  load: SolidLoad,
): AlignedHeelModule {
  const family = getOrigamiFamily(config.family);
  const cavity = resolveHeelCavity(model, config);
  const deck = buildCarrierDeck(model, load, cavity.seatPolygon);

  const [qMinRange, qMaxRange] = [
    Math.min(family.qRangeDeg[0], family.qRangeDeg[1]),
    Math.max(family.qRangeDeg[0], family.qRangeDeg[1]),
  ];
  const restFoldDeg = clamp(config.startDeg, qMinRange, qMaxRange);

  const baseLocal = family.evaluate(restFoldDeg, config.unitParams);
  const baseSpanZ = Math.max(1e-3, baseLocal.bounds.max[2] - baseLocal.bounds.min[2]);
  const cavityHeightGuess = Math.max(
    5,
    deck.upperAt(cavity.anchor[0], cavity.anchor[1], 0) - deck.lowerAt(cavity.anchor[0], cavity.anchor[1]),
  );

  // Evaluate reserve(scale): positive when module is too short, negative when too tall
  const evalAtScale = (scale: number) => {
    const placed = buildPlacedModule(family, config, restFoldDeg, scale, cavity.anchor, 0);
    if (placed.panels.length === 0) {
      return { placed, clearance: null };
    }
    const clearance = evaluateCarrierClearance(placed.panels, deck, 0);
    return { placed, clearance };
  };

  // Initial scale estimate accounting for thick-panel half-thickness on top & bottom
  let scale = Math.max(0.15, (cavityHeightGuess - config.thicknessMm) / baseSpanZ);

  // Fixed-point / Newton-like rescaling (GH #5: Scale *= height / (height - Reserve))
  for (let iter = 0; iter < 18; iter++) {
    const res = evalAtScale(scale);
    if (!res.clearance) {
      scale *= 1.15;
      continue;
    }
    const { reserve } = res.clearance;
    if (Math.abs(reserve) <= SEAT_TOLERANCE) break;
    const panelBounds = meshBounds(res.placed.panels.flatMap((p) => p.vertices));
    const currentHeight = Math.max(1, panelBounds.max[2] - panelBounds.min[2]);
    const targetHeight = Math.max(1, currentHeight + reserve);
    const ratio = clamp(targetHeight / currentHeight, 0.5, 2.0);
    scale *= ratio;
  }

  // Guarantee exact convergence via bracketing + bisection if residual still exceeds tolerance
  let check = evalAtScale(scale);
  if (!check.clearance || Math.abs(check.clearance.reserve) > SEAT_TOLERANCE) {
    let lo = Math.max(0.05, scale * 0.6);
    let hi = scale * 1.6;
    let rLo = evalAtScale(lo).clearance?.reserve ?? 1;
    let rHi = evalAtScale(hi).clearance?.reserve ?? -1;
    for (let expand = 0; expand < 10 && rLo <= 0; expand++) {
      lo *= 0.7;
      rLo = evalAtScale(lo).clearance?.reserve ?? 1;
    }
    for (let expand = 0; expand < 10 && rHi >= 0; expand++) {
      hi *= 1.4;
      rHi = evalAtScale(hi).clearance?.reserve ?? -1;
    }
    if (rLo >= 0 && rHi <= 0) {
      for (let iter = 0; iter < 42; iter++) {
        const mid = 0.5 * (lo + hi);
        const midEval = evalAtScale(mid);
        const rMid = midEval.clearance?.reserve ?? 1;
        if (Math.abs(rMid) <= SEAT_TOLERANCE) {
          scale = mid;
          break;
        }
        if (rMid > 0) lo = mid;
        else hi = mid;
        scale = mid;
      }
    }
  }

  // Final seated placement shifted vertically by lift = -minBottom so bottom sits flush on lower carrier
  const unlifted = buildPlacedModule(family, config, restFoldDeg, scale, cavity.anchor, 0);
  const unliftedClear = evaluateCarrierClearance(unlifted.panels, deck, 0);
  const restLiftMm = -unliftedClear.minBottom;
  const seated = buildPlacedModule(family, config, restFoldDeg, scale, cavity.anchor, restLiftMm);
  const seatedClear = evaluateCarrierClearance(seated.panels, deck, 0);
  const seatedBounds = meshBounds(seated.panels.flatMap((p) => p.vertices));
  const restHeightMm = seatedBounds.max[2] - seatedBounds.min[2];

  return {
    config,
    family,
    scale,
    restFoldDeg,
    restLiftMm,
    restHeightMm,
    seatErrorMm: Math.abs(seatedClear.reserve),
    anchor: cavity.anchor,
    replacedBlockIds: cavity.replacedBlockIds,
    seatPolygon: cavity.seatPolygon,
    spinePolygon: cavity.spinePolygon,
    deck,
    restPanels: seated.panels,
    restState: seated.state,
    restLocalState: seated.localState,
    restTopContact: seatedClear.topContact,
    restBottomContact: seatedClear.bottomContact,
  };
}

// ---------------------------------------------------------------------------
// 2. compressHeelModule (GH #5 Mount.Compress — Tangential-Slip Bisection)
// ---------------------------------------------------------------------------

export interface CompressedHeelPose {
  travelMm: number;
  foldDeg: number;
  liftMm: number;
  seatErrorMm: number;
  contactSlipMm: number;
  branchReached: boolean;
  panels: ConvexPanel[];
  state: RigidOrigamiState;
  localState: RigidOrigamiState;
  parts: SolidPart[];
}

/**
 * Solves fold angle `q` at any compression stroke `travelMm` keeping `aligned.scale` fixed
 * and maintaining curved carrier contact (`Reserve = 0`) while allowing free tangential XY slip.
 */
export function compressHeelModule(
  _model: SolidModel,
  aligned: AlignedHeelModule,
  _load: SolidLoad,
  travelMm: number,
): CompressedHeelPose {
  if (travelMm <= 1e-12) {
    return {
      travelMm: 0,
      foldDeg: aligned.restFoldDeg,
      liftMm: aligned.restLiftMm,
      seatErrorMm: aligned.seatErrorMm,
      contactSlipMm: 0,
      branchReached: false,
      panels: aligned.restPanels,
      state: aligned.restState,
      localState: aligned.restLocalState,
      parts: aligned.restPanels.map((p) => p.part),
    };
  }

  const { family, config, scale, anchor, deck } = aligned;
  const qStart = aligned.restFoldDeg;
  const qEnd = family.qRangeDeg[1];

  const evalReserve = (q: number): number => {
    const placed = buildPlacedModule(family, config, q, scale, anchor, 0);
    if (placed.panels.length === 0) return -1e3;
    return evaluateCarrierClearance(placed.panels, deck, travelMm).reserve;
  };

  const rStart = evalReserve(qStart);
  let solvedQ = qStart;
  let branchReached = false;

  if (Math.abs(rStart) <= SEAT_TOLERANCE || rStart > 0) {
    // Module isn't compressed at this load location (e.g. forefoot Ø50 punch doesn't reach heel)
    solvedQ = qStart;
  } else {
    // Bracket Reserve(q) = 0 along qStart -> qEnd in 12 steps (matching GH #5)
    const steps = 12;
    let prevQ = qStart;
    let prevR = rStart;
    let bracketLo = qStart;
    let bracketHi = qEnd;
    let found = false;

    for (let s = 1; s <= steps; s++) {
      const q = qStart + ((qEnd - qStart) * s) / steps;
      const r = evalReserve(q);
      if (r >= 0) {
        bracketLo = prevQ;
        bracketHi = q;
        found = true;
        break;
      }
      prevQ = q;
      prevR = r;
    }

    if (!found) {
      // Even at end of kinematic branch, module cannot compress enough
      solvedQ = qEnd;
      branchReached = prevR < -1e-5;
    } else {
      // 32-iteration bisection for exact carrier seating (≤ 2e-7 mm)
      let lo = bracketLo;
      let hi = bracketHi;
      for (let iter = 0; iter < 32; iter++) {
        const mid = 0.5 * (lo + hi);
        const rMid = evalReserve(mid);
        if (Math.abs(rMid) <= SEAT_TOLERANCE || Math.abs(hi - lo) <= 1e-9) {
          solvedQ = mid;
          break;
        }
        if (rMid < 0) lo = mid;
        else hi = mid;
        solvedQ = mid;
      }
    }
  }

  // Final seated placement at solvedQ with free vertical lift = -minBottom
  const unlifted = buildPlacedModule(family, config, solvedQ, scale, anchor, 0);
  const unliftedClear = evaluateCarrierClearance(unlifted.panels, deck, travelMm);
  const liftMm = -unliftedClear.minBottom;
  const seated = buildPlacedModule(family, config, solvedQ, scale, anchor, liftMm);
  const seatedClear = evaluateCarrierClearance(seated.panels, deck, travelMm);

  // Track tangential XY slip via panel-local plane-to-plane transform (GH #5 ContactSlip)
  let contactSlipMm = 0;
  const topPanel = seated.panels[aligned.restTopContact.panelIndex];
  if (topPanel) {
    const movedTop = evalPanelPointFromUV(topPanel, aligned.restTopContact.localUV);
    const slipTop = Math.hypot(
      movedTop[0] - aligned.restTopContact.worldPoint[0],
      movedTop[1] - aligned.restTopContact.worldPoint[1],
    );
    contactSlipMm = Math.max(contactSlipMm, slipTop);
  }
  const botPanel = seated.panels[aligned.restBottomContact.panelIndex];
  if (botPanel) {
    const movedBot = evalPanelPointFromUV(botPanel, aligned.restBottomContact.localUV);
    const slipBot = Math.hypot(
      movedBot[0] - aligned.restBottomContact.worldPoint[0],
      movedBot[1] - aligned.restBottomContact.worldPoint[1],
    );
    contactSlipMm = Math.max(contactSlipMm, slipBot);
  }

  return {
    travelMm,
    foldDeg: solvedQ,
    liftMm,
    seatErrorMm: Math.abs(seatedClear.reserve),
    contactSlipMm,
    branchReached,
    panels: seated.panels,
    state: seated.state,
    localState: seated.localState,
    parts: seated.panels.map((p) => p.part),
  };
}

// ---------------------------------------------------------------------------
// Auxetic Strain & Effective Poisson's Ratio Computation
// ---------------------------------------------------------------------------

function computeAuxeticMetrics(
  aligned: AlignedHeelModule,
  pose: CompressedHeelPose,
): AuxeticMetrics {
  const b0 = aligned.restLocalState.bounds;
  const lx0 = Math.max(1e-6, b0.max[0] - b0.min[0]);
  const ly0 = Math.max(1e-6, b0.max[1] - b0.min[1]);
  const lz0 = Math.max(1e-6, b0.max[2] - b0.min[2]);

  // If stroke is tiny (e.g. forefoot local load or rest pose), probe a small fold step along compression branch
  let b1 = pose.localState.bounds;
  if (Math.abs(b1.max[2] - b1.min[2] - lz0) / lz0 < 1e-4) {
    const [qStart, qEnd] = aligned.family.qRangeDeg;
    const probeQ = aligned.restFoldDeg + (qEnd - qStart) * 0.15;
    b1 = aligned.family.evaluate(probeQ, aligned.config.unitParams).bounds;
  }

  const lx1 = b1.max[0] - b1.min[0];
  const ly1 = b1.max[1] - b1.min[1];
  const lz1 = b1.max[2] - b1.min[2];

  const epsX = (lx1 - lx0) / lx0;
  const epsY = (ly1 - ly0) / ly0;
  const epsZ = (lz1 - lz0) / lz0;

  const nuEff = Math.abs(epsZ) > 1e-7 ? (-0.5 * (epsX + epsY)) / epsZ : 0;
  return {
    dxPct: epsX * 100,
    dyPct: epsY * 100,
    nuEff,
  };
}

// ---------------------------------------------------------------------------
// 3. analyzeHeelSwap (GH #5 7-Mode Contact Sweep)
// ---------------------------------------------------------------------------

interface ContactEvent {
  kind: HeelContactKind;
  point: Point3;
}

function checkAllSevenContactModes(
  model: SolidModel,
  aligned: AlignedHeelModule,
  load: SolidLoad,
  pose: CompressedHeelPose,
  nearbyBlocks: readonly Block[],
  retainedBlocks: readonly Block[],
  checkStockBlocks: boolean,
): { contact: ContactEvent | null; seatFit: SeatFitReport } {
  const { panels } = pose;
  const seatFit = checkSeatFit(panels, aligned.seatPolygon, aligned.spinePolygon);

  // Mode (1): branch-limit (折展支路终点)
  if (pose.branchReached) {
    const p = panels[0]?.origin ?? [aligned.anchor[0], aligned.anchor[1], aligned.restLiftMm];
    return { contact: { kind: "branch-limit", point: p }, seatFit };
  }

  // Mode (2): panel-sat (3D SAT panel-panel self-collision)
  for (let i = 0; i < panels.length; i++) {
    for (let j = i + 1; j < panels.length; j++) {
      const hit = panelPenetrationSAT(panels[i], panels[j], 1e-7);
      if (hit) {
        return { contact: { kind: "panel-sat", point: hit.point }, seatFit };
      }
    }
  }

  // Mode (4): central-spine (侵入中央支撑带)
  if (!seatFit.spineClear) {
    return {
      contact: {
        kind: "central-spine",
        point: seatFit.spineHitPoint ?? [aligned.anchor[0], aligned.anchor[1], 15],
      },
      seatFit,
    };
  }

  // Mode (5): heel-transition (端部过渡)
  for (const panel of panels) {
    if (panel.bounds.min[0] <= model.backEnd + 1e-5) {
      const pt = panel.vertices.reduce((best, v) => (v[0] < best[0] ? v : best), panel.vertices[0]);
      return { contact: { kind: "heel-transition", point: pt }, seatFit };
    }
    if (panel.bounds.max[0] >= model.frontEnd - 1e-5) {
      const pt = panel.vertices.reduce((best, v) => (v[0] > best[0] ? v : best), panel.vertices[0]);
      return { contact: { kind: "heel-transition", point: pt }, seatFit };
    }
  }

  // Mode (6): seat-boundary (安装边界越界)
  if (!seatFit.fitsSeat) {
    return {
      contact: {
        kind: "seat-boundary",
        point: seatFit.overhangPoint ?? [aligned.anchor[0], aligned.anchor[1], 15],
      },
      seatFit,
    };
  }

  // Mode (3): neighbor-block (origami panels vs nearby retained v4 blocks)
  for (const nb of nearbyBlocks) {
    const nbPose = poseBlock(model, nb, load, pose.travelMm, load.kind === "sample");
    for (const panel of panels) {
      const hit = panelIntersectsSolidPart(panel, nbPose.part);
      if (hit) {
        return { contact: { kind: "neighbor-block", point: hit }, seatFit };
      }
    }
  }

  // Mode (7): stock-block (retained stock v4 blocks height/spine check)
  if (checkStockBlocks && load.kind !== "sample") {
    for (const blk of retainedBlocks) {
      // Quick filter: only re-check blocks experiencing non-zero load offset
      if (imposedOffset(load, pose.travelMm, blk.center[0], blk.center[1]) < 1e-4) continue;
      const bPose = poseBlock(model, blk, load, pose.travelMm, false);
      if (bPose.stop) {
        return { contact: { kind: "stock-block", point: bPose.stop }, seatFit };
      }
      // Also check stock block inner wall span vs collapsed opening
      const spanMin = Math.max(
        0,
        model.upper(blk.center[0]) -
          imposedOffset(load, pose.travelMm, blk.center[0], blk.center[1]) -
          model.lower(blk.center[0]) -
          2 * PAD,
      );
      if (spanMin <= 0.05) {
        return {
          contact: { kind: "stock-block", point: [blk.center[0], blk.center[1], model.lower(blk.center[0]) + PAD] },
          seatFit,
        };
      }
      const spHit = spineContact(bPose.part, model.spine);
      if (spHit) {
        return { contact: { kind: "stock-block", point: spHit }, seatFit };
      }
    }
  }

  return { contact: null, seatFit };
}

export interface AnalyzeHeelOptions {
  /** Maximum stroke horizon to scan (mm, default 4.0) */
  horizonMm?: number;
  /** Target stroke at which to return deformed panels & metrics (mm, defaults to min(horizonMm, limitTravelMm)) */
  requestedTravelMm?: number;
  /** Coarse scan step size (mm, default 0.2) */
  scanStepMm?: number;
  /** Bisection convergence tolerance (mm, default 0.004) */
  bisectTolMm?: number;
  /** Whether to also verify all retained stock v4 blocks (default true) */
  checkStockBlocks?: boolean;
}

/**
 * Full GH #5 hybrid heel-swap analysis:
 * 1) Aligns candidate module to exact curved-carrier rest height (`≤ 2e-5 mm`),
 * 2) Scans stroke `0..horizonMm` checking all 7 contact modes and bisecting first contact to `0.004 mm`,
 * 3) Computes deformed thick panels, 3D `GapLine`, tangential `contactSlipMm`, auxetic `nuEff`, and watertightness.
 */
export function analyzeHeelSwap(
  model: SolidModel,
  config: HeelSwapConfig,
  load: SolidLoad,
  options?: AnalyzeHeelOptions | number,
): HeelSwapResult {
  const opts: AnalyzeHeelOptions =
    typeof options === "number" ? { horizonMm: options } : (options ?? {});
  const horizonMm = opts.horizonMm ?? 4.0;
  const scanStepMm = opts.scanStepMm ?? 0.2;
  const bisectTolMm = opts.bisectTolMm ?? 0.004;
  const checkStockBlocks = opts.checkStockBlocks ?? true;

  const aligned = alignHeelModule(model, config, load);
  const replacedSet = new Set(aligned.replacedBlockIds);
  const retainedBlocks = model.blocks.filter((b) => !replacedSet.has(b.id));

  // Nearby blocks whose X/Y footprint is within 18 mm of the heel cavity
  const cavityBounds = meshBounds(aligned.restPanels.flatMap((p) => p.vertices));
  const nearbyBlocks = retainedBlocks.filter(
    (b) =>
      b.xMax >= cavityBounds.min[0] - 18 &&
      b.xMin <= cavityBounds.max[0] + 18 &&
      Math.abs(b.center[1] - aligned.anchor[1]) < 45,
  );

  const evalAt = (d: number) => {
    const pose = compressHeelModule(model, aligned, load, d);
    const checked = checkAllSevenContactModes(
      model,
      aligned,
      load,
      pose,
      nearbyBlocks,
      retainedBlocks,
      checkStockBlocks,
    );
    return { pose, ...checked };
  };

  let limitTravelMm = horizonMm;
  let firstContactKind: HeelContactKind | null = null;
  let firstContactPoint: Point3 | null = null;

  const atZero = evalAt(0);
  if (atZero.contact) {
    limitTravelMm = 0;
    firstContactKind = atZero.contact.kind;
    firstContactPoint = atZero.contact.point;
  } else {
    let prev = 0;
    while (prev < horizonMm - 1e-9) {
      let hi = Math.min(prev + scanStepMm, horizonMm);
      let hiEval = evalAt(hi);
      if (hiEval.contact) {
        let lo = prev;
        let hit = hiEval.contact;
        while (hi - lo > bisectTolMm) {
          const mid = 0.5 * (lo + hi);
          const midEval = evalAt(mid);
          if (midEval.contact) {
            hi = mid;
            hit = midEval.contact;
          } else {
            lo = mid;
          }
        }
        limitTravelMm = lo;
        firstContactKind = hit.kind;
        firstContactPoint = hit.point;
        break;
      }
      prev = hi;
    }
  }

  const evalTravel = clamp(opts.requestedTravelMm ?? horizonMm, 0, limitTravelMm);
  const finalEval = evalTravel === 0 ? atZero : evalAt(evalTravel);
  const gapRes = minPanelGap(finalEval.pose.panels);
  const auxetic = computeAuxeticMetrics(aligned, finalEval.pose);
  const watertight = arePanelsWatertight(finalEval.pose.panels);

  return {
    config,
    panels: finalEval.pose.parts,
    convexPanels: finalEval.pose.panels,
    restHeightMm: aligned.restHeightMm,
    seatErrorMm: Math.max(aligned.seatErrorMm, finalEval.pose.seatErrorMm),
    contactSlipMm: finalEval.pose.contactSlipMm,
    minGapMm: Number.isFinite(gapRes.gap) ? gapRes.gap : 0,
    gapSegment: gapRes.segment,
    limitTravelMm,
    firstContactKind,
    firstContactPoint,
    auxetic,
    maxEdgeErrorMm: finalEval.pose.state.maxEdgeError,
    watertight,
    replacedBlockIds: aligned.replacedBlockIds,
    foldDeg: finalEval.pose.foldDeg,
    scale: aligned.scale,
    travelMm: evalTravel,
    seatFit: finalEval.seatFit,
  };
}

// ---------------------------------------------------------------------------
// 4. sweepHeelCandidates (GH #5 Fast Design-Space Screening with Pruning)
// ---------------------------------------------------------------------------

export interface HeelSweepOptions {
  baseConfig: HeelSwapConfig;
  load: SolidLoad;
  startDegs: readonly number[];
  reliefMms: readonly number[];
  yawDegs: readonly number[];
  dxMms?: readonly number[];
  dyMms?: readonly number[];
  horizonMm?: number;
  /** Quickly prune candidates failing before this stroke (mm, default 1.5) */
  pruneBelowMm?: number;
  /** Maximum top-ranked candidates to return (default 10) */
  topK?: number;
}

/**
 * Fast parameter-space screening across `(startDeg, reliefMm, yawDeg)` mirroring GH #5's
 * `Sweep(..., pruneBelow)` workflow that discovered `H1061`.
 */
export function sweepHeelCandidates(
  model: SolidModel,
  options: HeelSweepOptions,
): HeelSweepCandidate[] {
  const {
    baseConfig,
    load,
    startDegs,
    reliefMms,
    yawDegs,
    dxMms = [baseConfig.dxMm],
    dyMms = [baseConfig.dyMm],
    horizonMm = 4.0,
    pruneBelowMm = 1.5,
    topK = 10,
  } = options;

  const results: HeelSweepCandidate[] = [];

  for (const startDeg of startDegs) {
    for (const reliefMm of reliefMms) {
      for (const yawDeg of yawDegs) {
        for (const dxMm of dxMms) {
          for (const dyMm of dyMms) {
            const candidateConfig: HeelSwapConfig = {
              ...baseConfig,
              enabled: true,
              startDeg,
              reliefMm,
              yawDeg,
              dxMm,
              dyMm,
            };

            // Fast pre-screen at d = 0 and d = pruneBelowMm before running full bisection sweep
            const aligned = alignHeelModule(model, candidateConfig, load);
            if (aligned.restPanels.length === 0 || aligned.seatErrorMm > 1e-4) continue;

            const replacedSet = new Set(aligned.replacedBlockIds);
            const retainedBlocks = model.blocks.filter((b) => !replacedSet.has(b.id));
            const cavityBounds = meshBounds(aligned.restPanels.flatMap((p) => p.vertices));
            const nearbyBlocks = retainedBlocks.filter(
              (b) =>
                b.xMax >= cavityBounds.min[0] - 18 &&
                b.xMin <= cavityBounds.max[0] + 18 &&
                Math.abs(b.center[1] - aligned.anchor[1]) < 45,
            );

            const restPose = compressHeelModule(model, aligned, load, 0);
            const restCheck = checkAllSevenContactModes(
              model,
              aligned,
              load,
              restPose,
              nearbyBlocks,
              retainedBlocks,
              false,
            );
            if (restCheck.contact) continue;

            if (pruneBelowMm > 0) {
              const prunePose = compressHeelModule(model, aligned, load, Math.min(pruneBelowMm, horizonMm));
              const pruneCheck = checkAllSevenContactModes(
                model,
                aligned,
                load,
                prunePose,
                nearbyBlocks,
                retainedBlocks,
                false,
              );
              if (pruneCheck.contact) continue;
            }

            const analyzed = analyzeHeelSwap(model, candidateConfig, load, {
              horizonMm,
              scanStepMm: 0.25,
              bisectTolMm: 0.01,
              checkStockBlocks: false,
            });

            // Composite ranking score: maximize safe travel & clearance, penalize slip & seat error
            const score =
              analyzed.limitTravelMm * 10 +
              Math.min(analyzed.minGapMm, 3.0) * 2.5 -
              analyzed.contactSlipMm * 0.4 -
              analyzed.seatErrorMm * 1000;

            results.push({
              config: candidateConfig,
              limitTravelMm: analyzed.limitTravelMm,
              minGapMm: analyzed.minGapMm,
              contactSlipMm: analyzed.contactSlipMm,
              seatErrorMm: analyzed.seatErrorMm,
              firstContactKind: analyzed.firstContactKind,
              auxetic: analyzed.auxetic,
              score,
            });
          }
        }
      }
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, topK);
}

/**
 * Helper to build the full hybrid midsole assembly replacing the selected heel block(s)
 * with the solved thick-panel origami module for seamless Three.js rendering in viewer.ts.
 */
export function buildHybridHeelAssembly(
  _model: SolidModel,
  baseAssembly: readonly SolidPart[],
  heelResult: HeelSwapResult,
): SolidPart[] {
  const replacedSet = new Set(heelResult.replacedBlockIds);
  const kept = baseAssembly.filter((part) => !replacedSet.has(part.id));
  return [...kept, ...heelResult.panels];
}
