import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  Vector3,
} from "three";
import type { Point3 } from "../design.ts";
import type { AtsslResult } from "../mechanics/atsslSolver.ts";
import type { HeelSwapConfig } from "../origami/registry.ts";
import type { SolidDesign } from "../solidDesign.ts";
import { signedVolume, type PartRole, type SolidPart } from "../solidMesh.ts";

/**
 * Shared handoff payload passed from 03 SolidWorkbench to 04 CmfWorkbench via App.tsx.
 * Matches ProceduralSoleHandoff in SolidWorkbench.tsx structurally.
 */
export interface ProceduralSolePayload {
  design: SolidDesign;
  parts: SolidPart[];
  heelSwap: HeelSwapConfig | null;
  load: import("../solidDesign.ts").LoadCase;
  travel: number;
  atssl: AtsslResult | null;
  label: string;
}

export interface ProceduralNodeMapping {
  nodeName: "cmf_outsole_rubber" | "cmf_midsole_shell" | "cmf_midsole_folds" | "cmf_midsole_window";
  regionId: "outsole.rubber" | "midsole.shell" | "midsole.folds" | "midsole.window";
}

export const PROCEDURAL_NODE_MAP: Record<PartRole, ProceduralNodeMapping> = {
  rubber: { nodeName: "cmf_outsole_rubber", regionId: "outsole.rubber" },
  lower: { nodeName: "cmf_midsole_shell", regionId: "midsole.shell" },
  upper: { nodeName: "cmf_midsole_shell", regionId: "midsole.shell" },
  end: { nodeName: "cmf_midsole_shell", regionId: "midsole.shell" },
  block: { nodeName: "cmf_midsole_folds", regionId: "midsole.folds" },
  spine: { nodeName: "cmf_midsole_window", regionId: "midsole.window" },
};

/**
 * Convert a procedural Solid point (mm, +X toe, -Y lateral, +Z up)
 * into CMF GLB coordinates (m, +X toe, +Y up, +Z lateral).
 * Determinant = +1 (proper right-handed rotation; preserves CCW outward winding).
 */
export function solidPointToGlb(p: Point3): [number, number, number] {
  const x = p[0] / 1000;
  const y = p[2] / 1000;
  const z = -p[1] / 1000;
  return [x === 0 ? 0 : x, y === 0 ? 0 : y, z === 0 ? 0 : z];
}

function resolveNodeMapping(part: SolidPart): ProceduralNodeMapping {
  const mapped = PROCEDURAL_NODE_MAP[part.role];
  if (mapped) return mapped;
  return { nodeName: "cmf_midsole_folds", regionId: "midsole.folds" };
}

/**
 * Compute triplanar UVs in meters (matching CMF GLB texture scale where 1.0 UV = 1.0 m).
 */
function triplanarUv(x: number, y: number, z: number, nx: number, ny: number, nz: number): [number, number] {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const az = Math.abs(nz);
  if (ay >= ax && ay >= az) {
    return [x, z];
  }
  if (az >= ax && az >= ay) {
    return [x, y];
  }
  return [z, y];
}

