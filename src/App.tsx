import { useEffect, useRef, useState } from "react";
import { makePreset } from "./connectedDesign.ts";
import { buildSheet } from "./connected.ts";
import { readWorkbenchScheme, writeWorkbenchProject, type WorkbenchScheme } from "./connectedFiles.ts";
import { ConnectedWorkbench } from "./ConnectedWorkbench.tsx";
import type { SoleSettings } from "./design.ts";
import { download, type Scheme } from "./files.ts";
import { LegacyWorkbench } from "./LegacyWorkbench.tsx";
import { creaseDraft, newProject, solidDraft, type CreaseDraft, type SolidDraft } from "./project.ts";
import { buildSolid } from "./solid.ts";
import { solidPreset } from "./solidDesign.ts";
import { SolidWorkbench } from "./SolidWorkbench.tsx";
import type { Notice, WorkbenchBindings, WorkbenchStage } from "./WorkbenchShell.tsx";
import { CmfWorkbench } from "./cmf/CmfWorkbench.tsx";
import { verifyCmfAsset } from "./cmf/cmfAsset.ts";
import {
  isCmfProject,
  newCmfProject,
  readCmfProject,
  shoeFold,
  type CmfAsset,
  type CmfProject,
  type JourneyStep,
  type ShoeFold,
} from "./cmf/cmfProject.ts";
import { CMF_ASSEMBLIES, FOLD_ENTRIES, WIDE_WATERBOMB } from "./cmf/cmfCatalog.ts";
import type { ProceduralSolePayload } from "./cmf/proceduralBridge.ts";
import { JourneyWorkbench } from "./journey/JourneyWorkbench.tsx";
import { findTrace, journeyDraftKey, locateJourney } from "./journey/journeyData.ts";
import { DURATION_MED, EASE_OUT, gsap, useGSAP } from "./motion/gsapSetup.ts";

export type WaterbombOpening = "nominal" | "wide";

function openingForAsset(asset: CmfAsset): WaterbombOpening {
  return asset.manifest.revision === WIDE_WATERBOMB.manifest.revision ? "wide" : "nominal";
}

