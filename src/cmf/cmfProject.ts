import { studyFor, studyEdition, records } from "../study/registry.ts";
import {displayLabel, type Language} from "../i18n.ts";
import { foldRows, validateDetails, foldRegion, type studioEdition } from "./foldColors.ts";
export const CMF_FORMAT = "water-bomb-cmf";
export const CMF_ASSET_FORMAT = "water-bomb-cmf-asset";
export const MAX_CMF_GLB_BYTES = 16 * 1024 * 1024;
export const MAX_PROJECT_BYTES = Math.ceil(MAX_CMF_GLB_BYTES / 3) * 4 + 512 * 1024;

export const VARIANT_IDS = ["A", "B"] as const;
export type VariantId = typeof VARIANT_IDS[number];

export const DEFAULT_BRIDGE_FACET_COLOR = "#697d75";

export interface BridgeFacetAccentOptions {
  enabled: boolean;
  facetIndex: number;
  color: string;
}

export const MATERIALS = {
  foam: { label: "微孔泡棉", repeatMm: 6, bump: 0.00037 },
  weave: { label: "斜纹织物", repeatMm: 5, bump: 0.00031 },
  rubber: { label: "细纹橡胶", repeatMm: 3.5, bump: 0.00024 },
  film: { label: "平滑覆膜", repeatMm: 5, bump: 0 },
  openKnit: { label: "疏织网眼", repeatMm: 4.5, bump: 0.00046 },
  fineKnit: { label: "细密平针", repeatMm: 3.5, bump: 0.00033 },
  denseKnit: { label: "加密横纹", repeatMm: 3, bump: 0.00033 },
} as const;
export const KNIT_PRESETS = ["openKnit", "fineKnit", "denseKnit", "weave"] as const;

export const FINISHES = {
  matte: { label: "哑光", roughness: 0.83, clearcoat: 0 },
  satin: { label: "半哑", roughness: 0.53, clearcoat: 0.12 },
  gloss: { label: "亮面", roughness: 0.25, clearcoat: 0.56 },
  frosted: { label: "磨砂半透", roughness: 0.30, clearcoat: 0.18 },
} as const;

export const CMF_VIEWS = [
  { id: "oblique", label: "前斜" },
  { id: "lateral", label: "外侧" },
  { id: "medial", label: "内侧" },
  { id: "top", label: "俯视" },
  { id: "bottom", label: "底视" },
  { id: "detail", label: "后跟" },
  { id: "upperDetail", label: "鞋面" },
  { id: "rear", label: "后斜" },
  { id: "midfoot", label: "中足" },
  { id: "fore", label: "前掌" },
  { id: "section", label: "剖面" },
] as const;

export type MaterialPreset = keyof typeof MATERIALS;
export type FinishPreset = keyof typeof FINISHES;
export type CmfView = typeof CMF_VIEWS[number]["id"];
export type CmfLayer = "base" | "film" | "print";

export interface CmfRegion {
  id: string;
  label: string;
  nodes: string[];
  kind?: "sole" | "knit" | "trim";
  filmNodes?: string[];
  printNodes?: string[];
  faceCount?: number;
}

export interface CmfAssembly {
  soleRevision: string;
  soleSha256: string;
  upperRevision: string;
  referenceFile: string;
  referencePages: string;
}

export interface CmfManifest {
  format: typeof CMF_ASSET_FORMAT;
  version: 1 | 2;
  id: string;
  revision: string;
  file: string;
  sha256: string;
  source: {
    file: string;
    sha256: string;
    variant: string;
    displacementMm: number;
  };
  assembly?: CmfAssembly;
  orientation: { unit: "m"; up: "+Y"; toe: "+X"; lateral: "+Z"|"-Z" };
  dimensionsMm: { length: number; width: number; height: number };
  regions: CmfRegion[];
}

export interface CmfAsset {
  manifest: CmfManifest;
  glbBase64: string;
}

export interface CmfKnit {
  directionDeg: number;
  relief: number;
}

export interface CmfFilm {
  enabled: boolean;
  tint: string;
  strength: number;
  gloss: number;
}

export interface CmfPrint {
  enabled: boolean;
  color: string;
  gloss: number;
  relief: number;
}

export interface CmfAssignment {
  color: string;
  material: MaterialPreset;
  finish: FinishPreset;
  repeatMm: number;
  knit?: CmfKnit;
  film?: CmfFilm;
  print?: CmfPrint;
  materialCode: string;
  process: string;
  sampleId: string;
  recheck?: boolean;
}

export const UPPER_PATTERNS = {
  "vein-flow": { label: "流线骨架", desc: "热熔 TPU 流线筋骨 + 双色渐变" },
  "wave-grad": { label: "波浪渐变", desc: "S 形波浪双色渐变 + 斜向暗纹" },
  "saddle-trim": { label: "鞍座拼色", desc: "拼接合成革鞍座 + 防撞泥边" },
  "cage-speed": { label: "机能笼骨", desc: "斜向系带龙骨 + 竞速侧翼" },
  "minimal-knit": { label: "低调暗纹", desc: "同色系分区织纹 + 细反光饰条" },
} as const;
export type UpperPatternId = keyof typeof UPPER_PATTERNS;

export interface CmfPatternRecipe {
  pattern: UpperPatternId;
  secondaryColor: string;
  accentColor: string;
  reflectiveColor: string;
  gradientStrength: number;
  ribStrength: number;
  midsoleGradientColor: string;
  midsoleGradientStrength: number;
}

export const DEFAULT_PATTERN_RECIPES: Readonly<Record<VariantId, CmfPatternRecipe>> = {
  A: {
    pattern: "vein-flow",
    secondaryColor: "#48818c",
    accentColor: "#2f7480",
    reflectiveColor: "#dff3f6",
    gradientStrength: 0.62,
    ribStrength: 0.76,
    midsoleGradientColor: "#5e92ad",
    midsoleGradientStrength: 0.44,
  },
  B: {
    pattern: "minimal-knit",
    secondaryColor: "#938c80",
    accentColor: "#756e64",
    reflectiveColor: "#dedad2",
    gradientStrength: 0.36,
    ribStrength: 0.48,
    midsoleGradientColor: "#9a9489",
    midsoleGradientStrength: 0.24,
  },
};

export function defaultPatternRecipe(variant: VariantId = "A"): CmfPatternRecipe {
  return { ...DEFAULT_PATTERN_RECIPES[variant] };
}

export function clonePatternRecipe(recipe: CmfPatternRecipe): CmfPatternRecipe {
  return { ...recipe };
}

export const taskStates = ["待确认","已送样","已验证","需修改"] as const;
export type TrialTask = { status: typeof taskStates[number]; owner:string; sample:string; date:string; record:string };
export interface CmfVariant {
  foldColors?:Record<string,string>;
  detailEdition?:typeof studioEdition|typeof studyEdition;
  series?: string;
  bridge?: BridgeFacetAccentOptions;
  tasks?: Record<string,TrialTask>;
  name: string;
  assignments: Record<string, CmfAssignment>;
  patternRecipe: CmfPatternRecipe;
}

export type JourneyStep = "sketch" | "solid" | "cmf";

export interface JourneyBookmark {
  fold: ShoeFold;
  feature: string;
  step: JourneyStep;
  editing: boolean;
  variant?: VariantId;
  editorRegion?: string;
}

export interface CmfProject {
  format: typeof CMF_FORMAT;
  version: 1 | 2;
  asset: CmfAsset;
  variants: Record<VariantId, CmfVariant>;
  view: CmfView;
  journey?: JourneyBookmark;
}

const SHA256 = /^[a-f0-9]{64}$/;
const ID = /^[a-z0-9][a-z0-9._-]{0,95}$/;
const HEX = /^#[0-9a-f]{6}$/i;

export function isUpperRegion(region: CmfRegion) {
  return region.kind === "knit" || region.kind === "trim";
}

export function isKnitMaterial(value: MaterialPreset) {
  return KNIT_PRESETS.some(id => id === value);
}

function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("文件缺少需要的分区或方案记录。");
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, label: string, maxLength: number, required = false): string {
  if (typeof value !== "string" || value.length > maxLength || (required && !value.trim())) {
    throw new Error(label + "缺失或长度无效。");
  }
  return value;
}

function number(value: unknown, label: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(label + "超出可用范围。");
  }
  return value;
}

function enabled(value: unknown, label: string): boolean {
  if (typeof value !== "boolean") throw new Error(label + "开关记录无效。");
  return value;
}

function checkedText(value: unknown, label: string, pattern: RegExp): string {
  const result = text(value, label, 128, true);
  if (!pattern.test(result)) throw new Error(label + "格式无效。");
  return result;
}

function readAssembly(value: unknown): CmfAssembly {
  const raw = object(value);
  return {
    soleRevision: checkedText(raw.soleRevision, "鞋底版号", ID),
    soleSha256: checkedText(raw.soleSha256, "鞋底 GLB SHA-256", SHA256),
    upperRevision: checkedText(raw.upperRevision, "鞋面版号", ID),
    referenceFile: text(raw.referenceFile, "鞋面参考", 200, true),
    referencePages: text(raw.referencePages, "参考页码", 60, true),
  };
}

