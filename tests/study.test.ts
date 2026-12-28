import { tangentFrame } from "../src/cmf/exportSurface.ts";
import {
  sideFrame,
  sideMarks,
  crops,
  type Crop,
  sourceU,
  station,
  ground,
} from "../src/study/registration.ts";
import { placement } from "../src/study/placement.ts";
import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { Vector3, BufferGeometry, BufferAttribute, Color } from "three";
import { readCmfManifest, readCmfProject, type ShoeFold } from "../src/cmf/cmfProject.ts";
import { foldRegion, foldRows, foldZones, paintZone, zoneAt } from "../src/cmf/foldColors.ts";
import { bakeFoldColors } from "../src/cmf/foldMaterial.ts";
import { initialProject, geometryTitle, activeExperiment, reviewCsv, emptyBook } from "../src/review.ts";
import { workingProject, freeze, leadCsv, seed, withPlan } from "../src/portfolio.ts";
import { findTrace } from "../src/journey/journeyData.ts";
import { readArchive, writeArchive } from "../src/reviewArchive.ts";
import { newProject } from "../src/project.ts";
import {
  foldSpec,
  paper,
  paperError,
  miuraDimensions,
  miuraNode,
  yoshimuraDimensions,
  yoshimuraNode,
  moldFan,
} from "../src/study/folds.ts";
import { studyFor, records, studyEdition } from "../src/study/registry.ts";
import { featuresFor, rangesFor, viewFor } from "../src/study/appearance.ts";

function file(key: string, study = true) {
  const dir = new URL(study ? "../src/study/assets/" : "../src/cmf/assets/", import.meta.url);
  const manifest = readCmfManifest(JSON.parse(readFileSync(new URL(key + ".json", dir), "utf8")));
  const bytes = readFileSync(new URL(manifest.file, dir));
  return {
    p: workingProject(initialProject({ manifest, glbBase64: bytes.toString("base64") })),
    bytes,
    glb: JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12))),
  };
}
test("orthographic P.25 overlay keeps the same scale and orientation in all four crops", () => {
  assert.equal(station(21), 280);
  assert.equal(station(1261), 0);
  for (const name of Object.keys(crops) as Crop[]) {
    const [u, v, w, h] = crops[name],
      fr = sideFrame(name);
    const projectedU = (x: number) => u + ((1 + (fr.x - x / 1000) / fr.halfWidth) * w) / 2;
    const projectedV = (y: number) => v + ((1 + (fr.y - y / 1000) / fr.halfHeight) * h) / 2;
    for (const mm of [0, 47, 105, 164.5, 184, 280]) {
      assert.ok(Math.abs(sourceU(mm) - projectedU(mm)) < 1e-8);
      assert.ok(Math.abs(projectedV(mm) - (ground - (1240 * mm) / 280)) < 1e-8);
    }
    assert.ok(Math.abs(fr.halfWidth / fr.halfHeight - w / h) < 1e-10);
  }
});
test("P.25 fold estimates only apply to Waterbomb, not the two derivative studies", () => {
  for (const record of records) {
    const points = sideMarks(record);
    assert.deepEqual(
      points.map((p) => p.id),
      record.family === "waterbomb" ? ["W05", "W04", "W03", "F1", "W02", "A", "W01", "H1"] : ["A"],
    );
    for (const point of points) {
      const x = point.id.startsWith("W")
        ? placement(record, point.id).center
        : record.probes.find((p) => p.id === point.id)?.x;
      assert.equal(point.x, x);
    }
  }
});

