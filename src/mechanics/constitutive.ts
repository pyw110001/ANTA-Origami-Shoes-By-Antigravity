import { clamp, REGIONS } from "../design.ts";
import type { SolidDesign } from "../solidDesign.ts";

export type MidsoleMaterialId =
  | "nitrogen-80"
  | "nitrogen-90"
  | "etpu"
  | "cnc-eva"
  | "fdm-tpu85a";

export type OrigamiTopologyId =
  | "waterbomb-block"
  | "classic-waterbomb"
  | "square-twist-t3"
  | "quad-waterbomb"
  | "auxetic-hex-12"
  | "solid-foam-01";

export interface MidsoleMaterialSpec {
  id: MidsoleMaterialId;
  label: string;
  shortLabel: string;
  process: string;
  densityGcm3: number;
  modulusMpa: number;
  intrinsicErPct: number;
  skinFactor: number;
  poissonBase: number;
  note?: string;
  warning?: string;
  isPrototypeOnly?: boolean;
}

export const MIDSOLE_MATERIALS: Record<MidsoleMaterialId, MidsoleMaterialSpec> = {
  "nitrogen-80": {
    id: "nitrogen-80",
    label: "安踏氮 80 模压发泡",
    shortLabel: "氮80",
    process: "超临界物理发泡 · 模压闭孔表皮",
    densityGcm3: 0.13,
    modulusMpa: 2.4,
    intrinsicErPct: 84,
    skinFactor: 1.0,
    poissonBase: 0.18,
    note: "量产基准",
  },
  "nitrogen-90": {
    id: "nitrogen-90",
    label: "安踏氮 90 超临界",
    shortLabel: "氮90",
    process: "高阶超临界发泡 · 模压闭孔表皮",
    densityGcm3: 0.11,
    modulusMpa: 2.1,
    intrinsicErPct: 88,
    skinFactor: 1.0,
    poissonBase: 0.17,
    note: "轻量高回弹",
  },
  etpu: {
    id: "etpu",
    label: "ETPU 爆米花发泡",
    shortLabel: "ETPU",
    process: "发泡珠粒蒸汽模压",
    densityGcm3: 0.19,
    modulusMpa: 2.9,
    intrinsicErPct: 81,
    skinFactor: 1.0,
    poissonBase: 0.22,
    note: "H1 一代基准",
  },
  "cnc-eva": {
    id: "cnc-eva",
    label: "CNC 雕刻开孔 EVA",
    shortLabel: "CNC EVA",
    process: "板材机加工雕刻（无闭孔表皮）",
    densityGcm3: 0.16,
    modulusMpa: 2.2,
    intrinsicErPct: 74,
    skinFactor: 0.86,
    poissonBase: 0.16,
    warning: "缺少模压闭合表皮，已自动应用 0.86 刚度补偿",
    isPrototypeOnly: true,
  },
  "fdm-tpu85a": {
    id: "fdm-tpu85a",
    label: "FDM 85A TPU 3D打印",
    shortLabel: "FDM TPU",
    process: "熔融沉积成型 · 多层轮廓壳壁",
    densityGcm3: 1.12,
    modulusMpa: 14.5,
    intrinsicErPct: 66,
    skinFactor: 1.38,
    poissonBase: 0.38,
    warning: "壳壁过硬效应显著，与发泡结论可能反转，仅作 60-80% 趋势初筛",
    isPrototypeOnly: true,
  },
};

export const MIDSOLE_MATERIAL_LIST: readonly MidsoleMaterialSpec[] = [
  MIDSOLE_MATERIALS["nitrogen-80"],
  MIDSOLE_MATERIALS["nitrogen-90"],
  MIDSOLE_MATERIALS.etpu,
  MIDSOLE_MATERIALS["cnc-eva"],
  MIDSOLE_MATERIALS["fdm-tpu85a"],
];

export type DfmStatus = "pass" | "warn" | "fail";

export interface DfmCheckItem {
  id: "wallThickness" | "effectiveDensity" | "foamRetention" | "debrisOpenness";
  label: string;
  valueText: string;
  status: DfmStatus;
  detail: string;
}

export interface DfmEvaluationOptions {
  panelThicknessMm?: number;
  hasDustShield?: boolean;
  family?: OrigamiTopologyId;
}

export interface DfmReport {
  materialId: MidsoleMaterialId;
  overall: DfmStatus;
  wallThickness: DfmCheckItem & { minMm: number; maxMm: number };
  effectiveDensity: DfmCheckItem & { valueGcm3: number };
  foamRetention: DfmCheckItem & { retentionPct: number; cavityPct: number };
  debrisOpenness: DfmCheckItem & { score: number };
  estimatedSoleMassG: number;
  materialWarning: string | null;
  checks: readonly DfmCheckItem[];
}