export function readCmfManifest(value: unknown): CmfManifest {
  const raw = object(value);
  const version = raw.version;
  if (raw.format !== CMF_ASSET_FORMAT || (version !== 1 && version !== 2)) {
    throw new Error("请选择 CMF 分区表 JSON。");
  }
  const source = object(raw.source);
  const orientation = object(raw.orientation);
  if (orientation.unit !== "m" || orientation.up !== "+Y" || orientation.toe !== "+X" ||
      (orientation.lateral !== "+Z" && !(orientation.lateral==="-Z" && version===2 && records.some(r=>r.sha256===raw.sha256)))) {
    throw new Error("GLB 应以米为单位，+Y 向上、+X 指向鞋头、+Z 指向外侧。");
  }
  const dimensions = object(raw.dimensionsMm);
  if (!Array.isArray(raw.regions) || raw.regions.length === 0) throw new Error("分区表没有可编辑部位。");
  const regionIds = new Set<string>();
  const nodeNames = new Set<string>();

  function readNodes(list: unknown, label: string) {
    if (!Array.isArray(list) || list.length === 0) throw new Error(label + "缺少网格节点。");
    return list.map(value => {
      const name = text(value, "网格节点名", 128, true);
      if (nodeNames.has(name)) throw new Error("网格节点重复分配 " + name);
      nodeNames.add(name);
      return name;
    });
  }

  const regions = raw.regions.map((item): CmfRegion => {
    const row = object(item);
    const id = checkedText(row.id, "部位编号", ID);
    if (regionIds.has(id)) throw new Error("部位 " + id + " 重复。");
    regionIds.add(id);
    const region: CmfRegion = {
      id, nodes: readNodes(row.nodes, id), label: text(row.label, "部位名称", 80, true),
      faceCount: row.faceCount as number | undefined,
    };
    if (row.faceCount !== undefined && (!Number.isSafeInteger(row.faceCount) || Number(row.faceCount) <= 0)) {
      throw new Error("部位 " + id + " 的三角面统计无效。");
    }
    if (version === 2) {
      if (row.kind !== "sole" && row.kind !== "knit" && row.kind !== "trim") {
        throw new Error("部位 " + id + " 的结构归属无效。");
      }
      region.kind = row.kind;
      if (row.filmNodes !== undefined) region.filmNodes = readNodes(row.filmNodes, id + " 覆膜 ");
      if (row.printNodes !== undefined) region.printNodes = readNodes(row.printNodes, id + " 胶印 ");
      if (row.kind === "sole" && (region.filmNodes || region.printNodes)) {
        throw new Error("鞋面工艺节点必须绑定鞋面部位。");
      }
    }
    return region;
  });
  if (version === 2 && (!regions.some(isUpperRegion) || !regions.some(region => region.kind === "sole"))) {
    throw new Error("整鞋的分区表应包含鞋面与鞋底。");
  }
  const manifest:CmfManifest = {
    format: CMF_ASSET_FORMAT,
    version,
    id: checkedText(raw.id, "资产编号", ID),
    revision: checkedText(raw.revision, "几何版号", ID),
    file: text(raw.file, "GLB 文件名", 180, true),
    sha256: checkedText(raw.sha256, "GLB SHA-256", SHA256),
    source: {
      file: text(source.file, "源文件名", 200, true),
      sha256: checkedText(source.sha256, "原始几何 SHA-256", SHA256),
      variant: text(source.variant, "源方案", 100, true),
      displacementMm: number(source.displacementMm, "下压位移", 0, 100),
    },
    ...(version === 2 ? { assembly: readAssembly(raw.assembly) } : {}),
    orientation: { unit: "m", up: "+Y", toe: "+X", lateral: orientation.lateral as "+Z"|"-Z" },
    dimensionsMm: {
      length: number(dimensions.length, "模型长度", 0.1, 1500),
      width: number(dimensions.width, "模型宽度", 0.1, 1500),
      height: number(dimensions.height, "模型高度", 0.1, 1500),
    },
    regions,
  };
  if (records.some(r=>r.sha256===manifest.sha256) && !studyFor(manifest))
    throw new Error("重建模型与来源记录不符。");
  return manifest;
}

const UPPER_COLORS: Record<string, [string, string]> = {
  "upper.vamp": ["#8fcdd1", "#b4afa3"],
  "upper.lateral": ["#83bfc6", "#b0aa9d"],
  "upper.medial": ["#88c4c8", "#b4aea1"],
  "upper.heel": ["#669da7", "#a39c8f"],
  "upper.tongue": ["#abd6d6", "#c2bbae"],
  "upper.collar": ["#202b2e", "#58534b"],
  "upper.laces": ["#1c2628", "#615a50"],
};

const SUPER_A_COLORS: Record<string, [string, string]> = {
  "upper.vamp": ["#a6d5d9", "#b4afa3"],
  "upper.lateral": ["#a0cfd6", "#b0aa9d"],
  "upper.medial": ["#a0cfd6", "#b4aea1"],
  "upper.heel": ["#9dcad0", "#a9a294"],
  "upper.tongue": ["#b0d7d9", "#c2bbae"],
  "upper.collar": ["#24282a", "#58534b"],
  "upper.laces": ["#212527", "#615a50"],
  "midsole.shell": ["#eee8da", "#bcb6aa"],
  "midsole.heel": ["#81adc7", "#a5a299"],
  "midsole.folds": ["#81adc7", "#a5a299"],
  "midsole.window": ["#aeaea2", "#989388"],
  "midsole.bridge": ["#f3ede0", "#c2bcb0"],
  "midsole.forefoot": ["#e8e2d2", "#b9b3a8"],
  "outsole.rubber": ["#26292b", "#454340"],
};

export const FOLD_NAMES = { waterbomb: "水雷折", miura: "三浦折", yoshimura: "吉村折" } as const;
export type ShoeFold = keyof typeof FOLD_NAMES;

export function foldRegionLabel(fold: ShoeFold | undefined, regionId: string, fallback: string): string {
  if (regionId !== "midsole.folds" || !fold) return fallback;
  switch (fold) {
    case "waterbomb": return "后跟水雷折";
    case "miura": return "前掌三浦折带";
    case "yoshimura": return "桥脚过渡折面";
  }
}

export type CmfPaletteCategory = "selected" | "commuter" | "racing";

export interface CmfPaletteFilmRecipe {
  readonly enabled?: boolean;
  readonly tint: string;
  readonly strength: number;
  readonly gloss: number;
}

export interface CmfPalettePrintRecipe {
  readonly enabled?: boolean;
  readonly color: string;
  readonly gloss: number;
  readonly relief: number;
}

export interface CmfPalettePreset {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly label: string;
  readonly subtitle: string;
  readonly description: string;
  readonly sourceTag: string;
  readonly category: CmfPaletteCategory;
  readonly finishBadge: string;
  /** 5-color micro-swatch bar: Upper / Midsole / Folds / A-Bridge / Outsole */
  readonly swatches: readonly [string, string, string, string, string];
  readonly colors: Readonly<Record<string, string>>;
  readonly foldColors?: Readonly<Partial<Record<ShoeFold, string>>>;
  readonly materials?: Readonly<Record<string, MaterialPreset>>;
  readonly finishes?: Readonly<Record<string, FinishPreset>>;
  readonly repeatMm?: Readonly<Record<string, number>>;
  readonly knitRelief?: number;
  readonly upperFilm: CmfPaletteFilmRecipe;
  readonly upperPrint: CmfPalettePrintRecipe;
  readonly filmTint: string;
  readonly filmStrength: number;
  readonly printColor: string;
  readonly patternRecipe: Readonly<CmfPatternRecipe>;
  readonly bridgeAccentColor?: string;
  readonly recommendedDustShield?: boolean;
}

