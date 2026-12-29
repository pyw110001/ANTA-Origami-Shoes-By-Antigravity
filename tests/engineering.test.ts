import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import test from "node:test";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { records, type StudyRecord } from "../src/study/registry.ts";
import {
  chains,
  distance,
  project,
  round,
  slice,
  stationX,
  views,
  type Part,
  type V2,
} from "../src/engineering/geometry.ts";
import { orthographic, threeViews } from "../src/engineering/projection.ts";
import { readParts } from "../src/engineering/parts.ts";
import {
  aboutPixel,
  atStation,
  calibrate,
  drop,
  freezeVersion,
  fresh,
  keelAt,
  newUndo,
  parseSheet,
  placeDatum,
  platePoint,
  sourcePixel,
  step,
  update,
  type Plate,
} from "../src/engineering/model.ts";

const nominal = records[0];
const near = (a: number, b: number, epsilon = 1e-6) => assert.ok(Math.abs(a - b) <= epsilon, `${a} != ${b}`);
async function realParts(record: StudyRecord) {
  // Node has no image decoder. Strip texture references only, preserving all
  // binary geometry, transforms, primitive indices and face order on disk.
  const raw = readFileSync(new URL("../src/study/assets/" + record.revision + ".glb", import.meta.url));
  const end = 20 + raw.readUInt32LE(12);
  const doc = JSON.parse(raw.toString("utf8", 20, end));
  for (const mesh of doc.meshes) for (const primitive of mesh.primitives) delete primitive.material;
  raw.fill(32, 20, end);
  raw.write(JSON.stringify(doc), 20);
  const gltf = await new GLTFLoader().parseAsync(Uint8Array.from(raw).buffer, "");
  return readParts(gltf.scene, record);
}

