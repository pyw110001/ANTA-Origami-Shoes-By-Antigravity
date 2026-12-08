import type { CmfFaceRange } from "../cmf/cmfFocus.ts";
import {
  CMF_PALETTE_PRESETS,
  type CmfAsset,
  type CmfManifest,
  type CmfPalettePresetId,
  type CmfProject,
  type CmfView,
  type JourneyStep,
  type ShoeFold,
} from "../cmf/cmfProject.ts";
import ghTraces from "./gh-traces.json" with { type: "json" };

export interface WindowMeasurement {
  xMm: number;
  yMm: number;
  lowerMm: number;
  upperMm: number;
  clearanceMm: number;
}

export interface GhTrace {
  fold: ShoeFold;
  revision: string;
  sha256: string;
  sourceSha256: string;
  soleRevision: string;
  soleSha256: string;
  rim: number[][];
  section: { part: string; paths: number[][][] }[];
  measurement: WindowMeasurement | null;
  feature: { id: string; sketch: string[]; parts: string[]; editorRegion: string; footprintX: number[] };
  ranges: CmfFaceRange[];
}

export interface InteractiveFeatureItem {
  id: string;
  label: string;
  code: string;
  sketchIds: readonly string[];
  parts: readonly string[];
  region: string;
  detail: string;
}

export interface FoldTelemetrySpec {
  fold: ShoeFold;
  foldRegionLabel: string;
  zoneLabel: string;
  primaryLever: {
    label: string;
    nominalValue: number;
    wideValue?: number;
    unit: string;
    rangeLabel: string;
    decimals: number;
    note: string;
  };
  throughOpenings: number;
  openingSummary: string;
  closedBreps: number;
  sectionCurves: number;
  seatingProbes: number;
  maxProbeGapMm: string;
  foldFaces: number;
  windowFaces: number;
  forefootFaces: number;
  closedDiamondNote?: string;
  testFocus: string;
  defaultCameraView: Record<JourneyStep, CmfView>;
  interactiveFeatures: readonly InteractiveFeatureItem[];
}

export type JourneyColorwayPage = "selected" | "studio";

export interface JourneyColorwayPreview {
  id: CmfPalettePresetId;
  label: string;
  subtitle: string;
  sourceTag: string;
  page: JourneyColorwayPage;
  swatches: readonly [string, string, string, string];
}

export const GH_TRACES = ghTraces as readonly GhTrace[];
export const WATERBOMB_TRACES = GH_TRACES.filter(trace => trace.fold === "waterbomb");

export const SHOE_ENVELOPE = {
  lengthMm: 280.0,
  widthMm: 105.0,
  heightMm: 116.119,
  soleHeightMm: 47.6,
  sectionPlaneY: -20,
  totalRegions: 13,
  soleRegions: 6,
  upperRegions: 7,
  upperRevision: "super-a-upper-wb-01",
  upperFaces: 38154,
} as const;

export const FEATURE_LABELS = {
  waterbomb: { name: "后跟收拢与腰窗", summary: "两处收拢中心夹住一段腰窗，在 Y = −20 mm 剖面直观放大 1.00× ↔ 1.12× 净高差。", english: "Waterbomb" },
  miura: { name: "前掌斜折带", summary: "沿前掌蹬伸方向串联三段连续斜折带（M01–M03），形成 3 处贯通斜槽。", english: "Miura-ori" },
  yoshimura: { name: "菱形折面与 A 字桥", summary: "后跟 5 格 + 前掌 6 格封闭菱形壁收向中足，仅 A 字桥保留贯通喉孔。", english: "Yoshimura" },
} satisfies Record<ShoeFold, { name: string; summary: string; english: string }>;

