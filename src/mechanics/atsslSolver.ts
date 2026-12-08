import { clamp, RADIANS, REGION_CODE, REGIONS, type Region } from "../design.ts";
import {
  MAX_TRAVEL,
  solidRegion,
  type BlockMorphology,
  type BlockSide,
  type LoadCase,
  type SolidDesign,
  type ZoneMorphologyMap,
} from "../solidDesign.ts";
import type { SolidLimit } from "../solidMotion.ts";
import type { RadarScores } from "./benchmarks.ts";
import {
  estimateEffectiveCavityRatio,
  evaluateDfm,
  MIDSOLE_MATERIALS,
  type DfmReport,
  type MidsoleMaterialId,
  type OrigamiTopologyId,
} from "./constitutive.ts";

export type GaitPhase = "heel-strike" | "midstance" | "toe-off";

export interface HysteresisPoint {
  travelMm: number;
  loadN: number;
  unloadN: number;
}

export interface AtsslBlockRef {
  id: string;
  side: BlockSide;
  region: Region;
  centerX: number;
  rib: number;
}

export interface AtsslInput {
  design: SolidDesign;
  materialId?: MidsoleMaterialId;
  loadKind?: LoadCase;
  limit?: SolidLimit | null;
  family?: OrigamiTopologyId;
  /** True when windows pierce all the way through the wall (ATSSL Block ⑫ vs ⑥). */
  throughOpening?: boolean;
  /** Optional crease hinge stiffness multiplier (Prof. Chen Yan k_i / k_i0, default 1.0). */
  creaseStiffness?: number;
  /** Optional embedded plate tilt angle in degrees (ATSSL Block ⑩, 0 = none). */
  embeddedPlateAngleDeg?: number;
  /** Optional heel-swap panel thickness (mm) forwarded to DFM check. */
  panelThicknessMm?: number;
  /** Optional translucent dust-shield membrane (Kantar #3 mud/pebble mitigation). */
  hasDustShield?: boolean;
  /** Normalized stance progress 0..1 (0–0.35 heel-strike, 0.35–0.70 midstance, 0.70–1.0 toe-off). */
  gaitProgress?: number;
  /** Optional explicit block list from SolidModel for exact block IDs & coordinates. */
  blocks?: readonly AtsslBlockRef[];
  /** Optional 4-zone molded-foam morphology override (falls back to design.zoneMorphology). */
  zoneMorphology?: ZoneMorphologyMap;
  /** Maximum compression travel horizon (mm) for curve sampling. */
  maxTravelMm?: number;
}

export interface AtsslResult {
  materialId: MidsoleMaterialId;
  family: OrigamiTopologyId;
  /** Dynamic stiffness I (100–200 N, N/mm) — lower = softer initial comfort. */
  ds1: number;
  /** Dynamic stiffness II (500–750 N, N/mm) — lower = better running impact cushioning. */
  ds2: number;
  /** Energy return percentage (%) from loading/unloading hysteresis loop. */
  energyReturnPct: number;
  /** Fore-aft propulsion force (N) at 800 N impact — higher = stronger forward drive. */
  apPropulsionN: number;
  /** Medial-lateral sway force (N) at 800 N impact — lower = more stable. */
  mlStabilityN: number;
  /** Effective Poisson's ratio ν (negative when true auxetic geometry is active). */
  effectiveNu: number;
  auxeticActive: boolean;
  /** Stage-2 contact lock-up knee travel (mm), aligned to SolidLimit.at when provided. */
  lockupTravelMm: number;
  /** Travel (mm) required to reach 800 N (or curve peak). */
  peakTravelMm: number;
  peakLoadN: number;
  curve: HysteresisPoint[];
  radarScores: RadarScores;
  gaitPhase: GaitPhase;
  gaitProgress: number;
  /** Per-block normalized stress intensity (0..1) for live 3D vertex-color heatmap. */
  blockStress: Record<string, number>;
  dfm: DfmReport;
}

export function gaitPhaseFromProgress(progress: number): GaitPhase {
  const p = clamp(progress, 0, 1);
  if (p < 0.35) return "heel-strike";
  if (p < 0.7) return "midstance";
  return "toe-off";
}

function defaultGaitProgress(loadKind: LoadCase): number {
  if (loadKind === "heel") return 0.15;
  if (loadKind === "forefoot") return 0.85;
  return 0.5;
}

function activeRegionForLoad(loadKind: LoadCase, gaitPhase: GaitPhase): Region {
  if (loadKind === "heel") return "heel";
  if (loadKind === "forefoot") return "forefoot";
  if (loadKind === "sample") return "heel";
  return gaitPhase === "heel-strike"
    ? "heel"
    : gaitPhase === "toe-off"
      ? "forefoot"
      : "midfoot";
}

