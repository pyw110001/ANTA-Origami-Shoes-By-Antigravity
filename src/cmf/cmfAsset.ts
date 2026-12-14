import { Box3, Mesh, Vector3, type Group, type Material, type Texture } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  MAX_CMF_GLB_BYTES,
  isUpperRegion,
  readCmfManifest,
  type CmfAsset,
  type CmfLayer,
  type CmfManifest,
} from "./cmfProject.ts";

export interface CmfAssetWithUrl extends CmfAsset {
  glbUrl?: string;
}

interface MeshValidationMeta {
  faces: number;
  hasValidGeometry: boolean;
  hasValidUv1: boolean;
  hasMap: boolean;
  duplicate: boolean;
}

export interface CmfSceneCache {
  readonly key: string;
  readonly bytes: ArrayBuffer;
  readonly sha256: string;
  readonly declaredRevision?: string;
  readonly experimentSha?:string;
  readonly upperRevision?: string;
  readonly soleRevision?: string;
  readonly dimensionsMm: { length: number; width: number; height: number };
  readonly meshMeta: ReadonlyMap<string, MeshValidationMeta>;
  readonly template: Group;
  readonly sourceUrl?: string;
  sourceBase64?: string;
}

const ASSET_URL_BY_SHA256 = new Map<string, string>();
const GLB_BYTES_CACHE = new Map<string, Promise<ArrayBuffer>>();
const SCENE_CACHE = new Map<string, Promise<CmfSceneCache>>();
const SHARED_CACHE_RESOURCES = new WeakSet<object>();

export function registerCmfAssetUrl(sha256: string, url: string) {
  ASSET_URL_BY_SHA256.set(sha256, url);
}

export function getCmfAssetCacheSize(): number {
  return SCENE_CACHE.size;
}

export function clearCmfAssetCache() {
  const pending = [...SCENE_CACHE.values()];
  SCENE_CACHE.clear();
  GLB_BYTES_CACHE.clear();
  for (const promise of pending) {
    promise
      .then(entry => {
        disposeSceneForce(entry.template);
      })
      .catch(() => {});
  }
}

export function encodeGlb(bytes: ArrayBuffer): string {
  const buffer = new Uint8Array(bytes);
  const chunks: string[] = [];
  for (let offset = 0; offset < buffer.length; offset += 32768) {
    chunks.push(String.fromCharCode(...buffer.subarray(offset, offset + 32768)));
  }
  return btoa(chunks.join(""));
}

function decodeGlb(base64: string): ArrayBuffer {
  let decoded: string;
  try {
    decoded = atob(base64);
  } catch {
    throw new Error("存档中的 GLB 编码无效。");
  }
  if (decoded.length > MAX_CMF_GLB_BYTES) throw new Error("GLB 超过 16 MB，请先简化预览网格。");
  const bytes = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) {
    bytes[i] = decoded.charCodeAt(i);
  }
  return bytes.buffer;
}

function fetchGlbBytes(url: string): Promise<ArrayBuffer> {
  const existing = GLB_BYTES_CACHE.get(url);
  if (existing) return existing;
  const pending = (async () => {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`无法加载 GLB 资产 (${response.status})。`);
    }
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > MAX_CMF_GLB_BYTES) {
      throw new Error("GLB 超过 16 MB，请先简化预览网格。");
    }
    return bytes;
  })().catch(error => {
    if (GLB_BYTES_CACHE.get(url) === pending) GLB_BYTES_CACHE.delete(url);
    throw error;
  });
  GLB_BYTES_CACHE.set(url, pending);
  return pending;
}

function resolveAssetUrl(asset: CmfAsset): string | undefined {
  return (asset as CmfAssetWithUrl).glbUrl ?? ASSET_URL_BY_SHA256.get(asset.manifest.sha256);
}

function assetCacheKey(manifest: CmfManifest): string {
  return `${manifest.id}:${manifest.revision}:${manifest.sha256}`;
}

