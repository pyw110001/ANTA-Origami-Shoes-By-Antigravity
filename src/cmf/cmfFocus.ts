import { Box3, BufferGeometry, Float32BufferAttribute, Mesh, type Group } from "three";

export interface CmfFaceRange {
  node: string;
  region: string;
  part: string;
  start: number;
  count: number;
}

export interface CmfFocusOverlay {
  node: string;
  part: string;
  region: string;
  geometry: BufferGeometry;
}

export interface CmfTraceFocusResult {
  bounds: Box3;
  overlays: CmfFocusOverlay[];
}

export function filterRangesByParts(
  ranges: readonly CmfFaceRange[],
  parts: readonly string[] | null | undefined,
): CmfFaceRange[] {
  if (!parts || parts.length === 0) return [...ranges];
  const allowed = new Set(parts);
  return ranges.filter(range => allowed.has(range.part));
}

export function traceFocus(scene: Group, ranges: readonly CmfFaceRange[]): CmfTraceFocusResult {
  scene.updateMatrixWorld(true);
  const bounds = new Box3();
  const buckets = new Map<string, { node: string; part: string; region: string; vertices: number[] }>();
  for (const { node, region, part, start, count } of ranges) {
    const mesh = scene.getObjectByName(node);
    if (!(mesh instanceof Mesh) || mesh.userData.cmfRegion !== region) {
      throw new Error("追踪部位与 GLB 分区不符 " + node);
    }
    const { index } = mesh.geometry;
    const position = mesh.geometry.getAttribute("position");
    if (!Number.isInteger(start) || !Number.isInteger(count) || start < 0 || count < 1 ||
        (start + count) * 3 > (index?.count ?? position.count)) {
      throw new Error("追踪部位的三角面范围无效 " + node);
    }
    const key = node + "::" + part + "::" + region;
    const entry = buckets.get(key) ?? { node, part, region, vertices: [] };
    for (let offset = start * 3; offset < (start + count) * 3; offset++) {
      const vertex = index ? index.getX(offset) : offset;
      entry.vertices.push(position.getX(vertex), position.getY(vertex), position.getZ(vertex));
    }
    buckets.set(key, entry);
  }
  if (buckets.size === 0) throw new Error("该构型缺少可追踪的三角面。");
  const overlays: CmfFocusOverlay[] = Array.from(buckets.values(), ({ node, part, region, vertices }) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
    geometry.computeBoundingBox();
    geometry.userData = { node, part, region };
    bounds.union(geometry.boundingBox!.clone().applyMatrix4(scene.getObjectByName(node)!.matrixWorld));
    return { node, part, region, geometry };
  });
  return { bounds, overlays };
}