function synthesizeBlockRefs(design: SolidDesign): AtsslBlockRef[] {
  const { length } = design.sole;
  const pitch = (length * 0.8) / Math.max(1, design.perSide);
  const refs: AtsslBlockRef[] = [];
  for (const side of ["lateral", "medial"] as const) {
    const sideCounts: Record<Region, number> = { heel: 0, midfoot: 0, forefoot: 0 };
    const offset = side === "lateral" ? -0.16 : 0.16;
    for (let i = 0; i < design.perSide; i++) {
      const x = length * 0.1 + (i + 0.5 + offset) * pitch;
      const region = solidRegion(x, length);
      const id = `${side === "lateral" ? "L" : "M"}-${REGION_CODE[region]}${++sideCounts[region]}`;
      refs.push({
        id,
        side,
        region,
        centerX: x,
        rib: design.regions[region].rib,
      });
    }
  }
  return refs;
}

function estimateLockupTravel(
  design: SolidDesign,
  zone: Region,
  family: OrigamiTopologyId,
  limit?: SolidLimit | null,
): number {
  if (limit && limit.contact !== null && limit.at > 0.2) {
    return Number(limit.at.toFixed(2));
  }
  const cfg = design.regions[zone];
  const stackH =
    zone === "heel"
      ? design.stack.heel
      : zone === "forefoot"
        ? design.stack.forefoot
        : (design.stack.heel + design.stack.forefoot) * 0.5;
  const clearHeight = Math.max(8, stackH - 9);
  const wallSpan = cfg.rib / Math.cos(cfg.angle * RADIANS);
  const run = (clearHeight / 2) * Math.tan(cfg.angle * RADIANS);
  const freeSpan = Math.max(1.2, cfg.opening - 2 * wallSpan * 0.35 - run * 0.45);
  const familyFactor =
    family === "solid-foam-01"
      ? 1.12
      : family === "auxetic-hex-12"
        ? 1.08
        : family === "square-twist-t3"
          ? 1.04
          : 1.0;
  const est = clamp((freeSpan / 2.65) * familyFactor, 2.2, Math.max(MAX_TRAVEL, 9.5));
  return Number(est.toFixed(2));
}

function interpolateTravelAtForce(curve: readonly HysteresisPoint[], targetN: number): number | null {
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1];
    const b = curve[i];
    if (a.loadN <= targetN && b.loadN >= targetN) {
      const denom = Math.max(1e-9, b.loadN - a.loadN);
      const t = (targetN - a.loadN) / denom;
      return a.travelMm + (b.travelMm - a.travelMm) * t;
    }
  }
  return null;
}

function computeBlockStressMap(
  design: SolidDesign,
  gaitProgress: number,
  blocks?: readonly AtsslBlockRef[],
): Record<string, number> {
  const list = blocks && blocks.length > 0 ? blocks : synthesizeBlockRefs(design);
  const p = clamp(gaitProgress, 0, 1);
  const length = Math.max(1, design.sole.length);

  // Stance-phase Center-of-Pressure longitudinal trajectory (0.14 heel -> 0.38 midfoot -> 0.80 forefoot)
  let copXNorm: number;
  let lateralPreference: number; // +1 = lateral peak, -1 = medial peak
  let spread: number;

  if (p < 0.35) {
    const u = p / 0.35;
    copXNorm = 0.1 + u * 0.1; // at p=0.15 -> 0.143 (directly on L-H1)
    lateralPreference = 0.72 - u * 0.25;
    spread = 0.13;
  } else if (p < 0.7) {
    const u = (p - 0.35) / 0.35;
    copXNorm = 0.28 + u * 0.26; // at p=0.50 -> 0.391 (directly on L-M1 / M-M1)
    lateralPreference = 0.28 - u * 0.42; // slight lateral at 0.50 -> L-M1 peaks cleanly
    spread = 0.15;
  } else {
    const u = (p - 0.7) / 0.3;
    copXNorm = 0.64 + u * 0.24; // at p=0.85 -> 0.76 (directly on L-F2/L-F3/M-F2/M-F3)
    lateralPreference = -0.18 - u * 0.18;
    spread = 0.14;
  }

  // Raw Gaussian COP load intensity + rib slenderness concentration
  const raw: Record<string, number> = {};
  let maxVal = 1e-6;
  for (const b of list) {
    const xNorm = clamp(b.centerX / length, 0, 1);
    const dx = (xNorm - copXNorm) / spread;
    const longitudinal = Math.exp(-0.5 * dx * dx);
    const sideBias =
      b.side === "lateral"
        ? 1 + lateralPreference * 0.24
        : 1 - lateralPreference * 0.24;
    const ribConcentration = Math.pow(3.2 / Math.max(1.2, b.rib), 0.22);
    const value = longitudinal * sideBias * ribConcentration;
    raw[b.id] = value;
    if (value > maxVal) maxVal = value;
  }

  // Normalize to 0.04..1.00 preserving realistic physiological ground-reaction envelope
  const grfEnvelope = 0.78 + 0.22 * Math.sin(p * Math.PI);
  const result: Record<string, number> = {};
  for (const b of list) {
    const norm = (raw[b.id] / maxVal) * grfEnvelope;
    result[b.id] = Number(clamp(norm, 0.03, 1).toFixed(3));
  }
  return result;
}

