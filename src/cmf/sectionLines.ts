import { BufferAttribute, BufferGeometry, Plane, Vector3 } from "three";

// Intersect triangles in mesh-local coordinates. Keep open contours open on surface-only uppers.
export function sectionLines(geometry: BufferGeometry, plane: Plane) {
  const vertices = geometry.getAttribute("position"),
    index = geometry.index;
  const output: number[] = [];
  const triangle = [new Vector3(), new Vector3(), new Vector3()];
  const hit = new Vector3();
  for (let i = 0; i < (index?.count ?? vertices.count); i += 3) {
    for (let j = 0; j < 3; j++) triangle[j].fromBufferAttribute(vertices, index ? index.getX(i + j) : i + j);
    for (let j = 0; j < 3; j++) {
      const a = triangle[j],
        b = triangle[(j + 1) % 3];
      const da = plane.distanceToPoint(a),
        db = plane.distanceToPoint(b);
      if (da < 0 === db < 0) continue;
      hit.lerpVectors(a, b, da / (da - db));
      output.push(hit.x, hit.y, hit.z);
    }
  }
  return new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(output), 3));
}
