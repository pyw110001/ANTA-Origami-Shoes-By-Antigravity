import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Vector3,
} from "three";
import {
  buildProceduralSoleGroup,
  mountProceduralSoleOnUpper,
  partitionBridgeFacets,
  solidPointToGlb,
} from "../src/cmf/proceduralBridge.ts";
import { buildSolid, defaultBlock, makeSolidLoad, solidAssembly } from "../src/solid.ts";
import { solidPreset } from "../src/solidDesign.ts";

test("solidPointToGlb maps Solid (+X toe, -Y lateral, +Z up mm) to CMF GLB (+X toe, +Y up, +Z lateral m)", () => {
  assert.deepEqual(solidPointToGlb([0, 0, 0]), [0, 0, 0]);
  assert.deepEqual(solidPointToGlb([280, -52.5, 34.2]), [0.28, 0.0342, 0.0525]);
  assert.deepEqual(solidPointToGlb([140, 52.5, 10]), [0.14, 0.01, -0.0525]);

  // Verify total span conversion 280 x 105 mm -> 0.280 x 0.105 m
  const minPt = solidPointToGlb([0, 52.5, 0]);
  const maxPt = solidPointToGlb([280, -52.5, 34.2]);
  assert.ok(Math.abs(maxPt[0] - minPt[0] - 0.28) < 1e-9);
  assert.ok(Math.abs(maxPt[2] - minPt[2] - 0.105) < 1e-9);
  assert.ok(Math.abs(maxPt[1] - minPt[1] - 0.0342) < 1e-9);
});

test("buildProceduralSoleGroup generates valid normals, meter-scale triplanar UVs, and exact CMF nodes", () => {
  const design = solidPreset("staggered");
  const model = buildSolid(design);
  const load = makeSolidLoad(model, "uniform", defaultBlock(model));
  const parts = solidAssembly(model, load, 0);

  const group = buildProceduralSoleGroup(parts);
  const meshes: Mesh[] = [];
  group.traverse(node => {
    if (node instanceof Mesh) meshes.push(node);
  });

  const names = meshes.map(m => m.name).sort();
  assert.deepEqual(names, [
    "cmf_midsole_folds",
    "cmf_midsole_shell",
    "cmf_midsole_window",
    "cmf_outsole_rubber",
  ]);

  const regions = meshes.map(m => m.userData.cmfRegion).sort();
  assert.deepEqual(regions, [
    "midsole.folds",
    "midsole.shell",
    "midsole.window",
    "outsole.rubber",
  ]);

  for (const mesh of meshes) {
    assert.equal(mesh.userData.cmfLayer, "base");
    const pos = mesh.geometry.getAttribute("position");
    const norm = mesh.geometry.getAttribute("normal");
    const uv = mesh.geometry.getAttribute("uv");
    assert.ok(pos && pos.count > 0 && pos.count % 3 === 0);
    assert.ok(norm && norm.count === pos.count);
    assert.ok(uv && uv.count === pos.count);

    // Sample normals to confirm unit length & finite values
    for (let i = 0; i < Math.min(pos.count, 300); i += 3) {
      const len = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
      assert.ok(Math.abs(len - 1) < 1e-4, `Expected unit normal, got ${len}`);
      assert.ok(Number.isFinite(uv.getX(i)) && Number.isFinite(uv.getY(i)));
    }
  }

  // Exact bounds in meters: 0.280 m length (X) x 0.105 m width (Z) x 0.0342 m height (Y)
  const size = new Box3().setFromObject(group).getSize(new Vector3());
  assert.ok(Math.abs(size.x - 0.28) < 1e-4, `length ${size.x}`);
  assert.ok(Math.abs(size.z - 0.105) < 1e-4, `width ${size.z}`);
  assert.ok(Math.abs(size.y - 0.0342) < 1e-4, `height ${size.y}`);
});

test("mountProceduralSoleOnUpper retains upper/film nodes, replaces sole nodes, and aligns seam contact", () => {
  const design = solidPreset("staggered");
  const model = buildSolid(design);
  const parts = solidAssembly(model, makeSolidLoad(model, "uniform", defaultBlock(model)), 0);

  // Synthetic SUPER A upper matching super-a-waterbomb-02.glb bounds
  const upperScene = new Group();

  const legacySole = new Mesh(new BoxGeometry(0.28, 0.04, 0.105), new MeshStandardMaterial());
  legacySole.name = "cmf_midsole_shell";
  legacySole.userData = { cmfRegion: "midsole.shell", cmfLayer: "base" };
  upperScene.add(legacySole);

  const heelUpper = new Mesh(new BoxGeometry(0.0748, 0.05488, 0.0797), new MeshStandardMaterial());
  heelUpper.name = "cmf_upper_heel";
  heelUpper.position.set(0.0374, 0.04012 + 0.05488 / 2, 0.0018);
  heelUpper.userData = { cmfRegion: "upper.heel", cmfLayer: "base" };
  upperScene.add(heelUpper);

  const vampUpper = new Mesh(new BoxGeometry(0.09, 0.04074, 0.10004), new MeshStandardMaterial());
  vampUpper.name = "cmf_upper_vamp";
  vampUpper.position.set(0.235, 0.02202 + 0.04074 / 2, 0);
  vampUpper.userData = { cmfRegion: "upper.vamp", cmfLayer: "base" };
  upperScene.add(vampUpper);

  const filmToe = new Mesh(new BoxGeometry(0.04, 0.02, 0.09), new MeshStandardMaterial());
  filmToe.name = "cmf_film_toe";
  filmToe.position.set(0.258, 0.04, 0);
  filmToe.userData = { cmfRegion: "upper.vamp", cmfLayer: "film" };
  upperScene.add(filmToe);

  const mounted = mountProceduralSoleOnUpper(upperScene, parts);
  const meshNames: string[] = [];
  mounted.traverse(node => {
    if (node instanceof Mesh) meshNames.push(node.name);
  });

  // Upper + film preserved; sole nodes replaced by procedural sole
  assert.ok(meshNames.includes("cmf_upper_heel"));
  assert.ok(meshNames.includes("cmf_upper_vamp"));
  assert.ok(meshNames.includes("cmf_film_toe"));
  assert.ok(meshNames.includes("cmf_outsole_rubber"));
  assert.ok(meshNames.includes("cmf_midsole_folds"));
  assert.ok(meshNames.includes("cmf_midsole_window"));
  assert.equal(meshNames.filter(n => n === "cmf_midsole_shell").length, 1);

  // Seam alignment: heel upper bottom should sit cleanly at/within procedural heel top (~0.0342 m)
  const mountedHeel = mounted.getObjectByName("cmf_upper_heel")!;
  const mountedVamp = mounted.getObjectByName("cmf_upper_vamp")!;
  const heelBox = new Box3().setFromObject(mountedHeel);
  const vampBox = new Box3().setFromObject(mountedVamp);
  assert.ok(heelBox.min.y <= 0.0355 && heelBox.min.y >= 0.028, `heel seam Y=${heelBox.min.y}`);
  assert.ok(vampBox.min.y <= 0.026 && vampBox.min.y >= 0.018, `vamp seam Y=${vampBox.min.y}`);
});