function buildGroupGeometry(groupParts: readonly SolidPart[]): BufferGeometry | null {
  let maxTriangles = 0;
  for (const part of groupParts) {
    maxTriangles += part.faces.length;
  }
  if (maxTriangles === 0) return null;

  const positions = new Float32Array(maxTriangles * 9);
  const normals = new Float32Array(maxTriangles * 9);
  const uvs = new Float32Array(maxTriangles * 6);
  let triWrite = 0;

  for (const part of groupParts) {
    if (part.faces.length === 0 || part.points.length < 3) continue;
    const flip = signedVolume(part) < 0;
    for (const face of part.faces) {
      const i0 = face[0];
      const i1 = flip ? face[2] : face[1];
      const i2 = flip ? face[1] : face[2];
      const p0 = part.points[i0];
      const p1 = part.points[i1];
      const p2 = part.points[i2];
      if (!p0 || !p1 || !p2) continue;

      const [ax, ay, az] = solidPointToGlb(p0);
      const [bx, by, bz] = solidPointToGlb(p1);
      const [cx, cy, cz] = solidPointToGlb(p2);

      const ux = bx - ax;
      const uy = by - ay;
      const uz = bz - az;
      const vx = cx - ax;
      const vy = cy - ay;
      const vz = cz - az;

      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz);
      if (len < 1e-12) continue;
      nx /= len;
      ny /= len;
      nz /= len;

      const pBase = triWrite * 9;
      positions[pBase] = ax;
      positions[pBase + 1] = ay;
      positions[pBase + 2] = az;
      positions[pBase + 3] = bx;
      positions[pBase + 4] = by;
      positions[pBase + 5] = bz;
      positions[pBase + 6] = cx;
      positions[pBase + 7] = cy;
      positions[pBase + 8] = cz;

      normals[pBase] = nx;
      normals[pBase + 1] = ny;
      normals[pBase + 2] = nz;
      normals[pBase + 3] = nx;
      normals[pBase + 4] = ny;
      normals[pBase + 5] = nz;
      normals[pBase + 6] = nx;
      normals[pBase + 7] = ny;
      normals[pBase + 8] = nz;

      const [u0, v0] = triplanarUv(ax, ay, az, nx, ny, nz);
      const [u1, v1] = triplanarUv(bx, by, bz, nx, ny, nz);
      const [u2, v2] = triplanarUv(cx, cy, cz, nx, ny, nz);
      const uBase = triWrite * 6;
      uvs[uBase] = u0;
      uvs[uBase + 1] = v0;
      uvs[uBase + 2] = u1;
      uvs[uBase + 3] = v1;
      uvs[uBase + 4] = u2;
      uvs[uBase + 5] = v2;

      triWrite++;
    }
  }

  if (triWrite === 0) return null;

  const geometry = new BufferGeometry();
  const posArr = triWrite === maxTriangles ? positions : positions.slice(0, triWrite * 9);
  const normArr = triWrite === maxTriangles ? normals : normals.slice(0, triWrite * 9);
  const uvArr = triWrite === maxTriangles ? uvs : uvs.slice(0, triWrite * 6);

  geometry.setAttribute("position", new BufferAttribute(posArr, 3));
  geometry.setAttribute("normal", new BufferAttribute(normArr, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvArr, 2));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Convert procedural SolidPart[] into a Three.js Group with exact CMF node names
 * (cmf_outsole_rubber, cmf_midsole_shell, cmf_midsole_folds, cmf_midsole_window),
 * outward normals, and meter-scale triplanar UVs.
 */
export function buildProceduralSoleGroup(parts: readonly SolidPart[]): Group {
  const buckets = new Map<
    ProceduralNodeMapping["nodeName"],
    { mapping: ProceduralNodeMapping; parts: SolidPart[] }
  >();

  for (const part of parts) {
    const mapping = resolveNodeMapping(part);
    const bucket = buckets.get(mapping.nodeName);
    if (bucket) {
      bucket.parts.push(part);
    } else {
      buckets.set(mapping.nodeName, { mapping, parts: [part] });
    }
  }

  const group = new Group();
  group.name = "procedural_sole";

  const order: ProceduralNodeMapping["nodeName"][] = [
    "cmf_outsole_rubber",
    "cmf_midsole_shell",
    "cmf_midsole_folds",
    "cmf_midsole_window",
  ];

  for (const nodeName of order) {
    const bucket = buckets.get(nodeName);
    if (!bucket) continue;
    const geometry = buildGroupGeometry(bucket.parts);
    if (!geometry) continue;
    const material = new MeshStandardMaterial({ color: 0xd8dce2, roughness: 0.72, metalness: 0 });
    const mesh = new Mesh(geometry, material);
    mesh.name = nodeName;
    mesh.userData.cmfRegion = bucket.mapping.regionId;
    mesh.userData.cmfLayer = "base";
    mesh.userData.procedural = true;
    group.add(mesh);
  }

  return group;
}