export const CMF_PALETTE_PRESETS = [
  {
    id: "ocean-breeze",
    name: "Super A · 清爽风感",
    shortName: "清爽风感",
    label: "Super A · 清爽风感",
    subtitle: "海洋渐变针织 + 哑光白 ETPU + 立体黑印",
    description: "海洋渐变针织 + 哑光白 ETPU + 立体黑印",
    sourceTag: "☑ S27–31",
    category: "selected",
    finishBadge: "哑光",
    swatches: ["#9bceca", "#edece8", "#72a0a4", "#5b98a3", "#23282a"],
    colors: {
      "upper.vamp": "#9bceca",
      "upper.lateral": "#8ec8ce",
      "upper.medial": "#7fb3b8",
      "upper.heel": "#5d848a",
      "upper.tongue": "#a9d7d6",
      "upper.collar": "#1e2527",
      "upper.laces": "#181f21",
      "midsole.shell": "#edece8",
      "midsole.heel": "#72a0a4",
      "midsole.folds": "#72a0a4",
      "midsole.window": "#4d6266",
      "midsole.bridge": "#f2f2ef",
      "midsole.forefoot": "#e7e8e5",
      "outsole.rubber": "#23282a",
    },
    foldColors: {
      waterbomb: "#72a0a4",
      miura: "#7fb3b8",
      yoshimura: "#d9a484",
    },
    materials: {
      "upper.vamp": "openKnit",
      "upper.lateral": "fineKnit",
      "upper.medial": "fineKnit",
      "upper.heel": "denseKnit",
      "upper.tongue": "fineKnit",
      "midsole.shell": "foam",
      "midsole.heel": "foam",
      "midsole.folds": "foam",
      "midsole.window": "foam",
      "midsole.bridge": "foam",
      "midsole.forefoot": "foam",
      "outsole.rubber": "rubber",
    },
    finishes: {
      "midsole.window": "satin",
      "midsole.bridge": "matte",
    },
    repeatMm: {
      "upper.vamp": 4.5,
      "upper.lateral": 3.5,
      "midsole.shell": 6,
    },
    knitRelief: 0.64,
    upperFilm: { enabled: true, tint: "#a9d7d6", strength: 0.28, gloss: 0.68 },
    upperPrint: { enabled: true, color: "#151d20", gloss: 0.46, relief: 0.48 },
    filmTint: "#a9d7d6",
    filmStrength: 0.28,
    printColor: "#151d20",
    patternRecipe: {
      pattern: "saddle-trim",
      secondaryColor: "#5a9ba0",
      accentColor: "#2f8f8c",
      reflectiveColor: "#e6f7f8",
      gradientStrength: 0.48,
      ribStrength: 0.78,
      midsoleGradientColor: "#5f9ea4",
      midsoleGradientStrength: 0.42,
    },
    bridgeAccentColor: "#5b98a3",
    recommendedDustShield: false,
  },
  {
    id: "super-a-olive",
    name: "Super A · 旷野苔绿",
    shortName: "旷野苔绿",
    label: "Super A · 旷野苔绿",
    subtitle: "橄榄苔绿立体折纸中底 + 炭灰织面 + 雾面覆膜",
    description: "橄榄苔绿立体折纸中底 + 炭灰织面 + 雾面覆膜",
    sourceTag: "☑ S25–26",
    category: "selected",
    finishBadge: "磨砂",
    swatches: ["#4d5553", "#8b9586", "#615f56", "#a9b3a3", "#2a2d29"],
    colors: {
      "upper.vamp": "#525855",
      "upper.lateral": "#4d5553",
      "upper.medial": "#48504d",
      "upper.heel": "#3b4039",
      "upper.tongue": "#5f675d",
      "upper.collar": "#252926",
      "upper.laces": "#1f2320",
      "midsole.shell": "#9ba596",
      "midsole.heel": "#615f56",
      "midsole.folds": "#615f56",
      "midsole.window": "#353530",
      "midsole.bridge": "#a9b3a3",
      "midsole.forefoot": "#8b9586",
      "outsole.rubber": "#2a2d29",
    },
    foldColors: {
      waterbomb: "#615f56",
      miura: "#6c6c65",
      yoshimura: "#757e72",
    },
    materials: {
      "upper.vamp": "fineKnit",
      "upper.lateral": "weave",
      "upper.medial": "weave",
      "upper.heel": "denseKnit",
      "upper.tongue": "fineKnit",
      "midsole.shell": "foam",
      "midsole.heel": "foam",
      "midsole.folds": "foam",
      "midsole.window": "film",
      "midsole.bridge": "foam",
      "midsole.forefoot": "foam",
      "outsole.rubber": "rubber",
    },
    finishes: {
      "midsole.window": "frosted",
      "midsole.bridge": "satin",
      "midsole.folds": "matte",
    },
    repeatMm: {
      "upper.lateral": 5,
      "midsole.folds": 5.5,
    },
    knitRelief: 0.54,
    upperFilm: { enabled: true, tint: "#8b9586", strength: 0.22, gloss: 0.34 },
    upperPrint: { enabled: true, color: "#232622", gloss: 0.28, relief: 0.38 },
    filmTint: "#8b9586",
    filmStrength: 0.22,
    printColor: "#232622",
    patternRecipe: {
      pattern: "saddle-trim",
      secondaryColor: "#39423a",
      accentColor: "#6c7c66",
      reflectiveColor: "#cfd8cb",
      gradientStrength: 0.44,
      ribStrength: 0.72,
      midsoleGradientColor: "#575c51",
      midsoleGradientStrength: 0.38,
    },
    bridgeAccentColor: "#757e72",
    recommendedDustShield: true,
  },
  {
    id: "slash-ink",
    name: "SLASH · 墨潮水墨",
    shortName: "墨潮水墨",
    label: "SLASH · 墨潮水墨",
    subtitle: "水墨晕染曜黑 + 烟熏古铜 45° 斜折 + 缎面织纹",
    description: "水墨晕染曜黑 + 烟熏古铜 45° 斜折 + 缎面织纹",
    sourceTag: "☑ S16/40",
    category: "selected",
    finishBadge: "缎面",
    swatches: ["#342d28", "#c6b6aa", "#907f72", "#74665b", "#141312"],
    colors: {
      "upper.vamp": "#463f39",
      "upper.lateral": "#342d28",
      "upper.medial": "#342d28",
      "upper.heel": "#28221e",
      "upper.tongue": "#4a423c",
      "upper.collar": "#161412",
      "upper.laces": "#11100f",
      "midsole.shell": "#c6b6aa",
      "midsole.heel": "#907f72",
      "midsole.folds": "#907f72",
      "midsole.window": "#352d26",
      "midsole.bridge": "#74665b",
      "midsole.forefoot": "#b8a99e",
      "outsole.rubber": "#141312",
    },
    materials: {
      "upper.vamp": "openKnit",
      "upper.lateral": "fineKnit",
      "upper.medial": "fineKnit",
      "upper.heel": "denseKnit",
      "upper.tongue": "fineKnit",
      "midsole.shell": "foam",
      "midsole.heel": "foam",
      "midsole.folds": "foam",
      "midsole.window": "foam",
      "midsole.bridge": "foam",
      "midsole.forefoot": "foam",
      "outsole.rubber": "rubber",
    },
    finishes: {
      "midsole.folds": "satin",
      "midsole.bridge": "satin",
      "midsole.window": "matte",
    },
    repeatMm: {
      "upper.vamp": 4,
      "upper.lateral": 3.5,
      "midsole.folds": 5,
    },
    knitRelief: 0.62,
    upperFilm: { enabled: true, tint: "#5a4d43", strength: 0.16, gloss: 0.36 },
    upperPrint: { enabled: true, color: "#c9b6a4", gloss: 0.48, relief: 0.50 },
    filmTint: "#5a4d43",
    filmStrength: 0.16,
    printColor: "#c9b6a4",
    patternRecipe: {
      pattern: "wave-grad",
      secondaryColor: "#1a1512",
      accentColor: "#9e8571",
      reflectiveColor: "#ded2c6",
      gradientStrength: 0.70,
      ribStrength: 0.66,
      midsoleGradientColor: "#6e5f54",
      midsoleGradientStrength: 0.52,
    },
    bridgeAccentColor: "#907f72",
    recommendedDustShield: false,
  },
  {
    id: "h2-infinity",
    name: "H2/∞ · 极简泡棉白",
    shortName: "极简泡棉白",
    label: "H2/∞ · 极简泡棉白",
    subtitle: "超临界珠光白泡棉 + 银灰透气网 + 冰玉单胞折面",
    description: "超临界珠光白泡棉 + 银灰透气网 + 冰玉单胞折面",
    sourceTag: "☑ S11/20",
    category: "selected",
    finishBadge: "哑光",
    swatches: ["#f3f7f5", "#e6eeec", "#7fb6ad", "#98c9c1", "#314a46"],
    colors: {
      "upper.vamp": "#f3f7f5",
      "upper.lateral": "#e6eeec",
      "upper.medial": "#e6eeec",
      "upper.heel": "#dce6e3",
      "upper.tongue": "#f5fdfb",
      "upper.collar": "#1e2625",
      "upper.laces": "#18201f",
      "midsole.shell": "#f4f7f5",
      "midsole.heel": "#7fb6ad",
      "midsole.folds": "#7fb6ad",
      "midsole.window": "#4a948b",
      "midsole.bridge": "#98c9c1",
      "midsole.forefoot": "#eef3f1",
      "outsole.rubber": "#314a46",
    },
    materials: {
      "upper.vamp": "openKnit",
      "upper.lateral": "fineKnit",
      "upper.medial": "fineKnit",
      "upper.heel": "denseKnit",
      "upper.tongue": "fineKnit",
      "midsole.shell": "foam",
      "midsole.heel": "foam",
      "midsole.folds": "foam",
      "midsole.window": "foam",
      "midsole.bridge": "foam",
      "midsole.forefoot": "foam",
      "outsole.rubber": "rubber",
    },
    finishes: {
      "midsole.folds": "satin",
      "midsole.window": "satin",
      "midsole.bridge": "satin",
    },
    repeatMm: {
      "upper.vamp": 4,
      "midsole.shell": 6.5,
    },
    knitRelief: 0.48,
    upperFilm: { enabled: true, tint: "#b7d4ce", strength: 0.20, gloss: 0.62 },
    upperPrint: { enabled: true, color: "#356d65", gloss: 0.50, relief: 0.40 },
    filmTint: "#b7d4ce",
    filmStrength: 0.20,
    printColor: "#356d65",
    patternRecipe: {
      pattern: "vein-flow",
      secondaryColor: "#6cc5b5",
      accentColor: "#3fb3a0",
      reflectiveColor: "#e8faf7",
      gradientStrength: 0.68,
      ribStrength: 0.86,
      midsoleGradientColor: "#48b09e",
      midsoleGradientStrength: 0.66,
    },
    bridgeAccentColor: "#7fb6ad",
    recommendedDustShield: false,
  },
  {
    id: "h2-layered",
    name: "H2/分层 · 碳板双密度",
    shortName: "碳板双密度",
    label: "H2/分层 · 碳板双密度",
    subtitle: "冷白透网 + 深黛硬质承托层 + 冰川薄荷折纸底",
    description: "冷白透网 + 深黛硬质承托层 + 冰川薄荷折纸底",
    sourceTag: "☑ S12/17",
    category: "selected",
    finishBadge: "双密度",
    swatches: ["#eef3f6", "#e4edf2", "#7dccb9", "#264844", "#1f3335"],
    colors: {
      "upper.vamp": "#eef3f6",
      "upper.lateral": "#e4edf2",
      "upper.medial": "#e4edf2",
      "upper.heel": "#dce6ec",
      "upper.tongue": "#f4f9fb",
      "upper.collar": "#1f3335",
      "upper.laces": "#e6eff4",
      "midsole.shell": "#e9f0f4",
      "midsole.heel": "#7dccb9",
      "midsole.folds": "#7dccb9",
      "midsole.window": "#264844",
      "midsole.bridge": "#6ab09e",
      "midsole.forefoot": "#a0cdc2",
      "outsole.rubber": "#1f3335",
    },
    materials: {
      "upper.vamp": "openKnit",
      "upper.lateral": "fineKnit",
      "upper.medial": "fineKnit",
      "upper.heel": "denseKnit",
      "upper.tongue": "fineKnit",
      "midsole.shell": "foam",
      "midsole.heel": "foam",
      "midsole.folds": "foam",
      "midsole.window": "film",
      "midsole.bridge": "film",
      "midsole.forefoot": "foam",
      "outsole.rubber": "rubber",
    },
    finishes: {
      "midsole.folds": "satin",
      "midsole.window": "gloss",
      "midsole.bridge": "gloss",
    },
    repeatMm: {
      "upper.vamp": 4.5,
      "midsole.folds": 5.5,
    },
    knitRelief: 0.56,
    upperFilm: { enabled: true, tint: "#a9e4d6", strength: 0.22, gloss: 0.68 },
    upperPrint: { enabled: true, color: "#132a4a", gloss: 0.62, relief: 0.48 },
    filmTint: "#a9e4d6",
    filmStrength: 0.22,
    printColor: "#132a4a",
    patternRecipe: {
      pattern: "wave-grad",
      secondaryColor: "#2563eb",
      accentColor: "#1d4ed8",
      reflectiveColor: "#dbeafe",
      gradientStrength: 0.78,
      ribStrength: 0.80,
      midsoleGradientColor: "#1e40af",
      midsoleGradientStrength: 0.64,
    },
    bridgeAccentColor: "#6ab09e",
    recommendedDustShield: false,
  },
  {
    id: "bottom-coral",
    name: "Bottom · 焰红透网",
    shortName: "焰红透网",
    label: "Bottom · 焰红透网",
    subtitle: "超轻半透工程朱红网布 + 曜黑侧翼 + 炭黑雕刻底",
    description: "超轻半透工程朱红网布 + 曜黑侧翼 + 炭黑雕刻底",
    sourceTag: "☑ S12/17",
    category: "selected",
    finishBadge: "半透",
    swatches: ["#e8473a", "#e65243", "#e0332a", "#241919", "#181515"],
    colors: {
      "upper.vamp": "#e8473a",
      "upper.lateral": "#e13f34",
      "upper.medial": "#e13f34",
      "upper.heel": "#d9231d",
      "upper.tongue": "#ec5849",
      "upper.collar": "#1c1818",
      "upper.laces": "#e0332a",
      "midsole.shell": "#e65243",
      "midsole.heel": "#e0332a",
      "midsole.folds": "#e0332a",
      "midsole.window": "#241919",
      "midsole.bridge": "#2c1d1c",
      "midsole.forefoot": "#ec6b5a",
      "outsole.rubber": "#181515",
    },
    materials: {
      "upper.vamp": "openKnit",
      "upper.lateral": "openKnit",
      "upper.medial": "openKnit",
      "upper.heel": "denseKnit",
      "upper.tongue": "openKnit",
      "midsole.shell": "foam",
      "midsole.heel": "foam",
      "midsole.folds": "foam",
      "midsole.window": "film",
      "midsole.bridge": "foam",
      "midsole.forefoot": "foam",
      "outsole.rubber": "rubber",
    },
    finishes: {
      "upper.vamp": "frosted",
      "upper.lateral": "frosted",
      "upper.medial": "frosted",
      "midsole.window": "frosted",
      "midsole.bridge": "satin",
    },
    repeatMm: {
      "upper.vamp": 5,
      "upper.lateral": 4.5,
      "midsole.folds": 5,
    },
    knitRelief: 0.72,
    upperFilm: { enabled: true, tint: "#ec6b5a", strength: 0.34, gloss: 0.74 },
    upperPrint: { enabled: true, color: "#181414", gloss: 0.62, relief: 0.56 },
    filmTint: "#ec6b5a",
    filmStrength: 0.34,
    printColor: "#181414",
    patternRecipe: {
      pattern: "vein-flow",
      secondaryColor: "#9f1b17",
      accentColor: "#231919",
      reflectiveColor: "#ffd6d0",
      gradientStrength: 0.64,
      ribStrength: 0.78,
      midsoleGradientColor: "#b8231c",
      midsoleGradientStrength: 0.48,
    },
    bridgeAccentColor: "#e13f34",
    recommendedDustShield: true,
  },
  {
    id: "super-a-graphite",
    name: "Super A · 石墨灰通勤",
    shortName: "石墨灰通勤",
    label: "Super A · 石墨灰通勤",
    subtitle: "官方主样同色系石墨灰 + 鼠尾草绿 A 桥点色",
    description: "官方主样同色系石墨灰 + 鼠尾草绿 A 桥点色",
    sourceTag: "官方主样",
    category: "commuter",
    finishBadge: "哑光",
    swatches: ["#353d40", "#4d5555", "#5b6966", "#697d75", "#282c2d"],
    colors: {
      "upper.vamp": "#353d40",
      "upper.lateral": "#353d40",
      "upper.medial": "#353d40",
      "upper.heel": "#2f3639",
      "upper.tongue": "#3d4649",
      "upper.collar": "#23282a",
      "upper.laces": "#1e2224",
      "midsole.shell": "#4d5555",
      "midsole.heel": "#5b6966",
      "midsole.folds": "#5b6966",
      "midsole.window": "#2e3537",
      "midsole.bridge": "#697d75",
      "midsole.forefoot": "#4d5555",
      "outsole.rubber": "#282c2d",
    },
    materials: {
      "upper.vamp": "openKnit",
      "upper.lateral": "fineKnit",
      "upper.medial": "fineKnit",
      "upper.heel": "denseKnit",
      "upper.tongue": "fineKnit",
      "midsole.shell": "foam",
      "midsole.heel": "foam",
      "midsole.folds": "foam",
      "midsole.window": "foam",
      "midsole.bridge": "foam",
      "midsole.forefoot": "foam",
      "outsole.rubber": "rubber",
    },
    finishes: {
      "midsole.window": "satin",
      "midsole.bridge": "satin",
    },
    knitRelief: 0.52,
    upperFilm: { enabled: true, tint: "#6f8084", strength: 0.24, gloss: 0.48 },
    upperPrint: { enabled: true, color: "#181d1f", gloss: 0.36, relief: 0.40 },
    filmTint: "#6f8084",
    filmStrength: 0.24,
    printColor: "#181d1f",
    patternRecipe: {
      pattern: "minimal-knit",
      secondaryColor: "#252b2e",
      accentColor: "#5c6f69",
      reflectiveColor: "#cfd9d6",
      gradientStrength: 0.42,
      ribStrength: 0.56,
      midsoleGradientColor: "#3e4847",
      midsoleGradientStrength: 0.34,
    },
    bridgeAccentColor: "#697d75",
    recommendedDustShield: false,
  },
  {
    id: "super-a-mist-blue",
    name: "Super A · 雾海蓝对照",
    shortName: "雾海蓝对照",
    label: "Super A · 雾海蓝对照",
    subtitle: "官方冷色对照样 · 雾蓝鞋面 + 银灰中底 + 深青桥",
    description: "官方冷色对照样 · 雾蓝鞋面 + 银灰中底 + 深青桥",
    sourceTag: "官方对照",
    category: "commuter",
    finishBadge: "半哑",
    swatches: ["#a7c8ca", "#c5cfcd", "#6e9496", "#52787a", "#394345"],
    colors: {
      "upper.vamp": "#a7c8ca",
      "upper.lateral": "#a7c8ca",
      "upper.medial": "#a7c8ca",
      "upper.heel": "#9abcc0",
      "upper.tongue": "#b4d2d4",
      "upper.collar": "#2b3638",
      "upper.laces": "#252f31",
      "midsole.shell": "#c5cfcd",
      "midsole.heel": "#6e9496",
      "midsole.folds": "#6e9496",
      "midsole.window": "#446264",
      "midsole.bridge": "#52787a",
      "midsole.forefoot": "#c5cfcd",
      "outsole.rubber": "#394345",
    },
    materials: {
      "upper.vamp": "openKnit",
      "upper.lateral": "fineKnit",
      "upper.medial": "fineKnit",
      "upper.heel": "denseKnit",
      "upper.tongue": "fineKnit",
      "midsole.shell": "foam",
      "midsole.heel": "foam",
      "midsole.folds": "foam",
      "midsole.window": "foam",
      "midsole.bridge": "foam",
      "midsole.forefoot": "foam",
      "outsole.rubber": "rubber",
    },
    finishes: {
      "midsole.window": "satin",
      "midsole.bridge": "satin",
    },
    knitRelief: 0.56,
    upperFilm: { enabled: true, tint: "#c9e4e6", strength: 0.26, gloss: 0.58 },
    upperPrint: { enabled: true, color: "#283b3d", gloss: 0.42, relief: 0.40 },
    filmTint: "#c9e4e6",
    filmStrength: 0.26,
    printColor: "#283b3d",
    patternRecipe: {
      pattern: "minimal-knit",
      secondaryColor: "#6f989c",
      accentColor: "#426a6e",
      reflectiveColor: "#e2f0f2",
      gradientStrength: 0.45,
      ribStrength: 0.54,
      midsoleGradientColor: "#547c80",
      midsoleGradientStrength: 0.36,
    },
    bridgeAccentColor: "#52787a",
    recommendedDustShield: false,
  },
  {
    id: "c10-ultra",
    name: "C10 Ultra · 机能灰绿",
    shortName: "机能灰绿",
    label: "C10 Ultra · 机能灰绿",
    subtitle: "街头跑酷机能钢灰织网 + 荧光黄绿骨架 + 黑胶底",
    description: "街头跑酷机能钢灰织网 + 荧光黄绿骨架 + 黑胶底",
    sourceTag: "S13 / S22",
    category: "commuter",
    finishBadge: "缎面",
    swatches: ["#727774", "#d9ded7", "#abe210", "#474944", "#1c1f1d"],
    colors: {
      "upper.vamp": "#727774",
      "upper.lateral": "#676d6a",
      "upper.medial": "#676d6a",
      "upper.heel": "#585e5b",
      "upper.tongue": "#7d827d",
      "upper.collar": "#1f2220",
      "upper.laces": "#abe210",
      "midsole.shell": "#d9ded7",
      "midsole.heel": "#abe210",
      "midsole.folds": "#abe210",
      "midsole.window": "#405616",
      "midsole.bridge": "#474944",
      "midsole.forefoot": "#d0d9b9",
      "outsole.rubber": "#1c1f1d",
    },
    materials: {
      "upper.vamp": "openKnit",
      "upper.lateral": "fineKnit",
      "upper.medial": "fineKnit",
      "upper.heel": "denseKnit",
      "upper.tongue": "fineKnit",
      "midsole.shell": "foam",
      "midsole.heel": "foam",
      "midsole.folds": "foam",
      "midsole.window": "film",
      "midsole.bridge": "weave",
      "midsole.forefoot": "foam",
      "outsole.rubber": "rubber",
    },
    finishes: {
      "midsole.folds": "satin",
      "midsole.bridge": "satin",
      "midsole.window": "gloss",
    },
    repeatMm: {
      "upper.lateral": 4,
      "midsole.bridge": 4,
    },
    knitRelief: 0.68,
    upperFilm: { enabled: true, tint: "#405616", strength: 0.20, gloss: 0.56 },
    upperPrint: { enabled: true, color: "#abe210", gloss: 0.72, relief: 0.54 },
    filmTint: "#405616",
    filmStrength: 0.20,
    printColor: "#abe210",
    patternRecipe: {
      pattern: "cage-speed",
      secondaryColor: "#1b1e1d",
      accentColor: "#b4ec18",
      reflectiveColor: "#e9f9b0",
      gradientStrength: 0.44,
      ribStrength: 0.84,
      midsoleGradientColor: "#9bd610",
      midsoleGradientStrength: 0.44,
    },
    bridgeAccentColor: "#abe210",
    recommendedDustShield: false,
  },
  {
    id: "c10-whale",
    name: "C10 Whale · 极速破风",
    shortName: "极速鲸青",
    label: "C10 Whale · 极速破风",
    subtitle: "破风极白竞速网面 + 金属青翠渐层折面 + 深海碳底",
    description: "破风极白竞速网面 + 金属青翠渐层折面 + 深海碳底",
    sourceTag: "S13 / S22",
    category: "racing",
    finishBadge: "光面",
    swatches: ["#e7ebed", "#bccbcf", "#2a8288", "#61a7a1", "#1c2f39"],
    colors: {
      "upper.vamp": "#e7ebed",
      "upper.lateral": "#dce3e6",
      "upper.medial": "#dce3e6",
      "upper.heel": "#ced7dc",
      "upper.tongue": "#eef2f4",
      "upper.collar": "#23373f",
      "upper.laces": "#e7ebed",
      "midsole.shell": "#bccbcf",
      "midsole.heel": "#186a74",
      "midsole.folds": "#2a8288",
      "midsole.window": "#0b4a52",
      "midsole.bridge": "#61a7a1",
      "midsole.forefoot": "#d3d5d9",
      "outsole.rubber": "#1c2f39",
    },
    materials: {
      "upper.vamp": "openKnit",
      "upper.lateral": "fineKnit",
      "upper.medial": "fineKnit",
      "upper.heel": "denseKnit",
      "upper.tongue": "openKnit",
      "midsole.shell": "foam",
      "midsole.heel": "film",
      "midsole.folds": "film",
      "midsole.window": "film",
      "midsole.bridge": "film",
      "midsole.forefoot": "foam",
      "outsole.rubber": "rubber",
    },
    finishes: {
      "midsole.folds": "gloss",
      "midsole.heel": "gloss",
      "midsole.window": "gloss",
      "midsole.bridge": "satin",
    },
    repeatMm: {
      "upper.vamp": 4,
      "midsole.shell": 5,
    },
    knitRelief: 0.60,
    upperFilm: { enabled: true, tint: "#b0bcc1", strength: 0.30, gloss: 0.82 },
    upperPrint: { enabled: true, color: "#186a74", gloss: 0.78, relief: 0.44 },
    filmTint: "#b0bcc1",
    filmStrength: 0.30,
    printColor: "#186a74",
    patternRecipe: {
      pattern: "vein-flow",
      secondaryColor: "#4d9ca2",
      accentColor: "#146872",
      reflectiveColor: "#d8f3f5",
      gradientStrength: 0.66,
      ribStrength: 0.82,
      midsoleGradientColor: "#146872",
      midsoleGradientStrength: 0.60,
    },
    bridgeAccentColor: "#2a8288",
    recommendedDustShield: false,
  },
  {
    id: "antelope-sand",
    name: "羚羊 Antelope · 竞速沙岩",
    shortName: "羚羊沙岩",
    label: "羚羊 Antelope · 竞速沙岩",
    subtitle: "前掌竞速沙岩米棕网面 + 焦糖折纸中底 + 暗酒红底",
    description: "前掌竞速沙岩米棕网面 + 焦糖折纸中底 + 暗酒红底",
    sourceTag: "☑ S18/21",
    category: "racing",
    finishBadge: "哑光",
    swatches: ["#c19d85", "#d4c2b2", "#8e593d", "#ad7b5d", "#49252d"],
    colors: {
      "upper.vamp": "#c19d85",
      "upper.lateral": "#b78d73",
      "upper.medial": "#b78d73",
      "upper.heel": "#a77b61",
      "upper.tongue": "#d4c2b2",
      "upper.collar": "#2a1812",
      "upper.laces": "#3c1f0f",
      "midsole.shell": "#d4c2b2",
      "midsole.heel": "#8e593d",
      "midsole.folds": "#8e593d",
      "midsole.window": "#49252d",
      "midsole.bridge": "#ad7b5d",
      "midsole.forefoot": "#c8ad98",
      "outsole.rubber": "#3c1f0f",
    },
    materials: {
      "upper.vamp": "openKnit",
      "upper.lateral": "fineKnit",
      "upper.medial": "fineKnit",
      "upper.heel": "denseKnit",
      "upper.tongue": "fineKnit",
      "midsole.shell": "foam",
      "midsole.heel": "foam",
      "midsole.folds": "foam",
      "midsole.window": "foam",
      "midsole.bridge": "foam",
      "midsole.forefoot": "foam",
      "outsole.rubber": "rubber",
    },
    finishes: {
      "midsole.folds": "satin",
      "midsole.bridge": "satin",
      "midsole.window": "matte",
    },
    repeatMm: {
      "upper.vamp": 4.5,
      "midsole.folds": 5.5,
    },
    knitRelief: 0.62,
    upperFilm: { enabled: true, tint: "#ad7b5d", strength: 0.24, gloss: 0.44 },
    upperPrint: { enabled: true, color: "#3c1f0f", gloss: 0.40, relief: 0.46 },
    filmTint: "#ad7b5d",
    filmStrength: 0.24,
    printColor: "#3c1f0f",
    patternRecipe: {
      pattern: "cage-speed",
      secondaryColor: "#4f2d1c",
      accentColor: "#9e5e3e",
      reflectiveColor: "#eedbc8",
      gradientStrength: 0.56,
      ribStrength: 0.78,
      midsoleGradientColor: "#7c472d",
      midsoleGradientStrength: 0.48,
    },
    bridgeAccentColor: "#8e593d",
    recommendedDustShield: false,
  },
  {
    id: "prism-60",
    name: "折角 60° · 幻彩紫青",
    shortName: "幻彩紫青",
    label: "折角 60° · 幻彩紫青",
    subtitle: "60° 高支撑工程紫靛折面 + 电光青蓝桥窗 + 光哑对比",
    description: "60° 高支撑工程紫靛折面 + 电光青蓝桥窗 + 光哑对比",
    sourceTag: "S20 / S43",
    category: "racing",
    finishBadge: "光面",
    swatches: ["#d8dce4", "#b4bbc3", "#553568", "#1c8bb2", "#0f1a39"],
    colors: {
      "upper.vamp": "#d8dce4",
      "upper.lateral": "#c8ceda",
      "upper.medial": "#c8ceda",
      "upper.heel": "#bec4d4",
      "upper.tongue": "#e6eaf0",
      "upper.collar": "#162348",
      "upper.laces": "#1f3664",
      "midsole.shell": "#b4bbc3",
      "midsole.heel": "#442651",
      "midsole.folds": "#553568",
      "midsole.window": "#1f3664",
      "midsole.bridge": "#1c8bb2",
      "midsole.forefoot": "#3697bd",
      "outsole.rubber": "#0f1a39",
    },
    materials: {
      "upper.vamp": "openKnit",
      "upper.lateral": "fineKnit",
      "upper.medial": "fineKnit",
      "upper.heel": "denseKnit",
      "upper.tongue": "fineKnit",
      "midsole.shell": "foam",
      "midsole.heel": "film",
      "midsole.folds": "film",
      "midsole.window": "film",
      "midsole.bridge": "film",
      "midsole.forefoot": "foam",
      "outsole.rubber": "rubber",
    },
    finishes: {
      "midsole.shell": "satin",
      "midsole.heel": "gloss",
      "midsole.folds": "gloss",
      "midsole.window": "gloss",
      "midsole.bridge": "gloss",
      "midsole.forefoot": "satin",
    },
    repeatMm: {
      "upper.vamp": 4,
      "midsole.shell": 5,
    },
    knitRelief: 0.54,
    upperFilm: { enabled: true, tint: "#776b88", strength: 0.30, gloss: 0.80 },
    upperPrint: { enabled: true, color: "#1f3664", gloss: 0.72, relief: 0.50 },
    filmTint: "#776b88",
    filmStrength: 0.30,
    printColor: "#1f3664",
    patternRecipe: {
      pattern: "wave-grad",
      secondaryColor: "#553568",
      accentColor: "#1c8bb2",
      reflectiveColor: "#d6f2ff",
      gradientStrength: 0.74,
      ribStrength: 0.80,
      midsoleGradientColor: "#442651",
      midsoleGradientStrength: 0.58,
    },
    bridgeAccentColor: "#1c8bb2",
    recommendedDustShield: false,
  },
] as const satisfies readonly CmfPalettePreset[];

