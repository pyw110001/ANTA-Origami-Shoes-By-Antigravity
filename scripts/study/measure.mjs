// Read the encoded GLB, independent of vertex order in the builder. This small
// reader intentionally only supports our uncompressed, single-primitive meshes.
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Vector3,
} from "three";
import { C, roof, floor } from "./last.mjs";
import { miuraNode, miuraBands, waterbombBays, yoshimuraBands, bridge } from "../../src/study/folds.ts";

function objects(bytes) {
  const size = bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString("utf8", 20, 20 + size));
  const acc = (i) => {
    const p = doc.accessors[i],
      v = doc.bufferViews[p.bufferView],
      n = p.type === "VEC3" ? 3 : 1;
    const c = p.componentType === 5126 ? Float32Array : p.componentType === 5123 ? Uint16Array : Uint32Array;
    const offset = bytes.byteOffset + 28 + size + (v.byteOffset ?? 0) + (p.byteOffset ?? 0);
    return new BufferAttribute(new c(bytes.buffer, offset, p.count * n), n);
  };
  const material = new MeshBasicMaterial({ side: DoubleSide });
  return doc.meshes.map((m) => {
    const x = m.primitives[0],
      g = new BufferGeometry();
    g.setAttribute("position", acc(x.attributes.POSITION));
    if (x.indices != null) g.setIndex(acc(x.indices));
    const object = new Mesh(g, material);
    object.name = m.name;
    return object;
  });
}
const short = (v) => +v.toFixed(3);
function targets(family) {
  // At each station shoot a vertical pair from the centre line of the last,
  // plus a horizontal ray across the entire shoe to confirm an open path.
  const points = [];
  const sample = (id, x, t) => points.push({ id, x, y: floor(x) + (roof(x) - floor(x)) * t });
  if (family === "waterbomb") for (const { id, x } of waterbombBays) sample(id, x, 0.48);
  if (family === "miura") {
    let k = 0;
    for (const { start, end, columns } of miuraBands) {
      for (let i = 0; i < columns; i += 2) {
        const x =
          start + ((end - start) * (miuraNode(i, 0, columns)[0] + miuraNode(i + 1, 1, columns)[0])) / 2;
        ++k;
        sample("M0" + k + "a", x, 0.235);
        sample("M0" + k + "b", x, 0.765);
      }
    }
  }
  if (family === "yoshimura") {
    let k = 0;
    for (const { start, end, columns } of yoshimuraBands)
      for (let i = 0; i < columns; i++) {
        const x = start + ((end - start) * (i + 0.5)) / columns;
        sample("Y0" + ++k, x, i % 2 ? 0.86 : 0.14);
      }
  }
  points.push({ id: "A", x: bridge.center, y: 23.6 });
  return points.sort((a, b) => a.x - b.x);
}
export function measure(bytes, family) {
  const meshes = objects(bytes);
  // Secondary voids on both shoulders of the bridge. Only test the ray,
  // not a putative rectangular clearance through this triangular section.
  for (const x of [88, 122]) {
    const r = new Raycaster(new Vector3(x, 29, -100).multiplyScalar(0.001), new Vector3(0, 0, 1));
    if (r.intersectObjects(meshes, false).length) throw Error(family + " bridge shoulder at " + x);
  }
  const probes = targets(family).map(({ id, x, y }) => {
    const cast = (z, d, level = y) =>
      new Raycaster(new Vector3(x, level, z).multiplyScalar(0.001), new Vector3(...d)).intersectObjects(
        meshes,
        false,
      );
    const z = C(x),
      top = cast(z, [0, 1, 0])[0],
      base = cast(z, [0, -1, 0])[0],
      across = cast(-100, [0, 0, 1]);
    if (!top || !base || across.length)
      throw Error(
        family + " blocked opening " + id + " at " + [x, y, z] + " " + across.map((o) => o.object.name),
      );
    const h = (top.distance + base.distance) * 1000;
    for (const f of [0.25, 0.5, 0.75]) {
      const level = 1000 * base.point.y + h * f;
      if (cast(-100, [0, 0, 1], level).length) throw Error(family + " obstructed ray at " + id + " / " + f);
    }
    return {
      id,
      x: short(x),
      y: short(y),
      z: short(z),
      bottom: short(base.point.y * 1000),
      top: short(top.point.y * 1000),
      height: short(h),
      through: true,
    };
  });
  for (const m of meshes) m.geometry.dispose();
  meshes[0].material.dispose();
  return probes;
}