function isUpperCmfMesh(node: Mesh): boolean {
  const region = typeof node.userData.cmfRegion === "string" ? node.userData.cmfRegion : "";
  if (region.startsWith("upper.")) return true;
  return (
    node.name.startsWith("cmf_upper_") ||
    node.name.startsWith("cmf_film_") ||
    node.name.startsWith("cmf_print_")
  );
}

function sampleSoleZoneTopY(soleGroup: Group, xMin: number, xMax: number): number | null {
  let maxY = -Infinity;
  const v = new Vector3();
  soleGroup.updateMatrixWorld(true);
  soleGroup.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const pos = node.geometry.getAttribute("position");
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
      if (v.x >= xMin && v.x <= xMax && v.y > maxY) {
        maxY = v.y;
      }
    }
  });
  return Number.isFinite(maxY) ? maxY : null;
}

/**
 * Clone upper.* (plus film & print) meshes from a cached SUPER A whole-shoe scene
 * and mount the procedural sole seamlessly underneath with clean seam alignment.
 */
export function mountProceduralSoleOnUpper(
  upperScene: Object3D,
  parts: readonly SolidPart[],
): Group {
  const whole = new Group();
  whole.name = "super_a_procedural_shoe";
  whole.userData.isProceduralShoe = true;

  const soleGroup = buildProceduralSoleGroup(parts);
  const upperGroup = new Group();
  upperGroup.name = "super_a_mounted_upper";

  upperScene.updateMatrixWorld(true);
  upperScene.traverse(node => {
    if (!(node instanceof Mesh) || !isUpperCmfMesh(node)) return;
    const clonedMesh = node.clone();
    clonedMesh.geometry = node.geometry;
    clonedMesh.material = Array.isArray(node.material)
      ? node.material.map(m => m.clone())
      : node.material.clone();
    clonedMesh.userData = { ...node.userData };
    // Bake world transform into local transform so detached clone preserves exact pose
    node.matrixWorld.decompose(clonedMesh.position, clonedMesh.quaternion, clonedMesh.scale);
    upperGroup.add(clonedMesh);
  });

  whole.add(soleGroup);
  whole.add(upperGroup);

  if (soleGroup.children.length > 0 && upperGroup.children.length > 0) {
    soleGroup.updateMatrixWorld(true);
    upperGroup.updateMatrixWorld(true);

    const soleBox = new Box3().setFromObject(soleGroup);
    const upperBox = new Box3().setFromObject(upperGroup);
    const soleSize = soleBox.getSize(new Vector3());
    const upperSize = upperBox.getSize(new Vector3());
    const soleCenter = soleBox.getCenter(new Vector3());
    const upperCenter = upperBox.getCenter(new Vector3());

    // Scale upper horizontally when sole dimensions deviate from nominal 280 x 105 mm
    const scaleX = upperSize.x > 1e-4 ? Math.max(0.75, Math.min(1.3, soleSize.x / upperSize.x)) : 1;
    const nominalUpperToSoleWidth = 100.04 / 105.0;
    const scaleZ =
      upperSize.z > 1e-4
        ? Math.max(0.75, Math.min(1.3, (soleSize.z * nominalUpperToSoleWidth) / upperSize.z))
        : 1;

    upperGroup.scale.set(scaleX, 1, scaleZ);
    upperGroup.position.set(
      soleCenter.x - upperCenter.x * scaleX,
      0,
      soleCenter.z - upperCenter.z * scaleZ,
    );
    upperGroup.updateMatrixWorld(true);

    // Align vertical contact cleanly at the heel & forefoot sole/upper seam
    const heelMesh = upperGroup.getObjectByName("cmf_upper_heel");
    const vampMesh = upperGroup.getObjectByName("cmf_upper_vamp");
    const seamInset = 0.0028; // 2.8 mm tuck into upper carrier rim to prevent daylight gaps

    if (heelMesh && vampMesh) {
      const heelBox = new Box3().setFromObject(heelMesh);
      const vampBox = new Box3().setFromObject(vampMesh);
      const heelTopY =
        sampleSoleZoneTopY(soleGroup, soleBox.min.x, soleBox.min.x + soleSize.x * 0.25) ?? soleBox.max.y;
      // Sample forefoot ball zone (65%–82% length) before steep toe rocker so toe tip never lifts off rim
      const forefootTopY =
        sampleSoleZoneTopY(soleGroup, soleBox.min.x + soleSize.x * 0.65, soleBox.min.x + soleSize.x * 0.82) ??
        soleBox.max.y;

      const dyHeel = heelTopY - seamInset - heelBox.min.y;
      const dyVamp = forefootTopY - seamInset - vampBox.min.y;
      const heelX = (heelBox.min.x + heelBox.max.x) * 0.5;
      const vampX = vampBox.min.x + (vampBox.max.x - vampBox.min.x) * 0.25;
      const spanX = Math.max(0.08, vampX - heelX);

      // Gentle Z-pitch capped at +0.018 rad (~1°) keeps forefoot toe tip tucked cleanly onto the sole rim
      const pitchZ = Math.max(-0.045, Math.min(0.018, (dyVamp - dyHeel) / spanX));
      upperGroup.rotation.z = pitchZ;
      upperGroup.updateMatrixWorld(true);

      const postVampBox = new Box3().setFromObject(vampMesh);
      const postHeelBox = new Box3().setFromObject(heelMesh);
      const residualVamp = forefootTopY - seamInset - postVampBox.min.y;
      const residualHeel = heelTopY - seamInset - postHeelBox.min.y;
      // Bias slightly toward forefoot contact so toe-tip wedge stays closed while heel seats on carrier rim
      upperGroup.position.y += residualVamp * 0.6 + residualHeel * 0.4;
    } else {
      const postUpperBox = new Box3().setFromObject(upperGroup);
      upperGroup.position.y += soleBox.max.y - seamInset - postUpperBox.min.y;
    }

    upperGroup.updateMatrixWorld(true);
  }

  return whole;
}

