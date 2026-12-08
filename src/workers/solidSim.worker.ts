import type { Point2 } from "../design.ts";
import {
  buildSolid,
  defaultBlock,
  makeSolidLoad,
  type SolidModel,
} from "../solid.ts";
import {
  MAX_TRAVEL,
  SOLID_PRESETS,
  TEST_TRAVEL,
  solidPreset,
  type LoadCase,
  type SolidDesign,
  type SolidPreset,
} from "../solidDesign.ts";
import {
  analyzeSolid,
  solidResult,
  type SolidLimit,
} from "../solidMotion.ts";
import type { SolidComparison } from "../SolidControls.tsx";

export const REST_LIMIT: SolidLimit = { safe: 0, at: 0, contact: null };

export interface SolidAnalyzeRequest {
  requestId: number;
  kind: "analyze";
  design: SolidDesign;
  loadKind: LoadCase;
  blockId: string | null;
  maxTravel?: number;
}

export interface SolidCompareRequest {
  requestId: number;
  kind: "compare";
  design: SolidDesign;
  loadKind: LoadCase;
  blockId: string | null;
  baseline: SolidDesign | null;
  testTravel?: number;
}

export type SolidSimRequest = SolidAnalyzeRequest | SolidCompareRequest;

export interface SolidSimResponse {
  requestId: number;
  limit: SolidLimit;
  comparable: SolidComparison[];
  elapsedMs: number;
  error?: string;
}

const MAX_MODEL_CACHE = 24;
const modelCache = new Map<string, SolidModel>();

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export function clearSolidModelCache() {
  modelCache.clear();
}

export function getSolidModelCacheSize(): number {
  return modelCache.size;
}

function getCachedSolidModel(design: SolidDesign): SolidModel {
  const key = JSON.stringify(design);
  const cached = modelCache.get(key);
  if (cached) {
    modelCache.delete(key);
    modelCache.set(key, cached);
    return cached;
  }
  const model = buildSolid(design);
  if (modelCache.size >= MAX_MODEL_CACHE) {
    const oldestKey = modelCache.keys().next().value;
    if (oldestKey !== undefined) modelCache.delete(oldestKey);
  }
  modelCache.set(key, model);
  return model;
}

function applyStock(preset: SolidPreset, design: SolidDesign): SolidDesign {
  return { ...solidPreset(preset, design.sole), stack: { ...design.stack } };
}

function assessDesign(
  design: SolidDesign,
  loadKind: LoadCase,
  preferredBlockId: string,
  station: Point2,
  testTravel: number,
  row: Pick<SolidComparison, "key" | "label" | "preset">,
): SolidComparison {
  try {
    const model = getCachedSolidModel(design);
    const matched = model.blocks.find(block => block.id === preferredBlockId);
    if (loadKind === "sample" && !matched) {
      throw new Error("此方案没有 " + preferredBlockId + " 试样。");
    }
    const load = makeSolidLoad(model, loadKind, matched ?? defaultBlock(model), station);
    const limit = analyzeSolid(model, load, testTravel);
    return { ...row, limit, result: solidResult(model, load, limit, testTravel) };
  } catch (error) {
    return {
      ...row,
      error: error instanceof Error ? error.message : "当前鞋形无法装配此模板。",
    };
  }
}

export function handleSolidSimRequest(request: SolidSimRequest): SolidSimResponse {
  const startedAt = nowMs();
  try {
    const model = getCachedSolidModel(request.design);
    const block = model.blocks.find(item => item.id === request.blockId) ?? defaultBlock(model);
    const load = makeSolidLoad(model, request.loadKind, block);

    if (request.kind === "analyze") {
      const horizon = request.maxTravel ?? MAX_TRAVEL;
      const limit = analyzeSolid(model, load, horizon);
      return {
        requestId: request.requestId,
        limit,
        comparable: [],
        elapsedMs: nowMs() - startedAt,
      };
    }

    const travel = request.testTravel ?? TEST_TRAVEL;
    const limit = analyzeSolid(model, load, travel);
    const currentResult = solidResult(model, load, limit, travel);
    const comparable: SolidComparison[] = SOLID_PRESETS.map(({ id, label }) =>
      assessDesign(applyStock(id, request.design), request.loadKind, block.id, load.center, travel, {
        key: id,
        label,
        preset: id,
      }),
    );
    if (request.baseline) {
      comparable.push(
        assessDesign(request.baseline, request.loadKind, block.id, load.center, travel, {
          key: "baseline",
          label: "自存基准",
        }),
      );
    }
    comparable.push({ key: "current", label: "当前方案", result: currentResult, limit });

    return {
      requestId: request.requestId,
      limit,
      comparable,
      elapsedMs: nowMs() - startedAt,
    };
  } catch (error) {
    return {
      requestId: request.requestId,
      limit: REST_LIMIT,
      comparable: [],
      elapsedMs: nowMs() - startedAt,
      error: error instanceof Error ? error.message : "实体接触求解失败。",
    };
  }
}

interface DedicatedWorkerScopeLike {
  onmessage: ((event: MessageEvent<SolidSimRequest>) => void) | null;
  postMessage: (message: SolidSimResponse) => void;
}

const isWorkerRuntime =
  typeof self !== "undefined" &&
  typeof window === "undefined" &&
  typeof document === "undefined" &&
  typeof (self as unknown as { postMessage?: unknown }).postMessage === "function";

if (isWorkerRuntime) {
  const workerScope = self as unknown as DedicatedWorkerScopeLike;
  workerScope.onmessage = (event: MessageEvent<SolidSimRequest>) => {
    workerScope.postMessage(handleSolidSimRequest(event.data));
  };
}