const LEGACY_PALETTE_PRESETS: Readonly<Record<"commuter-stone", CmfPalettePreset>> = {
  "commuter-stone": {
    id: "commuter-stone",
    name: "低对比通勤",
    shortName: "低对比通勤",
    label: "低对比通勤",
    subtitle: "柔和暖灰低饱和日常方案",
    description: "柔和暖灰低饱和日常方案",
    sourceTag: "默认对照",
    category: "commuter",
    finishBadge: "哑光",
    swatches: ["#b4afa3", "#bcb6aa", "#a5a299", "#c2bcb0", "#454340"],
    colors: {
      "upper.vamp": "#b4afa3",
      "upper.lateral": "#b0aa9d",
      "upper.medial": "#b4aea1",
      "upper.heel": "#a9a294",
      "upper.tongue": "#c2bbae",
      "upper.collar": "#58534b",
      "upper.laces": "#615a50",
      "midsole.shell": "#bcb6aa",
      "midsole.heel": "#a5a299",
      "midsole.folds": "#a5a299",
      "midsole.window": "#989388",
      "midsole.bridge": "#c2bcb0",
      "midsole.forefoot": "#b9b3a8",
      "outsole.rubber": "#454340",
    },
    knitRelief: 0.50,
    upperFilm: { enabled: true, tint: "#b6b0a3", strength: 0.18, gloss: 0.42 },
    upperPrint: { enabled: true, color: "#777066", gloss: 0.28, relief: 0.30 },
    filmTint: "#b6b0a3",
    filmStrength: 0.18,
    printColor: "#777066",
    patternRecipe: {
      pattern: "minimal-knit",
      secondaryColor: "#948d82",
      accentColor: "#746d63",
      reflectiveColor: "#e2ded6",
      gradientStrength: 0.36,
      ribStrength: 0.48,
      midsoleGradientColor: "#9a948a",
      midsoleGradientStrength: 0.24,
    },
    bridgeAccentColor: "#989388",
    recommendedDustShield: false,
  },
};