/**
 * Estimates effective midsole hollowing ratio (0..0.85) from parametric block settings and topology.
 */
export function estimateEffectiveCavityRatio(
  design: SolidDesign,
  family: OrigamiTopologyId = "waterbomb-block",
): number {
  if (family === "solid-foam-01") return 0.02;

  const avgOpening =
    REGIONS.reduce((sum, r) => sum + design.regions[r].opening, 0) / REGIONS.length;
  const avgRib =
    REGIONS.reduce((sum, r) => sum + design.regions[r].rib, 0) / REGIONS.length;
  const avgAngle =
    REGIONS.reduce((sum, r) => sum + design.regions[r].angle, 0) / REGIONS.length;

  const pitch = (design.sole.length * 0.8) / Math.max(1, design.perSide);
  const windowFraction = clamp(avgOpening / Math.max(12, pitch), 0.15, 0.82);
  const ribReduction = clamp((avgRib - 2.5) / 10, 0, 0.25);
  const angleFactor = 1 - clamp((avgAngle - 20) / 140, -0.08, 0.12);

  // Two lateral/medial lanes span ~54% of midsole core volume (excluding carriers, spine, end caps)
  const laneShare = 0.62;
  const familyScale =
    family === "auxetic-hex-12"
      ? 1.18
      : family === "quad-waterbomb"
        ? 1.08
        : family === "square-twist-t3"
          ? 0.96
          : 1.0;

  return clamp(
    (windowFraction - ribReduction) * laneShare * angleFactor * familyScale,
    0.04,
    0.82,
  );
}

/**
 * Evaluates manufacturability & consumer-pain-point guardrails against Anta workshop limits:
 * - Wall thickness: 1.0–5.0 mm (12-03 Meeting #02)
 * - Effective density: ≤ 1.0 g/cm³ pass, 1.0–1.2 warn, > 1.2 fail (12-03 Meeting #02)
 * - Foam retention: warns when hollowing > 58% (Tongji Slide 4 foam-vs-structure thesis)
 * - Debris openness: mud/pebble cleanability 0–100 (Kantar #3 pain point, 15/72 mentions)
 */