const families: ShoeFold[] = ["waterbomb", "miura", "yoshimura"];
for (const family of families) {
  test(family + " / fold sweep preserves every paper edge and signed mountain-valley assignment", () => {
    const spec = foldSpec[family];
    for (let q = 0; q <= spec.max; q += 0.25) assert.ok(paperError(family, q) < 1e-9, family + " " + q);
    const n = paper(family),
      pt = (i: number) => new Vector3(...n.points[i]);
    assert.equal(n.faces.length, { waterbomb: 6, miura: 8, yoshimura: 14 }[family]);
    for (const [a, b, kind] of n.creases) {
      const faces = n.faces.filter((f) => f.includes(a) && f.includes(b));
      assert.equal(faces.length, kind === "B" ? 1 : 2);
      if (kind === "B") continue;
      const third = faces.map((f) => pt(f.find((i) => i !== a && i !== b)!).sub(pt(a)));
      const sign = pt(b).sub(pt(a)).cross(third[0]).dot(third[1]);
      assert.equal(kind, sign > 0 ? "V" : "M");
      assert.ok(Math.abs(sign) > 1e-6);
    }
    if (family === "waterbomb") {
      assert.equal(n.creases.filter((e) => e[2] === "M").length, 2);
      assert.equal(n.creases.filter((e) => e[2] === "V").length, 4);
      assert.equal(moldFan()[2][0], 1);
      assert.ok(moldFan()[1][0] < 0.2);
    } else if (family === "miura") {
      const { V, L, H } = miuraDimensions(spec.degrees);
      const [slide, level, relief] = miuraNode(1, 1, 4);
      assert.equal(level, 0.5);
      assert.equal(relief, H);
      assert.equal(slide, (1 + V / L) / (4 + V / L));
    } else {
      assert.ok(spec.max * 8 < 360);
      assert.deepEqual(yoshimuraNode(0, 1, 5), [0.1, 0.5, yoshimuraDimensions(spec.degrees).sag]);
    }
  });
}
const parts = { waterbomb: 6, miura: 5, yoshimura: 8 };
const series: Record<ShoeFold, string> = {
  waterbomb: "waterbomb-02",
  miura: "miura-01",
  yoshimura: "yoshimura-01",
};
for (const record of records) {
  const { family, revision, sha256, wide } = record;
  const legacy = "super-a-" + series[family] + (wide ? "-h112" : "");
  test(revision + " / real GLB, sole, parent manifest, zones and geometry budgets", () => {
    const { p, bytes, glb } = file(revision),
      m = p.asset.manifest,
      old = file(legacy, false);
    const body = glb.asset.extras;
    assert.equal(studyFor(m), record);
    assert.equal(
      geometryTitle(p),
      family === "waterbomb"
        ? "水雷折 · 原案外形重建 " + (wide ? "1.12×" : "1.00×")
        : family === "miura"
          ? "三浦折 · 衍生设计"
          : "吉村折 · 衍生设计",
    );
    assert.equal(createHash("sha256").update(bytes).digest("hex"), sha256);
    assert.equal(body.soleSha256, m.assembly!.soleSha256);
    assert.equal(body.sourceHash, record.sourceHash);
    assert.deepEqual(body.paper, foldSpec[family]);
    assert.equal(body.referencePages, m.assembly?.referencePages);
    assert.equal(p.variants.A.detailEdition, studyEdition);
    assert.equal(p.variants.A.assignments["upper.laces"].color, "#101417");
    assert.equal(m.regions.length, 13);
    assert.equal(glb.nodes.length, 21);
    assert.ok(bytes.length < old.bytes.length);
    assert.ok(
      m.regions.reduce((n, r) => n + (r.faceCount ?? 0), 0) <
        old.p.asset.manifest.regions.reduce((n, r) => n + (r.faceCount ?? 0), 0),
    );
    const mesh = glb.meshes.find((v: { name: string }) => v.name === "cmf_midsole_folds").primitives[0];
    assert.equal(mesh.indices, undefined);
    assert.ok(mesh.attributes.COLOR_0 != null);
    const end = glb.accessors[mesh.attributes.POSITION].count / 3;
    const zones = foldZones(m);
    assert.equal(zones.length, parts[family]);
    assert.equal(rangesFor(m).length, zones.length);
    let first = 0;
    for (const z of zones) {
      assert.equal(z.first, first);
      assert.equal(zoneAt(m, "cmf_midsole_folds", first)?.id, z.id);
      assert.equal(zoneAt(m, "cmf_midsole_folds", first + z.count - 1)?.id, z.id);
      assert.equal(featuresFor(m).find((f) => f.id === z.feature)?.code, z.id);
      assert.notEqual(viewFor(z.feature, "lateral"), "lateral");
      first += z.count;
    }
    assert.equal(first, end);
    assert.equal(findTrace(m), undefined);
    assert.ok(findTrace(old.p.asset.manifest));
    assert.equal(studyFor(old.p.asset.manifest), undefined);
    assert.equal(studyFor({ ...m, orientation: { ...m.orientation, lateral: "+Z" } }), undefined);
    assert.equal(
      studyFor({ ...m, assembly: { ...m.assembly!, soleSha256: old.p.asset.manifest.assembly!.soleSha256 } }),
      undefined,
    );
    assert.equal(studyFor({ ...m, source: { ...m.source, sha256: "0".repeat(64) } }), undefined);
    assert.equal(activeExperiment(p, emptyBook()), undefined);
    assert.doesNotMatch(reviewCsv(p, emptyBook()), /WATERBOMB-BLOCK|4\.532|5\.076|81\.7%/);
    assert.equal(record.probes.length, family === "waterbomb" ? 5 : family === "miura" ? 11 : 9);
    assert.equal(record.probes.find((p) => p.id === "A")!.height, 13);
    assert.ok(record.probes.every((p) => p.through && p.top > p.y && p.y > p.bottom));
    if (family === "waterbomb")
      assert.deepEqual(
        record.probes.map((p) => p.height),
        [wide ? 9.184 : 8.2, 13, 7, 6, 4.5],
      );
  });
  test(revision + " / editor, archive and bilingual primary BOM retain the same candidate", async () => {
    const { p } = file(revision),
      m = p.asset.manifest,
      seeded = seed(emptyBook(), p);
    const z = record.zones.at(-1)!;
    assert.equal(seeded.candidates.filter((c) => c.sha === sha256).length, 3);
    const next = paintZone(p.variants.A, z.id, "#c46045");
    p.variants.A = {
      ...next,
      assignments: {
        ...next.assignments,
        [foldRegion]: { ...next.assignments[foldRegion], sampleId: "XYZ-7" },
      },
    };
    const book = freeze(seeded, p, "A", foldRegion);
    const approved = withPlan(book, sha256, { primary: book.candidates[0].id });
    const json = await writeArchive({
      book: approved,
      work: newProject(),
      currentSha: sha256,
      library: { [sha256]: p },
      feature: z.feature,
      chapter: 4,
      lab: false,
      wide,
      lighting: "dark-rim",
      material: "nitrogen-80",
      variant: "A",
      region: foldRegion,
    });
    const data = await readArchive(JSON.parse(json));
    const reopened = data.library[sha256];
    assert.equal(data.feature, z.feature);
    assert.deepEqual(reopened.variants.A.foldColors, { [z.id]: "#c46045" });
    assert.equal(reopened.variants.B.foldColors, undefined);
    assert.equal(foldRows(m, reopened.variants.A).filter((r) => r.local).length, 1);
    assert.equal(studyFor(reopened.asset.manifest), record);
    const en = leadCsv(reopened, data.book, "en"),
      zh = leadCsv(reopened, data.book);
    assert.ok(en.includes("Design lineage") && zh.includes("推导性质"));
    assert.ok(en.includes(record.sourceHash) && en.includes(record.paperSha));
    assert.equal(zh, leadCsv(p, approved));
    assert.ok(
      en
        .split("\r\n")
        .some((s) => s.includes(z.id) && s.includes("#c46045") && s.includes("XYZ-7") && s.includes(sha256)),
    );
    assert.throws(() =>
      readCmfProject({
        ...p,
        variants: { ...p.variants, A: { ...p.variants.A, detailEdition: "studio-1" } },
      }),
    );
    assert.throws(() =>
      readCmfProject({ ...p, variants: { ...p.variants, A: paintZone(p.variants.A, "WB01", "#084682") } }),
    );
  });
}
test("new GLB export retains vertex occlusion on local colour changes", () => {
  const { p } = file(records[0].revision);
  const z = foldZones(p.asset.manifest),
    n = z.reduce((s, r) => s + r.count * 3, 0);
  const geo = new BufferGeometry()
    .setAttribute("position", new BufferAttribute(new Float32Array(n * 3), 3))
    .setAttribute("color", new BufferAttribute(new Uint8Array(n * 4).fill(128), 4, true));
  const color = "#3a84ff";
  const result = bakeFoldColors(geo, z, paintZone(p.variants.A, z[0].id, color));
  const expected = new Color(color).multiplyScalar(128 / 255);
  assert.ok(Math.abs(result.getAttribute("color").getZ(0) - expected.b) < 1e-6);
  assert.notEqual(geo.getAttribute("color"), result.getAttribute("color"));
});

