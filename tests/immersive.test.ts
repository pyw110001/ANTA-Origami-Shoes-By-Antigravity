import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { BufferAttribute, BufferGeometry, Color, MeshPhysicalMaterial } from "three";
import { ExtendedTriangle } from "three-mesh-bvh";
import { readCmfManifest, readCmfProject, reviseRecipe, applyPalettePreset } from "../src/cmf/cmfProject.ts";
import { foldRegion, foldRows, foldZones, paintZone, studioEdition, zoneAt } from "../src/cmf/foldColors.ts";
import { bakeFoldColors, bindFoldMaterial } from "../src/cmf/foldMaterial.ts";
import { tailorUpper } from "../src/cmf/upperRevision.ts";
import { initialProject, emptyBook, emptyReview, draftKey, reviseBook } from "../src/review.ts";
import { workingProject, freeze, leadCsv, ordered, plan, seed, withPlan } from "../src/portfolio.ts";
import { readArchive, writeArchive } from "../src/reviewArchive.ts";
import { newProject } from "../src/project.ts";

const files = ["yoshimura-01", "miura-01", "waterbomb-02", "waterbomb-02-h112"];
const dir = new URL("../src/cmf/assets/", import.meta.url);
function loadFile(name = files[0]) {
  const manifest = readCmfManifest(
    JSON.parse(readFileSync(new URL("super-a-" + name + ".json", dir), "utf8")),
  );
  const glbBase64 = readFileSync(new URL(manifest.file, dir), "base64");
  return initialProject({ manifest, glbBase64 });
}
const amber = "#c47b43";
const node = "cmf_midsole_folds";
for (const [i, file] of files.entries())
  test(file + " • verified face boundaries, linked colors and baked glTF attributes", () => {
    const p = workingProject(loadFile(file)),
      m = p.asset.manifest,
      zones = foldZones(m);
    const expected = i === 0 ? [40, 40] : i === 1 ? [1854, 1836, 1836] : [256, 256, 120];
    assert.deepEqual(
      zones.map((z) => z.count),
      expected,
    );
    assert.equal(zoneAt(m, node, -1), undefined);
    assert.equal(
      zoneAt(
        m,
        node,
        expected.reduce((a, b) => a + b),
      ),
      undefined,
    );
    assert.equal(zoneAt(m, "cmf_midsole_window", 0), undefined);
    assert.equal(zoneAt({ ...m, sha256: "unknown" }, node, 0), undefined);
    const src = p.variants.A;
    assert.equal(src.detailEdition, studioEdition);
    assert.equal(src.foldColors, undefined);
    for (const z of zones) {
      assert.equal(zoneAt(m, node, z.first), z);
      assert.equal(zoneAt(m, node, z.first + z.count - 1), z);
      const r = paintZone(src, z.id, amber);
      assert.equal(r.assignments, src.assignments);
      const geo = new BufferGeometry().setAttribute(
        "position",
        new BufferAttribute(new Float32Array(expected.reduce((a, b) => a + b) * 9), 3),
      );
      const mat = new MeshPhysicalMaterial();
      const key = mat.customProgramCacheKey();
      const sync = bindFoldMaterial(mat, zones, geo)!;
      sync(src);
      assert.equal(mat.customProgramCacheKey(), key);
      sync(r);
      assert.notEqual(mat.customProgramCacheKey(), key);
      const compiled = mat.version;
      sync(src);
      sync(r);
      assert.equal(mat.version, compiled);
      const diffMat = new MeshPhysicalMaterial();
      bindFoldMaterial(diffMat, zones, geo)!(src, [src, r]);
      assert.equal(diffMat.customProgramCacheKey(), mat.customProgramCacheKey());
      const baked = bakeFoldColors(geo, zones, r);
      assert.equal(geo.getAttribute("color"), undefined);
      const rows = foldRows(m, r);
      for (const row of rows) {
        assert.equal(row.color, row.id === z.id ? amber : src.assignments[foldRegion].color);
        for (const idx of [3 * row.first, 3 * (row.first + row.count) - 1]) {
          const color = new Color().fromBufferAttribute(baked.getAttribute("color") as BufferAttribute, idx);
          assert.equal("#" + color.getHexString(), row.color.toLowerCase());
        }
      }
      assert.equal(paintZone(r, z.id).foldColors, undefined);
      assert.equal(applyPalettePreset(r, "slash-ink").foldColors?.[z.id], amber);
    }
  });