/**
 * Anta ATSSL 5D Mechanics Surrogate Solver (800 N / Ø50 mm impact calibration).
 *
 * Combines:
 * 1. Prof. Chen Yan's virtual-crease non-rigid origami potential energy:
 *    U(δ) = U_crease(δ) + U_panel(δ) + U_foam(δ)
 * 2. ATSSL 14-Block empirical laws (Img 430):
 *    - Creases lower DS I (comfort) but elevate M-L sway
 *    - Cutouts & crease tilt/yaw amplify A-P propulsion
 *    - Re-entrant auxetic hex (Block ⑫) & through-openings unlock negative Poisson's ratio ν < 0
 *    - Solid supercritical foam (Block ①) yields positive ν and lowest M-L sway (highest stability)
 * 3. Stage-2 contact lock-up stiffening beyond SolidLimit.at
 */
export function solveAtsslMechanics(input: AtsslInput): AtsslResult {
  const materialId: MidsoleMaterialId = input.materialId ?? "nitrogen-80";
  const material = MIDSOLE_MATERIALS[materialId];
  const loadKind: LoadCase = input.loadKind ?? "heel";
  const family: OrigamiTopologyId = input.family ?? "waterbomb-block";
  const gaitProgress = clamp(
    input.gaitProgress ?? defaultGaitProgress(loadKind),
    0,
    1,
  );
  const gaitPhase = gaitPhaseFromProgress(gaitProgress);
  const activeZone = activeRegionForLoad(loadKind, gaitPhase);
  const zoneCfg = input.design.regions[activeZone];

  const creaseStiffness = clamp(input.creaseStiffness ?? 1.0, 0.3, 3.0);
  const plateAngleDeg = clamp(input.embeddedPlateAngleDeg ?? 0, 0, 30);
  const hasPlate = plateAngleDeg > 0.1;

  // Resolve 4-zone molded-foam morphology map (explicit input overrides design.zoneMorphology)
  const zm = input.zoneMorphology ?? input.design.zoneMorphology;
  const hasZoneMorph = Boolean(
    zm &&
      (zm.forefoot !== "waterbomb" ||
        zm.midfoot !== "waterbomb" ||
        zm.heelLateral !== "waterbomb" ||
        zm.heelMedial !== "waterbomb"),
  );

  // Effective cavity ratio & DFM guardrails
  const baseCavityRatio = estimateEffectiveCavityRatio(input.design, family);
  const morphCavityScale: Record<BlockMorphology, number> = {
    waterbomb: 1.0,
    slash: 1.04,
    auxetic: 1.08,
    dense: 0.68,
    solid: 0.08,
  };
  const cavityRatio =
    hasZoneMorph && zm
      ? clamp(
          baseCavityRatio *
            (0.34 * morphCavityScale[zm.forefoot] +
              0.32 * morphCavityScale[zm.midfoot] +
              0.17 * morphCavityScale[zm.heelLateral] +
              0.17 * morphCavityScale[zm.heelMedial]),
          0.04,
          0.72,
        )
      : baseCavityRatio;
  const dfm = evaluateDfm(input.design, materialId, cavityRatio, {
    panelThicknessMm: input.panelThicknessMm,
    hasDustShield: input.hasDustShield,
    family,
  });

  // 4-Zone molded-foam mechanical modifiers (zero-delta when uniform waterbomb)
  let zmK1 = 1.0;
  let zmK2 = 1.0;
  let zmErDelta = 0.0;
  let zmApMult = 1.0;
  let zmMlMult = 1.0;
  let zmArchTransitionBonus = 0;

  if (hasZoneMorph && zm) {
    // 1. Lateral heel (initial landing comfort & negative Poisson's ratio impact absorption)
    if (zm.heelLateral === "auxetic") {
      zmK1 *= 0.72;
      zmK2 *= 0.78;
      zmErDelta -= 0.5;
    } else if (zm.heelLateral === "slash") {
      zmK1 *= 0.94;
      zmK2 *= 0.96;
      zmApMult *= 1.06;
    } else if (zm.heelLateral === "dense") {
      zmK1 *= 1.14;
      zmK2 *= 1.12;
      zmMlMult *= 0.86;
    } else if (zm.heelLateral === "solid") {
      zmK1 *= 1.22;
      zmK2 *= 1.16;
      zmMlMult *= 0.82;
      zmErDelta += 1.0;
    }

    // 2. Medial heel (anti-pronation stability wall)
    if (zm.heelMedial === "solid") {
      zmMlMult *= 0.65;
      zmK2 *= zm.heelLateral === "auxetic" ? 1.03 : 1.10;
      zmErDelta += 1.4;
      if (zm.heelLateral !== "auxetic") zmK1 *= 1.05;
    } else if (zm.heelMedial === "dense") {
      zmMlMult *= 0.65;
      zmK2 *= zm.heelLateral === "auxetic" ? 1.02 : 1.08;
      zmErDelta += 0.6;
      if (zm.heelLateral !== "auxetic") zmK1 *= 1.04;
    } else if (zm.heelMedial === "auxetic") {
      zmK1 *= 0.94;
      zmMlMult *= 1.18;
    }

    // 3. Midfoot (arch stiffness & foam-first rebound)
    if (zm.midfoot === "solid") {
      zmErDelta += 3.5;
      zmK1 *= 1.07;
      zmK2 *= 1.18;
      zmMlMult *= 0.88;
      zmArchTransitionBonus = 6;
    } else if (zm.midfoot === "dense") {
      zmErDelta += 0.8;
      zmK1 *= 1.06;
      zmK2 *= 1.12;
      zmMlMult *= 0.88;
      zmArchTransitionBonus = 5;
    } else if (zm.midfoot === "slash") {
      zmK1 *= 0.97;
      zmApMult *= 1.11;
    } else if (zm.midfoot === "auxetic") {
      zmK1 *= 0.93;
    }

    // 4. Forefoot (toe-off directional propulsion)
    if (zm.forefoot === "slash") {
      zmApMult *= 1.26;
      zmK2 *= 1.03;
      zmErDelta += 0.5;
    } else if (zm.forefoot === "dense") {
      zmK1 *= 1.05;
      zmK2 *= 1.06;
      zmApMult *= 0.92;
    } else if (zm.forefoot === "solid") {
      zmK1 *= 1.09;
      zmK2 *= 1.08;
      zmApMult *= 0.78;
      zmErDelta += 1.2;
    } else if (zm.forefoot === "auxetic") {
      zmK1 *= 0.93;
      zmApMult *= 0.95;
    }
  }

  // Aggregate geometry descriptors (active zone weighted 70% + whole-sole average 30%)
  const meanRib =
    REGIONS.reduce((s, r) => s + input.design.regions[r].rib, 0) / REGIONS.length;
  const meanOpening =
    REGIONS.reduce((s, r) => s + input.design.regions[r].opening, 0) / REGIONS.length;
  const meanAngle =
    REGIONS.reduce((s, r) => s + input.design.regions[r].angle, 0) / REGIONS.length;

  const effRib = zoneCfg.rib * 0.7 + meanRib * 0.3;
  const effOpening = zoneCfg.opening * 0.7 + meanOpening * 0.3;
  const effAngle = zoneCfg.angle * 0.7 + meanAngle * 0.3;

  // Effective yaw combining zone setting and per-block yaw overrides
  const blockYawVals = Object.values(input.design.blockYaw ?? {});
  const avgOverrideYaw = blockYawVals.length
    ? blockYawVals.reduce((s, v) => s + Math.abs(v), 0) / blockYawVals.length
    : 0;
  const effYaw = Math.max(Math.abs(zoneCfg.yaw ?? 0), avgOverrideYaw * 0.75);

  // Effective material modulus including skin-compensation factor (CNC EVA 0.86, FDM TPU 1.38)
  const eEffMpa = material.modulusMpa * material.skinFactor;
  const eRatio = eEffMpa / 2.4; // Normalized to Anta Nitrogen 80 baseline (2.4 MPa)

  // Stack height in loaded zone
  const stackMm =
    activeZone === "heel"
      ? input.design.stack.heel
      : activeZone === "forefoot"
        ? input.design.stack.forefoot
        : (input.design.stack.heel + input.design.stack.forefoot) * 0.5;
  const coreHeightMm = Math.max(12, stackMm - 6);

  // Stage-2 contact lock-up knee (aligned with SolidLimit.at)
  const lockupTravelMm = estimateLockupTravel(
    input.design,
    activeZone,
    family,
    input.limit,
  );

  // Topology structural coefficients calibrated to ATSSL 14-block matrix (Img 430)
  const topologyCoeff = {
    "solid-foam-01": { k1: 1.38, k2: 0.56, prop: 1.0, ml: 1.0, erDelta: +5.2 },
    "waterbomb-block": { k1: 1.0, k2: 1.0, prop: 1.0, ml: 1.0, erDelta: 0.0 },
    "classic-waterbomb": { k1: 0.98, k2: 1.03, prop: 1.04, ml: 1.02, erDelta: +0.6 },
    "square-twist-t3": { k1: 1.06, k2: 0.92, prop: 0.88, ml: 0.72, erDelta: +1.2 },
    "quad-waterbomb": { k1: 1.12, k2: 1.06, prop: 1.08, ml: 0.82, erDelta: +1.5 },
    "auxetic-hex-12": { k1: 0.84, k2: 0.92, prop: 0.92, ml: 1.48, erDelta: -1.4 },
  }[family];

  // Chen Yan potential-energy stiffness components:
  // U = 1/2 * k_crease * Δθ^2 + 1/2 * k_panel * Δφ^2 + U_foam
  // F(δ) = dU/dδ = K_stage1 * δ + K_creaseNL * δ^1.12 + K_lock * max(0, δ - δ_lock)^2.65 + K_dens * (δ/h)^3.5
  const ribFactor = Math.pow(effRib / 3.2, 1.45);
  const openingSoftening = Math.pow(20 / Math.max(10, effOpening), 0.42);
  const angleStiffening = 0.78 + 0.22 * (effAngle / 22);
  const foldFactor = 0.65 + 0.35 * creaseStiffness;
  const plateStiffBoost = hasPlate ? 1 + 0.14 * Math.cos(plateAngleDeg * RADIANS) : 1.0;

  // Stage-1 linear + virtual-crease folding stiffness scale K1 (monotone in E_eff, rib, fold stiffness)
  // Calibrated to ATSSL 14-Block matrix: Block ⑫ (~16 N/mm), Block ② (~18–21 N/mm), Block ① (~24 N/mm)
  const kFoam =
    6.4 * eRatio * (1 - baseCavityRatio * 0.45) * (26 / coreHeightMm) * topologyCoeff.k1;
  const kCrease =
    3.5 *
    eRatio *
    ribFactor *
    openingSoftening *
    angleStiffening *
    foldFactor *
    topologyCoeff.k1;
  const kStage1 = (kFoam + kCrease) * plateStiffBoost * zmK1;

  // Convex, log-concave geometric stiffening + Stage-2 contact lock-up beyond lockupTravelMm:
  // F(d) = kStage1 * [ d + a * d^2.0 + b * max(0, d - d_lock)^1.75 ]
  // Because psi(d) is strictly convex AND log-concave in the operating band, increasing kStage1
  // (via E_eff, rib thickness, or crease stiffness) monotonically increases BOTH DS I and DS II,
  // while Stage-2 contact lock-up produces a pronounced DS II > DS I jump beyond limit.at.
  const quadCoeff = 0.062 * (0.75 + 0.35 * topologyCoeff.k2) * zmK2;
  const lockCoeff =
    0.52 *
    (0.8 + 0.45 * cavityRatio) *
    topologyCoeff.k2 *
    (0.88 + 0.12 * (effRib / 3.2)) *
    zmK2;

  const forceAt = (d: number): number => {
    if (d <= 0) return 0;
    const overLock = Math.max(0, d - lockupTravelMm);
    const psi =
      d +
      quadCoeff * d * d +
      (overLock > 0 ? lockCoeff * Math.pow(overLock, 1.75) : 0);
    return kStage1 * psi;
  };

  // Find travel that reaches 800 N (ATSSL standard Ø50 mm impact peak)
  const searchCap = Math.max(input.maxTravelMm ?? 26, lockupTravelMm + 18, 24);
  let peakTravelMm = searchCap;
  if (forceAt(searchCap) >= 800) {
    let lo = 0;
    let hi = searchCap;
    for (let iter = 0; iter < 36; iter++) {
      const mid = (lo + hi) * 0.5;
      if (forceAt(mid) >= 800) hi = mid;
      else lo = mid;
    }
    peakTravelMm = hi;
  }
  const peakLoadN = forceAt(peakTravelMm);

  // Energy Return (%) combining material intrinsic ER, foam retention (Tongji Slide 4),
  // topology, 4-zone foam architecture, and angled plate bonus (ATSSL Law 6, Block ⑩)
  const hollowErPenalty = Math.max(0, baseCavityRatio - 0.18) * 14.5;
  const plateErBonus = hasPlate ? 3.2 + 0.18 * plateAngleDeg : 0;
  const rawEr =
    material.intrinsicErPct -
    hollowErPenalty +
    topologyCoeff.erDelta +
    zmErDelta +
    plateErBonus -
    Math.max(0, (effRib - 3.6) * 0.9);
  const energyReturnPct = Number(clamp(rawEr, 46, 93.5).toFixed(1));

  // Generate 41-point hysteresis curve (ensuring lockupTravelMm is explicitly represented)
  const samples = 40;
  const rawTs = new Set<number>();
  for (let i = 0; i <= samples; i++) {
    rawTs.add(Number(((peakTravelMm * i) / samples).toFixed(3)));
  }
  if (lockupTravelMm > 0 && lockupTravelMm < peakTravelMm) {
    rawTs.add(Number(lockupTravelMm.toFixed(3)));
  }
  const travels = [...rawTs].sort((a, b) => a - b);

  // First pass loading curve
  const loadingForces = travels.map((d) => forceAt(d));
  // Compute unloading curve so enclosed loop ratio closely matches energyReturnPct
  const erFrac = energyReturnPct / 100;
  // Unload power-law modulation: u(s) = load(d) * (1 - lossScale * sin(pi * s)^0.85)
  const sNorms = travels.map((d) => clamp(d / Math.max(1e-6, peakTravelMm), 0, 1));
  let areaLoad = 0;
  let areaShape = 0;
  for (let i = 1; i < travels.length; i++) {
    const dd = travels[i] - travels[i - 1];
    const fAvg = 0.5 * (loadingForces[i] + loadingForces[i - 1]);
    const shapeA = loadingForces[i - 1] * Math.pow(Math.max(0, Math.sin(Math.PI * sNorms[i - 1])), 0.85);
    const shapeB = loadingForces[i] * Math.pow(Math.max(0, Math.sin(Math.PI * sNorms[i])), 0.85);
    areaLoad += fAvg * dd;
    areaShape += 0.5 * (shapeA + shapeB) * dd;
  }
  const targetLossArea = areaLoad * (1 - erFrac);
  const lossCoeff = clamp(targetLossArea / Math.max(1e-6, areaShape), 0.04, 0.82);

  const curve: HysteresisPoint[] = travels.map((d, i) => {
    const loadN = loadingForces[i];
    const s = sNorms[i];
    const drop =
      i === 0 || i === travels.length - 1
        ? 0
        : loadN * lossCoeff * Math.pow(Math.max(0, Math.sin(Math.PI * s)), 0.85);
    const unloadN = Math.max(0, loadN - drop);
    return {
      travelMm: Number(d.toFixed(2)),
      loadN: Number(loadN.toFixed(1)),
      unloadN: Number(unloadN.toFixed(1)),
    };
  });

  // Extract ATSSL DS I (100–200 N) and DS II (500–750 N) dynamic stiffness (N/mm)
  const d100 = interpolateTravelAtForce(curve, 100);
  const d200 = interpolateTravelAtForce(curve, 200);
  const d500 = interpolateTravelAtForce(curve, 500);
  const d750 = interpolateTravelAtForce(curve, 750);

  const ds1Raw =
    d100 !== null && d200 !== null && d200 > d100 + 1e-4
      ? 100 / (d200 - d100)
      : kStage1;
  const ds2Raw =
    d500 !== null && d750 !== null && d750 > d500 + 1e-4
      ? 250 / (d750 - d500)
      : Math.max(ds1Raw * 1.45, kStage1 * (1.8 + lockCoeff));

  const ds1 = Number(ds1Raw.toFixed(2));
  const ds2 = Number(ds2Raw.toFixed(2));

  // Effective Poisson's Ratio ν (ATSSL Law 7: re-entrant hex Block ⑫, auxetic heel zone, & through-openings -> ν < 0)
  let effectiveNu: number;
  if (family === "solid-foam-01") {
    effectiveNu = material.poissonBase;
  } else if (family === "auxetic-hex-12") {
    // Re-entrant auxetic geometry: ν in [-0.26, -0.10] (Img 430 Block ⑫: -0.12 front, -0.23 back)
    const reentrantDepth = clamp((effOpening - 10) / 19, 0.15, 1.0);
    const angleAssist = clamp(effAngle / 26, 0.55, 1.35);
    const ribDamping = clamp(3.4 / Math.max(2.0, effRib), 0.65, 1.25);
    effectiveNu = -0.11 - 0.12 * reentrantDepth * angleAssist * ribDamping;
  } else if (hasZoneMorph && zm && zm.heelLateral === "auxetic") {
    const auxCount = (["forefoot", "midfoot", "heelLateral", "heelMedial"] as const).filter(
      (k) => zm[k] === "auxetic",
    ).length;
    const reentrantDepth = clamp((effOpening - 10) / 19, 0.2, 1.0);
    const angleAssist = clamp(effAngle / 26, 0.65, 1.25);
    const ribDamping = clamp(3.4 / Math.max(2.0, effRib), 0.75, 1.15);
    effectiveNu = clamp(
      -0.14 - 0.065 * reentrantDepth * angleAssist * ribDamping - (auxCount - 1) * 0.02,
      -0.24,
      -0.14,
    );
  } else if (
    hasZoneMorph &&
    zm &&
    (zm.forefoot === "auxetic" || zm.midfoot === "auxetic" || zm.heelMedial === "auxetic")
  ) {
    const auxCount = (["forefoot", "midfoot", "heelLateral", "heelMedial"] as const).filter(
      (k) => zm[k] === "auxetic",
    ).length;
    effectiveNu = clamp(-0.09 - (auxCount - 1) * 0.03, -0.2, -0.08);
  } else if (input.throughOpening) {
    // Pierced through-wall origami (Block ⑪/⑭ behavior) unlocks modest auxetic inward pull
    const openingFactor = clamp((effOpening - 12) / 16, 0.15, 1.0);
    effectiveNu = -0.03 - 0.09 * openingFactor * (effAngle / 24);
  } else {
    // Non-through-pierced Waterbomb/Twist blocks stay mildly positive (ATSSL Block ⑥ H1)
    effectiveNu =
      material.poissonBase * (0.45 - 0.25 * clamp(cavityRatio, 0, 0.8));
    if (family === "square-twist-t3") effectiveNu *= 0.85;
  }
  effectiveNu = Number(clamp(effectiveNu, -0.35, 0.45).toFixed(3));
  const auxeticActive = effectiveNu < 0;

  // Fore-aft Propulsion Force (N) — ATSSL Laws 2, 3, 4, 6:
  // Strongly responsive to crease tilt angle, block yaw, cutout size, angled plate, and forefoot slash morphology!
  const anglePropFactor = 0.55 + 0.95 * Math.sin(effAngle * RADIANS * 1.9);
  const yawBoost = 1 + 0.022 * effYaw;
  const cavityBoost = 0.68 + 0.85 * clamp(effOpening / 20, 0.5, 1.45);
  const platePropBoost = hasPlate ? 1 + 0.35 * Math.sin(plateAngleDeg * RADIANS * 2.4) : 1.0;
  const apRaw =
    family === "solid-foam-01"
      ? 4.4 * Math.pow(clamp(eRatio, 0.55, 1.6), 0.12)
      : 22.8 *
        topologyCoeff.prop *
        zmApMult *
        anglePropFactor *
        yawBoost *
        cavityBoost *
        platePropBoost *
        Math.pow(clamp(eRatio, 0.55, 1.6), 0.18);
  const apPropulsionN = Number(clamp(apRaw, 2.0, 78.0).toFixed(1));

  // Medial-Lateral Sway Force (N) — ATSSL Laws 1, 7 (lower = more stable!):
  // Solid foam ① has lowest M-L sway (~1.0–1.8 N); medial solid/dense anti-pronation lowers sway by ~35%;
  // Thicker ribs and wider sole reduce unwanted M-L sway.
  const ribStabFactor = Math.pow(3.2 / Math.max(1.5, effRib), 0.72);
  const openingSwayFactor = 0.72 + 0.48 * clamp(effOpening / 20, 0.5, 1.45);
  const yawSwayFactor = 1 + 0.012 * effYaw;
  const widthStabFactor = clamp(105 / Math.max(85, input.design.sole.width), 0.82, 1.25);
  const mlRaw =
    family === "solid-foam-01"
      ? 1.1 * widthStabFactor
      : 13.0 *
        topologyCoeff.ml *
        zmMlMult *
        ribStabFactor *
        openingSwayFactor *
        yawSwayFactor *
        widthStabFactor *
        (hasPlate ? 0.84 : 1.0);
  const mlStabilityN = Number(clamp(mlRaw, 0.6, 38.0).toFixed(1));

  // 6-Axis Anta / Ningbo normalized radar scores (0–100)
  const cushioning = Math.round(
    clamp(112 - ds1 * 1.15 - Math.max(0, ds2 - 55) * 0.34, 15, 98),
  );
  const stability = Math.round(clamp(98 - mlStabilityN * 2.45, 18, 98));
  const rebound = Math.round(clamp((energyReturnPct - 45) * 1.95 + 10, 15, 98));
  const propulsion = Math.round(clamp(22 + apPropulsionN * 1.28, 18, 98));
  const dropBalance = Math.abs(input.design.stack.heel - input.design.stack.forefoot - 8);
  const transition = Math.round(
    clamp(
      84 -
        dropBalance * 1.4 -
        Math.abs(lockupTravelMm - 5.2) * 2.2 -
        mlStabilityN * 0.45 +
        zmArchTransitionBonus +
        (family === "square-twist-t3" ? 8 : 0),
      20,
      96,
    ),
  );
  const lightweight = Math.round(
    clamp(114 - (dfm.estimatedSoleMassG - 85) * 0.42, 10, 98),
  );

  const radarScores: RadarScores = {
    cushioning,
    stability,
    rebound,
    propulsion,
    transition,
    lightweight,
  };

  // Per-block gait-phase stress map (0..1)
  const blockStress = computeBlockStressMap(input.design, gaitProgress, input.blocks);

  return {
    materialId,
    family,
    ds1,
    ds2,
    energyReturnPct,
    apPropulsionN,
    mlStabilityN,
    effectiveNu,
    auxeticActive,
    lockupTravelMm,
    peakTravelMm: Number(peakTravelMm.toFixed(2)),
    peakLoadN: Number(peakLoadN.toFixed(1)),
    curve,
    radarScores,
    gaitPhase,
    gaitProgress,
    blockStress,
    dfm,
  };
}

