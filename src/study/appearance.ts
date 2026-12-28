import type { CmfVariant, CmfProject, CmfManifest, CmfView } from "../cmf/cmfProject.ts";
import { newCmfProject } from "../cmf/cmfProject.ts";
import { studioEdition } from "../cmf/foldColors.ts";
import { studyFor, studyEdition } from "./registry.ts";
import { FOLD_TELEMETRY, findTrace, type InteractiveFeatureItem } from "../journey/journeyData.ts";
import type { CmfFaceRange } from "../cmf/cmfFocus.ts";

const oceanColors: Record<string, string> = {
  "midsole.shell": "#e4ecef",
  "midsole.folds": "#f5f8fa",
  "midsole.bridge": "#f1f5f6",
  "midsole.window": "#589d9d",
  "midsole.forefoot": "#e5edf0",
  "outsole.rubber": "#15181a",
  "upper.vamp": "#87d0d7",
  "upper.lateral": "#8ed5d8",
  "upper.medial": "#8ed5d8",
  "upper.heel": "#80c4cb",
  "upper.tongue": "#afe0de",
  "upper.collar": "#121619",
  "upper.laces": "#101417",
};
// One normalized palette for all three constructions. These are design swatches,
// not calibrated or sampled production colors.
export function ocean(p: Pick<CmfProject, "asset">): CmfVariant {
  const variant = newCmfProject(p.asset).variants.A;
  for (const [id, a] of Object.entries(variant.assignments)) {
    a.color = oceanColors[id] ?? a.color;
    if (a.print) {
      a.print.color = "#0b0d10";
      a.print.gloss = 0.24;
    }
    if (a.film) {
      a.film.tint = "#c8efed";
      a.film.strength = 0.23;
      a.film.gloss = 0.4;
    }
    if (a.knit) {
      a.knit.relief = 0.81;
      a.knit.directionDeg = id === "upper.vamp" ? 2 : 8;
    }
    if (id === "midsole.window") a.finish = "matte";
    if (id === "midsole.folds" || id === "midsole.bridge") a.finish = "satin";
  }
  return {
    ...variant,
    name: "海雾蓝",
    series: "study-ocean",
    ...(studyFor(p.asset.manifest)
      ? { detailEdition: studyEdition }
      : findTrace(p.asset.manifest)
        ? { detailEdition: studioEdition }
        : {}),
    patternRecipe: {
      ...variant.patternRecipe,
      pattern: "minimal-knit",
      secondaryColor: "#307d98",
      accentColor: "#c7f4ef",
      reflectiveColor: "#bfe5e7",
      gradientStrength: 0.74,
      ribStrength: 0.67,
      midsoleGradientColor: "#b2cdd2",
      midsoleGradientStrength: 0.085,
    },
  };
}
export function featuresFor(m: CmfManifest): readonly InteractiveFeatureItem[] {
  const study = studyFor(m);
  if (!study) {
    const trace = findTrace(m);
    return trace ? FOLD_TELEMETRY[trace.fold].interactiveFeatures : [];
  }
  return [
    ...study.zones.map((z) => ({
      id: z.feature,
      label: z.name,
      code: z.id,
      parts: [z.id],
      sketchIds: [z.id],
      region: "midsole.folds",
      detail: z.name,
    })),
    {
      id: "a-bridge",
      label: "中足 A 字桥",
      code: "A",
      parts: [],
      sketchIds: [],
      region: "midsole.bridge",
      detail: "中足 A 字桥",
    },
    {
      id: "waist-window",
      label: "孔道内壁及足弓嵌片",
      code: "H",
      parts: [],
      sketchIds: [],
      region: "midsole.window",
      detail: "孔道内壁",
    },
  ];
}
export function rangesFor(m: CmfManifest): CmfFaceRange[] {
  const study = studyFor(m);
  return study
    ? study.zones.map((z) => ({
        part: z.id,
        node: "cmf_midsole_folds",
        region: "midsole.folds",
        start: z.first,
        count: z.count,
      }))
    : (findTrace(m)?.ranges ?? []);
}
export function viewFor(id: string, fallback: CmfView): CmfView {
  if (id === "a-bridge") return "midfoot";
  if (/^(?:w0[2-5]|m0[3-5]|y0[4-8]|diamond-fore)$/.test(id)) return "fore";
  if (/^(?:w0[01]|m0[12]|y0[1-3]|diamond-heel|waist-window)$/.test(id)) return "detail";
  return fallback;
}
