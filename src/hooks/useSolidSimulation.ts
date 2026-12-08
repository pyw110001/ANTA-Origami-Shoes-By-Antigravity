import { useEffect, useMemo, useRef, useState } from "react";
import { MAX_TRAVEL, TEST_TRAVEL, type LoadCase, type SolidDesign } from "../solidDesign.ts";
import type { SolidLimit } from "../solidMotion.ts";
import type { SolidComparison } from "../SolidControls.tsx";
import {
  REST_LIMIT,
  handleSolidSimRequest,
  type SolidSimRequest,
  type SolidSimResponse,
} from "../workers/solidSim.worker.ts";

export { REST_LIMIT };

export interface UseSolidSimulationOptions {
  enabled: boolean;
  kind: "analyze" | "compare";
  design: SolidDesign;
  loadKind: LoadCase;
  blockId: string | null;
  baseline?: SolidDesign | null;
  maxTravel?: number;
  testTravel?: number;
}

export interface SolidSimulationState {
  limit: SolidLimit;
  comparable: SolidComparison[];
  solving: boolean;
  elapsedMs: number;
  error?: string;
}

const IDLE_STATE: SolidSimulationState = {
  limit: REST_LIMIT,
  comparable: [],
  solving: false,
  elapsedMs: 0,
};

export function useSolidSimulation({
  enabled,
  kind,
  design,
  loadKind,
  blockId,
  baseline = null,
  maxTravel = MAX_TRAVEL,
  testTravel = TEST_TRAVEL,
}: UseSolidSimulationOptions): SolidSimulationState {
  const workerRef = useRef<Worker | null>(null);
  const workerDisabledRef = useRef(false);
  const requestIdRef = useRef(0);
  const inputsRef = useRef({ design, baseline });
  inputsRef.current = { design, baseline };

  const designKey = useMemo(() => JSON.stringify(design), [design]);
  const baselineKey = useMemo(() => (baseline ? JSON.stringify(baseline) : ""), [baseline]);

  const [state, setState] = useState<SolidSimulationState>(IDLE_STATE);

  useEffect(() => {
    return () => {
      requestIdRef.current++;
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const requestId = ++requestIdRef.current;

    if (!enabled) {
      setState(IDLE_STATE);
      return;
    }

    const { design: activeDesign, baseline: activeBaseline } = inputsRef.current;
    const request: SolidSimRequest =
      kind === "compare"
        ? {
            requestId,
            kind: "compare",
            design: activeDesign,
            loadKind,
            blockId,
            baseline: activeBaseline,
            testTravel,
          }
        : {
            requestId,
            kind: "analyze",
            design: activeDesign,
            loadKind,
            blockId,
            maxTravel,
          };

    const runSyncFallback = () => {
      if (requestId !== requestIdRef.current) return;
      const response = handleSolidSimRequest(request);
      if (requestId !== requestIdRef.current) return;
      setState({
        limit: response.limit,
        comparable: response.comparable,
        solving: false,
        elapsedMs: response.elapsedMs,
        error: response.error,
      });
    };

    const getWorker = (): Worker | null => {
      if (workerDisabledRef.current || typeof Worker === "undefined") return null;
      if (workerRef.current) return workerRef.current;
      try {
        const instance = new Worker(
          new URL("../workers/solidSim.worker.ts", import.meta.url),
          { type: "module" },
        );
        workerRef.current = instance;
        return instance;
      } catch {
        workerDisabledRef.current = true;
        return null;
      }
    };

    const worker = getWorker();
    if (!worker) {
      runSyncFallback();
      return;
    }

    const onMessage = (event: MessageEvent<SolidSimResponse>) => {
      const response = event.data;
      if (response.requestId !== requestIdRef.current) return;
      setState({
        limit: response.limit,
        comparable: response.comparable,
        solving: false,
        elapsedMs: response.elapsedMs,
        error: response.error,
      });
    };

    const onError = () => {
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
      workerDisabledRef.current = true;
      runSyncFallback();
    };

    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    setState(prev => ({ ...prev, solving: true, error: undefined }));

    try {
      worker.postMessage(request);
    } catch {
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
      onError();
      return;
    }

    return () => {
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
    };
  }, [enabled, kind, designKey, loadKind, blockId, baselineKey, maxTravel, testTravel]);

  return enabled ? state : IDLE_STATE;
}
