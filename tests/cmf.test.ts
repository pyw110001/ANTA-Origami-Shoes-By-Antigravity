import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Box3, Mesh, Vector3 } from "three";
import {
  clearCmfAssetCache,
  disposeAssetScene,
  getCmfAssetCacheSize,
  loadCmfScene,
} from "../src/cmf/cmfAsset.ts";
import {
  CMF_PALETTE_PRESETS, FINISHES, KNIT_PRESETS, MATERIALS, UPPER_PATTERNS, applyPalettePreset,
  cmfMaterialsCsv, defaultPatternRecipe, newCmfProject, readCmfManifest, readCmfProject,
  writeCmfProject,
  type CmfPalettePresetId,
} from "../src/cmf/cmfProject.ts";
import { getPbrTextureSet } from "../src/cmf/upperPatterns.ts";
import { solidPreset } from "../src/solidDesign.ts";
import { buildSolid, defaultBlock, makeSolidLoad } from "../src/solid.ts";
import { analyzeSolid } from "../src/solidMotion.ts";
import {
  clearSolidModelCache,
  getSolidModelCacheSize,
  handleSolidSimRequest,
} from "../src/workers/solidSim.worker.ts";

const folder = new URL("../src/cmf/assets/", import.meta.url);
const manifest = readCmfManifest(JSON.parse(readFileSync(new URL("water-bomb-gh-v4-rest.json", folder), "utf8")));
const asset = { manifest, glbBase64: readFileSync(new URL(manifest.file, folder), "base64") };

test("the Grasshopper GLB has the published dimensions, orientation, UVs and three mapped regions", async () => {
  const scene = await loadCmfScene(asset);
  try {
    assert.deepEqual(manifest.orientation, { unit: "m", up: "+Y", toe: "+X", lateral: "+Z" });
    const size = new Box3().setFromObject(scene).getSize(new Vector3());
    assert.deepEqual([size.x, size.z, size.y].map(value => Number((1000 * value).toFixed(3))), [280, 105, 34.2]);
    const regions: string[] = [];
    scene.traverse(node => {
      if (!(node instanceof Mesh)) return;
      regions.push(node.userData.cmfRegion);
      assert.equal(node.geometry.getAttribute("uv").count, node.geometry.getAttribute("position").count);
    });
    assert.deepEqual(regions.sort(), ["midsole.shell", "midsole.window", "outsole.rubber"]);
  } finally {
    disposeAssetScene(scene);
  }
});

test("an asset with mismatched dimensions or hash is rejected before review", async () => {
  const wrongSize = { ...manifest, dimensionsMm: { ...manifest.dimensionsMm, width: 99 } };
  await assert.rejects(loadCmfScene({ ...asset, manifest: wrongSize }), /长、宽或高/);
  await assert.rejects(loadCmfScene({ ...asset, manifest: { ...manifest, sha256: "0".repeat(64) } }), /校验值/);
});

test("CMF snapshots retain the GLB and independent recipes, and the CSV matches the saved assignments", () => {
  const project = newCmfProject(asset);
  const opening = project.variants.A.assignments["midsole.window"];
  opening.color = "#18465a";
  opening.material = "weave";
  opening.process = '试样 "哑光", 局部织纹';
  opening.sampleId = "=SAMPLE";
  project.view = "medial";
  const reopened = readCmfProject(JSON.parse(writeCmfProject(project)));
  assert.deepEqual(reopened, project);
  assert.notEqual(reopened.variants.B.assignments["midsole.window"].color, opening.color);
  const csv = cmfMaterialsCsv(reopened);
  assert.equal(csv.trim().split("\r\n").length, 7);
  assert.ok(csv.includes('"#18465a","斜纹织物"'));
  assert.ok(csv.includes('"试样 ""哑光"", 局部织纹"'));
  assert.ok(csv.includes("\"'=SAMPLE\""));

  delete reopened.variants.B.assignments["midsole.window"];
  assert.throws(() => readCmfProject(reopened), /与几何分区不匹配/);
});

test("CMF asset cache reuses parsed GLB across reloads and survives caller disposal", async () => {
  clearCmfAssetCache();
  assert.equal(getCmfAssetCacheSize(), 0);
  const first = await loadCmfScene(asset);
  assert.equal(getCmfAssetCacheSize(), 1);
  disposeAssetScene(first);

  const second = await loadCmfScene(asset);
  try {
    assert.equal(getCmfAssetCacheSize(), 1);
    assert.notEqual(second, first);
    const regions: string[] = [];
    second.traverse(node => {
      if (!(node instanceof Mesh)) return;
      regions.push(node.userData.cmfRegion);
      assert.ok(node.geometry.getAttribute("position").count > 0);
    });
    assert.deepEqual(regions.sort(), ["midsole.shell", "midsole.window", "outsole.rubber"]);
  } finally {
    disposeAssetScene(second);
    clearCmfAssetCache();
  }
});

