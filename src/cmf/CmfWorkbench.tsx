import {OriginButton} from "../study/Origins.tsx";
import { studyFor } from "../study/registry.ts";
import {designName} from "./cmfProject.ts";
import { uiText, getLanguage } from "../i18n.ts";
import {DesignRail,RangeHint,Samples,Tasks} from "./DesignRail.tsx";
import { Drawer, Lens, Menu } from "../StudioControls.tsx";
import { editionName, foldRegion, foldRows, foldZones, paintZone, studioEdition, type FoldZone } from "./foldColors.ts";
import {freeze,sampleState,seriesOf} from "../portfolio.ts";
import { useEffect, useRef, useState, type ChangeEvent, type Dispatch, type SetStateAction } from "react";
import {
  ArrowLeftRight, ArrowRight, Bookmark, ChevronLeft, ChevronRight, Check, Copy, Download,
  FileSpreadsheet, FileUp, Layers, ChevronDown, Maximize, Minimize, Plus,
  SlidersHorizontal, Printer, Redo2, Table2, Undo2, X, ScanSearch,
} from "lucide-react";
import { download } from "../files.ts";
import { WorkbenchShell, type WorkbenchBindings } from "../WorkbenchShell.tsx";
import {
  DURATION_FAST, EASE_OUT, Flip, gsap, prefersReducedMotion, useGSAP, useStageEnter,
  type CmfRevealStage,
} from "../motion/gsapSetup.ts";
import {
  AnimatedPanel, FlipTabs, GlareSwatch,
  type FlipTabItem,
} from "../ui/bits/index.ts";
import { disposeAssetScene, loadCmfScene, readCmfAsset } from "./cmfAsset.ts";
import {
  CMF_PALETTE_PRESETS, DEFAULT_BRIDGE_FACET_COLOR, FINISHES, FOLD_NAMES, KNIT_PRESETS,
  MATERIALS, UPPER_PATTERNS, VARIANT_IDS, applyPalettePreset, attachSuperA, canAttachSuperA,
  defaultPatternRecipe, findPalettePreset, foldRegionLabel, isUpperRegion,
  newCmfProject, shoeFold, variantTitle, reviseRecipe,
  type BridgeFacetAccentOptions, type CmfAsset, type CmfAssignment, type CmfPaletteCategory,
  type CmfPalettePresetId, type CmfPatternRecipe, type CmfProject, type CmfRegion, type CmfVariant,
  type FinishPreset, type MaterialPreset, type UpperPatternId, type VariantId,
} from "./cmfProject.ts";
import { createCmfViewer, type CmfViewer } from "./cmfViewer.ts";
import { activeExperiment, reviewCsv, geometryTitle, draftKey, emptyReview } from "../review.ts";
import { openingAsset, type FoldEntry } from "./cmfCatalog.ts";
import "./cmf.css";

const REVEAL_STAGES: readonly { id: CmfRevealStage; label: string }[] = [
  { id: "sketch", label: "线框" },
  { id: "solid", label: "素模" },
  { id: "cmf", label: "CMF" },
] as const;

const FINISH_OPTIONS: readonly { id: FinishPreset; label: string }[] = [
  { id: "matte", label: "哑光" },
  { id: "satin", label: "缎面" },
  { id: "gloss", label: "光面" },
  { id: "frosted", label: "磨砂半透" },
] as const;

const PATTERN_OPTIONS: readonly { id: UpperPatternId; label: string; desc: string }[] = (
  Object.keys(UPPER_PATTERNS) as UpperPatternId[]
).map(id => ({ id, label: UPPER_PATTERNS[id].label, desc: UPPER_PATTERNS[id].desc }));

type InspectorTab = "presets" | "appearance" | "craft" | "tasks";
type PresetFilter = "all" | CmfPaletteCategory;

const INSPECTOR_TABS: readonly FlipTabItem[] = [
  { id: "presets", label: "预设库", badge: `(${CMF_PALETTE_PRESETS.length})` },
  { id: "appearance", label: "材质外观" },
  { id: "craft", label: "工艺" },
  { id: "tasks", label: "打样" },
] as const;

const PRESET_FILTERS: readonly { id: PresetFilter; label: string }[] = [
  { id: "all", label: `全部 ${CMF_PALETTE_PRESETS.length}` },
  { id: "selected", label: "轻跑" },
  { id: "commuter", label: "通勤" },
  { id: "racing", label: "实验概念" },
] as const;

const MAX_HISTORY = 40;

function cloneVariants(variants: Record<VariantId, CmfVariant>): Record<VariantId, CmfVariant> {
  return structuredClone(variants);
}

function finishShortLabel(finish: FinishPreset): string {
  return FINISH_OPTIONS.find(item => item.id === finish)?.label ?? FINISHES[finish].label;
}

function ColorInput({ color, onChange, label = "颜色" }: {
  color: string; onChange: (color: string) => void; label?: string;
}) {
  const [draft, setDraft] = useState({ fromColor: color, value: color });
  const text = draft.fromColor === color ? draft.value : color;
  return <div className="cmf-color">
    <label className="cmf-swatch-trigger" style={{ background: color }} title={uiText("选取" + label)}>
      <input type="color" aria-label={uiText("选取" + label)} value={color} onChange={event => {
        const value = event.target.value;
        setDraft({ fromColor: value, value });
        onChange(value);
      }}/>
    </label>
    <input aria-label={uiText(label + " HEX")} maxLength={7} spellCheck={false} value={text.toUpperCase()}
      onChange={event => {
        const value = event.target.value;
        const valid = /^#[a-f\d]{6}$/i.test(value);
        setDraft({ fromColor: valid ? value.toLowerCase() : color, value });
        if (valid) onChange(value.toLowerCase());
      }} onBlur={() => setDraft({ fromColor: color, value: color })} />
  </div>;
}

function firstRegion(regions: CmfRegion[]) {
  return regions.find(item => item.id === "midsole.folds" || item.id === "midsole.heel")
    ?? regions.find(isUpperRegion)
    ?? regions[0];
}

function Slider({ label, value, onChange, min = 0, max = 1, step = 0.01, display }: {
  label: string; value: number; onChange: (number: number) => void;
  min?: number; max?: number; step?: number; display?: string;
}) {
  return <label className="cmf-field cmf-range">
    <span>{uiText(label)}<output>{uiText(display ?? Math.round(value * 100) + "%")}</output></span>
    <input type="range" aria-label={uiText(label)} min={min} max={max} step={step} value={value}
      onChange={event => onChange(event.target.valueAsNumber)} />
  </label>;
}

function ProcessToggle({ enabled, label, onChange }: {
  enabled: boolean; label: string; onChange: (enabled: boolean) => void;
}) {
  return <label className="cmf-process-toggle">
    <input type="checkbox" checked={enabled} onChange={event => onChange(event.target.checked)} />
    <span>{uiText(label)}</span>
  </label>;
}