test("orthographic rays reverse depth on the unfolded inside and preserve the common X axis", () => {
  assert.deepEqual(project([47, 20, -31], "outer"), [233, -20, 31]);
  assert.deepEqual(project([47, 20, -31], "bottom"), [233, -31, -20]);
  assert.deepEqual(project([47, 20, -31], "inner"), [233, -20, -31]);
  const layers: Part[] = [-2, 2].map((z) => ({
    name: "panel" + z,
    vertices: [
      [10, 10, z],
      [30, 10, z],
      [30, 30, z],
      [10, 30, z],
    ],
    indices: new Uint32Array([0, 1, 2, 2, 3, 0]),
  }));
  assert.deepEqual(
    orthographic(layers, "outer").map((s) => s.part),
    ["panel-2"],
  );
  assert.deepEqual(
    orthographic(layers, "inner").map((s) => s.part),
    ["panel2"],
  );
  assert.equal(orthographic(layers, "outer")[0].kind, "outline");
  assert.ok(orthographic(layers, "outer")[0].d.endsWith("Z"));
});
test("triangle clip removes only the hidden portion of a silhouette, independently of screen resolution", () => {
  const rear: Part = {
    name: "back",
    vertices: [
      [0, 10, 2],
      [30, 10, 2],
      [15, 20, 2],
    ],
    indices: new Uint32Array([0, 1, 2]),
  };
  const cover: Part = {
    name: "cover",
    vertices: [
      [10, 5, -2],
      [20, 5, -2],
      [20, 30, -2],
      [10, 30, -2],
    ],
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  };
  const outline = orthographic([rear, cover], "outer").find((s) => s.part === "back")!.d;
  assert.match(outline, /270,-10/);
  assert.match(outline, /260,-10/);
  assert.doesNotMatch(outline, /265,-20/);
});
test("registered GLB produces real lateral, outsole and medial vectors for each fold family", async () => {
  for (const record of records) {
    const parts = await realParts(record),
      lines = threeViews(parts);
    for (const view of views) {
      assert.ok(lines[view].length > 10);
      for (const path of lines[view]) assert.doesNotMatch(path.d, /NaN|undefined|Infinity/);
      assert.ok(lines[view].some((p) => p.part === "cmf_outsole_rubber"));
    }
    assert.notDeepEqual(lines.inner, lines.outer);
    if (record.family === "waterbomb") for (const v of views) assert.ok(lines[v].some((p) => p.zone === "W03"));
    for (const x of [10, 47, 105, 125, 130, 164.5, 184, 202, 260]) {
      const section = slice(parts, x);
      assert.ok(section.height > 0 && section.width > 0);
      assert.ok(section.minZ < 0 && section.maxZ > 0);
      assert.ok(!section.paths.some((p) => p.part.startsWith("cmf_upper")));
    }
  }
});
test("C/E match actual mesh bounds and independent H1 probe intersections in both Waterbomb releases", async () => {
  for (const record of records.slice(0, 2)) {
    const parts = await realParts(record);
    const c = slice(parts, 184),
      e = slice(parts, 47);
    assert.equal(round(c.width, 2), 104.63);
    assert.equal(round(c.height, 2), 35.75);
    assert.equal(round(e.width, 2), 78.7);
    assert.equal(round(e.height, 2), 50.01);
    assert.notEqual(round(slice(parts, 189).width), round(c.width));
    const probe = record.probes.find((p) => p.id === "H1")!;
    const ordinates: number[] = [];
    for (const path of e.paths) {
      for (const line of (path.open + path.closed).split("M").filter(Boolean)) {
        const pts = line
          .replace("Z", "")
          .split("L")
          .map((p) => p.split(",").map(Number));
        if (line.endsWith("Z")) pts.push(pts[0]);
        for (let i = 1; i < pts.length; i++) {
          const [x, y] = pts[i - 1],
            [u, v] = pts[i];
          if (x <= probe.z !== u <= probe.z) ordinates.push(-y - ((probe.z - x) * (v - y)) / (u - x));
        }
      }
    }
    const upper = Math.min(...ordinates.filter((y) => y > probe.y)),
      lower = Math.max(...ordinates.filter((y) => y < probe.y));
    near(upper, probe.top, 0.002);
    near(lower, probe.bottom, 0.002);
    near(upper - lower, record.wide ? 9.184 : 8.2, 0.002);
  }
});
test("open skins never acquire invented closure or hatching; cut bounds are explicit", () => {
  const { closed, open } = chains([
    [
      [0, 1],
      [1, 1],
    ],
    [
      [1, 1],
      [2, 3],
    ],
  ]);
  assert.equal(closed, "");
  assert.doesNotMatch(open, /Z/);
  assert.equal(stationX("C", -100), 130);
  assert.equal(stationX("E", 211), 125);
});
const plate: Plate = {
  url: "data:image/png;base64,iVBORw0KGgo=",
  name: "test.png",
  w: 2000,
  h: 1000,
  angle: 15,
  x: 42,
  y: -105,
  scale: 0.27,
  flip: true,
  opacity: 0.45,
};
test("two-point registration honours rotations, mirroring, datums, and a 64.5 mm known span", () => {
  const a: V2 = [30, 120],
    b: V2 = [430, 420];
  const calibrated = calibrate(plate, a, b, 64.5);
  near(calibrated.scale, 0.129);
  near(distance(platePoint(calibrated, a), platePoint(plate, a)), 0);
  near(distance(platePoint(calibrated, a), platePoint(calibrated, b)), 64.5);
  const rotated = aboutPixel(calibrated, b, { angle: 72, flip: false });
  near(distance(platePoint(rotated, b), platePoint(calibrated, b)), 0);
  near(distance(a, sourcePixel(rotated, platePoint(rotated, a))), 0);
  for (const t of ["heel", "toe", "ground"] as const) {
    const aligned = placeDatum(plate, platePoint(plate, a), t);
    near(platePoint(aligned, a)[t === "ground" ? 1 : 0], t === "heel" ? 280 : 0);
  }
  assert.throws(() => calibrate(plate, a, a, 2));
  assert.throws(() => calibrate(plate, a, b, NaN));
});
test("traced points follow the underlay and do not extrapolate beyond the picked range", () => {
  const project = fresh(nominal);
  const base = calibrate({ ...plate, x: 0, y: -50, angle: 0, flip: false }, [0, 0], [100, 0], 10);
  project.plates.outer = {
    ...base,
    keel: [
      [200, 100],
      [1600, 160],
    ],
  };
  near(keelAt(project, "outer", 190)!, 37);
  near(keelAt(project, "inner", 190)!, 37);
  assert.equal(keelAt(project, "inner", 10), undefined);
  project.plates.outer.y += 4;
  near(keelAt(project, "outer", 190)!, 33);
  delete project.plates.outer.calibration;
  assert.equal(keelAt(project, "outer", 190), undefined);
});
test("drop is never inferred from envelope heights or stale stations", () => {
  const p = fresh(nominal);
  assert.equal(drop(p), undefined);
  p.inspection = { basis: "", readings: { C: { x: 184, stack: 24, lateral: 5 }, E: { x: 47, stack: 32 } } };
  assert.equal(drop(p), undefined);
  p.inspection.basis = "example only";
  assert.equal(drop(p), 8);
  p.cuts.E = 52;
  assert.equal(atStation(p, "E"), undefined);
  assert.equal(drop(p), undefined);
  p.cuts.E = 47;
  assert.equal(drop(p), 8);
});
test("undo gestures, revisions and JSON preserve marks, measurements and registration, and reject foreign or corrupted input", () => {
  let h = newUndo(fresh(nominal));
  h = update(h, { cuts: { C: 181, E: 47 } });
  h = update(h, { cuts: { C: 183, E: 47 } }, true);
  assert.equal(step(h).now.cuts.C, 184);
  assert.equal(step(step(h), true).now.cuts.C, 183);
  const p = h.now;
  p.plates.outer = calibrate(plate, [1, 1], [100, 1], 64.5);
  p.marks = [
    {
      id: 1,
      view: "inner",
      at: [75, -21],
      region: "W03",
      body: "复核",
      status: "open",
      photo: plate.url,
      delta: 0.7,
    },
  ];
  p.nextId = 2;
  const v2 = { ...p, ...freezeVersion(p, "2026-12-29") };
  const encoded = JSON.stringify(v2),
    parsed = parseSheet(encoded, records);
  assert.equal(parsed.rev, 2);
  assert.equal(parsed.history[0].marks[0].body, "复核");
  assert.ok(!("photo" in parsed.history[0].marks[0]));
  assert.equal(parsed.marks[0].photo, plate.url);
  assert.equal(JSON.stringify(parsed), encoded);
  for (const bad of [
    { sha256: records[1].sha256 },
    { cuts: { C: -200, E: 20 } },
    { marks: [...p.marks, ...p.marks] },
    { plates: { outer: { ...plate, url: "javascript:ignored" } } },
    { plates: { outer: { ...p.plates.outer, scale: 1 } } },
  ])
    assert.throws(() => parseSheet(JSON.stringify({ ...v2, ...bad }), records));
});
