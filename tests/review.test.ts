import { BoxGeometry, Plane, Vector3 } from "three";
import { sectionLines } from "../src/cmf/sectionLines.ts";
import { readArchive, writeArchive } from "../src/reviewArchive.ts";
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  applyPalettePreset,
  readCmfManifest,
  readCmfProject,
  type CmfProject,
} from "../src/cmf/cmfProject.ts";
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
  const manifest = readCmfManifest(
    JSON.parse(readFileSync(new URL("super-a-" + name + ".json", dir), "utf8")),
  );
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
        variants: {
          ...wide.variants,
          [v]: applyPalettePreset(wide.variants[v], "bottom-coral", "waterbomb"),
        },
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

import {
  seed,
  workingProject,
  freeze,
  plan,
  ordered,
  withPlan,
  score,
  blankNotes,
  leadCsv,
  validateStudio,
  tasks,
  blankTask,
} from "../src/portfolio.ts";
import { reviseRecipe } from "../src/cmf/cmfProject.ts";

test("three independent CMF directions on the same geometry, only the nominated frozen version ships", () => {
  const p = workingProject(structuredClone(y)),
    sha = p.asset.manifest.sha256;
  const b = seed(emptyBook(), p),
    v = ordered(b, sha);
  assert.deepEqual(
    v.map((x) => x.recipe.name),
    ["石墨通勤", "暖砂都市", "雾橄榄"],
  );
  assert.equal(new Set(v.map((x) => x.recipe.assignments["upper.vamp"].color)).size, 3);
  assert.throws(() => leadCsv(p, b));
  const selected = withPlan(b, sha, { primary: v[0].id, alternate: v[1].id });
  const csv = leadCsv(p, selected);
  p.variants.A.assignments["midsole.bridge"].color = "#123456";
  const changed = freeze(selected, p, "A", "midsole.bridge");
  assert.equal(changed.candidates[0].revision, 2);
  assert.equal(ordered(changed, sha)[0].recipe.assignments["midsole.bridge"].color, "#123456");
  assert.equal(ordered(changed, sha, true)[0].id, v[0].id);
  assert.equal(leadCsv(p, changed), csv);
  assert.equal(csv.trim().split("\r\n").length, 14);
  assert.ok(csv.includes(v[0].id) && csv.includes(sha) && !csv.includes(v[1].id));
  assert.throws(() => leadCsv(wide, changed));
  assert.equal(freeze(changed, p, "A", "midsole.bridge"), changed);
});
test("sample recheck on palette, accent, shield and knit changes preserves the previous verified version", () => {
  const r = structuredClone(y.variants.A);
  r.tasks = { 清洁与藏污: { ...blankTask(), status: "已验证", sample: "s", record: "evidence" } };
  for (const id of ["midsole.bridge", "upper.vamp"]) r.assignments[id].sampleId = "S-1";
  const after = applyPalettePreset(r, "bottom-coral", "yoshimura");
  assert.ok(after.assignments["upper.vamp"].recheck);
  assert.equal(after.tasks?.["清洁与藏污"].status, "待确认");
  assert.equal(r.tasks["清洁与藏污"].record, "evidence");
  assert.ok(
    reviseRecipe(r, { ...r, bridge: { color: "#123456", enabled: true, facetIndex: 0 } }).assignments[
      "midsole.bridge"
    ].recheck,
  );
  assert.ok(reviseRecipe(r, r, true).assignments["midsole.bridge"].recheck);
  assert.ok(
    reviseRecipe(r, { ...r, patternRecipe: { ...r.patternRecipe, ribStrength: 0.007 } }).assignments[
      "upper.vamp"
    ].recheck,
  );
  assert.equal(tasks(r, true).length - tasks(r, false).length, 5);
});
test("CMF scoring requires five individual reasons and a 100% weighting", () => {
  const n = blankNotes();
  n.scores = [5, 4, 3, 2, 1];
  assert.equal(score(n), null);
  n.basis.fill("评审依据");
  assert.equal(score(n), 70);
  assert.equal(score(n, [30, 25, 20, 15, 9]), null);
});
test("primary, alternate and visible comparisons cannot cross geometry or reference missing candidates", () => {
  const sha = y.asset.manifest.sha256,
    lib = { [sha]: y, [wide.asset.manifest.sha256]: wide };
  const book = seed(seed(emptyBook(), wide), y);
  const foreign = plan(book, wide.asset.manifest.sha256).ids[0];
  for (const patch of [
    { primary: foreign },
    { ids: [foreign] },
    { alternate: "missing" },
    { pages: plan(book, sha).pages.map((x) => ({ ...x, hidden: true })) },
  ]) {
    assert.throws(() => validateStudio(withPlan(book, sha, patch), lib));
  }
});
test("v2 round-trips the frozen proof, bridge accent, tasks, notes, order and lead BOM after draft edits", async () => {
  const p = workingProject(structuredClone(y)),
    sha = p.asset.manifest.sha256;
  const recipe = p.variants.A;
  recipe.tasks = {
    弯折: { status: "已验证", owner: "甲", sample: "B4", date: "2026-12-11", record: "试样记录" },
  };
  recipe.bridge = { enabled: true, facetIndex: 2, color: "#123abc" };
  recipe.assignments["midsole.bridge"].sampleId = "B4";
  const book = emptyBook();
  book.drafts[draftKey(p, "A")] = { ...emptyReview(), shield: true };
  const b = seed(book, p),
    lead = b.candidates[0];
  const chosen = withPlan(b, sha, { primary: lead.id, pages: plan(b, sha).pages.reverse() });
  chosen.studio!.notes[lead.id] = { ...blankNotes(), feedback: "试样后复核" };
  p.variants.A = applyPalettePreset(recipe, "slash-ink");
  const raw = JSON.parse(
    await writeArchive({
      currentSha: sha,
      work: newProject(),
      chapter: 6,
      lab: false,
      wide: false,
      lighting: "office",
      variant: "A",
      region: "midsole.bridge",
      library: { [sha]: p },
      book: chosen,
      material: "nitrogen-80",
    }),
  );
  assert.equal(raw.version, 2);
  const data = await readArchive(raw);
  assert.deepEqual(data.book.studio, chosen.studio);
  assert.equal(leadCsv(data.library[sha], data.book), leadCsv(p, chosen));
  assert.deepEqual(data.book.candidates[0].recipe.bridge, recipe.bridge);
  assert.deepEqual(data.book.candidates[0].recipe.tasks, recipe.tasks);
  assert.equal(data.book.candidates[0].review.shield, true);
  assert.equal(data.library[sha].variants.A.assignments["midsole.bridge"].recheck, true);
});
test("v1 maps old insight and exploration into selection and keeps the engineering records", async () => {
  const sha = m.asset.manifest.sha256,
    book = emptyBook();
  book.drafts[draftKey(m, "A")] = { ...emptyReview(), trials: { slow: "8", fast: "10" } };
  const old = JSON.parse(
    await writeArchive({
      currentSha: sha,
      work: newProject(),
      chapter: 1,
      lab: false,
      wide: false,
      lighting: "raking",
      variant: "A",
      region: "midsole.folds",
      library: { [sha]: m },
      book,
      material: "nitrogen-80",
    }),
  );
  old.version = 1;
  for (let i = 0; i <= 5; i++) {
    const loaded = await readArchive({ ...old, chapter: i });
    assert.equal(loaded.chapter, i === 1 ? 0 : i);
    assert.deepEqual(loaded.book.drafts, book.drafts);
  }
});
