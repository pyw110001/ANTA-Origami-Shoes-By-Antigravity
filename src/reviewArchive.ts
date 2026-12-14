import { readCmfProject, type CmfProject, type VariantId } from "./cmf/cmfProject.ts";
import { ensureCmfAssetBase64 } from "./cmf/cmfAsset.ts";
import { verifyExperiment } from "./cmf/experiment.ts";
import { readWorkbenchScheme, writeWorkbenchProject } from "./connectedFiles.ts";

import { MIDSOLE_MATERIALS, type MidsoleMaterialId } from "./mechanics/constitutive.ts";
import type { StudioLighting } from "./motion/gsapSetup.ts";
import type { WorkbenchProject } from "./project.ts";
import { validateStudio } from "./portfolio.ts";
import { checkBook, handoff, lightingNames, type Book } from "./review.ts";

export interface ReviewArchive {
  library: Record<string, CmfProject>;
  book: Book;
  work: WorkbenchProject;
  currentSha: string;
  feature?: string;
  labSha?: string;
  chapter: number;
  /** v1 file compatibility. True only if the saved chapter opened its local editor. */
  lab: boolean;
  wide: boolean;
  lighting: StudioLighting;
  material: MidsoleMaterialId;
  variant: VariantId;
  region: string;
}

export async function writeArchive(session: ReviewArchive) {
  const { library, book, currentSha, labSha, region, variant, chapter, lab } = session;
  const ids = new Set([currentSha, ...book.candidates.map((c) => c.sha)]);
  if (labSha) ids.add(labSha);
  for (const id of Object.keys(library)) ids.add(id);
  const entries = await Promise.all(
    [...ids].map(async (id) => {
      const p = id === currentSha ? handoff(library[id], variant, region, chapter === 4 && lab) : library[id];
      const glbBase64 = await ensureCmfAssetBase64(p.asset);
      return [id, { ...p, asset: { manifest: p.asset.manifest, glbBase64 } }];
    }),
  );
  const archive = {
    format: "super-a-review",
    ...session,
    version: 2,
    library: Object.fromEntries(entries),
    book: {
      ...book,
      drafts: Object.fromEntries(Object.entries(book.drafts).filter(([k]) => ids.has(k.slice(0, -2)))),
      experiments: Object.fromEntries(Object.entries(book.experiments).filter(([sha]) => ids.has(sha))),
    },
    work: JSON.parse(writeWorkbenchProject(session.work)),
  };
  const data = JSON.stringify(archive);
  if (new Blob([data]).size > 128 * 1024 * 1024) throw Error("档案超过 128 MB，请减少实验候选。");
  return data;
}

// Validate metadata and experiment bindings before loading any scenes into the workspace.
// GLBs are additionally parsed and checked against these manifests in App.openFile.
export async function readArchive(value: unknown): Promise<ReviewArchive> {
  const a = value as ReviewArchive & { format: string; version: number };
  if (a?.format !== "super-a-review" || ![1, 2].includes(a.version) || !a.library || !a.book?.experiments)
    throw Error("无法读取此版本的工作台档案。");
  const library: Record<string, CmfProject> = {};
  for (const [id, raw] of Object.entries(a.library)) {
    const p = readCmfProject(raw);
    if (id !== p.asset.manifest.sha256) throw Error("几何校验值不匹配。");
    if (a.book.experiments[id]) await verifyExperiment(p.asset, a.book.experiments[id]);
    library[id] = p;
  }
  checkBook(a.book, library);
  const loaded = library[a.currentSha],
    work = readWorkbenchScheme(JSON.stringify(a.work));
  if (
    (a.feature !== undefined && typeof a.feature !== "string") ||
    typeof a.lab !== "boolean" ||
    typeof a.wide !== "boolean" ||
    (a.labSha && !Object.hasOwn(a.book.experiments, a.labSha)) ||
    !Object.hasOwn(library, a.currentSha) ||
    a.chapter < 0 ||
    a.chapter > (a.version === 1 ? 5 : 7) ||
    !Number.isInteger(a.chapter) ||
    !Object.hasOwn(lightingNames, a.lighting) ||
    !Object.hasOwn(MIDSOLE_MATERIALS, a.material) ||
    !["A", "B"].includes(a.variant) ||
    !Object.hasOwn(loaded.variants.A.assignments, a.region) ||
    work.version !== 4 ||
    Object.keys(a.book.experiments).some((k) => !library[k])
  )
    throw Error("工作台档案不完整。");
  validateStudio(a.book, library);
  return { ...a, chapter: a.version === 1 && a.chapter === 1 ? 0 : a.chapter, library, work: work.data };
}