test("every painted station explains its span and reaches only apertures on that revision", () => {
  for (const record of records) {
    const touched = new Set<string>();
    for (const zone of record.zones) {
      const x = placement(record, zone.id);
      assert.ok(x.start < x.center && x.center < x.end);
      assert.ok(x.center >= zone.x[0] && x.center <= zone.x[1]);
      assert.ok(x.probes.length > 0);
      for (const p of x.probes) {
        touched.add(p.id);
        assert.ok(record.probes.includes(p) && p.through);
        if (x.kind !== "fan") assert.ok(p.x >= x.start && p.x <= x.end);
      }
    }
    assert.equal(touched.size, record.probes.length - 1);
    assert.throws(() => placement(record, "unknown"), RangeError);
  }
  const w = records.find((r) => r.family === "waterbomb" && !r.wide)!;
  assert.deepEqual(
    placement(w, "W03").probes.map((p) => p.id),
    ["F1", "F2"],
  );
  assert.equal(placement(w, "W03").center, 184);
});

test("export tangent frames are normalized and preserve indexed, flat and collapsed-UV triangles", () => {
  for (const hasIndex of [true, false])
    for (const degenerate of [true, false]) {
      const mesh = new BufferGeometry();
      mesh.setAttribute("position", new BufferAttribute(Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0), 3));
      mesh.setAttribute("normal", new BufferAttribute(Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1), 3));
      mesh.setAttribute("uv", new BufferAttribute(Float32Array.of(0, 0, 1, 0, 0, degenerate ? 0 : 1), 2));
      if (hasIndex) mesh.setIndex([0, 1, 2]);
      const index = mesh.index;
      tangentFrame(mesh);
      assert.equal(mesh.index, index);
      const t = mesh.getAttribute("tangent");
      for (let i = 0; i < 3; i++) {
        assert.ok(Math.abs(Math.hypot(t.getX(i), t.getY(i)) - 1) < 0.0001);
        assert.ok(Math.abs(t.getZ(i)) < 0.0001);
        assert.equal(Math.abs(t.getW(i)), 1);
      }
      mesh.dispose();
    }
});