test("legacy drafts retain the original upper and reject foreign zones, editions and malformed colors", () => {
  const p = loadFile();
  const old = readCmfProject(p);
  assert.equal(old.variants.A.detailEdition, undefined);
  assert.equal(old.variants.A.foldColors, undefined);
  for (const patch of [
    { detailEdition: "other" },
    { foldColors: { M01: amber } },
    { foldColors: { Y02: "red" } },
    { foldColors: [] },
  ]) {
    assert.throws(() =>
      readCmfProject({ ...p, variants: { ...p.variants, A: { ...p.variants.A, ...patch } } }),
    );
  }
  assert.equal(tailorUpper(node, new BufferGeometry()).getAttribute("position"), undefined);
});

test("a new upper or local fold invalidates only the associated samples and resets design evidence", () => {
  const p = workingProject(loadFile()),
    r = p.variants.A;
  for (const k of [foldRegion, "midsole.bridge", "upper.vamp"]) r.assignments[k].sampleId = "S-17";
  r.tasks = {
    耐久: { date: "2026-12-12", sample: "T1", status: "已验证", owner: "设计", record: "旧样试验" },
  };
  const book = emptyBook(),
    key = draftKey(p, "A");
  book.drafts[key] = { ...emptyReview(), outcome: "进入打样", notes: "保留意见", shield: true };
  for (const local of [true, false]) {
    const updated = reviseRecipe(r, local ? paintZone(r, "Y01", amber) : { ...r, detailEdition: undefined });
    assert.equal(updated.assignments[foldRegion].sampleId, "S-17");
    assert.equal(!!updated.assignments[foldRegion].recheck, local);
    assert.equal(!!updated.assignments["upper.vamp"].recheck, !local);
    assert.ok(!updated.assignments["midsole.bridge"].recheck);
    assert.equal(updated.tasks!.耐久.status, "待确认");
    assert.equal(updated.tasks!.耐久.record, "");
    assert.equal(r.tasks.耐久.status, "已验证");
    const changed = reviseBook(book, p, { ...p, variants: { ...p.variants, A: updated } });
    assert.equal(changed.drafts[key].outcome, "待评审");
    assert.equal(changed.drafts[key].notes, "保留意见");
    assert.equal(changed.drafts[key].shield, true);
  }
});

test("primary stays pinned through Y01 edits, candidate version change, re-open and CSV export", async () => {
  const p = workingProject(loadFile()),
    sha = p.asset.manifest.sha256;
  const b = seed(emptyBook(), p),
    [a, alt] = b.candidates;
  const frozen = withPlan(b, sha, { primary: a.id, alternate: alt.id });
  const csv = leadCsv(p, frozen);
  p.variants.A = paintZone(p.variants.A, "Y01", amber);
  const next = freeze(frozen, p, "A", foldRegion);
  assert.equal(ordered(next, sha, true)[0].id, a.id);
  assert.equal(leadCsv(p, next), csv);
  assert.equal(freeze(next, p, "A", foldRegion), next);
  const second = next.candidates[0];
  assert.equal(second.revision, 2);
  assert.equal(second.recipe.foldColors!.Y01, amber);
  assert.notEqual(second.id, a.id);
  const approved = withPlan(next, sha, { primary: second.id });
  const json = await writeArchive({
    work: newProject(),
    currentSha: sha,
    chapter: 6,
    lab: false,
    wide: false,
    lighting: "office",
    material: "nitrogen-80",
    variant: "A",
    region: foldRegion,
    library: { [sha]: p },
    book: approved,
  });
  const data = await readArchive(JSON.parse(json));
  assert.equal(plan(data.book, sha).alternate, alt.id);
  const bom = leadCsv(data.library[sha], data.book);
  assert.equal(bom, leadCsv(p, approved));
  const translated = leadCsv(data.library[sha], data.book,"en");
  assert.notEqual(translated, bom);
  assert.ok(translated.includes('"Off"') && !translated.includes('"Close"'));
  assert.ok(translated.includes(sha) && translated.includes(second.id));
  assert.ok(translated.split("\n").some(row => row.includes("Y01") && row.includes(amber)));
  assert.equal(leadCsv(data.library[sha], data.book), bom);
  const lines = bom.trim().split(/\r?\n/).slice(1);
  assert.equal(lines.length, 14);
  assert.ok(lines.every((l) => l.includes(second.id) && l.includes("studio-1") && l.includes(sha)));
  assert.equal(lines.filter((l) => l.includes(foldRegion)).length, 2);
  assert.ok(lines.find((l) => l.includes("Y01"))!.includes(amber));
  assert.ok(!lines.find((l) => l.includes("Y02"))!.includes(amber));
  p.variants.A = { ...p.variants.A, detailEdition: undefined };
  assert.equal(freeze(approved, p, "A", foldRegion).candidates[0].revision, 3);
  const bad = JSON.parse(json);
  bad.book.candidates[0].recipe.foldColors = { M02: amber };
  await assert.rejects(readArchive(bad));
});

