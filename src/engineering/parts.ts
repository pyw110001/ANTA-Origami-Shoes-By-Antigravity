import { Mesh, Vector3, type Object3D } from "three";
import { round, type Part, type V3 } from "./geometry.ts";
import type { StudyRecord } from "../study/registry.ts";

export function readParts(scene: Object3D, record: StudyRecord): Part[] {
  const parts: Part[] = [];
  scene.updateMatrixWorld(true);
  const p = new Vector3();
  scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const pos = node.geometry.getAttribute("position");
    const vertices: V3[] = [];
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld).multiplyScalar(1000);
      vertices.push([round(p.x, 5), round(p.y, 5), round(p.z, 5)]);
    }
    const indices = node.geometry.index
      ? Uint32Array.from(node.geometry.index.array as ArrayLike<number>)
      : Uint32Array.from({ length: pos.count }, (_, i) => i);
    parts.push({
      name: node.name,
      vertices,
      indices,
      zones:
        node.name === "cmf_midsole_folds"
          ? record.zones.map(({ id, first, count }) => ({ id, first, count }))
          : undefined,
    });
  });
  if (!parts.some((p) => p.zones && p.indices.length === p.zones.reduce((n, z) => n + 3 * z.count, 0))) {
    throw Error("Unregistered fold geometry");
  }
  return parts;
}
