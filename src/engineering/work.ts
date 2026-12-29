import { useEffect, useState } from "react";
import { loadCmfScene, disposeAssetScene } from "../cmf/cmfAsset.ts";
import { STUDIO_ENTRIES, STUDIO_WIDE } from "../cmf/cmfCatalog.ts";
import { studyFor, type StudyRecord } from "../study/registry.ts";
import { getLanguage } from "../i18n.ts";
import type { Drawing, Part, View, Station, Section } from "./geometry.ts";
import { readParts } from "./parts.ts";
import WorkerCtor from "./projection.worker.ts?worker&inline";
import type { Status } from "./model.ts";

export const tr = (cn: string, en: string) => (getLanguage() === "zh" ? cn : en);
export function viewName(v: View) {
  return { outer: tr("外侧", "Lateral"), bottom: tr("底面", "Bottom"), inner: tr("内侧", "Medial") }[v];
}
export const statusName = (v: Status) =>
  ({ open: tr("待确认", "Open"), changed: tr("已修改", "Revised"), checked: tr("已复核", "Checked") })[v];
export const options = [
  STUDIO_ENTRIES[0].asset,
  STUDIO_WIDE,
  STUDIO_ENTRIES[1].asset,
  STUDIO_ENTRIES[2].asset,
].map((asset) => ({ asset, record: studyFor(asset.manifest)! }));
export type Model = (typeof options)[number];
export type CutsResult = Record<Station, Section>;
export function modelName(r: StudyRecord) {
  return (
    {
      waterbomb: tr("水雷折", "Waterbomb"),
      miura: tr("三浦折", "Miura"),
      yoshimura: tr("吉村折", "Yoshimura"),
    }[r.family] + (r.wide ? " · 1.12×" : "")
  );
}
export const modelById = (id: string) => options.find((m) => m.record.sha256 === id)!;
export interface DrawingData {
  parts: Part[];
  drawing: Drawing;
  sha: string;
}
const cache = new Map<string, Promise<DrawingData>>();
async function build(model: Model): Promise<DrawingData> {
  const scene = await loadCmfScene(model.asset);
  try {
    const parts = readParts(scene, model.record);
    const drawing = await new Promise<Drawing>((resolve, reject) => {
      const w = new WorkerCtor();
      w.onmessage = (e) => {
        w.terminate();
        resolve(e.data);
      };
      w.onerror = (e) => {
        e.preventDefault();
        w.terminate();
        reject(e.error || Error(e.message));
      };
      w.postMessage(parts);
    }).catch(async () => {
      // A restrictive host may disable all workers. Keep the identical
      // analytic projection available instead of a screenshot fallback.
      return (await import("./projection.ts")).threeViews(parts);
    });
    return { drawing, parts, sha: model.record.sha256 };
  } finally {
    disposeAssetScene(scene);
  }
}
export function useDrawing(model?: Model) {
  const [data, setData] = useState<DrawingData>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!model) return;
    let current = true;
    const key = model.record.sha256;
    setError("");
    if (!cache.has(key)) cache.set(key, build(model));
    cache
      .get(key)!
      .then((d) => {
        if (current) setData(d);
      })
      .catch((e) => {
        cache.delete(key);
        if (current) setError(String(e));
      });
    return () => {
      current = false;
    };
  }, [model]);
  return { data: data?.sha === model?.record.sha256 ? data : undefined, error };
}