export const FOLD_TELEMETRY: Record<ShoeFold, FoldTelemetrySpec> = {
  waterbomb: {
    fold: "waterbomb",
    foldRegionLabel: "后跟水雷折",
    zoneLabel: "后跟收拢腰窗区 · X 0.85–103.2 mm",
    primaryLever: {
      label: "后跟开窗倍率",
      nominalValue: 1.0,
      wideValue: 1.12,
      unit: "×",
      rangeLabel: "[0.78, 1.22]",
      decimals: 2,
      note: "腰窗净高 4.532 → 5.076 mm (+12.0%)",
    },
    throughOpenings: 4,
    openingSummary: "A 字桥 + 腰窗 + 后/前出口",
    closedBreps: 18,
    sectionCurves: 18,
    seatingProbes: 25,
    maxProbeGapMm: "+0.0138 mm",
    foldFaces: 632,
    windowFaces: 498,
    forefootFaces: 2756,
    testFocus: "后跟压缩首触壁行程与 1.12× 腰窗净高冗余",
    defaultCameraView: {
      sketch: "lateral",
      solid: "detail",
      cmf: "oblique",
    },
    interactiveFeatures: [
      {
        id: "upper-fold",
        label: "上折壁",
        code: "W01",
        sketchIds: ["upper-fold"],
        parts: ["W01"],
        region: "midsole.folds",
        detail: "88.5 cm³ · 256 折面 + 64 窗壁 · 上承托至腰窗上沿 (Z 24.51 mm)",
      },
      {
        id: "lower-fold",
        label: "下折壁",
        code: "W02",
        sketchIds: ["lower-fold"],
        parts: ["W02"],
        region: "midsole.folds",
        detail: "86.4 cm³ · 256 折面 + 64 窗壁 · 下底面至腰窗下沿 (Z 19.98 mm)",
      },
      {
        id: "pinches",
        label: "双收拢中心",
        code: "WB01/02",
        sketchIds: ["pinch-1", "pinch-2"],
        parts: ["WB01", "WB02"],
        region: "midsole.folds",
        detail: "X = 25.5 & 70.0 mm · 120 扇形折面 · 夹持腰窗收口",
      },
      {
        id: "waist-window",
        label: "腰窗通道",
        code: "Y = −20",
        sketchIds: ["waist-window"],
        parts: ["W01", "W02", "WB01", "WB02"],
        region: "midsole.window",
        detail: "X = 47 mm 真贯通孔 · 净高 4.532 → 5.076 mm (+0.544 mm)",
      },
    ],
  },
  miura: {
    fold: "miura",
    foldRegionLabel: "前掌三浦折带",
    zoneLabel: "前掌三段斜折带 · X 127.2–257.8 mm",
    primaryLever: {
      label: "前掌折带斜移",
      nominalValue: 7.0,
      unit: "mm",
      rangeLabel: "[4.0, 11.0]",
      decimals: 1,
      note: "3 段连续斜折带 M01–M03 · 峰值斜移位于 v = 0.44 高度",
    },
    throughOpenings: 5,
    openingSummary: "A 字桥 + 3 前掌贯通槽 + 后跟长窗",
    closedBreps: 18,
    sectionCurves: 22,
    seatingProbes: 29,
    maxProbeGapMm: "−0.0761 mm",
    foldFaces: 5526,
    windowFaces: 1068,
    forefootFaces: 3604,
    testFocus: "前掌蹬伸弯折响应与 3 处贯通斜槽闭合顺序",
    defaultCameraView: {
      sketch: "lateral",
      solid: "lateral",
      cmf: "oblique",
    },
    interactiveFeatures: [
      {
        id: "slant-1",
        label: "首段斜折带",
        code: "M01",
        sketchIds: ["slant-1"],
        parts: ["M01"],
        region: "midsole.folds",
        detail: "61.1 cm³ · X = 137.8–176.6 mm · 1,854 折面 + 206 槽壁",
      },
      {
        id: "slant-2",
        label: "中段斜折带",
        code: "M02",
        sketchIds: ["slant-2"],
        parts: ["M02"],
        region: "midsole.folds",
        detail: "52.5 cm³ · X = 176.6–214.0 mm · 1,836 折面 + 204 槽壁",
      },
      {
        id: "slant-3",
        label: "前段斜折带",
        code: "M03",
        sketchIds: ["slant-3"],
        parts: ["M03"],
        region: "midsole.folds",
        detail: "32.9 cm³ · X = 214.0–250.8 mm · 1,836 折面 + 204 槽壁",
      },
      {
        id: "all-slants",
        label: "三段前掌斜折",
        code: "M01–M03",
        sketchIds: ["slant-1", "slant-2", "slant-3"],
        parts: ["M01", "M02", "M03"],
        region: "midsole.window",
        detail: "前掌斜移 7.0 mm [4–11] · 共 5,526 折面 & 3 处贯通斜槽",
      },
    ],
  },
  yoshimura: {
    fold: "yoshimura",
    foldRegionLabel: "桥脚过渡折面",
    zoneLabel: "桥脚菱形过渡区 · X 80.0–149.8 mm",
    primaryLever: {
      label: "菱形折面深度",
      nominalValue: 1.0,
      unit: "×",
      rangeLabel: "[0.72, 1.22]",
      decimals: 2,
      note: "5 格后跟 + 6 格前掌封闭菱形实体壁 · 脊线内收 0.235×",
    },
    throughOpenings: 1,
    openingSummary: "仅中足 A 字桥贯通 (5+6 菱形壁封闭)",
    closedBreps: 15,
    sectionCurves: 15,
    seatingProbes: 27,
    maxProbeGapMm: "−0.2291 mm",
    foldFaces: 80,
    windowFaces: 70,
    forefootFaces: 496,
    closedDiamondNote: "吉村折前后 5+6 格菱形为封闭实体壁，因此 midsole.window 仅映射中足 A 字桥喉孔（70 折面）。",
    testFocus: "偏心/侧向载荷下桥脚菱形过渡面与 A 字桥抗扭变形",
    defaultCameraView: {
      sketch: "lateral",
      solid: "lateral",
      cmf: "oblique",
    },
    interactiveFeatures: [
      {
        id: "diamond-heel",
        label: "后跟菱形过渡",
        code: "Y01",
        sketchIds: ["diamond-heel"],
        parts: ["Y01"],
        region: "midsole.folds",
        detail: "202.0 cm³ · 5 格封闭菱形壁 · 桥脚前伸 +13.6 mm · 40 过渡面",
      },
      {
        id: "diamond-fore",
        label: "前掌菱形过渡",
        code: "Y02",
        sketchIds: ["diamond-fore"],
        parts: ["Y02"],
        region: "midsole.folds",
        detail: "227.7 cm³ · 6 格封闭菱形壁 · 桥脚后收 −13.2 mm · 40 过渡面",
      },
      {
        id: "a-bridge",
        label: "中足 A 字桥",
        code: "A01",
        sketchIds: ["a-bridge"],
        parts: ["A01"],
        region: "midsole.bridge",
        detail: "63.1 cm³ · 唯一真贯通孔 (X=112, Z=20) · 1,050 外壁 + 70 喉孔",
      },
    ],
  },
};