function readGlbHeader(bytes: ArrayBuffer) {
  if (bytes.byteLength < 28) throw new Error("GLB 文件不完整。");
  const data = new DataView(bytes);
  const jsonLength = data.getUint32(12, true);
  const validHeader = data.getUint32(0, true) === 0x46546c67 &&
    data.getUint32(4, true) === 2 && data.getUint32(8, true) === bytes.byteLength &&
    data.getUint32(16, true) === 0x4e4f534a && jsonLength <= bytes.byteLength - 20;
  if (!validHeader) throw new Error("请选择完整的 glTF 2.0 GLB 文件。");
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, jsonLength)));
  for (const entry of [...(json.buffers ?? []), ...(json.images ?? [])]) {
    if (entry.uri && (typeof entry.uri !== "string" || !entry.uri.startsWith("data:"))) {
      throw new Error("请把贴图和缓冲数据嵌入 GLB，以便离线打开。");
    }
  }
  return json;
}

export async function readCmfAsset(files: File[]): Promise<CmfAsset> {
  const glb = files.find(file => /\.glb$/i.test(file.name));
  const mapping = files.find(file => /\.json$/i.test(file.name));
  if (files.length !== 2 || !glb || !mapping) throw new Error("请同时选择一个 GLB 和对应的分区表 JSON。");
  if (glb.size > MAX_CMF_GLB_BYTES || mapping.size > 512 * 1024) throw new Error("CMF 资产文件过大。");
  const [bytes, json] = await Promise.all([glb.arrayBuffer(), mapping.text()]);
  const asset = { manifest: readCmfManifest(JSON.parse(json)), glbBase64: encodeGlb(bytes) };
  await verifyCmfAsset(asset);
  return asset;
}

function disposeSceneResources(scene: Group, skipShared: boolean) {
  const geometries = new Set<Mesh["geometry"]>();
  const materials = new Set<Material>();
  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    geometries.add(object.geometry);
    (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => materials.add(material));
  });
  const textures = new Set<Texture>();
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value && typeof value === "object" && (value as { isTexture?: unknown }).isTexture === true) {
        textures.add(value as Texture);
      }
    }
    if (!skipShared || !SHARED_CACHE_RESOURCES.has(material)) {
      material.dispose();
    }
  }
  for (const texture of textures) {
    if (!skipShared || !SHARED_CACHE_RESOURCES.has(texture)) {
      texture.dispose();
    }
  }
  for (const geometry of geometries) {
    if (!skipShared || !SHARED_CACHE_RESOURCES.has(geometry)) {
      geometry.dispose();
    }
  }
}

function disposeSceneForce(scene: Group) {
  disposeSceneResources(scene, false);
}

export function disposeAssetScene(scene: Group) {
  disposeSceneResources(scene, true);
}

function markSharedResources(scene: Group) {
  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    SHARED_CACHE_RESOURCES.add(object.geometry);
    const mats = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of mats) {
      for (const value of Object.values(material)) {
        if (value && typeof value === "object" && (value as { isTexture?: unknown }).isTexture === true) {
          SHARED_CACHE_RESOURCES.add(value);
        }
      }
    }
  });
}

function collectMeshMeta(scene: Group): Map<string, MeshValidationMeta> {
  const meshMeta = new Map<string, MeshValidationMeta>();
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const position = node.geometry.getAttribute("position");
    const uv = node.geometry.getAttribute("uv");
    const uv1 = node.geometry.getAttribute("uv1");
    const faces = (node.geometry.index?.count ?? position?.count ?? 0) / 3;
    const hasValidGeometry = Boolean(
      position && uv && uv.count === position.count && Number.isInteger(faces) && faces > 0,
    );
    const hasValidUv1 = Boolean(position && uv1 && uv1.count === position.count);
    const hasMap = !Array.isArray(node.material) && "map" in node.material && Boolean(node.material.map);
    const existing = meshMeta.get(node.name);
    meshMeta.set(node.name, {
      faces,
      hasValidGeometry,
      hasValidUv1,
      hasMap,
      duplicate: Boolean(existing),
    });
  });
  return meshMeta;
}

function buildNodeRegionMap(manifest: CmfManifest) {
  const nodeRegions = new Map<string, { id: string; upper: boolean; layer: CmfLayer }>();
  for (const region of manifest.regions) {
    const layers: [CmfLayer, string[] | undefined][] = [
      ["base", region.nodes],
      ["film", region.filmNodes],
      ["print", region.printNodes],
    ];
    for (const [layer, names] of layers) {
      for (const name of names ?? []) {
        nodeRegions.set(name, { id: region.id, upper: isUpperRegion(region), layer });
      }
    }
  }
  return nodeRegions;
}