// Read the real shared upper without a browser or any conversion of the source data.
function meshFromGlb(file: string, name: string) {
  const b = readFileSync(new URL("super-a-" + file + ".glb", dir)),
    l = b.readUInt32LE(12);
  const data = JSON.parse(b.subarray(20, 20 + l).toString());
  const prim = data.meshes[data.nodes.find((n: { name: string }) => n.name === name).mesh].primitives[0];
  function acc(i: number, d: number) {
    const a = data.accessors[i],
      v = data.bufferViews[a.bufferView];
    const Arr =
      a.componentType === 5123 ? Uint16Array : a.componentType === 5125 ? Uint32Array : Float32Array;
    return new BufferAttribute(
      new Arr(
        b.buffer,
        b.byteOffset + 28 + l + (v.byteOffset || 0) + (a.byteOffset || 0),
        a.count * d,
      ).slice(),
      d,
    );
  }
  return new BufferGeometry()
    .setIndex(acc(prim.indices, 1))
    .setAttribute("position", acc(prim.attributes.POSITION, 3))
    .setAttribute("normal", acc(prim.attributes.NORMAL, 3))
    .setAttribute("uv", acc(prim.attributes.TEXCOORD_0, 2));
}
test("all four shared uppers retain their vertex count, indices, seams, source data and UVs", () => {
  for (const name of [
    "cmf_upper_laces",
    "cmf_upper_binding",
    "cmf_upper_tongue_binding",
    "cmf_upper_tongue",
    "cmf_upper_lining",
  ]) {
    const original = meshFromGlb(files[0], name);
    for (const file of files) {
      const source = meshFromGlb(file, name),
        after = tailorUpper(name, source);
      assert.deepEqual(source.attributes.position.array, original.attributes.position.array);
      assert.deepEqual(source.index!.array, original.index!.array);
      assert.equal(after.attributes.position.count, source.attributes.position.count);
      assert.deepEqual(after.index!.array, source.index!.array);
      assert.deepEqual(after.attributes.uv.array, source.attributes.uv.array);
      assert.notDeepEqual(after.attributes.position.array, source.attributes.position.array);
      assert.ok(after.attributes.normal.array.every(Number.isFinite));
      if (name === "cmf_upper_laces")
        assert.deepEqual(
          after.attributes.position.array.slice(5100),
          source.attributes.position.array.slice(5100),
        );
    }
  }
});
test("five crossing pairs and eight adjacent lace runs clear the actual triangle intersection test", () => {
  const source = meshFromGlb(files[0], "cmf_upper_laces");
  assert.equal(source.index!.count / 3, 5216);
  assert.equal(source.attributes.position.count, 2780);
  function bands(g: BufferGeometry) {
    const a = g.index!.array,
      position = g.attributes.position as BufferAttribute;
    return Array.from({ length: 10 }, (_, k) =>
      Array.from({ length: 320 }, (_, j) => {
        const i = (320 * k + j) * 3,
          t = new ExtendedTriangle();
        t.setFromAttributeAndIndices(position, a[i], a[i + 1], a[i + 2]);
        for (const pt of [t.a, t.b, t.c]) pt.multiplyScalar(1000);
        return t;
      }),
    );
  }
  const hit = (x: ExtendedTriangle[], y: ExtendedTriangle[]) =>
    x.some((a) => y.some((b) => a.intersectsTriangle(b)));
  const orig = bands(source),
    now = bands(tailorUpper("cmf_upper_laces", source));
  for (let i = 0; i < 10; i += 2) {
    assert.ok(hit(orig[i], orig[i + 1]));
    assert.ok(!hit(now[i], now[i + 1]));
    if (i > 0) {
      assert.ok(!hit(now[i - 2], now[i + 1]));
      assert.ok(!hit(now[i - 1], now[i]));
    }
  }
});
