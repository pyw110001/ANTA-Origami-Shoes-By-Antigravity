export interface RadarScores {
  cushioning: number;
  stability: number;
  rebound: number;
  propulsion: number;
  transition: number;
  lightweight: number;
}

export const RADAR_AXES: readonly {
  key: keyof RadarScores;
  label: string;
  shortLabel: string;
}[] = [
  { key: "cushioning", label: "缓震性", shortLabel: "缓震" },
  { key: "stability", label: "稳定性", shortLabel: "稳定" },
  { key: "rebound", label: "回弹性", shortLabel: "回弹" },
  { key: "propulsion", label: "推进力", shortLabel: "推进" },
  { key: "transition", label: "过渡顺畅", shortLabel: "过渡" },
  { key: "lightweight", label: "轻量化", shortLabel: "轻量" },
] as const;

export type BenchmarkSpeedTag = "8 km/h" | "10 km/h";

export interface LabBenchmarkMetrics {
  loadingRateBws?: number;
  eversionRomDeg?: number;
  comMm?: number;
  copPeak?: number;
  copLengthMm?: number;
  mtpRomDeg?: number;
  reboundMms?: number;
  energyReturnPct?: number;
  torsionNm?: number;
  rideScore?: number;
}

export interface LabBenchmark {
  id: string;
  name: string;
  shortName: string;
  brand: "ANTA" | "ON" | "ASICS";
  speedTag: BenchmarkSpeedTag;
  protocol: string;
  summary: string;
  metrics: LabBenchmarkMetrics;
  radarScores: RadarScores;
}

/**
 * Speed-tagged lab benchmarks strictly preserving protocol separation:
 * - 8 km/h: Ningbo University 45-runner biomechanics trial (Img 422–423)
 * - 10 km/h: Anta Sports Science Lab (ATSSL) official comparison (Img 428)
 */