export function evaluateDfm(
  design: SolidDesign,
  materialId: MidsoleMaterialId,
  effectiveCavityRatio: number,
  options: DfmEvaluationOptions = {},
): DfmReport {
  const material = MIDSOLE_MATERIALS[materialId];
  const cavity = clamp(effectiveCavityRatio, 0, 0.92);

  // 1. Wall thickness check (1.0–5.0 mm pass)
  const ribs = REGIONS.map((r) => design.regions[r].rib);
  if (typeof options.panelThicknessMm === "number" && Number.isFinite(options.panelThicknessMm)) {
    ribs.push(options.panelThicknessMm);
  }
  const minMm = Math.min(...ribs);
  const maxMm = Math.max(...ribs);
  const wallOk = minMm >= 1.0 && maxMm <= 5.0;
  const wallStatus: DfmStatus = wallOk ? "pass" : "warn";
  const wallThickness: DfmReport["wallThickness"] = {
    id: "wallThickness",
    label: "肋壁厚",
    minMm: Number(minMm.toFixed(2)),
    maxMm: Number(maxMm.toFixed(2)),
    valueText:
      Math.abs(maxMm - minMm) < 0.05
        ? `${minMm.toFixed(1)} mm`
        : `${minMm.toFixed(1)}–${maxMm.toFixed(1)} mm`,
    status: wallStatus,
    detail: wallOk
      ? "满足 1.0–5.0 mm 发泡/脱模壁厚窗口"
      : minMm < 1.0
        ? `最薄壁 ${minMm.toFixed(2)} mm < 1.0 mm，存在撕裂与脱模风险`
        : `最厚壁 ${maxMm.toFixed(2)} mm > 5.0 mm，折纸折痕屈曲受阻`,
  };

  // 2. Effective structural density (g/cm³) & realistic sole mass (g)
  // Planform area ~0.685 * L * W (mm² -> cm²), average midsole height (heel+forefoot)/2
  const planformCm2 = (design.sole.length * design.sole.width * 0.685) / 100;
  const avgMidsoleHeightCm = ((design.stack.heel + design.stack.forefoot) * 0.5 - 3) / 10;
  const outsoleHeightCm = 0.3;
  const midsoleEnvelopeCm3 = Math.max(120, planformCm2 * Math.max(1.2, avgMidsoleHeightCm));
  const outsoleVolumeCm3 = planformCm2 * outsoleHeightCm * 0.78;

  // FDM 85A TPU retains rigid perimeter shells & dense top/bottom layers around every window,
  // keeping apparent density close to filament density (> 1.0 g/cm³).
  const isFdm = materialId === "fdm-tpu85a";
  const retainedSolidFraction = isFdm
    ? clamp(1 - cavity * 0.16, 0.82, 1.0)
    : clamp(1 - cavity * 0.72, 0.22, 1.0);
  const foamCoreMassG = midsoleEnvelopeCm3 * retainedSolidFraction * material.densityGcm3;
  const outsoleMassG = outsoleVolumeCm3 * 1.08;
  const estimatedSoleMassG = Number((foamCoreMassG + outsoleMassG).toFixed(1));

  // Apparent midsole+skin structural density in g/cm³
  const rubberDensityContribution = isFdm ? 0.11 : 0.08;
  const effectiveDensityVal = Number(
    (material.densityGcm3 * retainedSolidFraction + rubberDensityContribution).toFixed(2),
  );
  const densityStatus: DfmStatus =
    effectiveDensityVal > 1.2 ? "fail" : effectiveDensityVal > 1.0 ? "warn" : "pass";
  const effectiveDensity: DfmReport["effectiveDensity"] = {
    id: "effectiveDensity",
    label: "等效密度",
    valueGcm3: effectiveDensityVal,
    valueText: `${effectiveDensityVal.toFixed(2)} g/cm³`,
    status: densityStatus,
    detail:
      densityStatus === "pass"
        ? "低于 1.0 g/cm³ 轻量化阈值"
        : densityStatus === "warn"
          ? "处于 1.0–1.2 g/cm³ 偏重预警区（FDM 壳壁过重效应）"
          : "超过 1.2 g/cm³ 上限，超出慢跑鞋量产重量约束",
  };

  // 3. Foam retention check (Tongji Slide 4: hollowing > 58% degrades foam rebound)
  const cavityPct = Number((cavity * 100).toFixed(1));
  const retentionPct = Number(((1 - cavity) * 100).toFixed(1));
  const foamStatus: DfmStatus = cavityPct > 58 ? "warn" : "pass";
  const foamRetention: DfmReport["foamRetention"] = {
    id: "foamRetention",
    label: "泡棉保留",
    retentionPct,
    cavityPct,
    valueText: `${Math.round(retentionPct)}%`,
    status: foamStatus,
    detail:
      foamStatus === "pass"
        ? `镂空率 ${cavityPct.toFixed(0)}% ≤ 58%，兼顾折纸力流与泡棉回弹`
        : `镂空率 ${cavityPct.toFixed(0)}% > 58%（结构丰富度与泡棉性能成反比），建议回补实心泡棉区`,
  };

  // 4. Debris / mud cleanability score (0–100) addressing Kantar #3 pain point (15/72)
  const avgOpening =
    REGIONS.reduce((sum, r) => sum + design.regions[r].opening, 0) / REGIONS.length;
  const avgAngle =
    REGIONS.reduce((sum, r) => sum + design.regions[r].angle, 0) / REGIONS.length;
  let debrisScore: number;
  if (options.family === "solid-foam-01" || cavity < 0.05) {
    debrisScore = 96;
  } else {
    // Wider openings flush pebbles cleanly; narrow deep slots (10–15 mm) trap mud & gravel
    const openingScore = clamp(((avgOpening - 10) / 18) * 58 + 30, 26, 90);
    const anglePenalty = clamp((avgAngle - 24) * 0.9, -4, 12);
    const countPenalty = Math.max(0, design.perSide - 7) * 4;
    const shieldBonus = options.hasDustShield ? 24 : 0;
    debrisScore = Math.round(clamp(openingScore - anglePenalty - countPenalty + shieldBonus, 18, 98));
  }
  const debrisStatus: DfmStatus = debrisScore >= 65 ? "pass" : "warn";
  const debrisOpenness: DfmReport["debrisOpenness"] = {
    id: "debrisOpenness",
    label: "排泥清洁",
    score: debrisScore,
    valueText: `${debrisScore}/100`,
    status: debrisStatus,
    detail: options.hasDustShield
      ? "已启用半透防尘膜（化解 Kantar 15/72 卡石积泥痛点）"
      : debrisStatus === "pass"
        ? "孔道开敞度良好，泥沙碎石较易冲洗排出"
        : "孔腔偏窄易卡碎石与积泥（Kantar #3 痛点 15/72），建议扩孔或加防尘膜",
  };

  const checks: readonly DfmCheckItem[] = [
    wallThickness,
    effectiveDensity,
    foamRetention,
    debrisOpenness,
  ];
  const overall: DfmStatus = checks.some((c) => c.status === "fail")
    ? "fail"
    : checks.some((c) => c.status === "warn") || Boolean(material.warning)
      ? "warn"
      : "pass";

  return {
    materialId,
    overall,
    wallThickness,
    effectiveDensity,
    foamRetention,
    debrisOpenness,
    estimatedSoleMassG,
    materialWarning: material.warning ?? null,
    checks,
  };
}