test("solidSim worker solver matches direct analysis, caches buildSolid, and computes comparisons", () => {
  clearSolidModelCache();
  const design = solidPreset("staggered");
  const model = buildSolid(design);
  const block = defaultBlock(model);

  const directLimit = analyzeSolid(model, makeSolidLoad(model, "heel", block), 8);
  const analyzeRes = handleSolidSimRequest({
    requestId: 1,
    kind: "analyze",
    design,
    loadKind: "heel",
    blockId: block.id,
    maxTravel: 8,
  });
  assert.equal(analyzeRes.requestId, 1);
  assert.equal(analyzeRes.error, undefined);
  assert.deepEqual(analyzeRes.limit, directLimit);
  assert.equal(analyzeRes.comparable.length, 0);
  assert.ok(analyzeRes.elapsedMs >= 0);
  assert.equal(getSolidModelCacheSize(), 1);

  // Switching loadKind for the same design reuses the cached SolidModel
  const secondRes = handleSolidSimRequest({
    requestId: 2,
    kind: "analyze",
    design,
    loadKind: "forefoot",
    blockId: block.id,
    maxTravel: 8,
  });
  assert.equal(secondRes.requestId, 2);
  assert.equal(getSolidModelCacheSize(), 1);

  const compareRes = handleSolidSimRequest({
    requestId: 3,
    kind: "compare",
    design,
    loadKind: "uniform",
    blockId: block.id,
    baseline: solidPreset("thick-heel"),
    testTravel: 4,
  });
  assert.equal(compareRes.requestId, 3);
  assert.equal(compareRes.error, undefined);
  assert.equal(compareRes.comparable.length, 7); // 5 stock presets + baseline + current
  assert.equal(compareRes.comparable[compareRes.comparable.length - 1].key, "current");
  assert.ok(compareRes.comparable.some(row => row.key === "baseline"));
  clearSolidModelCache();
});

test("CMF palette preset library exposes 12+ deck presets and applies valid full CMF recipes", () => {
  const wholeManifest = readCmfManifest(
    JSON.parse(readFileSync(new URL("super-a-waterbomb-02.json", folder), "utf8")),
  );
  const wholeAsset = {
    manifest: wholeManifest,
    glbBase64: readFileSync(new URL(wholeManifest.file, folder), "base64"),
  };
  const baseProject = newCmfProject(wholeAsset);
  const hexPattern = /^#[0-9a-f]{6}$/i;
  const validCategories = new Set(["selected", "commuter", "racing"]);

  assert.ok(CMF_PALETTE_PRESETS.length >= 12, `expected 12+ presets, got ${CMF_PALETTE_PRESETS.length}`);

  const signatures = new Set<string>();
  const observedFinishes = new Set<string>();
  const observedMaterials = new Set<string>();

  for (const preset of CMF_PALETTE_PRESETS) {
    assert.ok(preset.id.length > 0);
    assert.ok(preset.name.length > 0 && preset.name.length <= 40);
    assert.ok(preset.shortName.length > 0);
    assert.ok(preset.subtitle.length > 0);
    assert.ok(preset.sourceTag.length > 0);
    assert.ok(validCategories.has(preset.category), `invalid category ${preset.category}`);
    assert.equal(preset.swatches.length, 5, `preset ${preset.id} must expose 5 swatches`);
    for (const swatch of preset.swatches) {
      assert.match(swatch, hexPattern, `invalid swatch ${swatch} on ${preset.id}`);
    }

    const applied = applyPalettePreset(baseProject.variants.A, preset.id, "waterbomb");
    assert.equal(applied.name, preset.name);

    // Must round-trip cleanly through strict CMF project schema validation
    const roundTrip = readCmfProject(
      JSON.parse(writeCmfProject({ ...baseProject, variants: { ...baseProject.variants, A: applied } })),
    );
    const validated = roundTrip.variants.A;

    for (const region of wholeManifest.regions) {
      const assignment = validated.assignments[region.id];
      assert.ok(assignment, `missing region ${region.id} for preset ${preset.id}`);
      assert.match(assignment.color, hexPattern);
      assert.ok(Object.hasOwn(FINISHES, assignment.finish), `invalid finish ${assignment.finish}`);
      assert.ok(Object.hasOwn(MATERIALS, assignment.material), `invalid material ${assignment.material}`);
      if (region.kind === "knit") {
        assert.ok(KNIT_PRESETS.includes(assignment.material as typeof KNIT_PRESETS[number]));
      }
      observedFinishes.add(assignment.finish);
      observedMaterials.add(assignment.material);
    }

    const sig = [
      validated.assignments["upper.vamp"].color,
      validated.assignments["midsole.shell"].color,
      validated.assignments["midsole.folds"].color,
      validated.assignments["midsole.bridge"].color,
      validated.assignments["outsole.rubber"].color,
      validated.assignments["midsole.folds"].finish,
    ].join("|").toLowerCase();
    assert.ok(!signatures.has(sig), `duplicate visual signature for preset ${preset.id}: ${sig}`);
    signatures.add(sig);
  }

  // Ensure full-recipe diversity across materials and surface finishes
  assert.ok(observedFinishes.has("matte") && observedFinishes.has("satin")
    && observedFinishes.has("gloss") && observedFinishes.has("frosted"));
  assert.ok(observedMaterials.has("foam") && observedMaterials.has("weave")
    && observedMaterials.has("openKnit") && observedMaterials.has("fineKnit")
    && observedMaterials.has("denseKnit") && observedMaterials.has("rubber"));

  // Verify backward compatibility for all 5 legacy preset IDs
  const legacyIds: readonly CmfPalettePresetId[] = [
    "super-a-graphite",
    "super-a-mist-blue",
    "ocean-breeze",
    "slash-ink",
    "commuter-stone",
  ];
  for (const legacyId of legacyIds) {
    const applied = applyPalettePreset(baseProject.variants.B, legacyId, "miura");
    assert.ok(applied.name.length > 0);
    const validated = readCmfProject(
      JSON.parse(writeCmfProject({ ...baseProject, variants: { ...baseProject.variants, B: applied } })),
    );
    assert.match(validated.variants.B.assignments["upper.vamp"].color, hexPattern);
    assert.match(validated.variants.B.assignments["midsole.folds"].color, hexPattern);
  }
});