export type CmfPalettePresetId = typeof CMF_PALETTE_PRESETS[number]["id"] | keyof typeof LEGACY_PALETTE_PRESETS;

export function findPalettePreset(presetId: CmfPalettePresetId): CmfPalettePreset | undefined {
  return CMF_PALETTE_PRESETS.find(item => item.id === presetId)
    ?? (Object.hasOwn(LEGACY_PALETTE_PRESETS, presetId)
      ? LEGACY_PALETTE_PRESETS[presetId as keyof typeof LEGACY_PALETTE_PRESETS]
      : undefined);
}

export function appearance(a:CmfAssignment) {
 return JSON.stringify([a.color,a.material,a.finish,a.repeatMm,a.knit,a.film,a.print,a.materialCode,a.process]);
}
export function reviseRecipe(prev:CmfVariant,next:CmfVariant,shieldChanged=false): CmfVariant {
 const assignments={...next.assignments};
 const pattern=JSON.stringify(prev.patternRecipe)!==JSON.stringify(next.patternRecipe);
 const bridge=JSON.stringify(prev.bridge)!==JSON.stringify(next.bridge);
 const split=JSON.stringify(prev.foldColors)!==JSON.stringify(next.foldColors);
 const detail=prev.detailEdition!==next.detailEdition;
 let changed=pattern||bridge||shieldChanged||split||detail;
 for(const [id,a] of Object.entries(assignments)){
   const before=prev.assignments[id];
   if(!before)continue;
   const visual=(split&&id===foldRegion)||(detail&&id.startsWith('upper.'))||appearance(before)!==appearance(a)||(pattern&&id.startsWith("upper."))||(bridge&&id==="midsole.bridge")||(shieldChanged&&id.startsWith("midsole."));
   if(visual&&(a.sampleId||a.materialCode)) assignments[id]={...a,recheck:true};
   changed ||= visual || a.sampleId!==before.sampleId;
 }
 if(!changed)return next;
 return {...next,assignments,...(next.tasks?{tasks:Object.fromEntries(Object.entries(next.tasks).map(([k,v])=>[k,{...v,status:"待确认" as const,record:"",date:"",sample:""}]))}:{})};
}