export function CmfWorkbench({
  project,
  onProject,
  bindings,
  assemblies,
  forms,
  onChooseForm,

}: {
  project: CmfProject;
  onProject: Dispatch<SetStateAction<CmfProject>>;
  bindings: WorkbenchBindings;
  assemblies: readonly CmfAsset[];
  forms: readonly FoldEntry[];
  onChooseForm: (asset: CmfAsset) => void;
}) {
  const flow=bindings.flow;
  const {lighting}=flow;
  const selection={variant:flow.variant,region:flow.region};
  const [split,setSplit]=useState<number|null>(null);
  const [differences,setDifferences]=useState(false);
  const [expanded,setExpanded]=useState(false);

  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("appearance");
  const [presetFilter, setPresetFilter] = useState<PresetFilter>("all");
  const [revealStage, setRevealStage] = useState<CmfRevealStage>("cmf");

  const [importing, setImporting] = useState(false);
  const [compareForms,setCompareForms]=useState(false);

  const [solo,setSolo]=useState(true),[rail,setRail]=useState(false),[macro,setMacro]=useState(false);
  const [inspecting,setInspecting]=useState(false);
  const [editing,setEditing]=useState(Boolean(flow.feature));
  const [quick,setQuick]=useState(0);
  const [local,setLocal]=useState(()=>{
    const z=foldZones(project.asset.manifest).find(z=>z.feature===flow.feature);
    return z&&project.variants[flow.variant].foldColors?.[z.id]?z.id:"";
  });
  const [clearParts,setClearParts]=useState(false);
  const [localized,setLocalized]=useState(false);
  const beforeMacro=useRef<ReturnType<CmfViewer["capturePose"]>>(undefined);
  const bridgeAccent:BridgeFacetAccentOptions=project.variants[flow.variant].bridge??{enabled:false,facetIndex:0,color:DEFAULT_BRIDGE_FACET_COLOR};
  function setBridgeAccent(fn:(b:BridgeFacetAccentOptions)=>BridgeFacetAccentOptions){change({...recipe,bridge:fn(bridgeAccent)})}

  const [bridgeFacetCount, setBridgeFacetCount] = useState(0);
  const dustShield=flow.review.shield;
  const shieldA=!!flow.book.drafts[draftKey(project,"A")]?.shield;
  const shieldB=!!flow.book.drafts[draftKey(project,"B")]?.shield;
  const forceFlow=flow.forceFlow;
  const [techPackSheet, setTechPackSheet] = useState<{ url: string; blob: Blob } | null>(null);
  const [state, setState] = useState<{ key: string; error?: string } | null>(null);
  const [history, setHistory] = useState<{
    assetSha: string;
    past: ReturnType<typeof historySnapshot>[];
    future: ReturnType<typeof historySnapshot>[];
  }>(() => ({ assetSha: project.asset.manifest.sha256, past: [], future: [] }));

  const workbenchRef = useRef<HTMLDivElement>(null);
  const revealBarRef = useRef<HTMLDivElement>(null);
  const variantSwitchRef = useRef<HTMLDivElement>(null);
  const bomDialogRef = useRef<HTMLDialogElement>(null);
  const techPackDialogRef = useRef<HTMLDialogElement>(null);
  const revealFlipRef = useRef<Flip.FlipState | null>(null);
  const variantFlipRef = useRef<Flip.FlipState | null>(null);
  const lastHistoryPushRef = useRef<{ key: string; at: number }>({ key: "", at: 0 });

  const viewport = useRef<HTMLDivElement>(null);
  const viewer = useRef<CmfViewer | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const importRequest = useRef(0);
  const current = useRef(project);
  current.current = project;
  const displaySettings = useRef({ revealStage, lighting, bridgeAccent, shieldA, shieldB, forceFlow });
  displaySettings.current = { revealStage, lighting, bridgeAccent, shieldA, shieldB, forceFlow };
  const handlersRef = useRef({
    pick: (_variant: VariantId, _region: string, _zone?:FoldZone) => {},
    blank: () => {},
    undo: () => {},
    redo: () => {},
  });

  const { asset } = project;
  const { manifest } = asset;
  const { length, width, height } = manifest.dimensionsMm;
  const whole = manifest.version === 2;
  const fold = shoeFold(manifest);
  const proceduralSole=compareForms?undefined:activeExperiment(project,flow.book);
  const proceduralActive=!!proceduralSole;
  const previewKey=compareForms?"forms-"+forms[0].asset.manifest.revision:manifest.sha256;

  const compatibleAssembly = assemblies.find(assembly => canAttachSuperA(project, assembly));
  const region = manifest.regions.find(item => item.id === selection.region) ?? firstRegion(manifest.regions);
  const soleRegions = manifest.regions.filter(item => !isUpperRegion(item));
  const upperRegions = manifest.regions.filter(isUpperRegion);
  const craftRegion = manifest.regions.find(item => Boolean(item.filmNodes || item.printNodes));
  const prefix = (proceduralActive ? "super-a-procedural-" : whole ? "super-a-cmf-" : "water-bomb-cmf-") + manifest.revision;
  const title = compareForms
    ? "SUPER A 三款形态对照"
    : proceduralActive
      ? `SUPER A · 参数化中底 (${proceduralSole!.label})`
      : whole
        ? (fold ? "SUPER A " + FOLD_NAMES[fold] + "整鞋对比" : "SUPER A 整鞋对比")
        : "鞋底方案对比";
  const variant = selection.variant;
  const recipe = project.variants[variant];
  const patternRecipe = recipe.patternRecipe ?? defaultPatternRecipe(variant);
  const assignment = recipe.assignments[region.id];
  const zones=foldZones(manifest);
  const observed=region.id===foldRegion?zones.find(z=>z.feature===flow.feature):undefined;
  const activeZone=region.id===foldRegion?zones.find(z=>z.id===local):undefined;
  const colorValue=(activeZone&&recipe.foldColors?.[activeZone.id])||assignment.color;
  const ready = state?.key === previewKey && !state.error;
  const error = state?.key === previewKey ? state.error : undefined;

  const activeHistory = history.assetSha === manifest.sha256
    ? history
    : { assetSha: manifest.sha256, past: [], future: [] };
  const canUndo = activeHistory.past.length > 0;
  const canRedo = activeHistory.future.length > 0;

  const regionLabel = (item: CmfRegion) => studyFor(manifest) ? item.label : foldRegionLabel(fold, item.id, item.label);
  const activeRegionLabel = regionLabel(region);
  const stableKey = variant + "/" + region.id + "/" + manifest.sha256;
  const isTrim = region.kind === "trim";
  const hasBump = !isTrim && MATERIALS[assignment.material].bump > 0;

  // Staggered studio panel entrance via shared useStageEnter
  useStageEnter(workbenchRef, [manifest.sha256, compareForms]);

  // GSAP contextSafe micro-feedback helper for buttons & swatches
  const { contextSafe } = useGSAP({ scope: workbenchRef });
  const pulseElement = contextSafe((target: HTMLElement | null) => {
    if (!target || prefersReducedMotion()) return;
    gsap.fromTo(
      target,
      { scale: 0.95 },
      { scale: 1, duration: DURATION_FAST, ease: EASE_OUT, clearProps: "transform" },
    );
  });

  // GSAP Flip sliding active pill for 3-Stage Peek
  useGSAP(() => {
    const flipState = revealFlipRef.current;
    revealFlipRef.current = null;
    if (!flipState || prefersReducedMotion()) return;
    const pill = revealBarRef.current?.querySelector<HTMLElement>(".cmf-pill-indicator");
    if (!pill) return;
    Flip.from(flipState, {
      targets: pill,
      duration: DURATION_FAST,
      ease: EASE_OUT,
      simple: true,
      prune: true,
    });
  }, { scope: workbenchRef, dependencies: [revealStage] });

  // GSAP Flip sliding active pill for Variant A/B switch
  useGSAP(() => {
    const flipState = variantFlipRef.current;
    variantFlipRef.current = null;
    if (!flipState || prefersReducedMotion()) return;
    const pill = variantSwitchRef.current?.querySelector<HTMLElement>(".cmf-pill-indicator");
    if (!pill) return;
    Flip.from(flipState, {
      targets: pill,
      duration: DURATION_FAST,
      ease: EASE_OUT,
      simple: true,
      prune: true,
    });
  }, { scope: workbenchRef, dependencies: [variant] });

  useEffect(() => () => { importRequest.current++; }, []);

  useEffect(() => {
    return () => {
      if (techPackSheet) URL.revokeObjectURL(techPackSheet.url);
    };
  }, [techPackSheet]);

  useEffect(() => {
    let live = true;
    setState(null);
    const assets=compareForms?forms.map(form=>form.asset):[asset];

    Promise.allSettled(assets.map(loadCmfScene)).then(results => {
      const scenes = results.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
      if (!live || !viewport.current) {
        scenes.forEach(disposeAssetScene);
        return;
      }
      try {
        for (const result of results) if (result.status === "rejected") throw result.reason;
        const primaryScene=scenes[0];
        const formsBaseline=compareForms?current.current.variants[variant]:null;

        const created = createCmfViewer(viewport.current, compareForms && formsBaseline ? {
          kind: "forms",
          entries: forms.map(({ label, asset }, i) => ({ label, revision: asset.manifest.revision, manifest:asset.manifest, scene: scenes[i],
            recipe:{...formsBaseline,foldColors:undefined,bridge:undefined} })),
          assignments: formsBaseline.assignments,
          patternRecipe: formsBaseline.patternRecipe,
        } : {
          kind: "cmf",
          scene: primaryScene,
          onBlank: ()=>handlersRef.current.blank(),
          onPick: (pickedVariant, pickedRegion, zone) => handlersRef.current.pick(pickedVariant, pickedRegion, zone),
        }, current.current);
        viewer.current = created;
        const cfg = displaySettings.current;
        created.suspend(workbenchRef.current?.closest("[inert]")!==null);
        created.batch(()=>{
        if (cfg.lighting !== "dark-rim") {
          created.setLighting(cfg.lighting, { instant: true });
        }
        if (cfg.revealStage !== "cmf") {
          created.setRevealStage(cfg.revealStage, { instant: true });
        }
        setBridgeFacetCount(created.getBridgeFacetCount());
        if(!compareForms){
          created.setSolo(solo?variant:null);
          created.setBridgeFacetAccent(current.current.variants.A.bridge,current.current.variants.B.bridge);
        }
        if (!compareForms) created.setDustShield(cfg.shieldA,cfg.shieldB);
        if(!compareForms&&observed&&editing&&(!flow.camera.current||flow.camera.current.view!==current.current.view)&&["fore","detail","midfoot"].includes(current.current.view)){
          setLocalized(true);
          created.focusPart(region.id,variant,observed);
          created.highlightRegion(variant,region.id,[observed]);
        }else created.restorePose(flow.camera.current);
        if (cfg.forceFlow) {
          created.setForceFlow(true);
        }
        });
        setState({ key: previewKey });
      } catch (err) {
        scenes.forEach(disposeAssetScene);
        setState({ key: previewKey, error: err instanceof Error ? err.message : "无法载入分区模型。" });
      }
    });
    return () => {
      live = false;
      if(viewer.current)flow.camera.current=beforeMacro.current??viewer.current.capturePose();
      viewer.current?.dispose();
      viewer.current = null;
    };
  }, [asset,compareForms,forms,previewKey]);
  useEffect(()=>{
    viewer.current?.setSolo(!compareForms&&solo?variant:null);
    viewer.current?.setComparison(compareForms||solo?null:split, !compareForms&&!solo&&differences);
  },[compareForms,split,differences,ready,solo,variant]);
  useEffect(()=>viewer.current?.suspend(flow.presenting),[flow.presenting,ready]);

  useEffect(() => {
    viewer.current?.update(project);
  }, [project]);

  useEffect(() => {
    viewer.current?.setRevealStage(revealStage);
  }, [revealStage]);

  useEffect(() => {
    viewer.current?.setLighting(lighting);
  }, [lighting]);

  useEffect(() => {
    if(!compareForms)viewer.current?.setBridgeFacetAccent(project.variants.A.bridge,project.variants.B.bridge);
  }, [project.variants.A.bridge,project.variants.B.bridge,compareForms,ready]);

  useEffect(() => {
    if(!compareForms)viewer.current?.setDustShield(shieldA,shieldB);
  }, [shieldA,shieldB,compareForms]);

  useEffect(() => {
    viewer.current?.setForceFlow(forceFlow);
  }, [forceFlow]);

  // Keyboard shortcuts for Undo (Ctrl/Cmd+Z) and Redo (Ctrl/Cmd+Shift+Z or Ctrl+Y)
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (workbenchRef.current?.closest("[inert]")) return;
      if (event.key === "Escape"&&!document.querySelector("dialog[open],.sa-menu[open]")){
        if(expanded)setExpanded(false);
        else if(macro)toggleMacro();
        else handlersRef.current.blank();
      }
      if (compareForms) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) {
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        handlersRef.current.undo();
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        event.preventDefault();
        handlersRef.current.redo();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [compareForms,expanded,macro]);
  useEffect(()=>{
    if(macro&&ready)viewer.current?.focusPart(region.id,variant,activeZone??observed);
  },[macro,region.id,variant,ready,activeZone,observed]);
  function toggleMacro(){
    viewer.current?.clearHint();
    if(!macro)beforeMacro.current=viewer.current?.capturePose();
    else {viewer.current?.restorePose(beforeMacro.current);beforeMacro.current=undefined}
    setMacro(!macro);
  }

  function clearSelection(){
    if(macro)toggleMacro();
    viewer.current?.clearHint();
    if(localized){
      setLocalized(false);
      onProject(p=>({...p,view:"oblique"}));
    }
    setEditing(false);setLocal("");flow.setFeature("");
    workbenchRef.current?.querySelector<HTMLElement>('.sa-top summary')?.focus({preventScroll:true});
  }
  function captureVariantFlip() {
    if (prefersReducedMotion()) {
      variantFlipRef.current = null;
      return;
    }
    const pill = variantSwitchRef.current?.querySelector<HTMLElement>(".cmf-pill-indicator");
    variantFlipRef.current = pill ? Flip.getState(pill) : null;
  }

  function selectInspectorTab(nextTab: InspectorTab) {
    if (nextTab === inspectorTab) return;
    setInspectorTab(nextTab);
  }

  function selectVariantAndRegion(nextVariant: VariantId, nextRegion?: string) {
    if (nextVariant !== selection.variant) captureVariantFlip();
    setLocal("");
    flow.pick(nextVariant,nextRegion??selection.region);
    if(nextRegion)setEditing(true);

  }

  function selectRevealStage(nextStage: CmfRevealStage) {
    if (nextStage === revealStage) return;
    if (!prefersReducedMotion()) {
      const pill = revealBarRef.current?.querySelector<HTMLElement>(".cmf-pill-indicator");
      revealFlipRef.current = pill ? Flip.getState(pill) : null;
    } else {
      revealFlipRef.current = null;
    }
    setRevealStage(nextStage);
  }

  function historySnapshot(){
    return {variants:cloneVariants(current.current.variants),reviews:VARIANT_IDS.map(v=>flow.book.drafts[draftKey(project,v)]??emptyReview())}
  }
  function restoreHistory(saved:ReturnType<typeof historySnapshot>){
    lastHistoryPushRef.current = { key:"",at:0 };
    const next={...project,variants:cloneVariants(saved.variants)};
    flow.restoreDraft(next,saved.reviews);
  }
  function pushHistory(coalesceKey?: string) {
    const now = Date.now();
    if (coalesceKey && lastHistoryPushRef.current.key === coalesceKey && now - lastHistoryPushRef.current.at < 450) {
      lastHistoryPushRef.current.at = now;
      return;
    }
    lastHistoryPushRef.current = { key: coalesceKey ?? "", at: now };
    const snapshot = historySnapshot();
    const sha = current.current.asset.manifest.sha256;
    setHistory(prev => {
      const basePast = prev.assetSha === sha ? prev.past : [];
      const nextPast = [...basePast, snapshot].slice(-MAX_HISTORY);
      return { assetSha: sha, past: nextPast, future: [] };
    });
  }

  function undo(buttonEl?: HTMLElement | null) {
    const sha = current.current.asset.manifest.sha256;
    if (history.assetSha !== sha || history.past.length === 0) return;
    const previous = history.past[history.past.length - 1];
    const currentSnapshot = historySnapshot();
    setHistory(prev => ({
      assetSha: sha,
      past: prev.past.slice(0, -1),
      future: [currentSnapshot, ...prev.future].slice(0, MAX_HISTORY),
    }));
    restoreHistory(previous);
    pulseElement(buttonEl ?? null);
  }

  function redo(buttonEl?: HTMLElement | null) {
    const sha = current.current.asset.manifest.sha256;
    if (history.assetSha !== sha || history.future.length === 0) return;
    const next = history.future[0];
    const currentSnapshot = historySnapshot();
    setHistory(prev => ({
      assetSha: sha,
      past: [...prev.past, currentSnapshot].slice(-MAX_HISTORY),
      future: prev.future.slice(1),
    }));
    restoreHistory(next);
    pulseElement(buttonEl ?? null);
  }

  function change(next:CmfVariant,key?:string,shield=dustShield){
    pushHistory(key?variant+":"+key:undefined);
    const updated=reviseRecipe(recipe,next,shield!==dustShield);
    if((updated.tasks!==next.tasks && Object.values(recipe.tasks??{}).some(t=>t.record||t.sample||t.status!=="待确认")) || Object.entries(recipe.assignments).some(([id,a])=>a.sampleId&&!a.recheck&&(updated.assignments[id]?.recheck||a.sampleId!==updated.assignments[id]?.sampleId))){
      flow.setBook(b=>freeze(b,project,variant,region.id));
    }
    onProject(prev=>({...prev,variants:{...prev.variants,[variant]:updated}}));
    if(shield!==dustShield)flow.patch({shield});
  }
  function edit(patch:Partial<CmfAssignment>){
    if(activeZone&&patch.color){
      change(paintZone(recipe,activeZone.id,patch.color),"local-"+activeZone.id);
    }else change({...recipe,assignments:{...recipe.assignments,[region.id]:{...assignment,...patch}}},region.id+Object.keys(patch).join())
  }
  function editPattern(patch:Partial<CmfPatternRecipe>){
    change({...recipe,patternRecipe:{...patternRecipe,...patch}},"pattern"+Object.keys(patch).join())
  }

  function applyPreset(presetId: CmfPalettePresetId, buttonEl: HTMLElement) {
    const preset = findPalettePreset(presetId);
    if (!preset)return;
    if(Object.values(recipe.tasks??{}).some(t=>t.record||t.sample||t.status!=="待确认"))flow.setBook(b=>freeze(b,project,variant,region.id));
    change(applyPalettePreset(clearParts?{...recipe,foldColors:undefined}:recipe,presetId,fold),undefined,preset.recommendedDustShield===undefined?dustShield:!!fold&&!proceduralActive&&preset.recommendedDustShield);
    pulseElement(buttonEl);
    bindings.setNotice({ text: `方案 ${variant} 已套用「${preset.name}」(${preset.sourceTag})。` });
  }

  function copyAtoB(buttonEl: HTMLElement) {
    pushHistory();
    flow.setBook(b=>{
      const keep=freeze(b,project,"B",region.id),key=draftKey(project,"B");
      return {...keep,drafts:{...keep.drafts,[key]:{...emptyReview(),shield:shieldA}}}
    });
    onProject(prev=>({...prev,variants:{...prev.variants,B:{...structuredClone(prev.variants.A),series:prev.variants.B.series,name:prev.variants.B.name}}}));
    pulseElement(buttonEl);
    bindings.setNotice({ text: "已将方案 A 的全部配色与工艺复制到方案 B。" });
  }

  function swapAB(buttonEl: HTMLElement) {
    pushHistory();
    onProject(prev => ({
      ...prev,
      variants: {
        A: prev.variants.B,
        B: prev.variants.A,
      },
    }));
    pulseElement(buttonEl);
    bindings.setNotice({ text: "已互换方案 A 与方案 B。" });
  }

  async function importAsset(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length) return;
    const request = ++importRequest.current;
    setImporting(true);
    try {
      const loadedAsset = await readCmfAsset(files);
      if(loadedAsset.manifest.revision.startsWith("lab-"))throw Error("请从打开方案载入包含工况的实验档案。");
      if (request !== importRequest.current) return;
      setCompareForms(false);
      flow.setFeature("");onProject(newCmfProject(loadedAsset));
      flow.pick("A",firstRegion(loadedAsset.manifest.regions).id);
      bindings.setNotice({ text: "已导入几何 " + loadedAsset.manifest.revision + "，并载入默认配色。" });
    } catch (err) {
      if (request === importRequest.current) {
        bindings.setNotice({ error: true, text: err instanceof Error ? err.message : "无法导入材质分区资产。" });
      }
    } finally {
      if (request === importRequest.current) setImporting(false);
    }
  }

  function exportCsv() {
    download(prefix + "-materials.csv", reviewCsv(project,flow.book,getLanguage()), "text/csv;charset=utf-8");
    bindings.setNotice({ text: "已导出两套方案的分区用料表。" });
  }

  async function exportComparison() {
    if (!viewer.current) return;
    try {
      const png = await viewer.current.comparisonPng();
      const filename = compareForms ? "super-a-fold-comparison.png" : prefix + "-compare.png";
      download(filename, png, "image/png");
      bindings.setNotice({ text: compareForms ? "已导出三款形态对照图。" : "已导出 CMF 对比图。" });
    } catch (err) {
      bindings.setNotice({ error: true, text: err instanceof Error ? err.message : "无法导出对比图。" });
    }
  }

  async function exportGlb() {
    if (!viewer.current) return;
    try {
      const blob = await viewer.current.exportBakedGlb(variant);
      const filename = `${prefix}-${variant.toLowerCase()}-baked.glb`;
      download(filename, blob, "model/gltf-binary");
      bindings.setNotice({ text: `已导出方案 ${variant} 烘焙 GLB (${filename})。` });
    } catch (err) {
      bindings.setNotice({ error: true, text: err instanceof Error ? err.message : "无法导出烘焙 GLB。" });
    }
  }

  async function openTechPack() {
    if (!viewer.current) return;
    try {
      const blob = await viewer.current.techPackPng({
        atssl: proceduralSole?.atssl ?? null,
        proceduralLabel: proceduralSole ? geometryTitle(project)+" · "+proceduralSole.load+" · "+proceduralSole.travel.toFixed(2)+" mm" : undefined,
        notes:VARIANT_IDS.map(v=>{
          const r=flow.book.drafts[draftKey(project,v)];
          return v+" · "+uiText(r?.outcome??"待评审")+"  "+(r?.shield?uiText("覆膜候选 · 待验证")+"  ":"")+(r?.notes??"")+"  "+uiText("后续")+" "+(r?.next||uiText("待定"));
        }),
        bridgeAccent,
        dustShield:shieldA||shieldB,
        forceFlow,
      });
      const url = URL.createObjectURL(blob);
      setTechPackSheet(prev => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { url, blob };
      });
      techPackDialogRef.current?.showModal();
      bindings.setNotice({ text: "已生成 Tech-Pack 评审单，可下载 PNG 或直接打印。" });
    } catch (err) {
      bindings.setNotice({ error: true, text: err instanceof Error ? err.message : "无法生成 Tech-Pack 评审单。" });
    }
  }

  function stepBridgeFacet(delta: number) {
    const total = Math.max(1, bridgeFacetCount);
    setBridgeAccent(prev => ({
      ...prev,
      enabled: true,
      facetIndex: (((prev.facetIndex + delta) % total) + total) % total,
    }));
  }

  function applyUpper() {
    if (!compatibleAssembly) return;
    onProject(attachSuperA(project, compatibleAssembly));
    flow.pick(variant,firstRegion(compatibleAssembly.manifest.regions).id);
    bindings.setNotice({ text: "已接入 SUPER A 鞋面，带入两套鞋底配方。" });
  }

  function chooseForm(next: CmfAsset) {
    importRequest.current++;
    setImporting(false);
    if(localized)clearSelection();
    setCompareForms(false);

    onChooseForm(next);
    if(localized)onProject(p=>({...p,view:"oblique"}));
  }

  function toggleCompare(nextCompare: boolean) {
    if (nextCompare === compareForms) return;
    setSplit(null);setDifferences(false);
    setCompareForms(nextCompare);
  }

  const geometryRevision = proceduralSole
    ? manifest.revision+" · "+proceduralSole.travel.toFixed(2)+" mm"
    : manifest.assembly?.soleRevision??manifest.revision;
  const dimensionSummary = (proceduralSole?"整鞋 ":"")+[length,width,height].map(v=>Number(v.toFixed(1))).join("×")+" mm";
  const safeFacetDisplay = bridgeFacetCount > 0
    ? `${((bridgeAccent.facetIndex % bridgeFacetCount) + bridgeFacetCount) % bridgeFacetCount + 1}/${bridgeFacetCount}`
    : "0/0";

  const filteredPresets = presetFilter === "all"
    ? CMF_PALETTE_PRESETS
    : CMF_PALETTE_PRESETS.filter(item => item.category === presetFilter);
  const activePreset = CMF_PALETTE_PRESETS.find(item => item.name === recipe.name || item.label === recipe.name);

  const versions=flow.book.candidates.filter(c=>c.sha===manifest.sha256);
  // Keep existing palette positions stable as new versions are pinned.
  const latest=[...new Map([...versions].reverse().map(x=>[seriesOf(x),x])).values()]
    .sort((a,b)=>{
      const rank=(v:typeof a)=>["template-0","template-1","template-2","slot-A","slot-B"].indexOf(seriesOf(v));
      return (rank(a)<0?5:rank(a))-(rank(b)<0?5:rank(b));
    });
  const advanced=(tab:InspectorTab)=>{selectInspectorTab(tab);setInspecting(true)};
  const palette=["#262a2a","#353d40","#535d5e","#697d75","#a6af9b","#cbc4b7","#e9e6db","#c47b43"];
  const connected=zones.filter(z=>!recipe.foldColors?.[z.id]);
  const noLinked=region.id===foldRegion&&zones.length>0&&!activeZone&&!connected.length;
  function chooseZone(id:string){
    const selected=zones.find(z=>z.id===id);
    setLocal(id);
    if(selected)flow.setFeature(selected.feature);
    if(selected&&!macro&&["fore","detail","midfoot"].includes(project.view)){
      setLocalized(true);
      viewer.current?.focusPart(region.id,variant,selected);
    }
    viewer.current?.highlightRegion(variant,region.id,selected?[selected]:connected);
  }
  const scope=region.id===foldRegion&&!!zones.length&&<div className="sa-scope">
    <label>{uiText(activeZone?"独立色":"联动范围")}
      <select aria-label={uiText("折面着色范围")} value={activeZone?.id??""} onChange={e=>chooseZone(e.target.value)}>
        <option value="">{uiText("联动 ·")} {connected.length} {uiText("处")}</option>
        {zones.map(z=><option key={z.id} value={z.id}>{uiText(z.name)}{uiText(recipe.foldColors?.[z.id]?" · 独立":"")}</option>)}
      </select>
    </label>
    {activeZone?<button onClick={()=>{if(recipe.foldColors?.[activeZone.id])change(paintZone(recipe,activeZone.id));setLocal("")}}>{uiText("恢复联动")}</button>:
      <button disabled={!connected.length} title={connected.map(z=>uiText(z.name)).join(" · ")} onClick={()=>viewer.current?.highlightRegion(variant,region.id,connected)}>
        {studyFor(manifest)&&connected.length ? connected.map(z=>z.id).join(" · ") : uiText(connected.map(z=>z.name).join(" · ")||"全部独立")}
      </button>}
    {observed&&!activeZone&&!recipe.foldColors?.[observed.id]&&<button onClick={()=>chooseZone(observed.id)}>{uiText("只改此处")}</button>}
    {recipe.foldColors&&<button onClick={()=>{change({...recipe,foldColors:undefined});setLocal("")}}>{uiText("全部联动")}</button>}
  </div>;
  handlersRef.current = {
    blank:clearSelection,
    pick: (pickedVariant, pickedRegion,zone) => {
      selectVariantAndRegion(pickedVariant, pickedRegion);
      flow.setFeature(zone?.feature??"");
      setLocal(zone&&project.variants[pickedVariant].foldColors?.[zone.id]?zone.id:"");
      setQuick(0);
      if (inspectorTab === "presets") selectInspectorTab("appearance");
    },
    undo: () => undo(),
    redo: () => redo(),
  };

  return <div ref={workbenchRef} data-expanded={expanded} style={{ display: "contents" }}>
    <WorkbenchShell {...bindings} mode={null} edition={whole || compareForms ? "SUPER A · 整鞋 CMF" : "Water Bomb · CMF 评审"}
      footer={compareForms ? "SUPER A · 三款形态对照" : fold ? "SUPER A " + FOLD_NAMES[fold] + " · 形态与工艺评审" :
        whole ? "SUPER A · 整鞋材质与工艺预览" : manifest.source.variant + " · 材质与工艺预览"}
      onSave={flow.save}
      onPresent={() => { if (viewer.current) flow.camera.current = viewer.current.capturePose(); }}
      exports={compareForms ? [
        { format: "png", label: "三款形态对照 PNG", run: exportComparison, disabled: !ready },
      ] : [
        { format: "png", label: "A/B 对比图 PNG", run: exportComparison, disabled: !ready },
        { format: "obj", label: "导出烘焙 GLB (.glb)", run: exportGlb, disabled: !ready||compareForms||revealStage!=="cmf" },
        { format: "svg", label: "Tech-Pack 评审单 (PNG/打印)", run: openTechPack, disabled: !ready||compareForms },
        { format: "csv", label: "分区用料表 CSV", run: exportCsv },
      ]}>
      {rail&&!compareForms&&<Drawer title={uiText("方案库与联动配色")} side="left" close={()=>setRail(false)}>
        <DesignRail flow={flow} project={project} change={change} collapse={()=>setRail(false)}/>
      </Drawer>}
      <section className="sa-scene sa-editor" aria-label={uiText(title)} data-focus={expanded} data-macro={macro||["detail","fore","midfoot","upperDetail"].includes(project.view)}>
        <div className="sa-title">
          <Menu title={uiText("切换鞋型与显示方式")} label={<>{uiText(compareForms?"三款同色":proceduralActive?"实验中底":fold?FOLD_NAMES[fold]:"导入模型")}<ChevronDown size={19}/></>}>
           {forms.map(f=><button key={f.key} aria-pressed={!compareForms&&fold===f.key} onClick={()=>chooseForm(f.asset)}>{uiText(f.label)}</button>)}
           {flow.labAsset&&<button onClick={()=>chooseForm(flow.labAsset!)}>{uiText("参数化中底")}</button>}
           {(compareForms||fold==="waterbomb")&&<button onClick={()=>compareForms?flow.setWide(!flow.wide):chooseForm(openingAsset(project.asset,!flow.wide))}>{uiText("切换腰窗 ·")} {uiText(flow.wide?"1.12×":"1.00×")}</button>}
           <hr/>
           {zones.length>0&&!compareForms&&!studyFor(manifest)&&<button onClick={()=>{flow.setBook(b=>freeze(b,project,variant,region.id));change({...recipe,detailEdition:recipe.detailEdition?undefined:studioEdition})}}>{uiText("鞋面 ·")} {uiText(editionName(recipe))}　{uiText("切换")}</button>}
           <div ref={revealBarRef}>{REVEAL_STAGES.map(s=><button key={s.id} aria-pressed={s.id===revealStage} onClick={()=>selectRevealStage(s.id)}>{uiText(s.label)}</button>)}</div>
           <hr/>
           <button onClick={()=>{toggleCompare(false);setSolo(true)}}>{uiText("单款设计")}</button>
           <button onClick={()=>{toggleCompare(false);setSolo(false);setSplit(null)}}>{uiText("A / B 对照")}</button>
           <button disabled={!fold} onClick={()=>toggleCompare(true)}>{uiText("三款同色对照")}</button>
           {compareForms&&<p>{uiText("统一整区配色，暂不使用局部分色、A 桥点色和防尘膜。")}</p>}
           {!compareForms&&compatibleAssembly&&<button onClick={applyUpper}>{uiText("接入鞋面")}</button>}
           <button onClick={()=>fileInput.current?.click()} disabled={importing}><FileUp size={16}/>{uiText("导入模型与分区表")}</button>
           <p>{uiText(geometryRevision)}<br/>{uiText(dimensionSummary)}</p>
          </Menu>
          <input hidden type="file" accept=".glb,.json" multiple ref={fileInput} aria-label={uiText("选择 GLB 和分区表")} onChange={importAsset}/>
          <p>{uiText(variant)}　{designName(variantTitle(project,variant))}{uiText(compareForms?" · 统一整区配色":"")}{uiText(fold==="waterbomb"?(flow.wide?"　1.12×":"　1.00×"):"")}</p>
        </div>
        <div className="sa-top">
          {fold&&<OriginButton open={()=>flow.origins(fold,flow.wide)}/>}
          {!compareForms&&<>
            <button title={uiText("撤销")} aria-label={uiText("撤销")} disabled={!canUndo} onClick={()=>undo()}><Undo2 size={19}/></button>
            <button title={uiText("重做")} aria-label={uiText("重做")} disabled={!canRedo} onClick={()=>redo()}><Redo2 size={19}/></button>
            <button title={uiText("保存版本")} aria-label={uiText("保存版本")} onClick={()=>flow.pin()}><Bookmark size={19}/></button>
            <Menu title={uiText("选择部位")} align="edge" label={<><SlidersHorizontal size={18}/>{uiText("部位")}</>}>
              {manifest.regions.map(r=><button key={r.id} aria-pressed={editing&&r.id===region.id} onClick={()=>{selectVariantAndRegion(variant,r.id);setQuick(0);viewer.current?.highlightRegion(variant,r.id)}}><i style={{background:recipe.assignments[r.id].color}}/>{uiText(regionLabel(r))}</button>)}
              <hr/><button onClick={()=>advanced("appearance")}>{uiText("专业编辑")}</button>
              <button onClick={()=>bomDialogRef.current?.showModal()}><Table2 size={16}/>{uiText("分区用料表")}</button>
            </Menu>
          </>}
        </div>
        <div className="cmf-canvas" ref={viewport} aria-busy={!ready&&!error}/>
        {!ready&&<div className="sa-loading" role={error?"alert":"status"}>{uiText(error??"正在载入整鞋…")}</div>}
        {!compareForms&&!solo&&<div className="sa-ab">
          {VARIANT_IDS.map(v=><button key={v} aria-pressed={v===variant} onClick={()=>selectVariantAndRegion(v)}>{uiText(v)}　{designName(variantTitle(project,v))}</button>)}
          <button onClick={()=>setSplit(split===null?50:null)}>{uiText(split===null?"滑动分屏":"并排")}</button>
          <button aria-pressed={differences} onClick={()=>setDifferences(!differences)}>{uiText("只看差异")}</button>
          <button onClick={()=>{setSolo(true);setSplit(null)}}>{uiText("单款")}</button>
        </div>}
        {!compareForms&&!solo&&split!==null&&<><i className="sa-divider" style={{left:split+"%"}}/><input className="sa-split-slider" type="range" min={0} max={100} value={split} aria-label={uiText("分屏位置")} onChange={e=>setSplit(+e.target.value)}/></>}
        <div className="sa-bottom">
          <Lens flow={flow} view={project.view} focused={localized||macro} whole={whole} change={v=>{setLocalized(false);beforeMacro.current=undefined;setMacro(false);if(v===project.view)viewer.current?.setView(v);else onProject(p=>({...p,view:v}))}}/>
          {compareForms?<button className="sa-primary" onClick={()=>toggleCompare(false)}>{uiText("返回单款")}</button>:<div className="sa-end">
            <button aria-label={uiText("方案库")} onClick={()=>setRail(true)}><Layers size={18}/><span>{uiText("方案库")}</span></button>
            <button title={uiText(expanded?"显示面板":"隐藏面板")} aria-label={uiText(expanded?"显示面板":"隐藏面板")} onClick={()=>setExpanded(!expanded)}>{expanded?<Minimize size={18}/>:<Maximize size={18}/>}</button>
          </div>}
        </div>
        {!compareForms&&!expanded&&(!editing?<div className="sa-options">
          {latest.slice(0,5).map(x=>{
            const a=x.recipe.assignments;
            const colors=[a["upper.vamp"],a["midsole.shell"],a["midsole.bridge"]].map(v=>v?.color??Object.values(a)[0].color);
            return <button key={x.id} aria-label={designName(x.recipe.name)} title={designName(x.recipe.name)} aria-pressed={seriesOf(x)===(recipe.series??"slot-"+variant)} style={{background:"linear-gradient(132deg,"+colors[0]+" 55%,"+colors[1]+" 56% 76%,"+colors[2]+" 77%)"}} onClick={()=>{if(seriesOf(x)!==(recipe.series??"slot-"+variant))flow.restore(x)}}/>
          })}
          <button aria-label={uiText("全部配色预设")} title={uiText("全部配色预设")} onClick={()=>advanced("presets")}><Plus size={20}/></button>
        </div>:<div className="sa-editbar">
           <div className="sa-tabline">
             <button title={uiText("更多分区与参数")} onClick={()=>advanced("appearance")}><strong>{uiText(activeZone?.name??observed?.name??activeRegionLabel)}</strong><ChevronDown size={14}/></button>
             <div>{["颜色","材质","表面","工艺"].map((x,i)=><button key={x} aria-pressed={quick===i} onClick={()=>setQuick(i)}>{uiText(x)}</button>)}</div>
             <button aria-label={uiText("材质微距")} title={uiText(macro?"返回整鞋":"材质微距")} aria-pressed={macro} onClick={toggleMacro}><ScanSearch size={18}/></button>
             <button aria-label={uiText("关闭编辑")} onClick={clearSelection}><X size={17}/></button>
           </div>
           {quick===0&&scope}
           {quick!==0&&scope&&<p className="sa-inherit">{uiText("材质与工艺由")}{uiText(regionLabel(region))}{uiText("共享，独立分色只影响颜色。")}</p>}
           <div className="sa-palette">
            {quick===0&&noLinked?<span>{uiText("分区都已独立。请选一处改色，或恢复全部联动。")}</span>:quick===0?<>{palette.map(hex=><button key={hex} title={uiText(hex)} aria-label={uiText("应用 "+hex)} aria-pressed={hex===colorValue.toLowerCase()} style={{background:hex}} onClick={()=>edit({color:hex})}>{hex===colorValue.toLowerCase()&&<Check size={16}/>}</button>)}
              <ColorInput key={stableKey+local} color={colorValue} label={uiText("局部颜色")} onChange={color=>edit({color})}/></>:
            quick===1?<>{isTrim?<span>{uiText(MATERIALS[assignment.material].label)}</span>:<Samples a={assignment} edit={edit}/>}<button onClick={()=>advanced("appearance")}>{uiText("纹理参数")}</button></>:
            quick===2?<>{FINISH_OPTIONS.map(f=><button key={f.id} aria-pressed={assignment.finish===f.id} onClick={()=>edit({finish:f.id})}>{uiText(f.label)}</button>)}<button onClick={()=>advanced("appearance")}>{uiText("更多参数")}</button></>:
            <><button onClick={()=>advanced("craft")}>{uiText("印刷与覆膜")}</button>
              {fold&&<button aria-pressed={dustShield} onClick={()=>change(recipe,undefined,!dustShield)}>{uiText("防尘膜")} {uiText(dustShield?"已开启":"关闭")}</button>}
              <button onClick={()=>advanced("tasks")}>{uiText("打样 ·")} {uiText(sampleState(assignment))}</button>
              <button onClick={()=>bomDialogRef.current?.showModal()}>{uiText("用料表")}</button></>}
           </div>
        </div>)}
      </section>
      {!compareForms&&inspecting&&<Drawer title={uiText("专业编辑")} close={()=>setInspecting(false)}>
        <aside className="cmf-inspector" aria-label={uiText("分区材质编辑")}>
          {/* Row 1 (28px): Header + A/B Switcher + Compact Actions */}
          <div className="cmf-inspector-head" data-gsap="reveal">
            <div className="cmf-inspector-title">
              <h2>{uiText("分区材质")}</h2>
              <div ref={variantSwitchRef} className="cmf-switch" role="group" aria-label={uiText("编辑方案")}>
                {VARIANT_IDS.map(id => (
                  <button
                    key={id}
                    type="button"
                    aria-label={uiText("编辑方案 " + id)}
                    aria-pressed={variant === id}
                    onClick={() => selectVariantAndRegion(id)}
                  >
                    {variant === id && (
                      <span className="cmf-pill-indicator" data-flip-id="cmf-variant-pill" aria-hidden="true" />
                    )}
                    <span className="cmf-pill-label">{uiText(id)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="cmf-quick-actions" role="group" aria-label={uiText("方案快捷操作")}>
              <button
                type="button"
                className="cmf-quick-btn"
                disabled={!canUndo}
                title={uiText("撤销 (Ctrl+Z)")}
                aria-label={uiText("撤销")}
                onClick={event => undo(event.currentTarget)}
              >
                <Undo2 size={11} aria-hidden="true" />
                <span>{uiText("撤销")}</span>
              </button>
              <button
                type="button"
                className="cmf-quick-btn"
                disabled={!canRedo}
                title={uiText("重做 (Ctrl+Shift+Z)")}
                aria-label={uiText("重做")}
                onClick={event => redo(event.currentTarget)}
              >
                <Redo2 size={11} aria-hidden="true" />
                <span>{uiText("重做")}</span>
              </button>
              <button
                type="button"
                className="cmf-quick-btn"
                title={uiText("将方案 A 的全部配色与工艺复制到方案 B")}
                onClick={event => copyAtoB(event.currentTarget)}
              >
                <Copy size={11} aria-hidden="true" />
                <span>A→B</span>
              </button>
              <button
                type="button"
                className="cmf-quick-btn"
                title={uiText("互换方案 A 与方案 B")}
                onClick={event => swapAB(event.currentTarget)}
              >
                <ArrowLeftRight size={11} aria-hidden="true" />
                <span>A↔B</span>
              </button>
            </div>
          </div>

          {/* Row 2: Single-line Focus Telemetry Banner + 4-Tab FlipTabs Switcher */}
          {inspectorTab==="appearance"&&scope}
          {inspectorTab==="presets"&&recipe.foldColors&&<label><input type="checkbox" checked={clearParts} onChange={e=>setClearParts(e.target.checked)}/> {uiText("同时重置局部分色")}</label>}
          {!scope&&<RangeHint flow={flow} project={project} preview={()=>viewer.current?.highlightRegion(variant,region.id)}/>}
          <FlipTabs
            items={INSPECTOR_TABS}
            activeId={inspectorTab}
            onSelect={id => selectInspectorTab(id as InspectorTab)}
            variant="pill"
            className="cmf-inspector-tabs cmf-inspector-flip-tabs"
            ariaLabel={uiText("参数面板切换")}
          />

          {/* Tab Panel Body — AnimatedPanel fade transition, strict 100dvh zero-clipping */}
          <AnimatedPanel
            direction="fade"
            distance={0}
            duration={0.26}
            triggerKey={inspectorTab}
            className="cmf-inspector-body"
            role="tabpanel"
          >
            {inspectorTab==="tasks"?<Tasks project={project} flow={flow} change={change} edit={edit}/>:inspectorTab === "presets" ? (
              <div className="cmf-tab-presets">
                <div className="cmf-preset-filters" role="group" aria-label={uiText("按汇报类别筛选配色预设")}>
                  {PRESET_FILTERS.map(filter => (
                    <button
                      key={filter.id}
                      type="button"
                      aria-pressed={presetFilter === filter.id}
                      onClick={() => setPresetFilter(filter.id)}
                    >
                      {uiText(filter.label)}
                    </button>
                  ))}
                </div>

                <div
                  className="cmf-preset-grid"
                  data-dense={presetFilter === "all" ? "true" : "false"}
                  role="group"
                  aria-label={uiText("安踏×同济折纸汇报 12 套官方 CMF 预设")}
                >
                  {filteredPresets.map(preset => {
                    const isActive = recipe.name === preset.name || recipe.name === preset.label;
                    return (
                      <GlareSwatch
                        key={preset.id}
                        active={isActive}
                        className="cmf-preset-card"
                        title={`${uiText(preset.name)} (${uiText(preset.sourceTag)}) · ${uiText(preset.subtitle)}`}
                        onClick={event => applyPreset(preset.id, event.currentTarget)}
                      >
                        <div className="cmf-preset-card-top">
                          <strong className="cmf-preset-name">{uiText(preset.shortName)}</strong>
                          <span
                            className="cmf-preset-source technical"
                            data-selected={preset.category === "selected"}
                          >
                            {uiText(preset.sourceTag)}
                          </span>
                        </div>
                        <div className="cmf-preset-card-mid">
                          <span className="cmf-preset-series">{uiText(preset.name.split(" · ")[0])}</span>
                          <span className="cmf-preset-finish">{uiText(preset.finishBadge)}</span>
                        </div>
                        <div className="cmf-preset-swatches" aria-hidden="true">
                          {preset.swatches.map((hex, i) => (
                            <i key={i} style={{ background: hex }} />
                          ))}
                        </div>
                      </GlareSwatch>
                    );
                  })}
                </div>

                <div className="cmf-preset-footer">
                  <div className="cmf-preset-footer-info">
                    <span className="cmf-preset-footer-title">
                      <em className="technical">{uiText("方案")} {uiText(variant)}</em>
                      <strong>{designName(activePreset ? activePreset.name : recipe.name)}</strong>
                    </span>
                    <span className="cmf-preset-footer-sub">
                      {uiText(activePreset
                        ? `${uiText(activePreset.sourceTag)} · ${uiText(activePreset.subtitle)}`
                        : "自定义分区配方 · 点击上方预设一键切换全套材质与工艺")}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="cmf-inline-link"
                    onClick={() => selectInspectorTab("appearance")}
                  >
                    <span>{uiText("细调分区")}</span>
                    <ArrowRight size={11} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : inspectorTab === "appearance" ? (
              <div className="cmf-tab-appearance">
                {/* Compact Sole (6) & Upper (7) Region Pill Grids */}
                <div className="cmf-zone-groups">
                  <div className="cmf-zone-group">
                    <div className="cmf-group-label">
                      <span>{uiText("鞋底")}</span>
                      <span className="technical">({soleRegions.length})</span>
                    </div>
                    <div className="cmf-zones" role="group" aria-label={uiText("选择鞋底分区")}>
                      {soleRegions.map(item => (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={region.id === item.id}
                          onClick={() => selectVariantAndRegion(variant, item.id)}
                        >
                          <i className="cmf-swatch-xs" aria-hidden="true" style={{ background: recipe.assignments[item.id].color }} />
                          <span>{uiText(regionLabel(item))}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {upperRegions.length > 0 && (
                    <div className="cmf-zone-group">
                      <div className="cmf-group-label">
                        <span>{uiText("鞋面")}</span>
                        <span className="technical">({upperRegions.length})</span>
                      </div>
                      <div className="cmf-zones" role="group" aria-label={uiText("选择鞋面分区")}>
                        {upperRegions.map(item => (
                          <button
                            key={item.id}
                            type="button"
                            aria-pressed={region.id === item.id}
                            onClick={() => selectVariantAndRegion(variant, item.id)}
                          >
                            <i className="cmf-swatch-xs" aria-hidden="true" style={{ background: recipe.assignments[item.id].color }} />
                            <span>{uiText(regionLabel(item))}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Active Region Surface & Texture Telemetry Editor */}
                <div className="cmf-editor-panel">
                  <div className="cmf-editor-head">
                    <span className="cmf-editor-region">{uiText(activeRegionLabel)}</span>
                    <span className="cmf-editor-meta technical">
                      {uiText("方案")} {uiText(variant)} · {uiText(assignment.knit ? "针织鞋面" : isTrim ? "饰件" : "结构件")}
                    </span>
                  </div>

                  {/* 2-Column Row: Color + Material Select */}
                  <div className="cmf-grid-2">
                    <div className="cmf-field">
                      <span className="cmf-field-label">{uiText(isUpperRegion(region) ? "基础配色" : "主色调 HEX")}</span>
                      {noLinked?<span>{uiText("请先选择独立分色部位")}</span>:<ColorInput key={stableKey + "/base"+local} color={colorValue} onChange={color => edit({ color })} />}
                    </div>

                    {!isTrim ? (
                      <label className="cmf-field">
                        <span className="cmf-field-label">{uiText(assignment.knit ? "织纹类型" : "预览材质")}</span>
                        <select
                          aria-label={uiText(assignment.knit ? "织纹类型" : "材质")}
                          value={assignment.material}
                          onChange={event => {
                            const material = event.target.value as MaterialPreset;
                            edit({ material, repeatMm: MATERIALS[material].repeatMm });
                          }}
                        >
                          {(assignment.knit ? KNIT_PRESETS : ["foam", "weave", "rubber", "film"] as const).map(id => (
                            <option key={id} value={id}>{uiText(MATERIALS[id].label)}</option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <div className="cmf-field">
                        <span className="cmf-field-label">{uiText("结构属性")}</span>
                        <div className="cmf-static-pill">{uiText(MATERIALS[assignment.material].label)}</div>
                      </div>
                    )}
                  </div>

                  {!isTrim&&<Samples a={assignment} edit={edit}/>}
                  <button className="sample-link" onClick={()=>selectInspectorTab("tasks")}>{uiText(sampleState(assignment))}　{assignment.sampleId || uiText("材料与打样")} →</button>
                  {/* Finish 4-Segment Bar: 哑光 | 缎面 | 光面 | 磨砂半透 */}
                  <div className="cmf-field">
                    <span className="cmf-field-label">{uiText("表面效果")}</span>
                    <div className="cmf-finish-seg" role="group" aria-label={uiText("表面效果")}>
                      {FINISH_OPTIONS.map(option => (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={assignment.finish === option.id}
                          onClick={() => edit({ finish: option.id })}
                        >
                          {uiText(option.label)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Compact 2-Column Telemetry Sliders */}
                  {(hasBump || assignment.knit) && (
                    <div className="cmf-grid-2 cmf-sliders-grid">
                      {hasBump && (
                        <Slider
                          label={uiText(assignment.knit ? "织纹周期" : "纹理周期")}
                          min={1}
                          max={20}
                          step={0.5}
                          value={assignment.repeatMm}
                          display={assignment.repeatMm.toFixed(1) + " mm"}
                          onChange={repeatMm => edit({ repeatMm })}
                        />
                      )}
                      {assignment.knit && (
                        <>
                          <Slider
                            label={uiText("织纹方向")}
                            min={-180}
                            max={180}
                            step={1}
                            value={assignment.knit.directionDeg}
                            display={assignment.knit.directionDeg + "°"}
                            onChange={directionDeg => edit({ knit: { ...assignment.knit!, directionDeg } })}
                          />
                          <Slider
                            label={uiText("织纹凹凸")}
                            value={assignment.knit.relief}
                            onChange={relief => edit({ knit: { ...assignment.knit!, relief } })}
                          />
                        </>
                      )}
                    </div>
                  )}

                  {/* Quick Craft Summary Strip linking to Tab 2 */}
                  {(assignment.film || assignment.print) && (
                    <div className="cmf-craft-link-row">
                      <span className="technical">
                        {uiText(assignment.film ? `覆膜:${assignment.film.enabled ? "开" : "关"}` : "")}
                        {uiText(assignment.film && assignment.print ? " · " : "")}
                        {uiText(assignment.print ? `胶印:${assignment.print.enabled ? "开" : "关"}` : "")}
                      </span>
                      <button type="button" className="cmf-inline-link" onClick={() => selectInspectorTab("craft")}>
                        <span>{uiText("调整覆膜/胶印")}</span>
                        <ArrowRight size={11} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Compact Shoe-Space Functional Streamline Pattern Controls */}
                {whole && (
                  <div className="cmf-pattern-card" aria-label={uiText("鞋面流线肌理")}>
                    <div className="cmf-pattern-head">
                      <span>{uiText("鞋面流线肌理")}</span>
                      <span className="technical">{uiText(UPPER_PATTERNS[patternRecipe.pattern].label)}</span>
                    </div>
                    <div className="cmf-pattern-chips" role="group" aria-label={uiText("鞋面功能肌理结构")}>
                      {PATTERN_OPTIONS.map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          title={uiText(opt.desc)}
                          aria-pressed={patternRecipe.pattern === opt.id}
                          onClick={event => {
                            editPattern({ pattern: opt.id });
                            pulseElement(event.currentTarget);
                          }}
                        >
                          {uiText(opt.label)}
                        </button>
                      ))}
                    </div>
                    <div className="cmf-pattern-micro">
                      <label className="cmf-mini-swatch" title={uiText("流线渐变副色")}>
                        <span className="cmf-mini-swatch-dot" style={{ background: patternRecipe.secondaryColor }} aria-hidden="true" />
                        <input
                          type="color"
                          aria-label={uiText("流线副色")}
                          value={patternRecipe.secondaryColor}
                          onChange={event => editPattern({ secondaryColor: event.target.value })}
                        />
                        <span>{uiText("副色")}</span>
                      </label>
                      <label className="cmf-mini-swatch" title={uiText("热熔 TPU 骨架 / 鞍座饰条色")}>
                        <span className="cmf-mini-swatch-dot" style={{ background: patternRecipe.accentColor }} aria-hidden="true" />
                        <input
                          type="color"
                          aria-label={uiText("热熔饰条色")}
                          value={patternRecipe.accentColor}
                          onChange={event => editPattern({ accentColor: event.target.value })}
                        />
                        <span>{uiText("热熔")}</span>
                      </label>
                      <label className="cmf-mini-slider" title={uiText("热熔骨架与渐变对比强度")}>
                        <span>{uiText("强度")}</span>
                        <input
                          type="range"
                          aria-label={uiText("鞋面流线肌理强度")}
                          min={0}
                          max={1}
                          step={0.02}
                          value={patternRecipe.ribStrength}
                          onChange={event => {
                            const ribStrength = event.target.valueAsNumber;
                            editPattern({ ribStrength, gradientStrength: Math.min(1, ribStrength * 0.9) });
                          }}
                        />
                        <output className="technical">{Math.round(patternRecipe.ribStrength * 100)}%</output>
                      </label>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="cmf-tab-craft">
                {/* Compact 1-Row Variant Name Input */}
                <label className="cmf-name-inline">
                  <span className="cmf-field-label">{uiText("方案")} {uiText(variant)}</span>
                  <input
                    maxLength={40}
                    value={designName(recipe.name)}
                    aria-label={uiText("方案 " + variant + " 名称")}
                    onChange={event => {
                      pushHistory(`name:${variant}`);
                      const name = event.target.value;
                      onProject(prev => ({
                        ...prev,
                        variants: { ...prev.variants, [variant]: { ...prev.variants[variant], name } },
                      }));
                    }}
                  />
                </label>

                {/* Compact M4 Tech Craft Overlays: A-Bridge Facet Accent, Dust-Shield TPU, Force-Flow */}
                <div className="cmf-m4-card">
                  <div className="cmf-m4-toggles" role="group" aria-label={uiText("高级工艺与力学标注")}>
                    <button
                      type="button"
                      className="cmf-m4-toggle"
                      aria-pressed={bridgeAccent.enabled}
                      disabled={bridgeFacetCount === 0}
                      title={uiText("对中足 A 桥单折面施加局部点色")}
                      onClick={() => setBridgeAccent(prev => ({ ...prev, enabled: !prev.enabled }))}
                    >
                      <span>{uiText("A桥单折面点色")}</span>
                    </button>
                    <button
                      type="button"
                      className="cmf-m4-toggle"
                      aria-pressed={dustShield}
                      title={uiText("工艺候选 · 实样防尘和耐久待验证")} disabled={proceduralActive||!fold}
                      onClick={()=>change(recipe,undefined,!dustShield)}
                    >
                      <span>{uiText("防尘膜候选")}</span>
                    </button>
                    <button type="button" className="cmf-m4-toggle" onClick={()=>selectInspectorTab("tasks")}>{uiText("打样清单")}</button>
                  </div>
                  <div className={"cmf-facet-bar" + (bridgeAccent.enabled ? "" : " cmf-facet-bar--dim")}>
                    <span className="cmf-field-label">{uiText("A桥折面")}</span>
                    <div className="cmf-facet-stepper" role="group" aria-label={uiText("A桥折面序号")}>
                      <button
                        type="button"
                        aria-label={uiText("上一折面")}
                        disabled={bridgeFacetCount === 0}
                        onClick={() => stepBridgeFacet(-1)}
                      >
                        <ChevronLeft size={11} aria-hidden="true" />
                      </button>
                      <span className="technical">{uiText(safeFacetDisplay)}</span>
                      <button
                        type="button"
                        aria-label={uiText("下一折面")}
                        disabled={bridgeFacetCount === 0}
                        onClick={() => stepBridgeFacet(1)}
                      >
                        <ChevronRight size={11} aria-hidden="true" />
                      </button>
                    </div>
                    <label className="cmf-facet-color" title={uiText("A桥单折面点色（默认鼠尾草绿 #697D75）")}>
                      <span className="cmf-mini-swatch-dot" style={{ background: bridgeAccent.color }} aria-hidden="true" />
                      <input
                        type="color"
                        aria-label={uiText("A桥折面点色")}
                        value={bridgeAccent.color}
                        onChange={event => {
                          const color = event.target.value;
                          setBridgeAccent(prev => ({ ...prev, enabled: true, color }));
                        }}
                      />
                      <span className="technical">{uiText(bridgeAccent.color.toUpperCase())}</span>
                    </label>
                  </div>
                </div>

                {/* Upper TPU Film & 3D Print Craft Controls */}
                {(assignment.film || assignment.print) ? (
                  <div className="cmf-craft-cards">
                    {assignment.film && (
                      <div className="cmf-craft-card">
                        <div className="cmf-craft-card-head">
                          <span>{uiText("TPU 覆膜 ·")} {uiText(activeRegionLabel)}</span>
                          <ProcessToggle
                            label={uiText("启用")}
                            enabled={assignment.film.enabled}
                            onChange={enabled => edit({ film: { ...assignment.film!, enabled } })}
                          />
                        </div>
                        {assignment.film.enabled && (
                          <div className="cmf-craft-fields">
                            <div className="cmf-grid-2">
                              <div className="cmf-field">
                                <span className="cmf-field-label">{uiText("覆膜罩色")}</span>
                                <ColorInput
                                  key={stableKey + "/film"}
                                  label={uiText("覆膜罩色")}
                                  color={assignment.film.tint}
                                  onChange={tint => edit({ film: { ...assignment.film!, tint } })}
                                />
                              </div>
                              <Slider
                                label={uiText("罩色强度")}
                                value={assignment.film.strength}
                                onChange={strength => edit({ film: { ...assignment.film!, strength } })}
                              />
                            </div>
                            <Slider
                              label={uiText("覆膜光泽")}
                              value={assignment.film.gloss}
                              onChange={gloss => edit({ film: { ...assignment.film!, gloss } })}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {assignment.print && (
                      <div className="cmf-craft-card">
                        <div className="cmf-craft-card-head">
                          <span>{uiText("3D 胶印 ·")} {uiText(activeRegionLabel)}</span>
                          <ProcessToggle
                            label={uiText("启用")}
                            enabled={assignment.print.enabled}
                            onChange={enabled => edit({ print: { ...assignment.print!, enabled } })}
                          />
                        </div>
                        {assignment.print.enabled && (
                          <div className="cmf-craft-fields">
                            <div className="cmf-grid-2">
                              <div className="cmf-field">
                                <span className="cmf-field-label">{uiText("胶印颜色")}</span>
                                <ColorInput
                                  key={stableKey + "/print"}
                                  label={uiText("胶印颜色")}
                                  color={assignment.print.color}
                                  onChange={color => edit({ print: { ...assignment.print!, color } })}
                                />
                              </div>
                              <Slider
                                label={uiText("胶印光泽")}
                                value={assignment.print.gloss}
                                onChange={gloss => edit({ print: { ...assignment.print!, gloss } })}
                              />
                            </div>
                            <Slider
                              label={uiText("胶印凸感")}
                              value={assignment.print.relief}
                              onChange={relief => edit({ print: { ...assignment.print!, relief } })}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="cmf-craft-empty">
                    <span>{uiText("当前部位「")}{uiText(activeRegionLabel)}{uiText("」无鞋面覆膜或胶印层。")}</span>
                    {craftRegion && (
                      <button
                        type="button"
                        className="cmf-inline-link"
                        onClick={() => selectVariantAndRegion(variant, craftRegion.id)}
                      >
                        <span>{uiText("切至")}{uiText(regionLabel(craftRegion))}</span>
                        <ArrowRight size={11} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}

                {/* Region BOM Metadata */}
                <div className="cmf-bom-card">
                  <div className="cmf-craft-card-head">
                    <span>{uiText("BOM 制样元数据 ·")} {uiText(activeRegionLabel)}</span>
                    <span className="technical">{uiText(region.id)}</span>
                  </div>
                  <div className="cmf-grid-2">
                    <label className="cmf-field">
                      <span className="cmf-field-label">{uiText("材料编号")}</span>
                      <input
                        maxLength={80}
                        value={assignment.materialCode}
                        placeholder={uiText("供应商/内部编号")}
                        onChange={event => edit({ materialCode: event.target.value })}
                      />
                    </label>
                    <label className="cmf-field">
                      <span className="cmf-field-label">{uiText("实物样号")}</span>
                      <input
                        maxLength={80}
                        value={assignment.sampleId}
                        placeholder={uiText("色板/材料样号")}
                        onChange={event => edit({ sampleId: event.target.value,recheck:true })}
                      />
                    </label>
                  </div>
                  <label className="cmf-field">
                    <span className="cmf-field-label">{uiText("表面工艺备注")}</span>
                    <input
                      maxLength={120}
                      value={assignment.process}
                      placeholder={uiText("例如 模压哑光 / 磨砂半透 TPU / 局部压纹")}
                      onChange={event => edit({ process: event.target.value })}
                    />
                  </label>
                </div>
              </div>
            )}
          </AnimatedPanel>
        </aside>
      </Drawer>}
    </WorkbenchShell>

    {/* Full 13-Region SpaceX BOM Modal Overlay */}
    <dialog
      ref={bomDialogRef}
      className="cmf-bom-dialog"
      aria-labelledby="cmf-bom-dialog-title"
      onClick={event => {
        if (event.target === event.currentTarget) bomDialogRef.current?.close();
      }}
    >
      <div className="cmf-bom-frame">
        <header className="cmf-bom-header">
          <div>
            <h2 id="cmf-bom-dialog-title">{uiText("完整")} {manifest.regions.length} {uiText("部位 CMF BOM 对照表")}</h2>
            <p className="technical">{uiText(geometryRevision)} · {uiText(dimensionSummary)} {uiText("· 点击任意单元格直达编辑")}</p>
          </div>
          <div className="cmf-bom-header-actions">
            <button type="button" className="button" onClick={exportCsv}>
              <FileSpreadsheet size={13} aria-hidden="true" />
              <span>{uiText("导出 CSV")}</span>
            </button>
            <button
              type="button"
              className="button icon-button"
              aria-label={uiText("关闭 BOM 表")}
              onClick={() => bomDialogRef.current?.close()}
            >
              <X size={15} />
            </button>
          </div>
        </header>

        <div className="cmf-bom-scroll">
          <table className="cmf-bom-table">
            <thead>
              <tr>
                <th scope="col">{uiText("分区")}</th>
                <th scope="col">{uiText("部位")}</th>
                <th scope="col">A · {designName(variantTitle(project, "A"))}</th>
                <th scope="col">B · {designName(variantTitle(project, "B"))}</th>
              </tr>
            </thead>
            <tbody>
              {manifest.regions.map(item => {
                const label = regionLabel(item);
                const groupTag = isUpperRegion(item) ? "鞋面" : "鞋底";
                return (
                  <tr key={item.id} data-selected={region.id === item.id}>
                    <td className="cmf-bom-group technical">{uiText(groupTag)}</td>
                    <th scope="row">{uiText(label)}</th>
                    {VARIANT_IDS.map(id => {
                      const entry = project.variants[id].assignments[item.id];
                      const flags = [
                        entry.film?.enabled ? "覆膜" : "",
                        entry.print?.enabled ? "胶印" : "",
                        entry.materialCode,
                        entry.sampleId,entry.recheck?"待复核":"",
                      ].filter(Boolean).join(" · ");
                      return (
                        <td key={id}>
                          <button
                            type="button"
                            className="cmf-bom-cell"
                            aria-label={uiText("编辑 " + id + " " + label)}
                            aria-pressed={variant === id && region.id === item.id}
                            onClick={() => {
                              selectVariantAndRegion(id, item.id);
                              bomDialogRef.current?.close();
                            }}
                          >
                            <i className="cmf-swatch-xs" style={{ background: entry.color }} aria-hidden="true" />
                            <span className="technical">{uiText(item.id===foldRegion&&project.variants[id].foldColors?foldRows(manifest,project.variants[id]).map(z=>z.name+" "+z.color).join(" / "):entry.color.toUpperCase())}</span>
                            <span className="cmf-bom-spec">
                              {uiText(MATERIALS[entry.material].label)} / {uiText(finishShortLabel(entry.finish))}
                            </span>
                            {flags && <span className="cmf-bom-meta technical">{flags}</span>}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </dialog>

    {/* SpaceX Tech-Pack Composite Review Sheet Modal (PNG Download & Print) */}
    <dialog
      ref={techPackDialogRef}
      className="cmf-techpack-dialog"
      aria-labelledby="cmf-techpack-title"
      onClick={event => {
        if (event.target === event.currentTarget) techPackDialogRef.current?.close();
      }}
    >
      <div className="cmf-techpack-frame">
        <header className="cmf-bom-header cmf-no-print">
          <div>
            <h2 id="cmf-techpack-title">{uiText("SUPER A · Tech-Pack 评审单")}</h2>
            <p className="technical">
              {uiText(geometryRevision)} · {uiText(dimensionSummary)}
              {uiText(proceduralSole?.atssl ? ` · 估算 DS I ${proceduralSole.atssl.ds1.toFixed(1)} / ER ${proceduralSole.atssl.energyReturnPct.toFixed(0)}%` : "")}
            </p>
          </div>
          <div className="cmf-bom-header-actions">
            {techPackSheet && (
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  download(`${prefix}-tech-pack.png`, techPackSheet.blob, "image/png");
                  bindings.setNotice({ text: "已下载 Tech-Pack 高清评审单 PNG。" });
                }}
              >
                <Download size={13} aria-hidden="true" />
                <span>{uiText("下载 PNG")}</span>
              </button>
            )}
            <button
              type="button"
              className="button"
              onClick={() => window.print()}
            >
              <Printer size={13} aria-hidden="true" />
              <span>{uiText("打印评审单")}</span>
            </button>
            <button
              type="button"
              className="button icon-button"
              aria-label={uiText("关闭 Tech-Pack 评审单")}
              onClick={() => techPackDialogRef.current?.close()}
            >
              <X size={15} />
            </button>
          </div>
        </header>
        <div className="cmf-techpack-body">
          {techPackSheet && (
            <img
              className="cmf-techpack-img"
              src={techPackSheet.url}
              alt={uiText("SUPER A Tech-Pack CMF 与力学评审单")}
            />
          )}
        </div>
      </div>
    </dialog>
  </div>;
}