function validateManifestAgainstCache(manifest: CmfManifest, entry: CmfSceneCache) {
  if(manifest.revision.startsWith("lab-") && entry.experimentSha!==manifest.source.sha256)
    throw Error("实验参数与装配记录不一致。");
  if (entry.declaredRevision !== undefined && entry.declaredRevision !== manifest.revision) {
    throw new Error("GLB 与分区表的几何版号不一致。");
  }
  if (
    manifest.assembly &&
    (entry.upperRevision !== manifest.assembly.upperRevision ||
      entry.soleRevision !== manifest.assembly.soleRevision)
  ) {
    throw new Error("整鞋 GLB 与分区表的鞋面或鞋底版号不一致。");
  }
  if (entry.sha256 !== manifest.sha256) {
    throw new Error("GLB 与分区表的校验值不一致。");
  }

  const nodeRegions = buildNodeRegionMap(manifest);
  const matched = new Set<string>();
  const counts = new Map<string, number>();

  for (const [name, meta] of entry.meshMeta.entries()) {
    const region = nodeRegions.get(name);
    if (!region || meta.duplicate || matched.has(name)) {
      throw new Error("分区表无法唯一对应网格 " + name);
    }
    if (!meta.hasValidGeometry) {
      throw new Error("网格缺少有效的三角面或 UV 坐标 " + name);
    }
    matched.add(name);
    if (region.upper && region.layer === "base" && !meta.hasValidUv1) {
      throw new Error("鞋面缺少工艺定位 UV " + name);
    }
    if (region.layer !== "base" && !meta.hasMap) {
      throw new Error("工艺节点缺少内嵌遮罩 " + name);
    }
    counts.set(region.id, (counts.get(region.id) ?? 0) + meta.faces);
  }

  if (matched.size !== nodeRegions.size) {
    throw new Error("GLB 缺少分区表指定的网格。");
  }
  for (const region of manifest.regions) {
    if (region.faceCount !== undefined && counts.get(region.id) !== region.faceCount) {
      throw new Error(region.label + "的三角面数量与分区表不一致。");
    }
  }

  const expected = manifest.dimensionsMm;
  const dims = entry.dimensionsMm;
  if (
    [dims.length - expected.length, dims.width - expected.width, dims.height - expected.height].some(
      difference => !Number.isFinite(difference) || Math.abs(difference) > 0.1,
    )
  ) {
    throw new Error("GLB 的长、宽或高与分区表相差超过 0.1 mm。");
  }

  return nodeRegions;
}

function cloneSceneFromCache(
  template: Group,
  nodeRegions: ReadonlyMap<string, { id: string; upper: boolean; layer: CmfLayer }>,
): Group {
  const cloned = template.clone(true);
  cloned.traverse(node => {
    if (!(node instanceof Mesh)) return;
    if (Array.isArray(node.material)) {
      node.material = node.material.map(material => material.clone());
    } else {
      node.material = node.material.clone();
    }
    const region = nodeRegions.get(node.name);
    if (region) {
      node.userData.cmfRegion = region.id;
      node.userData.cmfLayer = region.layer;
    }
  });
  return cloned;
}

async function parseAndVerifyGlb(
  manifest: CmfManifest,
  bytes: ArrayBuffer,
  source: { sourceBase64?: string; sourceUrl?: string },
): Promise<CmfSceneCache> {
  const header = readGlbHeader(bytes);
  if (manifest.revision.startsWith("lab-") && header.asset?.extras?.experimentSha256 !== manifest.source.sha256) {
    throw Error("实验参数与 GLB 校验不符。");
  }
  const declaredRevision = header.asset?.extras?.geometryRevision as string | undefined;
  const upperRevision = header.asset?.extras?.upperGeometryRevision as string | undefined;
  const soleRevision = header.asset?.extras?.soleGeometryRevision as string | undefined;

  if (declaredRevision !== undefined && declaredRevision !== manifest.revision) {
    throw new Error("GLB 与分区表的几何版号不一致。");
  }
  if (
    manifest.assembly &&
    (upperRevision !== manifest.assembly.upperRevision || soleRevision !== manifest.assembly.soleRevision)
  ) {
    throw new Error("整鞋 GLB 与分区表的鞋面或鞋底版号不一致。");
  }
  if (!globalThis.crypto?.subtle) {
    throw new Error("请通过离线 HTML、localhost 或 HTTPS 打开工作台以校验 GLB。");
  }
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  if (sha256 !== manifest.sha256) {
    throw new Error("GLB 与分区表的校验值不一致。");
  }

  const { scene } = await new GLTFLoader().parseAsync(bytes, "");
  try {
    const size = new Box3().setFromObject(scene).getSize(new Vector3()).multiplyScalar(1000);
    const entry: CmfSceneCache = {
      key: assetCacheKey(manifest),
      bytes,
      sha256,
      declaredRevision,
      experimentSha:header.asset?.extras?.experimentSha256,
      upperRevision,
      soleRevision,
      dimensionsMm: { length: size.x, width: size.z, height: size.y },
      meshMeta: collectMeshMeta(scene),
      template: scene,
      sourceUrl: source.sourceUrl,
      sourceBase64: source.sourceBase64,
    };
    validateManifestAgainstCache(manifest, entry);
    markSharedResources(scene);
    return entry;
  } catch (error) {
    disposeSceneForce(scene);
    throw error;
  }
}

