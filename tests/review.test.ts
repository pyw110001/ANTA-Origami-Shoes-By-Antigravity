import { BoxGeometry, Plane, Vector3 } from "three";
import { sectionLines } from "../src/cmf/sectionLines.ts";
import { readArchive, writeArchive } from "../src/reviewArchive.ts";
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { applyPalettePreset, readCmfManifest, readCmfProject, type CmfProject } from "../src/cmf/cmfProject.ts";
import { verifyExperiment, type BoundExperiment } from "../src/cmf/experiment.ts";
import {
  activeExperiment,
  checkBook,
  checkedReview,
  draftKey,
  emptyBook,
  emptyReview,
  geometryTitle,
  handoff,
  initialProject,
  reviewCsv,
  reviseBook,
  weighted,
} from "../src/review.ts";
import { newProject } from "../src/project.ts";
import { readWorkbenchScheme, writeWorkbenchProject } from "../src/connectedFiles.ts";

function shoe(name: string) {
  const dir = new URL("../src/cmf/assets/", import.meta.url);
  const manifest = readCmfManifest(JSON.parse(readFileSync(new URL("super-a-" + name + ".json", dir), "utf8")));
  const glbBase64 = readFileSync(new URL(manifest.file, dir), "base64");
  return initialProject({ manifest, glbBase64 });
}
const wide = shoe("waterbomb-02-h112"),
  regular = shoe("waterbomb-02"),
  y = shoe("yoshimura-01"),
  m = shoe("miura-01");

test("four real GH revisions retain distinct identity through handoff and re-open", () => {
  const all = [regular, wide, m, y];
  assert.deepEqual(all.map(geometryTitle), ["水雷折 1.00×", "水雷折 1.12×", "三浦折", "吉村折"]);
  const library = Object.fromEntries(
    all.map((p) => [p.asset.manifest.sha256, readCmfProject(handoff(p, "A", "midsole.folds", true))]),
  );
  assert.equal(Object.keys(library).length, 4);
  checkBook(emptyBook(), library);
  assert.throws(() => checkBook(emptyBook(), { [wide.asset.manifest.sha256]: y }));
});

test("1.12× waist window and coral palette are carried to the chosen A/B editor and archived unchanged", () => {
  for (const v of ["A", "B"] as const) {
    const p = handoff(
      {
        ...wide,
        view: "section",
        variants: { ...wide.variants, [v]: applyPalettePreset(wide.variants[v], "bottom-coral", "waterbomb") },
      },
      v,
      "midsole.window",
      true,
    );
    const saved = readCmfProject(JSON.parse(JSON.stringify(p)));
    assert.equal(saved.journey?.editorRegion, "midsole.window");
    assert.equal(saved.journey?.variant, v);
    assert.equal(saved.view, "section");
    assert.match(saved.variants[v].name, /焰红透网/);
    assert.equal(saved.asset.manifest.sha256, wide.asset.manifest.sha256);
    assert.equal(saved.variants[v === "A" ? "B" : "A"].name, wide.variants[v === "A" ? "B" : "A"].name);
    assert.equal(readCmfProject(handoff(saved, v, "midsole.window", false)).journey?.editorRegion, undefined);
  }
});

function experiment() {
  const record = {
    design: newProject().solid.design,
    load: "heel",
    travel: 2.4,
    heelSwap: null,
    label: "test",
    atssl: { materialId: "nitrogen-80", energyReturnPct: 81.7 },
  };
  const id = createHash("sha256").update(JSON.stringify(record)).digest("hex");
  const assetSha = "a".repeat(64);
  const p = structuredClone(regular);
  delete p.journey;
  Object.assign(p.asset.manifest, {
    revision: "lab-" + id.slice(0, 16),
    sha256: assetSha,
    source: { ...p.asset.manifest.source, sha256: id, displacementMm: record.travel },
  });
  const b = emptyBook();
  const e = { ...record, assetSha } as BoundExperiment;
  b.experiments[assetSha] = e;
  return { p, b, e };
}

test("a proxy estimate cannot leak to GH shoes, an unrelated assembly or its BOM", () => {
  const { p, b, e } = experiment();
  assert.equal(activeExperiment(p, b), e);
  assert.match(reviewCsv(p, b), /nitrogen-80/);
  for (const gh of [wide, m, y]) {
    assert.equal(activeExperiment(gh, b), undefined);
    assert.doesNotMatch(reviewCsv(gh, b), /nitrogen-80|81.7%|代理模型估算/);
  }
  b.experiments[y.asset.manifest.sha256] = e;
  assert.throws(() => checkBook(b, { [p.asset.manifest.sha256]: p, [y.asset.manifest.sha256]: y }));
  assert.throws(() => checkBook(emptyBook(), { [p.asset.manifest.sha256]: p }));
});

test("geometry, material, loading case, travel and proxy output are bound to the immutable assembly", async () => {
  const { p, e } = experiment();
  await verifyExperiment(p.asset, e);
  for (const patch of [
    { assetSha: "other" },
    { load: "forefoot" },
    { travel: 1.3 },
    { atssl: { ...e.atssl, materialId: "nitrogen-90" } },
    { atssl: { ...e.atssl, energyReturnPct: 100 } },
  ]) {
    await assert.rejects(verifyExperiment(p.asset, { ...e, ...patch } as BoundExperiment));
  }
});

