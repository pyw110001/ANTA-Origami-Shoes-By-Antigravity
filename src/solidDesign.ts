import { DEFAULT_DESIGN, REGIONS, type Region, type SoleSettings } from "./design.ts";

export const SOLID_PRESETS = [
  { id: "staggered", label: "基准错列", change: "全区 3.2 mm 肋" },
  { id: "thin-forefoot", label: "前掌薄肋", change: "前掌 2.8 mm 肋" },
  { id: "thick-heel", label: "后跟厚肋", change: "后跟 4.0 mm 肋" },
  { id: "angled-forefoot", label: "前掌斜列", change: "前掌 18 mm 孔 · +12°" },
  { id: "wide-open", label: "疏排大孔", change: "每侧 6 块 · 23 mm 孔" },
] as const;

export type SolidPreset = (typeof SOLID_PRESETS)[number]["id"];

export type BlockMorphology = "waterbomb" | "slash" | "auxetic" | "dense" | "solid";

export interface ZoneMorphologyMap {
  forefoot: BlockMorphology;
  midfoot: BlockMorphology;
  heelLateral: BlockMorphology;
  heelMedial: BlockMorphology;
}

export type SoleArchitectureId =
  | "h1-waterbomb"
  | "atssl-4zone"
  | "slash-45"
  | "hp4-stable"
  | "h2-foam-first";

export const DEFAULT_ZONE_MORPHOLOGY: ZoneMorphologyMap = {
  forefoot: "waterbomb",
  midfoot: "waterbomb",
  heelLateral: "waterbomb",
  heelMedial: "waterbomb",
};

export const BLOCK_MORPHOLOGY_META: Record<
  BlockMorphology,
  { label: string; shortLabel: string; tag: string; desc: string; color: string }
> = {
  waterbomb: {
    label: "水雷折中底",
    shortLabel: "水雷折",
    tag: "⑦ ATSSL",
    desc: "经典双肋折纸梯形开窗，均衡缓震与能量回弹",
    color: "#A8B6C8",
  },
  slash: {
    label: "45° 斜折推进",
    shortLabel: "斜折推进",
    tag: "② SLASH",
    desc: "前倾平行四边形斜肋与斜向通孔，引导前后向推进力流",
    color: "#D4A373",
  },
  auxetic: {
    label: "负泊松比内凹块",
    shortLabel: "负泊松比",
    tag: "⑫ AUXETIC",
    desc: "内凹蝶形厚壁发泡单元，受压向心收缩防外扩吸能",
    color: "#5EC4E8",
  },
  dense: {
    label: "密排双窗高稳块",
    shortLabel: "密排双窗",
    tag: "HP4 稳态",
    desc: "中置加强竖肋分隔双窗，高抗压刚度抑制侧倾",
    color: "#8195C9",
  },
  solid: {
    label: "实心超临界泡棉",
    shortLabel: "实心泡棉",
    tag: "① SOLID",
    desc: "无穿孔连续模压高回弹泡棉，提供内侧最高支撑防内翻",
    color: "#D6DCE5",
  },
};

export const SOLE_ARCHITECTURES: readonly {
  id: SoleArchitectureId;
  label: string;
  summary: string;
  zones: ZoneMorphologyMap;
}[] = [
  {
    id: "atssl-4zone",
    label: "ATSSL 黄金 4 分区",
    summary: "外跟负泊松比⑫ · 内跟实心① · 中足水雷⑦ · 前掌斜折②",
    zones: { forefoot: "slash", midfoot: "waterbomb", heelLateral: "auxetic", heelMedial: "solid" },
  },
  {
    id: "h1-waterbomb",
    label: "H1 全水雷基准",
    summary: "全底经典水雷折中底基准构型",
    zones: { forefoot: "waterbomb", midfoot: "waterbomb", heelLateral: "waterbomb", heelMedial: "waterbomb" },
  },
  {
    id: "slash-45",
    label: "SLASH 斜折推进",
    summary: "前倾斜折壁引导前后向推进力流",
    zones: { forefoot: "slash", midfoot: "slash", heelLateral: "slash", heelMedial: "dense" },
  },
  {
    id: "hp4-stable",
    label: "HP4 高稳通勤",
    summary: "后跟中足密排双肋抗侧倾 · 前掌灵动水雷",
    zones: { forefoot: "waterbomb", midfoot: "dense", heelLateral: "dense", heelMedial: "solid" },
  },
  {
    id: "h2-foam-first",
    label: "H2/∞ 泡棉优先",
    summary: "仅关键着地/蹬伸区开窗 · 其余保留高回弹实心泡棉",
    zones: { forefoot: "waterbomb", midfoot: "solid", heelLateral: "auxetic", heelMedial: "solid" },
  },
];

export interface BlockSettings {
  opening: number;
  rib: number;
  angle: number;
  yaw?: number;
}

export interface SolidDesign {
  preset: SolidPreset;
  sole: SoleSettings;
  stack: { forefoot: number; heel: number };
  perSide: number;
  regions: Record<Region, BlockSettings>;
  blockYaw?: Record<string, number>;
  zoneMorphology?: ZoneMorphologyMap;
}

export const SOLID_RANGES = {
  forefoot: [20, 33], heel: [24, 40], perSide: [5, 9],
  opening: [10, 29], rib: [2.5, 5], angle: [12, 34], yaw: [-20, 20],
} as const;

export const LOAD_CASES = [
  { id: "uniform", label: "整底均匀下压" },
  { id: "heel", label: "后跟外侧 · Ø50 mm" },
  { id: "forefoot", label: "前掌 · Ø50 mm" },
  { id: "sample", label: "单块平压" },
] as const;

export type LoadCase = (typeof LOAD_CASES)[number]["id"];
export type BlockSide = "lateral" | "medial";
export type Side = BlockSide;
export const SIDE_NAME: Record<BlockSide, string> = { lateral: "外侧", medial: "内侧" };

export function blockZoneKey(block: { region: Region; side: Side }): keyof ZoneMorphologyMap {
  if (block.region === "forefoot") return "forefoot";
  if (block.region === "midfoot") return "midfoot";
  return block.side === "lateral" ? "heelLateral" : "heelMedial";
}

export const SOLID_ZONES = [.32, .57] as const;
export const OUTSOLE = 3;
export const CARRIER = 3;
export const PAD = 1.5;
export const TEST_TRAVEL = 4;
export const MAX_TRAVEL = 8;
export const LOAD_RADIUS = 25;

export function solidPreset(preset: SolidPreset, sole: SoleSettings = DEFAULT_DESIGN.sole): SolidDesign {
  const regions = Object.fromEntries(REGIONS.map(zone => [zone, {
    opening: preset === "wide-open" ? 23 : preset === "angled-forefoot" && zone === "forefoot" ? 18 : 20,
    yaw: preset === "angled-forefoot" && zone === "forefoot" ? 12 : 0,
    angle: 22,
    rib: preset === "thin-forefoot" && zone === "forefoot" ? 2.8
      : preset === "thick-heel" && zone === "heel" ? 4 : 3.2,
  }])) as SolidDesign["regions"];
  return { preset, sole: { ...sole }, stack: { forefoot: 24, heel: 32 }, perSide: preset === "wide-open" ? 6 : 7,
    regions, blockYaw: {} };
}

export function solidRegion(x: number, length: number): Region {
  return x < length * SOLID_ZONES[0] ? "heel" : x < length * SOLID_ZONES[1] ? "midfoot" : "forefoot";
}