export function applyPalettePreset(
  variant: CmfVariant,
  presetId: CmfPalettePresetId,
  fold?: ShoeFold,
): CmfVariant {
  const preset = findPalettePreset(presetId);
  if (!preset) return variant;
  const assignments: Record<string, CmfAssignment> = {};
  for (const [regionId, existing] of Object.entries(variant.assignments)) {
    const foldAccent = regionId === "midsole.folds" && fold ? preset.foldColors?.[fold] : undefined;
    const color = foldAccent ?? preset.colors[regionId] ?? existing.color;
    const requestedMaterial = preset.materials?.[regionId];
    const material: MaterialPreset = requestedMaterial
      ? (existing.knit && !isKnitMaterial(requestedMaterial) ? existing.material : requestedMaterial)
      : existing.material;
    const repeatMm = preset.repeatMm?.[regionId] ?? MATERIALS[material].repeatMm;
    const finish = preset.finishes?.[regionId] ?? "matte";
    assignments[regionId] = {
      ...existing,
      color,
      material,
      finish,
      repeatMm,
      ...(existing.knit
        ? {
            knit: {
              ...existing.knit,
              ...(preset.knitRelief !== undefined ? { relief: preset.knitRelief } : {}),
            },
          }
        : {}),
      ...(existing.film
        ? {
            film: {
              ...existing.film,
              enabled: preset.upperFilm.enabled ?? true,
              tint: preset.upperFilm.tint,
              strength: preset.upperFilm.strength,
              gloss: preset.upperFilm.gloss,
            },
          }
        : {}),
      ...(existing.print
        ? {
            print: {
              ...existing.print,
              enabled: preset.upperPrint.enabled ?? true,
              color: preset.upperPrint.color,
              gloss: preset.upperPrint.gloss,
              relief: preset.upperPrint.relief,
            },
          }
        : {}),
    };
  }
  return reviseRecipe(variant,{...variant,
    name: preset.name,
    assignments,
    ...(variant.bridge&&preset.bridgeAccentColor?{bridge:{...variant.bridge,color:preset.bridgeAccentColor}}:{}),
    patternRecipe: clonePatternRecipe(preset.patternRecipe),
  });
}