export default function App() {
  const [project, setProject] = useState(newProject);
  const [cmf, setCmf] = useState(() => locateJourney(newCmfProject(FOLD_ENTRIES[0].asset), "sketch"));
  const cmfDrafts = useRef(new Map<string, CmfProject>());
  const lastJourneyAsset = useRef(FOLD_ENTRIES[0].asset);
  const stageHostRef = useRef<HTMLDivElement>(null);

  const [stage, setStage] = useState<WorkbenchStage | "legacy">("journey");
  const [focusRegion, setFocusRegion] = useState<string | undefined>(
    () => findTrace(FOLD_ENTRIES[0].asset.manifest)?.feature.editorRegion,
  );
  const [editorEntry, setEditorEntry] = useState(0);
  const [legacy, setLegacy] = useState<{ id: number; scheme: Scheme } | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [proceduralSole, setProceduralSole] = useState<{
    payload: ProceduralSolePayload;
    revision: number;
  } | null>(null);

  const trace = findTrace(cmf.asset.manifest);
  const activeFold: ShoeFold = shoeFold(cmf.asset.manifest) ?? cmf.journey?.fold ?? "waterbomb";
  const waterbombOpening: WaterbombOpening = openingForAsset(
    activeFold === "waterbomb"
      ? cmf.asset
      : cmfDrafts.current.get("waterbomb-opening")?.asset ?? FOLD_ENTRIES[0].asset,
  );

  // Resolve a focusRegion guaranteed to exist on the active manifest, falling back to trace default.
  const resolvedFocusRegion =
    (cmf.journey?.editorRegion && cmf.asset.manifest.regions.some(r => r.id === cmf.journey?.editorRegion)
      ? cmf.journey.editorRegion
      : undefined) ??
    (focusRegion && cmf.asset.manifest.regions.some(r => r.id === focusRegion) ? focusRegion : undefined) ??
    trace?.feature.editorRegion;

  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = window.setTimeout(() => setNotice(null), 3400);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    cmfDrafts.current.set(journeyDraftKey(cmf.asset), cmf);
    if (cmf.journey) lastJourneyAsset.current = cmf.asset;
  }, [cmf]);

  // Smooth compositor-only GSAP stage transition wrapper around workspace content (never transforms fixed overlays)
  useGSAP(
    () => {
      const host = stageHostRef.current;
      if (!host) return;
      const targets = host.querySelectorAll<HTMLElement>(".workspace > *");
      if (!targets.length) return;

      const mm = gsap.matchMedia();
      mm.add(
        { reduceMotion: "(prefers-reduced-motion: reduce)" },
        (context) => {
          const reduceMotion = Boolean(context.conditions?.reduceMotion);
          if (reduceMotion) {
            gsap.set(targets, { opacity: 1, y: 0, clearProps: "transform,opacity" });
            return;
          }
          gsap.fromTo(
            targets,
            { opacity: 0, y: 6 },
            {
              opacity: 1,
              y: 0,
              duration: DURATION_MED * 0.72,
              stagger: 0.04,
              ease: EASE_OUT,
              clearProps: "transform,opacity",
            },
          );
        },
        host,
      );

      return () => {
        mm.revert();
      };
    },
    { scope: stageHostRef, dependencies: [stage], revertOnUpdate: true },
  );

  function selectGeometry(asset: CmfAsset, step: JourneyStep, editing = false) {
    const key = journeyDraftKey(asset);
    const draft = key === journeyDraftKey(cmf.asset) ? cmf : cmfDrafts.current.get(key) ?? newCmfProject(asset);
    const nextTrace = findTrace(asset.manifest);
    setFocusRegion(draft.journey?.editorRegion ?? nextTrace?.feature.editorRegion);
    setCmf(locateJourney({ ...draft, asset, view: editing ? cmf.view : draft.view }, step, editing));
  }

  function chooseFold(asset: CmfAsset) {
    const key = journeyDraftKey(asset);
    if (journeyDraftKey(cmf.asset) === key) return;
    // Preserve selected waterbombOpening when switching back to waterbomb
    const chosen = cmfDrafts.current.get(key)?.asset ?? asset;
    selectGeometry(chosen, stage === "cmf" ? "cmf" : "sketch", stage === "cmf");
  }

  function editCrease(change: Partial<CreaseDraft>) {
    setProject(current => ({ ...current, crease: { ...current.crease, ...change } }));
  }

  function editSolid(change: Partial<SolidDraft>) {
    setProject(current => ({ ...current, solid: { ...current.solid, ...change } }));
  }

  function select(next: WorkbenchStage) {
    setLegacy(null);
    if (next === "journey") {
      const asset = cmf.journey ? cmf.asset : lastJourneyAsset.current;
      const draft = cmf.journey ? cmf : cmfDrafts.current.get(journeyDraftKey(asset));
      selectGeometry(draft?.asset ?? asset, draft?.journey?.step ?? "sketch");
    }
    if (next === "cmf" && stage !== "cmf" && cmf.journey) {
      setFocusRegion(current => current ?? trace?.feature.editorRegion);
      setCmf(current => locateJourney(current, "cmf", true));
    }
    if (next === "crease" || next === "solid") {
      setProject(current => (current.activeStage === next ? current : { ...current, activeStage: next }));
    }
    setStage(next);
  }

  function handleSendToCmf(payload: ProceduralSolePayload) {
    setProceduralSole(prev => ({ payload, revision: (prev?.revision ?? 0) + 1 }));
    setLegacy(null);
    // Ensure CMF project carries a v2 whole-shoe manifest (super-a-upper-wb-01) so upper & sole regions align cleanly
    if (cmf.asset.manifest.version !== 2) {
      selectGeometry(FOLD_ENTRIES[0].asset, "cmf", true);
    } else if (cmf.journey) {
      setFocusRegion(current => current ?? trace?.feature.editorRegion);
      setCmf(current => locateJourney(current, "cmf", true));
    }
    setStage("cmf");
    setNotice({ text: "已将当前参数化中底挂载至 SUPER A 鞋面" });
  }

  async function openFile(source: string, name: string, current: () => boolean) {
    let value: unknown;
    try {
      value = JSON.parse(source);
    } catch {
      throw new Error("请打开有效的工作台方案 JSON。");
    }
    if (isCmfProject(value)) {
      const loaded = readCmfProject(value);
      const loadedTrace = findTrace(loaded.asset.manifest);
      if (loaded.journey && (loadedTrace?.feature.id !== loaded.journey.feature || loadedTrace.fold !== loaded.journey.fold)) {
        throw new Error("此存档的设计演进位置与 GLB 版号或校验值不匹配。");
      }
      await verifyCmfAsset(loaded.asset);
      if (!current()) return;
      setCmf(loaded);
      setFocusRegion(loaded.journey?.editorRegion ?? loadedTrace?.feature.editorRegion);
      setLegacy(null);
      setEditorEntry(entry => entry + 1);
      setStage(loaded.journey && !loaded.journey.editing ? "journey" : "cmf");
      setNotice({ text: "已打开 " + name });
    } else if (current()) {
      open(readWorkbenchScheme(source), name);
    }
  }

  function open(scheme: WorkbenchScheme, name: string) {
    if (scheme.version === 1) {
      setLegacy(current => ({ id: (current?.id ?? 0) + 1, scheme: scheme.data }));
      setStage("legacy");
    } else {
      if (scheme.version === 2 || scheme.version === 4) {
        const c = scheme.version === 2 ? scheme.data : scheme.data.crease;
        buildSheet(c.design);
        if (c.baseline) buildSheet(c.baseline);
      }
      if (scheme.version === 3 || scheme.version === 4) {
        const s = scheme.version === 3 ? scheme.data : scheme.data.solid;
        buildSolid(s.design);
        if (s.baseline) buildSolid(s.baseline);
      }
      if (scheme.version === 4) setProject(scheme.data);
      if (scheme.version === 2) setProject(current => ({ ...current, activeStage: "crease", crease: creaseDraft(scheme.data) }));
      if (scheme.version === 3) setProject(current => ({ ...current, activeStage: "solid", solid: solidDraft(scheme.data) }));
      setLegacy(null);
      setStage(scheme.version === 4 ? scheme.data.activeStage : scheme.version === 2 ? "crease" : "solid");
    }
    setNotice({ text: "已打开 " + name });
  }

  function sync() {
    const target = project.activeStage === "solid" ? "折纸草图" : "实体调校";
    try {
      if (project.activeStage === "solid") {
        const design = { ...project.crease.design, sole: { ...project.solid.design.sole } };
        buildSheet(design);
        editCrease({ design });
      } else {
        const design = { ...project.solid.design, sole: { ...project.crease.design.sole } };
        buildSolid(design);
        editSolid({ design });
      }
      setNotice({ text: "鞋底长、宽和留边已同步至" + target + "。" });
    } catch (error) {
      setNotice({ error: true, text: target + "同步失败。" + (error instanceof Error ? error.message : "该鞋形无法装配。") });
    }
  }

  function legacyToSolid(sole: SoleSettings) {
    const stock = solidPreset("staggered", sole);
    let issue = "";
    for (const perSide of [7, 6, 5]) {
      const design = { ...stock, perSide };
      try {
        buildSolid(design);
        const draft = solidDraft({ design, baseline: null, displacement: 0, load: "uniform", selected: null });
        setProject(current => ({ ...current, activeStage: "solid", solid: draft }));
        setLegacy(null);
        setStage("solid");
        setNotice({ text: "已沿用原鞋底长宽与留边，在实体调校生成每侧 " + perSide + " 块的样件。" });
        return;
      } catch (error) {
        if (error instanceof Error) issue = error.message;
      }
    }
    setNotice({ error: true, text: "沿用当前鞋形时安装空间不足。" + issue });
  }

  const bindings: WorkbenchBindings = {
    notice,
    setNotice,
    onLoad: openFile,
    stages: { active: stage, select, sync },
    onProjectSave: () => {
      download("water-bomb-project-v4.json", writeWorkbenchProject(project), "application/json");
      setNotice({ text: "已保存折纸草图与实体调校两个阶段。" });
    },
  };

  let activeWorkspace;
  if (stage === "journey" && trace && cmf.journey) {
    activeWorkspace = (
      <JourneyWorkbench
        project={cmf}
        trace={trace}
        bindings={bindings}
        onFold={chooseFold}
        onGeometry={asset => selectGeometry(asset, cmf.journey?.step ?? "sketch")}
        onStep={step => setCmf(current => locateJourney(current, step))}
        onVariant={variant => setCmf(current => (current.journey ? { ...current, journey: { ...current.journey, variant } } : current))}
        onEdit={() => {
          setFocusRegion(resolvedFocusRegion);
          setCmf(current => locateJourney({ ...current, view: "lateral" }, "cmf", true));
          setStage("cmf");
        }}
      />
    );
  } else if (stage === "cmf") {
    activeWorkspace = (
      <CmfWorkbench
        key={editorEntry}
        project={cmf}
        onProject={setCmf}
        bindings={bindings}
        assemblies={CMF_ASSEMBLIES}
        forms={FOLD_ENTRIES}
        onChooseForm={chooseFold}
        initialRegion={resolvedFocusRegion}
        initialVariant={cmf.journey?.variant}
        proceduralSole={proceduralSole?.payload ?? null}
        proceduralRevision={proceduralSole?.revision ?? 0}
      />
    );
  } else if (legacy) {
    activeWorkspace = (
      <LegacyWorkbench
        key={legacy.id}
        initial={legacy.scheme}
        bindings={bindings}
        onSolid={legacyToSolid}
        onUpgrade={sole => {
          const design = makePreset("uniform", sole);
          setProject(current => ({ ...current, activeStage: "crease", crease: creaseDraft({ design, baseline: null, displacement: 0 }) }));
          setLegacy(null);
          setStage("crease");
          setNotice({ text: "已沿用原鞋底尺寸，打开折纸草图。" });
        }}
      />
    );
  } else {
    activeWorkspace =
      project.activeStage === "crease" ? (
        <ConnectedWorkbench draft={project.crease} onDraft={editCrease} bindings={bindings} />
      ) : (
        <SolidWorkbench
          draft={project.solid}
          onDraft={editSolid}
          bindings={bindings}
          onSendToCmf={handleSendToCmf}
        />
      );
  }

  return (
    <div
      ref={stageHostRef}
      className="stage-transition-host"
      data-stage={stage}
      data-fold={activeFold}
      data-opening={waterbombOpening}
      data-focus-region={resolvedFocusRegion ?? ""}
    >
      {activeWorkspace}
    </div>
  );
}