export type VerdictTone = "teal" | "cyan" | "emerald" | "amber" | "muted";

export interface AtsslKpiVerdict {
  label: string;
  tone: VerdictTone;
  /** Normalized 0..1 fill ratio for thin visual range bar. */
  fill: number;
}

export interface AtsslVerdictSummary {
  ds1: AtsslKpiVerdict;
  ds2: AtsslKpiVerdict;
  er: AtsslKpiVerdict;
  ap: AtsslKpiVerdict;
  ml: AtsslKpiVerdict;
  nu: AtsslKpiVerdict;
}

export function evaluateAtsslVerdicts(result: AtsslResult): AtsslVerdictSummary {
  const ds1: AtsslKpiVerdict =
    result.ds1 <= 31.5
      ? { label: "柔和", tone: "teal", fill: clamp((46 - result.ds1) / 28, 0.16, 0.96) }
      : result.ds1 <= 37.5
        ? { label: "均衡", tone: "cyan", fill: clamp((46 - result.ds1) / 28, 0.16, 0.96) }
        : { label: "偏硬", tone: "amber", fill: clamp((46 - result.ds1) / 28, 0.12, 0.96) };

  const ds2: AtsslKpiVerdict =
    result.ds2 <= 66
      ? { label: "优异", tone: "teal", fill: clamp((112 - result.ds2) / 68, 0.18, 0.96) }
      : result.ds2 <= 84
        ? { label: "适中", tone: "cyan", fill: clamp((112 - result.ds2) / 68, 0.18, 0.96) }
        : { label: "偏硬", tone: "amber", fill: clamp((112 - result.ds2) / 68, 0.12, 0.96) };

  const er: AtsslKpiVerdict =
    result.energyReturnPct >= 82.0
      ? { label: "高回弹", tone: "teal", fill: clamp((result.energyReturnPct - 55) / 38, 0.15, 0.98) }
      : result.energyReturnPct >= 74.0
        ? { label: "均衡", tone: "cyan", fill: clamp((result.energyReturnPct - 55) / 38, 0.15, 0.98) }
        : { label: "偏缓", tone: "amber", fill: clamp((result.energyReturnPct - 55) / 38, 0.12, 0.98) };

  const ap: AtsslKpiVerdict =
    result.apPropulsionN >= 48.0
      ? { label: "强推进", tone: "emerald", fill: clamp(result.apPropulsionN / 68, 0.12, 0.98) }
      : result.apPropulsionN >= 36.0
        ? { label: "顺畅", tone: "cyan", fill: clamp(result.apPropulsionN / 68, 0.12, 0.98) }
        : { label: "平稳", tone: "muted", fill: clamp(result.apPropulsionN / 68, 0.12, 0.98) };

  const ml: AtsslKpiVerdict =
    result.mlStabilityN <= 10.5
      ? { label: "极稳", tone: "teal", fill: clamp((22 - result.mlStabilityN) / 18, 0.18, 0.96) }
      : result.mlStabilityN <= 14.5
        ? { label: "稳健", tone: "cyan", fill: clamp((22 - result.mlStabilityN) / 18, 0.18, 0.96) }
        : { label: "偏晃", tone: "amber", fill: clamp((22 - result.mlStabilityN) / 18, 0.14, 0.96) };

  const nu: AtsslKpiVerdict = result.auxeticActive
    ? {
        label: "负泊松吸能",
        tone: "cyan",
        fill: clamp(Math.abs(result.effectiveNu) / 0.25, 0.35, 0.98),
      }
    : {
        label: "常规正泊松",
        tone: "muted",
        fill: clamp(result.effectiveNu / 0.35, 0.2, 0.72),
      };

  return { ds1, ds2, er, ap, ml, nu };
}