export const LAB_BENCHMARKS: readonly LabBenchmark[] = [
  {
    id: "atssl-h1",
    name: "ANTA H1 (ATSSL 10 km/h)",
    shortName: "H1",
    brand: "ANTA",
    speedTag: "10 km/h",
    protocol: "ATSSL 实测",
    summary: "ER 82.2% (5★) · 踝外翻 ROM 13.1° · 加载率 81.48 BW/s · 扭转 2.4 Nm",
    metrics: {
      loadingRateBws: 81.48,
      eversionRomDeg: 13.1,
      energyReturnPct: 82.2,
      torsionNm: 2.4,
      rideScore: 8.3,
    },
    radarScores: {
      cushioning: 84,
      stability: 58,
      rebound: 89,
      propulsion: 76,
      transition: 62,
      lightweight: 78,
    },
  },
  {
    id: "atssl-hp7",
    name: "ANTA HP7 (ATSSL 10 km/h)",
    shortName: "HP7",
    brand: "ANTA",
    speedTag: "10 km/h",
    protocol: "ATSSL 实测",
    summary: "ER 78.6% (4★) · 踝外翻 ROM 11.2° (4★) · COP 225.8 mm · RIDE 4.3",
    metrics: {
      eversionRomDeg: 11.2,
      energyReturnPct: 78.6,
      copLengthMm: 225.8,
      rideScore: 4.3,
    },
    radarScores: {
      cushioning: 80,
      stability: 78,
      rebound: 83,
      propulsion: 74,
      transition: 86,
      lightweight: 76,
    },
  },
  {
    id: "atssl-on-cloudrunner3",
    name: "ON Cloudrunner 3 max (10 km/h)",
    shortName: "ON CR3",
    brand: "ON",
    speedTag: "10 km/h",
    protocol: "ATSSL 实测",
    summary: "ER 62.8% · 踝外翻 ROM 9.8° · 强稳定低回弹标杆",
    metrics: {
      eversionRomDeg: 9.8,
      energyReturnPct: 62.8,
    },
    radarScores: {
      cushioning: 74,
      stability: 89,
      rebound: 54,
      propulsion: 62,
      transition: 78,
      lightweight: 70,
    },
  },
  {
    id: "atssl-asics-kayano33",
    name: "ASICS Kayano 33 (10 km/h)",
    shortName: "Kayano 33",
    brand: "ASICS",
    speedTag: "10 km/h",
    protocol: "ATSSL 实测",
    summary: "踝外翻 ROM 9.7° · 传统支撑稳态标杆",
    metrics: {
      eversionRomDeg: 9.7,
    },
    radarScores: {
      cushioning: 78,
      stability: 92,
      rebound: 66,
      propulsion: 60,
      transition: 80,
      lightweight: 64,
    },
  },
  {
    id: "ningbo-h1",
    name: "ANTA H1 (宁大 8 km/h)",
    shortName: "H1",
    brand: "ANTA",
    speedTag: "8 km/h",
    protocol: "宁大 45人实测",
    summary: "加载率 46.69 BW/s · 外翻 9.40° · COM 61.66 mm · COP 6.01 · MTP 11.02°",
    metrics: {
      loadingRateBws: 46.69,
      eversionRomDeg: 9.4,
      comMm: 61.66,
      copPeak: 6.01,
      mtpRomDeg: 11.02,
      reboundMms: 9.96,
    },
    radarScores: {
      cushioning: 88,
      stability: 74,
      rebound: 68,
      propulsion: 70,
      transition: 72,
      lightweight: 78,
    },
  },
  {
    id: "ningbo-hp4",
    name: "ANTA HP4 (宁大 8 km/h)",
    shortName: "HP4",
    brand: "ANTA",
    speedTag: "8 km/h",
    protocol: "宁大 45人实测",
    summary: "加载率 46.39 BW/s · 外翻 8.94° · COM 66.50 mm · COP 5.27 · 回弹 23.13 mm/s",
    metrics: {
      loadingRateBws: 46.39,
      eversionRomDeg: 8.94,
      comMm: 66.5,
      copPeak: 5.27,
      mtpRomDeg: 9.25,
      reboundMms: 23.13,
    },
    radarScores: {
      cushioning: 90,
      stability: 86,
      rebound: 92,
      propulsion: 68,
      transition: 88,
      lightweight: 75,
    },
  },
  {
    id: "ningbo-zp2",
    name: "ANTA ZP2 (宁大 8 km/h)",
    shortName: "ZP2",
    brand: "ANTA",
    speedTag: "8 km/h",
    protocol: "宁大 45人实测",
    summary: "加载率 69.99 BW/s · 外翻 10.36° · COM 65.38 mm · MTP 16.09° · 回弹 14.96 mm/s",
    metrics: {
      loadingRateBws: 69.99,
      eversionRomDeg: 10.36,
      comMm: 65.38,
      copPeak: 5.63,
      mtpRomDeg: 16.09,
      reboundMms: 14.96,
    },
    radarScores: {
      cushioning: 62,
      stability: 64,
      rebound: 78,
      propulsion: 90,
      transition: 76,
      lightweight: 82,
    },
  },
] as const;

export function getBenchmarkById(id: string): LabBenchmark {
  return LAB_BENCHMARKS.find((b) => b.id === id) ?? LAB_BENCHMARKS[0];
}

export type RunnerProfileId =
  | "novice"
  | "intermediate"
  | "high-bmi"
  | "lateral-wear"
  | "commuter";

export interface RunnerProfile {
  id: RunnerProfileId;
  label: string;
  shortLabel: string;
  description: string;
  referenceBenchmarkId: string;
  targetKpis: {
    ds1Range: readonly [min: number, max: number];
    ds2Range: readonly [min: number, max: number];
    minErPct: number;
    maxMlStabilityN: number;
    minApPropulsionN: number;
  };
  recommendedZones: {
    heelLateral: string;
    heelMedial: string;
    midfoot: string;
    forefoot: string;
  };
  strategyNote: string;
}

