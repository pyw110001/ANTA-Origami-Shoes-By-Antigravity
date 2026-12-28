import type { CmfManifest, CmfVariant } from "./cmfProject.ts";
import {studyFor,studyEdition} from "../study/registry.ts";
import traces from "../journey/gh-traces.json" with { type: "json" };

export const studioEdition = "studio-1";
export const foldRegion = "midsole.folds";
export interface FoldZone {
  id: string;
  name: string;
  feature: string;
  first: number;
  count: number;
}
const labels: Record<string, [string, string]> = {
  Y01: ["后跟侧过渡面", "diamond-heel"],
  Y02: ["前掌侧过渡面", "diamond-fore"],
  M01: ["首段斜折带", "slant-1"],
  M02: ["中段斜折带", "slant-2"],
  M03: ["前段斜折带", "slant-3"],
  W01: ["上折壁", "upper-fold"],
  W02: ["下折壁", "lower-fold"],
  WB01: ["双收拢中心", "pinches"],
};

// Only the verified, non-indexed shell carries these face numbers. The channels
// in midsole.window share part names but belong to a different coating operation.
const layouts = traces.map((trace) => {
  const zones: FoldZone[] = [];
  let next = 0;
  for (const r of trace.ranges.filter((r) => r.node === "cmf_midsole_folds" && r.region === foldRegion)) {
    if (r.start !== next) throw Error("折面顺序不连续");
    next += r.count;
    if (r.part === "WB02" && zones.at(-1)?.id === "WB01") zones.at(-1)!.count += r.count;
    else {
      const [name, feature] = labels[r.part];
      zones.push({ id: r.part, name, feature, first: r.start, count: r.count });
    }
  }
  return { trace, zones, next };
});
const empty: FoldZone[] = [];
export function foldZones(m: CmfManifest): readonly FoldZone[] {
  const record=studyFor(m);
  if(record) return record.zones;
  const layout = layouts.find(
    ({ trace: t }) =>
      m.sha256 === t.sha256 &&
      m.revision === t.revision &&
      m.source.sha256 === t.sourceSha256 &&
      m.assembly?.soleRevision === t.soleRevision &&
      m.assembly.soleSha256 === t.soleSha256 &&
      m.assembly.upperRevision === "super-a-upper-wb-01",
  );
  const r = m.regions.find((a) => a.id === foldRegion);
  return layout && r?.nodes[0] === "cmf_midsole_folds" && r.faceCount === layout.next ? layout.zones : empty;
}
export function zoneAt(m: CmfManifest, node: string, face?: number) {
  if (node !== "cmf_midsole_folds" || face === undefined || !Number.isInteger(face)) return;
  return foldZones(m).find((z) => face >= z.first && face < z.first + z.count);
}
export function paintZone(r: CmfVariant, id: string, color?: string) {
  const next = { ...r.foldColors };
  if (color) next[id] = color;
  else delete next[id];
  return { ...r, foldColors: Object.keys(next).length ? next : undefined };
}
export function validateDetails(
  m: CmfManifest,
  r: Record<string, unknown>,
): Pick<CmfVariant, "foldColors" | "detailEdition"> {
  const result: Pick<CmfVariant, "foldColors" | "detailEdition"> = {};
  const zones = foldZones(m);
  if (r.detailEdition !== undefined) {
    const edition=studyFor(m)?studyEdition:studioEdition;
    if (!zones.length || r.detailEdition !== edition) throw Error("鞋面展示版本与原始装配不符");
    result.detailEdition = edition;
  }
  if (r.foldColors !== undefined) {
    if (!r.foldColors || typeof r.foldColors !== "object" || Array.isArray(r.foldColors))
      throw Error("局部分色无效");
    const entries = Object.entries(r.foldColors);
    const colors: Record<string, string> = {};
    for (const [id, color] of entries) {
      if (!zones.some((z) => z.id === id) || typeof color !== "string" || !/^#[a-f0-9]{6}$/i.test(color))
        throw Error("局部分色与当前几何不符");
      colors[id] = color;
    }
    if (entries.length) result.foldColors = colors;
  }
  return result;
}
export function editionName(r: CmfVariant) {
  return r.detailEdition===studyEdition?"重建 07":r.detailEdition === "studio-1" ? "精修 01" : "原版";
}
export function foldRows(m: CmfManifest, r: CmfVariant) {
  const zones = foldZones(m);
  if (!r.foldColors || !zones.length) return [];
  return zones.map((z) => ({
    ...z,
    color: r.foldColors?.[z.id] ?? r.assignments[foldRegion].color,
    local: !!r.foldColors?.[z.id],
  }));
}