test("patternRecipe defaults, legacy JSON backward compatibility, preset coverage, and 512px PBR texture sets", () => {
  const wholeManifest = readCmfManifest(
    JSON.parse(readFileSync(new URL("super-a-waterbomb-02.json", folder), "utf8")),
  );
  const wholeAsset = {
    manifest: wholeManifest,
    glbBase64: readFileSync(new URL(wholeManifest.file, folder), "base64"),
  };
  const project = newCmfProject(wholeAsset);
  const hexPattern = /^#[0-9a-f]{6}$/i;

  // Defaults populated on Variants A & B
  assert.deepEqual(project.variants.A.patternRecipe, defaultPatternRecipe("A"));
  assert.deepEqual(project.variants.B.patternRecipe, defaultPatternRecipe("B"));

  // Legacy JSON without patternRecipe deserializes cleanly with safe defaults
  const legacyJson = JSON.parse(writeCmfProject(project));
  delete legacyJson.variants.A.patternRecipe;
  delete legacyJson.variants.B.patternRecipe;
  const legacyLoaded = readCmfProject(legacyJson);
  assert.deepEqual(legacyLoaded.variants.A.patternRecipe, defaultPatternRecipe("A"));
  assert.deepEqual(legacyLoaded.variants.B.patternRecipe, defaultPatternRecipe("B"));

  // Invalid pattern name or malformed HEX is rejected
  const badPattern = JSON.parse(writeCmfProject(project));
  badPattern.variants.A.patternRecipe.pattern = "unknown-pattern";
  assert.throws(() => readCmfProject(badPattern), /流线肌理类型无效/);

  const badColor = JSON.parse(writeCmfProject(project));
  badColor.variants.A.patternRecipe.accentColor = "not-a-hex";
  assert.throws(() => readCmfProject(badColor), /热熔饰条色格式无效/);

  // Every preset exposes a complete, valid patternRecipe covering all 5 pattern families
  const observedPatterns = new Set<string>();
  for (const preset of CMF_PALETTE_PRESETS) {
    const rec = preset.patternRecipe;
    assert.ok(Object.hasOwn(UPPER_PATTERNS, rec.pattern), `invalid pattern on ${preset.id}`);
    assert.match(rec.secondaryColor, hexPattern, `invalid secondaryColor on ${preset.id}`);
    assert.match(rec.accentColor, hexPattern, `invalid accentColor on ${preset.id}`);
    assert.match(rec.reflectiveColor, hexPattern, `invalid reflectiveColor on ${preset.id}`);
    assert.match(rec.midsoleGradientColor, hexPattern, `invalid midsoleGradientColor on ${preset.id}`);
    assert.ok(rec.gradientStrength >= 0 && rec.gradientStrength <= 1);
    assert.ok(rec.ribStrength >= 0 && rec.ribStrength <= 1);
    assert.ok(rec.midsoleGradientStrength >= 0 && rec.midsoleGradientStrength <= 1);
    observedPatterns.add(rec.pattern);

    const applied = applyPalettePreset(project.variants.A, preset.id, "waterbomb");
    assert.deepEqual(applied.patternRecipe, rec);
  }

  for (const key of Object.keys(UPPER_PATTERNS)) {
    assert.ok(observedPatterns.has(key), `expected at least one preset to use pattern ${key}`);
  }

  // Verify high-res PBR texture sets are generated & cached across all material presets
  for (const presetKey of Object.keys(MATERIALS) as (keyof typeof MATERIALS)[]) {
    const pbr = getPbrTextureSet(presetKey);
    const expectedSize = presetKey === "film" ? 256 : 512;
    assert.equal(pbr.albedo.image.width, expectedSize, `${presetKey} albedo width`);
    assert.equal(pbr.normalMap.image.width, expectedSize, `${presetKey} normalMap width`);
    assert.equal(pbr.roughnessMap.image.width, expectedSize, `${presetKey} roughnessMap width`);
    pbr.albedo.dispose();
    pbr.normalMap.dispose();
    pbr.roughnessMap.dispose();
  }
});