async function resolveSceneCacheEntry(asset: CmfAsset): Promise<CmfSceneCache> {
  const manifest = asset.manifest;
  const key = assetCacheKey(manifest);
  const hasInlineBase64 = typeof asset.glbBase64 === "string" && asset.glbBase64.length > 0;
  const url = hasInlineBase64 ? undefined : resolveAssetUrl(asset);

  const cachedPromise = SCENE_CACHE.get(key);
  if (cachedPromise) {
    const entry = await cachedPromise;
    if (!hasInlineBase64) {
      if (url && entry.sourceUrl === url) {
        return entry;
      }
      if (!url) {
        throw new Error("存档中的 GLB 编码无效。");
      }
    } else {
      const knownBase64 = entry.sourceBase64 ?? (entry.sourceBase64 = encodeGlb(entry.bytes));
      if (knownBase64 === asset.glbBase64) {
        return entry;
      }
      // Caller supplied different bytes under the same manifest key: verify directly without trusting cache.
      return parseAndVerifyGlb(manifest, decodeGlb(asset.glbBase64), { sourceBase64: asset.glbBase64 });
    }
  }

  const pending = (async () => {
    if (hasInlineBase64) {
      const bytes = decodeGlb(asset.glbBase64);
      return parseAndVerifyGlb(manifest, bytes, { sourceBase64: asset.glbBase64 });
    }
    if (!url) {
      throw new Error("存档中的 GLB 编码无效。");
    }
    const bytes = await fetchGlbBytes(url);
    return parseAndVerifyGlb(manifest, bytes, { sourceUrl: url });
  })().catch(error => {
    if (SCENE_CACHE.get(key) === pending) SCENE_CACHE.delete(key);
    throw error;
  });

  SCENE_CACHE.set(key, pending);
  return pending;
}

function hydrateAssetBase64(asset: CmfAsset, entry: CmfSceneCache) {
  if (asset.glbBase64 || Object.isFrozen(asset)) return;
  try {
    asset.glbBase64 = entry.sourceBase64 ?? (entry.sourceBase64 = encodeGlb(entry.bytes));
  } catch {
    // Ignore read-only/frozen asset proxies.
  }
}

export async function ensureCmfAssetBase64(asset: CmfAsset): Promise<string> {
  if (asset.glbBase64) return asset.glbBase64;
  const entry = await resolveSceneCacheEntry(asset);
  const base64 = entry.sourceBase64 ?? (entry.sourceBase64 = encodeGlb(entry.bytes));
  hydrateAssetBase64(asset, entry);
  return base64;
}

export async function preloadCmfAsset(asset: CmfAsset): Promise<void> {
  const entry = await resolveSceneCacheEntry(asset);
  validateManifestAgainstCache(asset.manifest, entry);
  hydrateAssetBase64(asset, entry);
}

export async function loadCmfScene(asset: CmfAsset): Promise<Group> {
  const entry = await resolveSceneCacheEntry(asset);
  const nodeRegions = validateManifestAgainstCache(asset.manifest, entry);
  hydrateAssetBase64(asset, entry);
  return cloneSceneFromCache(entry.template, nodeRegions);
}

export async function verifyCmfAsset(asset: CmfAsset) {
  disposeAssetScene(await loadCmfScene(asset));
}


