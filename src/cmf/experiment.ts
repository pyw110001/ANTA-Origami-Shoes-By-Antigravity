import { Box3, Mesh, Vector3 } from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { disposeAssetScene, encodeGlb, loadCmfScene, verifyCmfAsset } from "./cmfAsset.ts";
import { isUpperRegion, readCmfManifest, type CmfAsset, type CmfRegion } from "./cmfProject.ts";
import { mountProceduralSoleOnUpper, type ProceduralSolePayload } from "./proceduralBridge.ts";

export type Experiment = Omit<ProceduralSolePayload, "parts">;
export type BoundExperiment = Experiment & { assetSha: string };

async function digest(bytes: ArrayBuffer) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

const names: Record<string, string> = {
  "outsole.rubber": "实验外底",
  "midsole.shell": "上下承托与端部",
  "midsole.folds": "参数化折壁",
  "midsole.window": "中央支撑带",
};

export async function verifyExperiment(asset: CmfAsset, record: BoundExperiment) {
  const { assetSha, ...data } = record;
  const id = await digest(new TextEncoder().encode(JSON.stringify(data)).buffer);
  if (
    assetSha !== asset.manifest.sha256 ||
    asset.manifest.source.sha256 !== id ||
    asset.manifest.revision !== "lab-" + id.slice(0, 16) ||
    asset.manifest.source.displacementMm !== record.travel ||
    !Number.isFinite(record.travel) ||
    record.travel < 0 ||
    record.travel > 8 ||
    (record.atssl && (!record.atssl.materialId || !Number.isFinite(record.atssl.energyReturnPct))) ||
    !["heel", "forefoot", "uniform", "sample"].includes(record.load)
  ) {
    throw new Error("实验记录与装配版本不符，请重新从结构验证挂载。");
  }
}

// Freeze the exact displayed assembly, including the transformed upper and its UV masks.
export async function createExperiment(base: CmfAsset, payload: ProceduralSolePayload) {
  const { parts, ...record } = payload;
  const sourceSha = await digest(new TextEncoder().encode(JSON.stringify(record)).buffer);
  const revision = "lab-" + sourceSha.slice(0, 16);
  const scene = await loadCmfScene(base);
  const group = mountProceduralSoleOnUpper(scene, parts);
  disposeAssetScene(scene);
  try {
    const regions: CmfRegion[] = [];
    group.traverse((node) => {
      if (!(node instanceof Mesh) || !node.userData.procedural) return;
      const id: string = node.userData.cmfRegion;
      regions.push({ id, nodes: [node.name], kind: "sole", label: names[id] });
    });
    regions.push(...base.manifest.regions.filter(isUpperRegion));
    const size = new Box3().setFromObject(group).getSize(new Vector3()).multiplyScalar(1000);
    const assembly = { ...base.manifest.assembly!, soleRevision: revision, soleSha256: sourceSha };
    const exporter = new GLTFExporter();
    exporter.register((writer) => ({
      afterParse() {
        const json = (writer as unknown as { json: { asset: { extras: unknown } } }).json;
        json.asset.extras = {
          geometryRevision: revision,
          upperGeometryRevision: assembly.upperRevision,
          soleGeometryRevision: revision,
          experimentSha256: sourceSha,
        };
      },
    }));
    const bytes = await exporter.parseAsync(group, { binary: true });
    if (!(bytes instanceof ArrayBuffer)) throw Error("无法生成实验整鞋。");
    const sha256 = await digest(bytes);
    const manifest = readCmfManifest({
      ...base.manifest,
      id: revision,
      revision,
      file: revision + ".glb",
      sha256,
      assembly,
      regions,
      dimensionsMm: { length: size.x, width: size.z, height: size.y },
      source: {
        file: "SUPER A · 参数化实验",
        sha256: sourceSha,
        variant: record.label,
        displacementMm: record.travel,
      },
    });
    const asset = { manifest, glbBase64: encodeGlb(bytes) };
    await verifyCmfAsset(asset);
    return { asset, experiment: { ...record, assetSha: sha256 } };
  } finally {
    disposeAssetScene(group);
  }
}