// ---------------------------------------------------------------------------
// A-Bridge Normal-Cluster Facet Partitioning
// ---------------------------------------------------------------------------

export interface BridgeFacetCluster {
  id: number;
  faceIndices: number[];
  area: number;
  normal: [number, number, number];
  centroid: [number, number, number];
}

export interface BridgeFacetPartition {
  clusterCount: number;
  faceClusterIds: Int32Array;
  clusters: BridgeFacetCluster[];
  createFacetGeometry: (facetIndex: number) => BufferGeometry;
  createFacetMesh: (facetIndex: number, color?: string) => Mesh;
}

function spatialVertexKey(x: number, y: number, z: number): string {
  // 0.01 mm quantization (1e-5 m) welds shared edges across non-indexed meshes cleanly
  return `${Math.round(x * 1e5)}/${Math.round(y * 1e5)}/${Math.round(z * 1e5)}`;
}

function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * Cluster mesh triangles by face-normal dihedral adjacency into selectable
 * origami facets (sorted largest-area first).
 */
export function partitionBridgeFacets(
  geometry: BufferGeometry,
  angleThresholdDeg = 18,
): BridgeFacetPartition {
  const posAttr = geometry.getAttribute("position");
  const uvAttr = geometry.getAttribute("uv");
  const indexAttr = geometry.getIndex();

  const triCount = posAttr ? Math.floor((indexAttr ? indexAttr.count : posAttr.count) / 3) : 0;
  const faceClusterIds = new Int32Array(triCount).fill(-1);

  if (!posAttr || triCount === 0) {
    return {
      clusterCount: 0,
      faceClusterIds,
      clusters: [],
      createFacetGeometry: () => new BufferGeometry(),
      createFacetMesh: (_index, color = "#697d75") =>
        new Mesh(new BufferGeometry(), new MeshPhysicalMaterial({ color })),
    };
  }

  const getVertexIndex = (tri: number, corner: number): number => {
    const k = tri * 3 + corner;
    return indexAttr ? indexAttr.getX(k) : k;
  };

  const normals = new Float32Array(triCount * 3);
  const areas = new Float32Array(triCount);
  const centroids = new Float32Array(triCount * 3);
  const edgeToFaces = new Map<string, number[]>();

  for (let t = 0; t < triCount; t++) {
    const i0 = getVertexIndex(t, 0);
    const i1 = getVertexIndex(t, 1);
    const i2 = getVertexIndex(t, 2);

    const ax = posAttr.getX(i0), ay = posAttr.getY(i0), az = posAttr.getZ(i0);
    const bx = posAttr.getX(i1), by = posAttr.getY(i1), bz = posAttr.getZ(i1);
    const cx = posAttr.getX(i2), cy = posAttr.getY(i2), cz = posAttr.getZ(i2);

    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const mag = Math.hypot(nx, ny, nz);

    if (mag > 1e-12) {
      normals[t * 3] = nx / mag;
      normals[t * 3 + 1] = ny / mag;
      normals[t * 3 + 2] = nz / mag;
      areas[t] = 0.5 * mag;
    }

    centroids[t * 3] = (ax + bx + cx) / 3;
    centroids[t * 3 + 1] = (ay + by + cy) / 3;
    centroids[t * 3 + 2] = (az + bz + cz) / 3;

    const k0 = spatialVertexKey(ax, ay, az);
    const k1 = spatialVertexKey(bx, by, bz);
    const k2 = spatialVertexKey(cx, cy, cz);
    const edges = [edgeKey(k0, k1), edgeKey(k1, k2), edgeKey(k2, k0)];
    for (const ek of edges) {
      let list = edgeToFaces.get(ek);
      if (!list) {
        list = [];
        edgeToFaces.set(ek, list);
      }
      list.push(t);
    }
  }

  // Build adjacency list per triangle
  const adjacency: number[][] = Array.from({ length: triCount }, () => []);
  for (const shared of edgeToFaces.values()) {
    if (shared.length < 2) continue;
    for (let i = 0; i < shared.length; i++) {
      const a = shared[i];
      for (let j = i + 1; j < shared.length; j++) {
        const b = shared[j];
        adjacency[a].push(b);
        adjacency[b].push(a);
      }
    }
  }

  const cosNeighbor = Math.cos((Math.max(0.5, Math.min(89, angleThresholdDeg)) * Math.PI) / 180);
  const cosSeed = Math.cos((Math.min(55, Math.max(1, angleThresholdDeg * 1.65)) * Math.PI) / 180);

  const rawClusters: { faceIndices: number[]; area: number; nx: number; ny: number; nz: number; cx: number; cy: number; cz: number }[] = [];
  const visited = new Uint8Array(triCount);
  const queue: number[] = [];

  for (let start = 0; start < triCount; start++) {
    if (visited[start]) continue;
    visited[start] = 1;
    queue.length = 0;
    queue.push(start);

    const seedNx = normals[start * 3];
    const seedNy = normals[start * 3 + 1];
    const seedNz = normals[start * 3 + 2];

    const faceIndices: number[] = [];
    let areaSum = 0;
    let sumNx = 0, sumNy = 0, sumNz = 0;
    let sumCx = 0, sumCy = 0, sumCz = 0;

    for (let q = 0; q < queue.length; q++) {
      const cur = queue[q];
      faceIndices.push(cur);
      const w = Math.max(areas[cur], 1e-12);
      areaSum += areas[cur];
      sumNx += normals[cur * 3] * w;
      sumNy += normals[cur * 3 + 1] * w;
      sumNz += normals[cur * 3 + 2] * w;
      sumCx += centroids[cur * 3] * w;
      sumCy += centroids[cur * 3 + 1] * w;
      sumCz += centroids[cur * 3 + 2] * w;

      const cnx = normals[cur * 3];
      const cny = normals[cur * 3 + 1];
      const cnz = normals[cur * 3 + 2];

      for (const next of adjacency[cur]) {
        if (visited[next]) continue;
        const nnx = normals[next * 3];
        const nny = normals[next * 3 + 1];
        const nnz = normals[next * 3 + 2];
        const dotLocal = cnx * nnx + cny * nny + cnz * nnz;
        const dotSeed = seedNx * nnx + seedNy * nny + seedNz * nnz;
        if (dotLocal >= cosNeighbor && dotSeed >= cosSeed) {
          visited[next] = 1;
          queue.push(next);
        }
      }
    }

    const nLen = Math.hypot(sumNx, sumNy, sumNz) || 1;
    const cWeight = Math.max(areaSum, 1e-12);
    rawClusters.push({
      faceIndices,
      area: areaSum,
      nx: sumNx / nLen,
      ny: sumNy / nLen,
      nz: sumNz / nLen,
      cx: sumCx / cWeight,
      cy: sumCy / cWeight,
      cz: sumCz / cWeight,
    });
  }

  rawClusters.sort((a, b) => b.area - a.area);

  const clusters: BridgeFacetCluster[] = rawClusters.map((c, id) => {
    for (const faceIndex of c.faceIndices) {
      faceClusterIds[faceIndex] = id;
    }
    return {
      id,
      faceIndices: c.faceIndices,
      area: c.area,
      normal: [c.nx, c.ny, c.nz],
      centroid: [c.cx, c.cy, c.cz],
    };
  });

  function createFacetGeometry(facetIndex: number): BufferGeometry {
    const out = new BufferGeometry();
    if (clusters.length === 0) return out;
    const safeIdx = ((Math.trunc(facetIndex) % clusters.length) + clusters.length) % clusters.length;
    const faces = clusters[safeIdx].faceIndices;
    const positions = new Float32Array(faces.length * 9);
    const outNormals = new Float32Array(faces.length * 9);
    const outUvs = uvAttr ? new Float32Array(faces.length * 6) : null;

    for (let f = 0; f < faces.length; f++) {
      const tri = faces[f];
      const nx = normals[tri * 3];
      const ny = normals[tri * 3 + 1];
      const nz = normals[tri * 3 + 2];
      for (let c = 0; c < 3; c++) {
        const vi = getVertexIndex(tri, c);
        const pOff = f * 9 + c * 3;
        positions[pOff] = posAttr.getX(vi);
        positions[pOff + 1] = posAttr.getY(vi);
        positions[pOff + 2] = posAttr.getZ(vi);
        outNormals[pOff] = nx;
        outNormals[pOff + 1] = ny;
        outNormals[pOff + 2] = nz;
        if (outUvs && uvAttr) {
          const uOff = f * 6 + c * 2;
          outUvs[uOff] = uvAttr.getX(vi);
          outUvs[uOff + 1] = uvAttr.getY(vi);
        }
      }
    }

    out.setAttribute("position", new BufferAttribute(positions, 3));
    out.setAttribute("normal", new BufferAttribute(outNormals, 3));
    if (outUvs) {
      out.setAttribute("uv", new BufferAttribute(outUvs, 2));
    }
    out.computeBoundingBox();
    out.computeBoundingSphere();
    return out;
  }

  function createFacetMesh(facetIndex: number, color = "#697d75"): Mesh {
    const facetGeo = createFacetGeometry(facetIndex);
    const material = new MeshPhysicalMaterial({
      color,
      roughness: 0.42,
      metalness: 0,
      clearcoat: 0.16,
      clearcoatRoughness: 0.34,
      envMapIntensity: 0.85,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new Mesh(facetGeo, material);
    mesh.name = "cmf_bridge_facet_accent";
    mesh.renderOrder = 3;
    return mesh;
  }

  return {
    clusterCount: clusters.length,
    faceClusterIds,
    clusters,
    createFacetGeometry,
    createFacetMesh,
  };
}