test("CSV retains per-variant review, sample, formula escaping, quoted newlines and independent speed records", () => {
  const b = emptyBook(),
    p = structuredClone(wide);
  p.variants.A.assignments["midsole.window"].sampleId = "Q-023";
  b.drafts[draftKey(p, "B")] = {
    ...emptyReview(),
    notes: '=HYPERLINK("bad")',
    next: "侧视\r\n压缩",
    trials: { slow: "8-sample", fast: "10-sample" },
    shield: true,
  };
  const csv = reviewCsv(p, b);
  assert.ok(csv.includes(p.asset.manifest.sha256));
  assert.ok(csv.includes('"Q-023"'));
  assert.ok(csv.includes('"侧视\r\n压缩","\'=HYPERLINK(""bad"")"'));
  assert.equal(csv.match(/"8-sample","10-sample"/g)?.length, p.asset.manifest.regions.length);
  assert.equal(csv.match(/候选·待验证/g)?.length, p.asset.manifest.regions.length);
});

test("an incomplete assessment has no numeric score, invalid input cannot be restored", () => {
  const r = emptyReview();
  assert.equal(weighted(r), null);
  r.scores.fill(5);
  assert.equal(weighted(r), null);
  assert.throws(() => checkedReview(r));
  r.evidence.fill("样号 R4");
  r.scores[0] = 1;
  assert.equal(weighted(checkedReview(r)), 80);
  r.scores[2] = 6;
  assert.throws(() => checkedReview(r));
});

test("pinning preserves the original evidence when the live recipe changes", () => {
  const b = emptyBook(),
    key = draftKey(m, "A");
  const review = {
    ...emptyReview(),
    notes: "保留讨论",
    outcome: "进入打样",
    evidence: ["记录 1", "", "", "", "", ""],
    scores: [4, null, null, null, null, null],
  };
  b.drafts[key] = review;
  b.candidates.push({
    sha: m.asset.manifest.sha256,
    recipe: m.variants.A,
    review,
    id: "v1",
    variant: "A",
    region: "midsole.folds",
  });
  const changed: CmfProject = {
    ...m,
    variants: { ...m.variants, A: applyPalettePreset(m.variants.A, "bottom-coral", "miura") },
  };
  const next = reviseBook(b, m, changed);
  assert.equal(next.drafts[key].outcome, "待评审");
  assert.equal(next.drafts[key].notes, review.notes);
  assert.equal(next.drafts[key].scores[0], null);
  const saved = checkBook(JSON.parse(JSON.stringify(next)), { [m.asset.manifest.sha256]: changed });
  assert.equal(saved.candidates[0].review.scores[0], 4);
  assert.equal(saved.candidates[0].recipe.name, m.variants.A.name);
});

test("legacy v4 project restores mixed block families and rejects unknown morphology", () => {
  const project = newProject();
  project.solid.design.zoneMorphology = {
    forefoot: "slash",
    midfoot: "dense",
    heelMedial: "auxetic",
    heelLateral: "solid",
  };
  const data = writeWorkbenchProject(project),
    saved = readWorkbenchScheme(data);
  assert.equal(saved.version, 4);
  assert.deepEqual(saved.data.solid.design.zoneMorphology, project.solid.design.zoneMorphology);
  assert.throws(() => readWorkbenchScheme(data.replace('"auxetic"', '"invalid"')));
});

test("a complete archive restores the selected CMF region, lighting, review and structure, without depending on the filesystem", async () => {
  const book = emptyBook();
  book.drafts[draftKey(wide, "B")] = {
    ...emptyReview(),
    notes: "印花待复审",
    trials: { slow: "实样 A", fast: "实样 B" },
  };
  const sha = wide.asset.manifest.sha256;
  const session = {
    library: { [sha]: wide },
    currentSha: sha,
    book,
    work: newProject(),
    wide: true,
    region: "midsole.window",
    chapter: 4,
    lab: true,
    variant: "B",
    material: "nitrogen-80",
    lighting: "raking",
  } as const;
  const raw = JSON.parse(await writeArchive(session));
  const data = await readArchive(raw),
    current = data.library[sha];
  assert.equal(current.journey?.editorRegion, session.region);
  assert.equal(data.variant, "B");
  assert.equal(data.lighting, session.lighting);
  assert.equal(current.asset.glbBase64, wide.asset.glbBase64);
  assert.equal(reviewCsv(current, data.book), reviewCsv(wide, book));
  assert.deepEqual(data.work.solid.design.stack, session.work.solid.design.stack);
  await assert.rejects(readArchive({ ...raw, currentSha: "missing" }));
  await assert.rejects(readArchive({ ...raw, region: "fake-zone" }));
  await assert.rejects(readArchive({ ...raw, chapter: 42 }));
});

test("orthographic cut outlines use real triangle intersections on indexed and unindexed meshes", () => {
  const box = new BoxGeometry(2, 2, 2),
    plane = new Plane(new Vector3(0, 0, -1), 0.25);
  for (const mesh of [box, box.toNonIndexed()]) {
    const cut = sectionLines(mesh, plane).getAttribute("position");
    assert.equal(cut.count, 16);
    for (let i = 0; i < cut.count; i++) assert.equal(cut.getZ(i), 0.25);
    assert.equal(sectionLines(mesh, new Plane(plane.normal, 2)).getAttribute("position").count, 0);
  }
});