export function shoeFold(manifest: CmfManifest): ShoeFold | undefined {
  const study=studyFor(manifest);
  if(study)return study.family;
  const revision = manifest.assembly?.soleRevision ?? manifest.revision;
  switch (revision) {
    case "gh-super-a-wb-01":
    case "gh-super-a-wb-02":
    case "gh-super-a-wb-02-h112": return "waterbomb";
    case "gh-super-a-miura-01": return "miura";
    case "gh-super-a-yoshimura-01": return "yoshimura";
  }
}

function newAssignment(region: CmfRegion, variant: VariantId, whole: boolean, fold?: ShoeFold): CmfAssignment {
  const id = region.id;
  const material: MaterialPreset = region.kind === "knit"
    ? id === "upper.vamp" ? "openKnit" : id === "upper.heel" ? "denseKnit" : "fineKnit"
    : id === "outsole.rubber" ? "rubber" : region.kind === "trim" ? "weave" : "foam";
  const opening = id === "midsole.window";
  const contrast = variant === "A";
  const accent = id === "midsole.folds" && contrast
    ? fold === "miura" ? "#89bcb0" : fold === "yoshimura" ? "#e5a480" : undefined
    : undefined;
  const foldColor = accent ?? (fold ? SUPER_A_COLORS[id]?.[contrast ? 0 : 1] : undefined);
  const color = foldColor ?? (isUpperRegion(region) ? (UPPER_COLORS[id]?.[contrast ? 0 : 1] ?? "#a8b5b2")
    : material === "rubber" ? (contrast ? "#323c3d" : "#454340")
    : opening ? (contrast ? (whole ? "#8aaeb2" : "#37686b") : "#a49f95")
      : (contrast ? "#ebe5d6" : "#b9b3a8"));
  return {
    material, color, finish: contrast && opening ? "satin" : "matte",
    repeatMm: MATERIALS[material].repeatMm, materialCode: "", process: "", sampleId: "",
    ...(region.kind === "knit" ? { knit: { directionDeg: 0, relief: contrast ? 0.62 : 0.50 } } : {}),
    ...(region.filmNodes ? { film: { enabled: true, tint: contrast ? "#bce4e4" : "#b6b0a3",
      strength: contrast ? 0.27 : 0.18, gloss: contrast ? 0.67 : 0.42 } } : {}),
    ...(region.printNodes ? { print: { enabled: true, color: contrast ? (fold ? "#172428" : "#152c30") : (fold ? "#777066" : "#827c70"),
      gloss: contrast ? 0.43 : 0.28, relief: contrast ? 0.44 : 0.30 } } : {}),
  };
}

export function newCmfProject(asset: CmfAsset): CmfProject {
  const whole = asset.manifest.version === 2;
  const fold = shoeFold(asset.manifest);
  const variant = (id: VariantId, name: string): CmfVariant => ({
    name,
    ...(studyFor(asset.manifest)?{detailEdition:studyEdition}:{}),
    assignments: Object.fromEntries(asset.manifest.regions.map(region => [region.id, newAssignment(region, id, whole, fold)])),
    patternRecipe: defaultPatternRecipe(id),
  });
  return { format: CMF_FORMAT, version: asset.manifest.version, asset, view: fold ? "lateral" : "oblique",
    variants: { A: variant("A", whole ? "海蓝竞训" : "折面显影"), B: variant("B", "低对比通勤") } };
}

export function canAttachSuperA(project: CmfProject, assembly: CmfAsset) {
  const sole = project.asset.manifest;
  if (sole.version !== 1 || sole.sha256 !== assembly.manifest.assembly?.soleSha256) return false;
  const target = assembly.manifest.regions.filter(region => region.kind === "sole");
  return target.length === sole.regions.length && target.every(region => {
    const current = sole.regions.find(item => item.id === region.id);
    return current && current.nodes.length === region.nodes.length &&
      current.nodes.every(node => region.nodes.includes(node));
  });
}

export function attachSuperA(project: CmfProject, asset: CmfAsset): CmfProject {
  if (!canAttachSuperA(project, asset)) throw new Error("此鞋底版本与 SUPER A 鞋面的装配边界不一致。");
  const next = newCmfProject(asset);
  for (const id of VARIANT_IDS) {
    const previous = project.variants[id];
    next.variants[id].name = previous.name;
    if (previous.patternRecipe) {
      next.variants[id].patternRecipe = clonePatternRecipe(previous.patternRecipe);
    }
    for (const region of project.asset.manifest.regions) {
      next.variants[id].assignments[region.id] = { ...previous.assignments[region.id] };
    }
  }
  return { ...next, view: project.view };
}

export function isCmfProject(value: unknown): boolean {
  return typeof value === "object" && value !== null && (value as { format?: unknown }).format === CMF_FORMAT;
}

