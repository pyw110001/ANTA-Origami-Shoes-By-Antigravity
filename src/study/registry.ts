import type { CmfManifest, ShoeFold } from "../cmf/cmfProject.ts";
import construction from "./assets/construction.json" with { type: "json" };

export const reference = construction.reference;
export const studyEdition = "study-07";
export type StudyRecord = (typeof construction.records)[number] & { family: ShoeFold };
export const records = construction.records as StudyRecord[];
// A filename, a fold name or even a sole revision alone cannot identify a mesh.
// Never apply the 6.1 face maps or the GH probe to a new construction.
export function studyFor(m: CmfManifest): StudyRecord | undefined {
  const match = records.find(
    (r) =>
      r.sha256 === m.sha256 &&
      r.revision === m.revision &&
      r.soleRevision === m.assembly?.soleRevision &&
      r.soleSha256 === m.assembly.soleSha256 &&
      r.upperRevision === m.assembly.upperRevision &&
      r.sourceSha256 === m.source.sha256,
  );
  if (
    !match ||
    m.orientation.lateral !== "-Z" ||
    m.assembly?.referencePages !== match.referencePages ||
    m.source.displacementMm !== 0 ||
    m.assembly?.referenceFile !== reference.file ||
    m.source.file !== "scripts/study/sole.mjs"
  )
    return;
  const outer = m.regions.find((r) => r.id === "midsole.folds");
  if (
    outer?.nodes.length !== 1 ||
    outer.nodes[0] !== "cmf_midsole_folds" ||
    outer.faceCount !== match.zones.reduce((n, z) => n + z.count, 0)
  )
    return;
  return match;
}