export const JOURNEY_COLORWAY_PREVIEWS: readonly JourneyColorwayPreview[] = CMF_PALETTE_PRESETS.map(preset => ({
  id: preset.id,
  label: preset.shortName,
  subtitle: `${preset.name} (${preset.sourceTag}) · ${preset.subtitle}`,
  sourceTag: preset.sourceTag,
  page: preset.category === "selected" ? "selected" : "studio",
  swatches: [preset.swatches[0], preset.swatches[1], preset.swatches[2], preset.swatches[4]] as const,
}));

export function foldDynamicRegionLabel(fold: ShoeFold, regionId: string, fallback: string): string {
  if (regionId === "midsole.folds") {
    return FOLD_TELEMETRY[fold].foldRegionLabel;
  }
  return fallback;
}

export function findTrace(manifest: CmfManifest) {
  return GH_TRACES.find(trace => trace.sha256 === manifest.sha256 && trace.revision === manifest.revision &&
    trace.soleRevision === manifest.assembly?.soleRevision && trace.soleSha256 === manifest.assembly.soleSha256 &&
    trace.sourceSha256 === manifest.source.sha256);
}

export function journeyDraftKey(asset: CmfAsset) {
  return findTrace(asset.manifest)?.fold === "waterbomb" ? "waterbomb-opening" : asset.manifest.sha256;
}

export function locateJourney(project: CmfProject, step: JourneyStep, editing = false): CmfProject {
  const trace = findTrace(project.asset.manifest);
  if (!trace) return project;
  const variant = project.journey?.variant;
  return { ...project, journey: { fold: trace.fold, feature: trace.feature.id, step, editing, ...(variant && { variant }) } };
}