export const RUNNER_PROFILES: Record<RunnerProfileId, RunnerProfile> = {
  novice: {
    id: "novice",
    label: "初跑大众 (H1/HP7 基准)",
    shortLabel: "初跑",
    description: "6–9 km/h 慢跑，强调柔和落地与防过度外翻",
    referenceBenchmarkId: "atssl-hp7",
    targetKpis: {
      ds1Range: [15, 22],
      ds2Range: [62, 88],
      minErPct: 76,
      maxMlStabilityN: 16,
      minApPropulsionN: 24,
    },
    recommendedZones: {
      heelLateral: "Block ⑫ 负泊松比柔缓",
      heelMedial: "Block ① 实心防内旋",
      midfoot: "Block ⑦ 稳态过渡",
      forefoot: "Block ② 折痕推进",
    },
    strategyNote: "后跟外柔内刚 + 中足承托，兼顾脚感与初跑护踝",
  },
  intermediate: {
    id: "intermediate",
    label: "进阶训练 (HP4/Super A)",
    shortLabel: "进阶",
    description: "9–12 km/h 节奏/有氧跑，追求高回弹与滚转推进",
    referenceBenchmarkId: "atssl-h1",
    targetKpis: {
      ds1Range: [17, 25],
      ds2Range: [70, 96],
      minErPct: 80,
      maxMlStabilityN: 18,
      minApPropulsionN: 36,
    },
    recommendedZones: {
      heelLateral: "斜列水弹 / 氮90",
      heelMedial: "厚肋水弹支撑",
      midfoot: "A字桥强化力流",
      forefoot: "前掌斜列 +12° 推进",
    },
    strategyNote: "提升前掌倾角与 A-P 推进力，保持 80%+ 能量回归",
  },
  "high-bmi": {
    id: "high-bmi",
    label: "大体重跑者 (抗溃缩)",
    shortLabel: "大体重",
    description: "BMI ≥ 26，高冲击载荷下防触底与抗侧倾优先",
    referenceBenchmarkId: "atssl-asics-kayano33",
    targetKpis: {
      ds1Range: [21, 32],
      ds2Range: [78, 115],
      minErPct: 74,
      maxMlStabilityN: 12,
      minApPropulsionN: 20,
    },
    recommendedZones: {
      heelLateral: "4.0mm 厚肋防溃缩",
      heelMedial: "Block ① 实心泡棉柱",
      midfoot: "高刚度承托锁止",
      forefoot: "双层上软下硬结构",
    },
    strategyNote: "提高主肋厚并保留 ≥60% 实心泡棉，严控 M-L 侧摆 ≤ 12 N",
  },
  "lateral-wear": {
    id: "lateral-wear",
    label: "后跟外侧重度磨损",
    shortLabel: "外侧磨",
    description: "外侧着地冲击集中，需要精准负泊松比吸能与内侧止摆",
    referenceBenchmarkId: "ningbo-hp4",
    targetKpis: {
      ds1Range: [14, 21],
      ds2Range: [60, 86],
      minErPct: 78,
      maxMlStabilityN: 13,
      minApPropulsionN: 26,
    },
    recommendedZones: {
      heelLateral: "Block ⑫ 负泊松比吸能",
      heelMedial: "Block ① 实心止摆",
      midfoot: "外侧加肋引导力线",
      forefoot: "平衡水弹单元",
    },
    strategyNote: "后跟外侧启用负泊松比内收吸能，内侧刚性锁止抑制外翻",
  },
  commuter: {
    id: "commuter",
    label: "通勤漫步 (体制内/外勤)",
    shortLabel: "通勤",
    description: "低速步行与久站，重视低载初段舒适、易清洁与低调稳态",
    referenceBenchmarkId: "atssl-on-cloudrunner3",
    targetKpis: {
      ds1Range: [13, 20],
      ds2Range: [58, 82],
      minErPct: 72,
      maxMlStabilityN: 11,
      minApPropulsionN: 16,
    },
    recommendedZones: {
      heelLateral: "低对比小孔/防尘膜",
      heelMedial: "实心稳态泡棉",
      midfoot: "隐形 A 字桥支撑",
      forefoot: "2.8mm 薄肋柔折",
    },
    strategyNote: "优先降低 DS I 步行脚感与 M-L 摆动，兼顾排泥清洁 ≥ 70 分",
  },
};

export const RUNNER_PROFILE_LIST: readonly RunnerProfile[] = [
  RUNNER_PROFILES.novice,
  RUNNER_PROFILES.intermediate,
  RUNNER_PROFILES["high-bmi"],
  RUNNER_PROFILES["lateral-wear"],
  RUNNER_PROFILES.commuter,
];