test("partitionBridgeFacets clusters a faceted box into 6 facets and a triangular prism into 5 facets", () => {
  // 1. BoxGeometry: 6 faces, 12 triangles
  const boxGeo = new BoxGeometry(0.1, 0.06, 0.08);
  const boxPart = partitionBridgeFacets(boxGeo, 18);
  assert.equal(boxPart.clusterCount, 6);
  assert.equal(boxPart.faceClusterIds.length, 12);
  assert.ok(boxPart.clusters.every(c => c.faceIndices.length === 2));
  // Sorted descending by area (largest face 0.1 x 0.08 = 0.008 m^2 first)
  assert.ok(boxPart.clusters[0].area >= boxPart.clusters[5].area);

  const highlightMesh = boxPart.createFacetMesh(0, "#697d75");
  assert.equal(highlightMesh.geometry.getAttribute("position").count, 6);
  const mat = highlightMesh.material as MeshPhysicalMaterial;
  assert.equal(mat.polygonOffset, true);
  assert.equal("#" + mat.color.getHexString(), "#697d75");

  // 2. Triangular prism (3 side quads + top + bottom = 5 planar facets)
  const prismGeo = new CylinderGeometry(0.05, 0.05, 0.09, 3, 1, false);
  const prismPart = partitionBridgeFacets(prismGeo, 18);
  assert.equal(prismPart.clusterCount, 5);
  assert.equal(prismPart.clusters.reduce((sum, c) => sum + c.faceIndices.length, 0), prismPart.faceClusterIds.length);

  // Modulo wraparound for negative / out-of-range facetIndex
  const wrappedGeo = prismPart.createFacetGeometry(-1);
  assert.ok(wrappedGeo.getAttribute("position").count > 0);
});

test("partitionBridgeFacets segments the real super-a-waterbomb-02 cmf_midsole_bridge into multiple origami facets", () => {
  const glb = readFileSync(new URL("../src/cmf/assets/super-a-waterbomb-02.glb", import.meta.url));
  const jsonLen = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLen).toString("utf8"));
  const binStart = 28 + jsonLen;

  const bridgeNode = json.nodes.find((n: { name?: string }) => n.name === "cmf_midsole_bridge");
  assert.ok(bridgeNode);
  const prim = json.meshes[bridgeNode.mesh].primitives[0];

  function readAccessor(accIndex: number) {
    const acc = json.accessors[accIndex];
    const bv = json.bufferViews[acc.bufferView];
    const byteOffset = binStart + (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const numComponents = acc.type === "VEC3" ? 3 : acc.type === "VEC2" ? 2 : 1;
    const count = acc.count * numComponents;
    if (acc.componentType === 5126) {
      return new Float32Array(glb.buffer, glb.byteOffset + byteOffset, count);
    }
    if (acc.componentType === 5123) {
      return new Uint16Array(glb.buffer, glb.byteOffset + byteOffset, count);
    }
    return new Uint32Array(glb.buffer, glb.byteOffset + byteOffset, count);
  }

  const pos = readAccessor(prim.attributes.POSITION) as Float32Array;
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  let expectedTriangles = pos.length / 9;
  if (prim.indices !== undefined) {
    const idx = readAccessor(prim.indices) as Uint16Array | Uint32Array;
    geo.setIndex(new BufferAttribute(idx instanceof Uint16Array ? new Uint16Array(idx) : new Uint32Array(idx), 1));
    expectedTriangles = idx.length / 3;
  }

  const part = partitionBridgeFacets(geo, 18);
  assert.ok(part.clusterCount >= 6, `Expected multiple origami facets on A-bridge, got ${part.clusterCount}`);
  assert.equal(part.faceClusterIds.length, expectedTriangles);
  const firstFacet = part.createFacetMesh(0, "#697d75");
  assert.ok(firstFacet.geometry.getAttribute("position").count >= 3);
});