function readExtensions(raw: Record<string, unknown>) {
  const data: Pick<CmfVariant, "series"|"bridge"|"tasks"> = {};
  if(raw.series !== undefined) data.series = text(raw.series,"系列编号",100,true);
  if(raw.bridge !== undefined){
    const b=object(raw.bridge);
    const color=text(b.color,"点色",7,true);
    if(!/^#[a-f0-9]{6}$/i.test(color)||!Number.isInteger(b.facetIndex)||typeof b.enabled!=="boolean") throw Error("点色数据无效");
    data.bridge={color, enabled:b.enabled,facetIndex:number(b.facetIndex,"折面",0,100000)};
  }
  if(raw.tasks!==undefined) data.tasks=Object.fromEntries(Object.entries(object(raw.tasks)).map(([k,v])=>{
    const t=object(v), status=t.status as TrialTask["status"];
    if(!taskStates.includes(status)||status==="已验证"&&!String(t.record??"").trim()) throw Error("打样状态或依据无效");
    return [text(k,"事项",120,true),{status,owner:text(t.owner,"负责人",80),sample:text(t.sample,"样号",80),date:text(t.date,"日期",20),record:text(t.record,"记录",1000)}];
  }));
  return data;
}

function readAssignment(value: unknown, region: CmfRegion): CmfAssignment {
  const row = object(value);
  const { label } = region;
  if (typeof row.material !== "string" || !Object.hasOwn(MATERIALS, row.material) ||
      typeof row.finish !== "string" || !Object.hasOwn(FINISHES, row.finish)) {
    throw new Error(label + "包含未知材质或表面效果。");
  }
  const material = row.material as MaterialPreset;
  const assignment: CmfAssignment = {
    color: checkedText(row.color, label + "颜色", HEX),
    material, finish: row.finish as FinishPreset,
    repeatMm: number(row.repeatMm, "纹理周期", 1, 20),
    materialCode: text(row.materialCode, "材料编号", 80),
    process: text(row.process, "表面工艺", 120),
    ...(row.recheck === true ? {recheck:true} : {}),
    sampleId: text(row.sampleId, "实物样号", 80),
  };
  if (region.kind === "knit") {
    if (!isKnitMaterial(material)) throw new Error(label + "的织纹类型无效。");
    const knit = object(row.knit);
    assignment.knit = {
      directionDeg: number(knit.directionDeg, "织纹方向", -180, 180),
      relief: number(knit.relief, "织纹凹凸", 0, 1),
    };
  }
  if (region.filmNodes) {
    const film = object(row.film);
    assignment.film = {
      enabled: enabled(film.enabled, "覆膜"), tint: checkedText(film.tint, "覆膜罩色", HEX),
      strength: number(film.strength, "覆膜罩色强度", 0, 1), gloss: number(film.gloss, "覆膜光泽", 0, 1),
    };
  }
  if (region.printNodes) {
    const print = object(row.print);
    assignment.print = {
      enabled: enabled(print.enabled, "胶印"), color: checkedText(print.color, "胶印颜色", HEX),
      gloss: number(print.gloss, "胶印光泽", 0, 1), relief: number(print.relief, "胶印凸感", 0, 1),
    };
  }
  return assignment;
}

function readPatternRecipe(value: unknown, fallbackId: VariantId): CmfPatternRecipe {
  if (value === undefined) return defaultPatternRecipe(fallbackId);
  const raw = object(value);
  const pattern = raw.pattern;
  if (typeof pattern !== "string" || !Object.hasOwn(UPPER_PATTERNS, pattern)) {
    throw new Error("鞋面流线肌理类型无效。");
  }
  return {
    pattern: pattern as UpperPatternId,
    secondaryColor: checkedText(raw.secondaryColor, "流线副色", HEX),
    accentColor: checkedText(raw.accentColor, "热熔饰条色", HEX),
    reflectiveColor: checkedText(raw.reflectiveColor, "反光饰条色", HEX),
    gradientStrength: number(raw.gradientStrength, "鞋面渐变强度", 0, 1),
    ribStrength: number(raw.ribStrength, "热熔骨架强度", 0, 1),
    midsoleGradientColor: checkedText(raw.midsoleGradientColor, "中底渐变色", HEX),
    midsoleGradientStrength: number(raw.midsoleGradientStrength, "中底渐变强度", 0, 1),
  };
}

export function readCmfProject(value: unknown): CmfProject {
  const raw = object(value);
  if (raw.format !== CMF_FORMAT || (raw.version !== 1 && raw.version !== 2)) {
    throw new Error("这个 CMF 存档版本无法打开。");
  }
  const asset = object(raw.asset);
  const manifest = readCmfManifest(asset.manifest);
  if (manifest.version !== raw.version) throw new Error("存档版本与 CMF 资产类型不匹配。");
  const glbBase64 = text(asset.glbBase64, "存档中的 GLB", Math.ceil(MAX_CMF_GLB_BYTES / 3) * 4, true);
  const variants = object(raw.variants);
  function readVariant(id: VariantId): CmfVariant {
    const variant = object(variants[id]);
    const assignments = object(variant.assignments);
    if (Object.keys(assignments).length !== manifest.regions.length) {
      throw new Error("方案 " + id + " 的材质记录与几何分区不匹配。");
    }
    return {
      ...readExtensions(variant),
      ...validateDetails(manifest,variant),
      name: text(variant.name, "方案名称", 40),
      assignments: Object.fromEntries(manifest.regions.map(region => [
        region.id, readAssignment(Object.hasOwn(assignments, region.id) ? assignments[region.id] : null, region),
      ])),
      patternRecipe: readPatternRecipe(variant.patternRecipe, id),
    };
  }
  const view = CMF_VIEWS.find(view => view.id === raw.view)?.id;
  if (!view || (view === "upperDetail" && manifest.version === 1)) throw new Error("存档中的评审视角无效。");
  let journey: JourneyBookmark | undefined;
  if (raw.journey !== undefined) {
    const { fold: storedFold, feature, step, editing, variant, editorRegion } = object(raw.journey);
    const fold = shoeFold(manifest);
    if (manifest.version !== 2 || !fold || storedFold !== fold ||
        (step !== "sketch" && step !== "solid" && step !== "cmf") ||
        typeof editing !== "boolean" || (editing && step !== "cmf") ||
        (variant !== undefined && variant !== "A" && variant !== "B") ||
        (editorRegion !== undefined && (!editing || typeof editorRegion !== "string" ||
          !manifest.regions.some(region => region.id === editorRegion)))) {
      throw new Error("存档中的设计演进位置无效。");
    }
    journey = {
      fold, feature: checkedText(feature, "追踪部位", ID), step, editing,
      ...(variant && { variant }), ...(editorRegion && { editorRegion }),
    };
  }
  return {
    format: CMF_FORMAT, version: manifest.version, asset: { manifest, glbBase64 },
    variants: { A: readVariant("A"), B: readVariant("B") }, view,
    ...(journey && { journey }),
  };
}

export function writeCmfProject(project: CmfProject): string {
  return JSON.stringify(project, null, 2) + "\n";
}

const stockNames = new Set<string>(["海雾蓝","石墨通勤","暖砂都市","雾橄榄","新方向", "方案 A", "方案 B",
  ...CMF_PALETTE_PRESETS.flatMap(p=>[p.name,p.shortName])]);
export function designName(name:string, language?:Language) {
  return stockNames.has(name) ? displayLabel(name,language) : name;
}

export function variantTitle(project: CmfProject, variant: VariantId): string {
  return project.variants[variant].name.trim() || "方案 " + variant;
}

export function cmfMaterialsCsv(project: CmfProject, extra?: {language?:Language;role?:string;headers:string[]; values:(id:VariantId,region:string)=>string[]}, ids:readonly VariantId[]=VARIANT_IDS): string {
  const { manifest } = project.asset;
  const assembly = manifest.assembly;
  const study = studyFor(manifest);
  const headers = [
    "方案", "方案名称", "几何版号", "GLB SHA-256", "结构源文件", "结构源方案", "下压位移_mm", "部位编号", "部位",
    "颜色_sRGB", "预览材质", "纹理周期_mm", "表面效果", "渲染粗糙度", "材料编号", "表面工艺", "实物样号",
  ];
  if (assembly) headers.push("鞋底版号", "鞋面版号", "鞋身分区", "织纹方向_deg", "织纹凹凸",
    "覆膜", "覆膜罩色_sRGB", "罩色强度", "覆膜光泽", "胶印", "胶印颜色_sRGB", "胶印光泽", "胶印凸感");
  headers.push("鞋面展示版","局部编号","配色范围");
  if(study) headers.push("推导性质","参考页码","纸样角度_deg","纸样 SHA-256","生成脚本组 SHA-256","几何证据");
  if(extra) headers.push(...extra.headers);
  const rows = ids.flatMap(id => manifest.regions.flatMap(region => {
    const variant=project.variants[id];
    const details=region.id===foldRegion?foldRows(manifest,variant):[];
    return (details.length?details:[undefined]).map(part=>{
    const assignment=variant.assignments[region.id];
    const finish = FINISHES[assignment.finish];
    const row = [extra?.role??id, variantTitle(project, id), manifest.revision, manifest.sha256, manifest.source.file,
      manifest.source.variant, manifest.source.displacementMm, region.id, part?.name??region.label, part?.color??assignment.color,
      MATERIALS[assignment.material].label, assignment.repeatMm, finish.label, finish.roughness,
      assignment.materialCode, assignment.process, assignment.sampleId];
    const { knit, film, print } = assignment;
    if (assembly) row.push(assembly.soleRevision, assembly.upperRevision, isUpperRegion(region) ? "鞋面" : "鞋底",
      knit?.directionDeg ?? "", knit?.relief ?? "",
      film ? (film.enabled ? "启用" : "关闭") : "", film?.tint ?? "", film?.strength ?? "", film?.gloss ?? "",
      print ? (print.enabled ? "启用" : "关闭") : "", print?.color ?? "", print?.gloss ?? "", print?.relief ?? "");
    row.push(variant.detailEdition??'original',part?.id??'',part?(part.local?'独立色':'联动'):'整区');
    if(study) row.push(study.family==="waterbomb"?"原案外形重建":"衍生设计", "P. " + study.referencePages,
      (study.family==="waterbomb"?"q":study.family==="miura"?"θ":"α")+" = "+study.paper.degrees,
      study.paperSha,study.sourceHash,"无载网格 · 性能待实样验证");
    if(extra) row.push(...extra.values(id,region.id));
    return row;
    });
  }));
  const language=extra?.language??"zh";
  const labels = new Set(["方案","结构源方案","部位","预览材质","表面效果","鞋身分区","覆膜","胶印","配色范围","推导性质","几何证据","来源","力学依据","决策","样板状态","防尘膜","防尘膜候选"]);
  const switches = new Set(["覆膜","胶印","防尘膜","防尘膜候选"]);
  // Never translate identifiers, sample numbers, project notes or process descriptions.
  return "\ufeff" + [headers, ...rows].map((row,index) => row.map((raw,col) => {
    const value = typeof raw !== "string" ? raw
      : index === 0 ? displayLabel(raw, language)
      : language === "en" && switches.has(headers[col]) && (raw === "启用" || raw === "关闭") ? (raw === "启用" ? "On" : "Off")
      : labels.has(headers[col]) ? displayLabel(raw, language)
      : col === 1 ? designName(raw, language)
      : raw;
    const cell = typeof value === "string" && /^\s*[=+\-@]/.test(value) ? "'" + value : String(value);
    return '"' + cell.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n") + "\r\n";
}

