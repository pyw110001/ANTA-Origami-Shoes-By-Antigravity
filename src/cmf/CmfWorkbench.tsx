import {emptyReview} from "../review.ts";
import {DesignRail,RangeHint,Samples,Tasks} from "./DesignRail.tsx";
import {StudioStage} from "../StudioStage.tsx";
import {freeze,sampleState} from "../portfolio.ts";
import {reviseRecipe} from "./cmfProject.ts";
import { useEffect, useRef, useState, type ChangeEvent, type Dispatch, type SetStateAction } from "react";
import {
  ArrowLeftRight, ArrowRight, Bookmark, ChevronLeft, ChevronRight, Columns2, Copy, Download,
  FileSpreadsheet, FileUp, Layers, LayoutGrid, Lightbulb, Maximize2, Minimize2, Moon,
  PanelLeftOpen, Printer, Redo2, RotateCcw, Sun, Table2, Undo2, X, ZoomIn,
} from "lucide-react";
import { download } from "../files.ts";
import { WorkbenchShell, type WorkbenchBindings } from "../WorkbenchShell.tsx";
import {
  DURATION_FAST, EASE_OUT, Flip, gsap, prefersReducedMotion, useGSAP, useStageEnter,
  type CmfRevealStage, type StudioLighting,
} from "../motion/gsapSetup.ts";
import {
  AnimatedPanel, DecryptedMetric, FlipTabs, GlareSwatch, StudioDock,
  type FlipTabItem, type StudioDockItem,
} from "../ui/bits/index.ts";
import { disposeAssetScene, loadCmfScene, readCmfAsset } from "./cmfAsset.ts";
import {
  CMF_PALETTE_PRESETS, CMF_VIEWS, DEFAULT_BRIDGE_FACET_COLOR, FINISHES, FOLD_NAMES, KNIT_PRESETS,
  MATERIALS, UPPER_PATTERNS, VARIANT_IDS, applyPalettePreset, attachSuperA, canAttachSuperA,
  defaultPatternRecipe, findPalettePreset, foldRegionLabel, isUpperRegion,
  newCmfProject, shoeFold, variantTitle,
  type BridgeFacetAccentOptions, type CmfAsset, type CmfAssignment, type CmfPaletteCategory,
  type CmfPalettePresetId, type CmfPatternRecipe, type CmfProject, type CmfRegion, type CmfVariant,
  type FinishPreset, type MaterialPreset, type UpperPatternId, type VariantId,
} from "./cmfProject.ts";
import type { FoldEntry } from "./cmfCatalog.ts";
import { createCmfViewer, type CmfViewer } from "./cmfViewer.ts";
import { activeExperiment, reviewCsv, geometryTitle, draftKey } from "../review.ts";
import { WIDE_WATERBOMB, FOLD_ENTRIES } from "./cmfCatalog.ts";
import "./cmf.css";

const REVEAL_STAGES: readonly { id: CmfRevealStage; label: string }[] = [
  { id: "sketch", label: "线框" },
  { id: "solid", label: "素模" },
  { id: "cmf", label: "CMF" },
] as const;

const STUDIO_LIGHTS: readonly { id: StudioLighting; label: string; icon: typeof Moon }[] = [
  { id: "dark-rim", label: "轮廓", icon: Moon },
  { id: "office", label: "白棚", icon: Lightbulb },
  { id:"raking",label:"掠射",icon:Sun },
  { id: "daylight", label: "日光", icon: Sun },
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
    <label className="cmf-swatch-trigger" style={{ background: color }} title={"选取" + label}>
      <input type="color" aria-label={"选取" + label} value={color} onChange={event => {
        const value = event.target.value;
        setDraft({ fromColor: value, value });
        onChange(value);
      }}/>
    </label>
    <input aria-label={label + " HEX"} maxLength={7} spellCheck={false} value={text.toUpperCase()}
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
    <span>{label}<output>{display ?? Math.round(value * 100) + "%"}</output></span>
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value}
      onChange={event => onChange(event.target.valueAsNumber)} />
  </label>;
}

function ProcessToggle({ enabled, label, onChange }: {
  enabled: boolean; label: string; onChange: (enabled: boolean) => void;
}) {
  return <label className="cmf-process-toggle">
    <input type="checkbox" checked={enabled} onChange={event => onChange(event.target.checked)} />
    <span>{label}</span>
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
  const {lighting,setLighting}=flow;
  const selection={variant:flow.variant,region:flow.region};
  const [split,setSplit]=useState<number|null>(null);
  const [differences,setDifferences]=useState(false);
  const [expanded,setExpanded]=useState(false);

  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("appearance");
  const [presetFilter, setPresetFilter] = useState<PresetFilter>("all");
  const [revealStage, setRevealStage] = useState<CmfRevealStage>("cmf");

  const [importing, setImporting] = useState(false);
  const [compareForms,setCompareForms]=useState(false);

  const [solo,setSolo]=useState(true),[rail,setRail]=useState(()=>window.innerWidth>=1140),[macro,setMacro]=useState(false);
  const bridgeAccent:BridgeFacetAccentOptions=project.variants[flow.variant].bridge??{enabled:false,facetIndex:0,color:DEFAULT_BRIDGE_FACET_COLOR};
  function setBridgeAccent(fn:(b:BridgeFacetAccentOptions)=>BridgeFacetAccentOptions){change({...recipe,bridge:fn(bridgeAccent)})}
  useEffect(()=>{
    const mq=window.matchMedia("(max-width:1139px)");
    const resize=()=>setRail(!mq.matches);
    mq.addEventListener("change",resize);return ()=>mq.removeEventListener("change",resize);
  },[]);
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
    pick: (_variant: VariantId, _region: string) => {},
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
  const assignmentA = project.variants.A.assignments[region.id];
  const assignmentB = project.variants.B.assignments[region.id];
  const ready = state?.key === previewKey && !state.error;
  const error = state?.key === previewKey ? state.error : undefined;

  const activeHistory = history.assetSha === manifest.sha256
    ? history
    : { assetSha: manifest.sha256, past: [], future: [] };
  const canUndo = activeHistory.past.length > 0;
  const canRedo = activeHistory.future.length > 0;

  const regionLabel = (item: CmfRegion) => foldRegionLabel(fold, item.id, item.label);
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
          entries: forms.map(({ label, asset }, i) => ({ label, revision: asset.manifest.revision, scene: scenes[i] })),
          assignments: formsBaseline.assignments,
          patternRecipe: formsBaseline.patternRecipe,
        } : {
          kind: "cmf",
          scene: primaryScene,
          onPick: (pickedVariant, pickedRegion) => handlersRef.current.pick(pickedVariant, pickedRegion),
        }, current.current);
        viewer.current = created;
        const cfg = displaySettings.current;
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
        created.restorePose(flow.camera.current);
        if (cfg.forceFlow) {
          created.setForceFlow(true);
        }
        setState({ key: previewKey });
      } catch (err) {
        scenes.forEach(disposeAssetScene);
        setState({ key: previewKey, error: err instanceof Error ? err.message : "无法载入分区模型。" });
      }
    });
    return () => {
      live = false;
      if(viewer.current)flow.camera.current=viewer.current.capturePose();
      viewer.current?.dispose();
      viewer.current = null;
    };
  }, [asset,compareForms,forms,previewKey]);
  useEffect(()=>{
    viewer.current?.setSolo(!compareForms&&solo?variant:null);
    viewer.current?.setComparison(compareForms||solo?null:split, !compareForms&&!solo&&differences);
  },[compareForms,split,differences,ready,solo,variant]);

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
      if (event.key === "Escape") setExpanded(false);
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
  }, [compareForms]);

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
    flow.pick(nextVariant,nextRegion??selection.region);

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
    const next={...project,variants:cloneVariants(saved.variants)};
    flow.setBook(b=>({...b,drafts:{...b.drafts,...Object.fromEntries(VARIANT_IDS.map((v,i)=>[draftKey(project,v),saved.reviews[i]]))}}));
    onProject(next);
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
    change({...recipe,assignments:{...recipe.assignments,[region.id]:{...assignment,...patch}}},region.id+Object.keys(patch).join())
  }
  function editPattern(patch:Partial<CmfPatternRecipe>){
    change({...recipe,patternRecipe:{...patternRecipe,...patch}},"pattern"+Object.keys(patch).join())
  }

  function applyPreset(presetId: CmfPalettePresetId, buttonEl: HTMLElement) {
    const preset = findPalettePreset(presetId);
    if (!preset)return;
    if(Object.values(recipe.tasks??{}).some(t=>t.record||t.sample||t.status!=="待确认"))flow.setBook(b=>freeze(b,project,variant,region.id));
    change(applyPalettePreset(recipe,presetId,fold),undefined,preset.recommendedDustShield===undefined?dustShield:!!fold&&!proceduralActive&&preset.recommendedDustShield);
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
    download(prefix + "-materials.csv", reviewCsv(project,flow.book), "text/csv;charset=utf-8");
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
          return v+" · "+(r?.outcome??"待评审")+"  "+(r?.shield?"覆膜候选 · 待验证  ":"")+(r?.notes??"")+"  后续 "+(r?.next||"待定");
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
    setCompareForms(false);

    onChooseForm(next);
  }

  function toggleCompare(nextCompare: boolean) {
    if (nextCompare === compareForms) return;
    setSplit(null);setDifferences(false);
    setCompareForms(nextCompare);
  }

  const activeLightingLabel = STUDIO_LIGHTS.find(item => item.id === lighting)?.label ?? "暗黑";
  const activeStageLabel = REVEAL_STAGES.find(item => item.id === revealStage)?.label ?? "CMF";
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

  const dockItems: StudioDockItem[] = [];
  if (!compareForms) {
    if (!rail) {
      dockItems.push({
        id: "rail",
        label: "方案库",
        icon: <PanelLeftOpen size={13} />,
        onClick: () => setRail(true),
        title: "展开左侧设计方案库",
      });
    }
    dockItems.push({
      id: "macro",
      label: "材质微距",
      icon: <ZoomIn size={13} />,
      active: macro,
      onClick: () => setMacro(prev => !prev),
      title: "打开/关闭当前分区材质微距视窗",
    });
    if (!solo) {
      dockItems.push(
        {
          id: "split",
          label: "滑动分屏",
          icon: <Columns2 size={13} />,
          active: split !== null,
          dividerBefore: true,
          onClick: () => setSplit(prev => (prev === null ? 50 : null)),
          title: "切换 A/B 滑动分屏对比",
        },
        {
          id: "diff",
          label: "仅看差异",
          icon: <Layers size={13} />,
          active: differences,
          onClick: () => setDifferences(prev => !prev),
          title: "仅显示 A/B 存在差异的分区",
        },
      );
    }
    dockItems.push(
      {
        id: "pin",
        label: "收藏版本",
        icon: <Bookmark size={13} />,
        dividerBefore: true,
        onClick: () => {
          if (ready) flow.pin(viewer.current?.candidateImage(variant));
        },
        title: ready ? "保存当前配色方案至方案库" : "正在载入模型",
      },
      {
        id: "compare",
        label: "方案对比",
        icon: <LayoutGrid size={13} />,
        onClick: () => flow.go(5),
        title: "前往 03 方案对比",
      },
    );
  }
  dockItems.push({
    id: "expand",
    label: expanded ? "显示面板" : "隐藏面板",
    icon: expanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />,
    active: expanded,
    dividerBefore: !compareForms,
    onClick: () => setExpanded(prev => !prev),
    title: expanded ? "恢复左右面板" : "全屏欣赏 3D 鞋履 (Esc 退出)",
  });

  handlersRef.current = {
    pick: (pickedVariant, pickedRegion) => {
      selectVariantAndRegion(pickedVariant, pickedRegion);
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
        { format: "obj", label: "导出烘焙 GLB (.glb)", run: exportGlb, disabled: !ready },
        { format: "svg", label: "Tech-Pack 评审单 (PNG/打印)", run: openTechPack, disabled: !ready },
        { format: "csv", label: "分区用料表 CSV", run: exportCsv },
      ]}>
      {!compareForms&&rail&&!expanded&&<DesignRail flow={flow} project={project} change={change} collapse={()=>setRail(false)}/>}
      <section className={"cmf-review" + (compareForms ? " cmf-shapes" : "")} aria-label={title}>
        {/* Row 1: Compact 34px SpaceX Mission Control Strip */}
        <div className="cmf-mission-strip" data-gsap="reveal">
          <nav className="cmf-seg-group cmf-fold-tabs" aria-label="折纸构型">
            {forms.map(form => (
              <button
                type="button"
                key={form.key}
                aria-pressed={!compareForms && !proceduralActive && (manifest.sha256 === form.asset.manifest.sha256 || project.journey?.fold === form.key)}
                onClick={() => chooseForm(form.asset)}
              >
                {form.label}
              </button>
            ))}
            {flow.labAsset && (
              <button
                type="button"
                className="cmf-procedural-pill"
                aria-pressed={proceduralActive}
                title={flow.labAsset.manifest.source.variant}
                onClick={() => {
                  setCompareForms(false);
                  chooseForm(flow.labAsset!);
                }}
              >
                参数化中底
              </button>
            )}
          </nav>

          {(compareForms||fold==="waterbomb")&&<button className="tool-mini" title="切换水雷折腰窗" onClick={()=>{
            if(compareForms)flow.setWide(!flow.wide);
            else chooseForm(flow.wide?FOLD_ENTRIES[0].asset:WIDE_WATERBOMB);
          }}>{flow.wide?"1.12×":"1.00×"}</button>}
          <span className="cmf-strip-sep" aria-hidden="true" />

          <div ref={revealBarRef} className="cmf-segmented-pill cmf-stage-peek" role="group" aria-label="三阶段透视">
            {REVEAL_STAGES.map(item => (
              <button
                key={item.id}
                type="button"
                aria-pressed={revealStage === item.id}
                onClick={() => selectRevealStage(item.id)}
              >
                {revealStage === item.id && (
                  <span className="cmf-pill-indicator" data-flip-id="cmf-reveal-pill" aria-hidden="true" />
                )}
                <span className="cmf-pill-label">{item.label}</span>
              </button>
            ))}
          </div>

          <span className="cmf-strip-sep" aria-hidden="true" />

          <div className="cmf-seg-group cmf-lighting-switch" role="group" aria-label="棚拍光照环境">
            {STUDIO_LIGHTS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={lighting === id}
                onClick={event => {
                  setLighting(id);
                  pulseElement(event.currentTarget);
                }}
              >
                <Icon size={11} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="cmf-strip-right">
            <div className="cmf-seg-group cmf-compare-toggle" role="group" aria-label="视图对照模式">
              <button type="button" aria-pressed={solo&&!compareForms} onClick={()=>{toggleCompare(false);setSolo(true)}}>单款</button>
              <button type="button" aria-pressed={!solo&&!compareForms} onClick={() => {toggleCompare(false);setSolo(false)}}>A/B</button>
              <button type="button" aria-pressed={compareForms} onClick={() => toggleCompare(true)} disabled={!fold}>三款</button>
            </div>

            <input className="visually-hidden" type="file" accept=".glb,.json" multiple tabIndex={-1}
              ref={fileInput} aria-label="选择 GLB 和分区表" onChange={importAsset}/>
            {!compareForms && compatibleAssembly && (
              <button type="button" className="cmf-strip-btn" onClick={applyUpper}>接入鞋面</button>
            )}
            <button
              type="button"
              className="cmf-strip-btn"
              onClick={() => fileInput.current?.click()}
              disabled={importing}
              title="同时选择 GLB 和对应的分区表 JSON"
            >
              <FileUp size={12} aria-hidden="true" />
              <span>{importing ? "核对中" : "导入"}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Compact 26px Camera Presets & Telemetry Bar */}
        <div className="cmf-viewbar">
          <nav aria-label="共享视角" className="cmf-views">
            {CMF_VIEWS.filter(view => compareForms || whole || view.id !== "upperDetail").map(view => (
              <button
                key={view.id}
                type="button"
                aria-pressed={project.view === view.id}
                onClick={() => {
                  if (project.view === view.id) viewer.current?.setView(view.id);
                  else onProject(prev => ({ ...prev, view: view.id }));
                }}
              >
                {view.label}
              </button>
            ))}
            <button
              type="button"
              className="cmf-view-reset"
              aria-label="重置视角"
              title="重置视角"
              onClick={() => viewer.current?.resetView()}
            >
              <RotateCcw size={11} />
            </button>
          </nav>

          <div className="cmf-geo-telemetry technical" title={title}>
            <span>{compareForms ? recipe.name : geometryRevision}</span>
            <span className="cmf-dot-sep" aria-hidden="true">/</span>
            <span>{compareForms ? "280×105 mm" : dimensionSummary}</span>
          </div>
        </div>

        {/* Full-Height Unobstructed 3D Viewport */}
        <div className="cmf-stage" data-gsap="reveal">
          <div className="cmf-viewport" aria-busy={!ready && !error}>
            <div className="cmf-canvas" ref={viewport} />
            {!compareForms&&!solo&&split!==null&&<div className="split-scrub" style={{left:split+"%"}}><span title="拖动比较配方" onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={e=>{
                if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
                const rect=viewport.current!.getBoundingClientRect();
                setSplit(Math.min(99,Math.max(1,Math.round((e.clientX-rect.left)/rect.width*100))));
              }}>↔</span></div>}
            <div className="cmf-dock-shell">
              {!compareForms && !solo && split !== null && (
                <div className="cmf-split-pill">
                  <span className="cmf-split-pill-label">分屏</span>
                  <input
                    type="range"
                    aria-label="分屏位置"
                    min="1"
                    max="99"
                    value={split}
                    onChange={e => setSplit(Number(e.target.value))}
                  />
                  <span className="cmf-split-pill-val technical">{split}%</span>
                </div>
              )}
              <StudioDock
                items={dockItems}
                magnification={1.12}
                distance={88}
                className="cmf-studio-dock"
                ariaLabel="视口快捷工具栏"
              />
            </div>
            {macro && !compareForms && (
              <div className="macro6 cmf-macro-pip">
                <div className="cmf-macro-head">
                  <span className="cmf-macro-title">材质微距 · {activeRegionLabel}</span>
                  <button
                    type="button"
                    className="cmf-macro-close"
                    aria-label="关闭材质微距"
                    onClick={() => setMacro(false)}
                  >
                    <X size={11} aria-hidden="true" />
                  </button>
                </div>
                <StudioStage
                  live
                  items={[{ asset, id: variant, recipe, shield: dustShield }]}
                  lighting={lighting}
                  view={region.id.startsWith("upper.") ? "upperDetail" : region.id === "midsole.bridge" ? "midfoot" : fold === "miura" ? "fore" : "detail"}
                />
              </div>
            )}
            <div className="cmf-tile-labels" data-solo={solo&&!compareForms}>
              {compareForms ? forms.map(form => (
                <div className="cmf-tile" key={form.key}>
                  <button type="button" className="cmf-tile-title" onClick={() => chooseForm(form.asset)}>
                    <span className="cmf-letter">●</span>
                    <span>{form.label} · {form.key==="waterbomb"?(flow.wide?"1.12×":"1.00×"):""} {variant} 同色</span>
                  </button>
                </div>
              )) : (solo?[variant]:VARIANT_IDS).map(id => (
                <div className="cmf-tile" key={id}>
                  <button
                    type="button"
                    className="cmf-tile-title"
                    aria-pressed={variant === id}
                    onClick={() => selectVariantAndRegion(id)}
                  >
                    <span className="cmf-letter">{id}</span>
                    <span>{variantTitle(project, id)}</span>
                  </button>
                </div>
              ))}
            </div>
            {!ready && (
              <div className={error ? "cmf-preview-status cmf-error" : "cmf-preview-status"}
                role={error ? "alert" : "status"}>
                {error ?? "正在载入分区模型..."}
              </div>
            )}
          </div>
        </div>

        {/* Compact 34px Bottom Telemetry Strip */}
        <div className="cmf-telemetry-bar">
          {!compareForms ? (
            <>
              <div className="cmf-telemetry-readout">
                <span className="cmf-telemetry-region" title={activeRegionLabel}>
                  当前部位 · {activeRegionLabel}
                </span>
                <button
                  type="button"
                  className="cmf-spec-chip"
                  aria-pressed={variant === "A"}
                  onClick={() => selectVariantAndRegion("A")}
                >
                  <span className="cmf-spec-tag">A</span>
                  <i className="cmf-swatch-xs" style={{ background: assignmentA.color }} aria-hidden="true" />
                  <DecryptedMetric value={assignmentA.color.toUpperCase()} className="technical" duration={0.28} />
                  <span className="cmf-spec-finish">{finishShortLabel(assignmentA.finish)}</span>
                </button>
                <span className="cmf-vs">vs</span>
                <button
                  type="button"
                  className="cmf-spec-chip"
                  aria-pressed={variant === "B"}
                  onClick={() => selectVariantAndRegion("B")}
                >
                  <span className="cmf-spec-tag">B</span>
                  <i className="cmf-swatch-xs" style={{ background: assignmentB.color }} aria-hidden="true" />
                  <DecryptedMetric value={assignmentB.color.toUpperCase()} className="technical" duration={0.28} />
                  <span className="cmf-spec-finish">{finishShortLabel(assignmentB.finish)}</span>
                </button>
                {proceduralSole?.atssl && (
                  <div
                    className="cmf-atssl-pill technical"
                    title={`ATSSL 5D 力学摘要 · ${proceduralSole.label} · DFM ${proceduralSole.atssl.dfm.overall.toUpperCase()}`}
                  >
                    <span className="cmf-atssl-tag">估算</span>
                    <span>
                      DS I <DecryptedMetric value={proceduralSole.atssl.ds1} decimals={1} duration={0.32} />
                    </span>
                    <span className="cmf-dot-sep">/</span>
                    <span>
                      DS II <DecryptedMetric value={proceduralSole.atssl.ds2} decimals={1} duration={0.32} />
                    </span>
                    <span className="cmf-dot-sep">/</span>
                    <span>
                      ER <DecryptedMetric value={proceduralSole.atssl.energyReturnPct} decimals={0} suffix="%" duration={0.32} />
                    </span>
                    <span className="cmf-dot-sep">/</span>
                    <span>
                      ν <DecryptedMetric
                        value={proceduralSole.atssl.effectiveNu}
                        decimals={2}
                        prefix={proceduralSole.atssl.effectiveNu >= 0 ? "+" : ""}
                        duration={0.32}
                      />
                    </span>
                  </div>
                )}
              </div>
              <button
                type="button"
                className="cmf-bom-trigger"
                onClick={() => bomDialogRef.current?.showModal()}
              >
                <Table2 size={12} aria-hidden="true" />
                <span>查看完整 {manifest.regions.length} 部位 BOM 表</span>
              </button>
            </>
          ) : (
            <>
              <span className="cmf-telemetry-hint technical">
                {variant} 配方 · {activeLightingLabel} · {activeStageLabel} · 同步相机 · 仅对比 GH 形态
              </span>
              <button type="button" className="cmf-bom-trigger" onClick={() => toggleCompare(false)}>
                <span>返回 A/B 精细配色</span>
              </button>
            </>
          )}
        </div>
      </section>

      {!compareForms && (
        <aside className="cmf-inspector" aria-label="分区材质编辑">
          {/* Row 1 (28px): Header + A/B Switcher + Compact Actions */}
          <div className="cmf-inspector-head" data-gsap="reveal">
            <div className="cmf-inspector-title">
              <h2>分区材质</h2>
              <div ref={variantSwitchRef} className="cmf-switch" role="group" aria-label="编辑方案">
                {VARIANT_IDS.map(id => (
                  <button
                    key={id}
                    type="button"
                    aria-label={"编辑方案 " + id}
                    aria-pressed={variant === id}
                    onClick={() => selectVariantAndRegion(id)}
                  >
                    {variant === id && (
                      <span className="cmf-pill-indicator" data-flip-id="cmf-variant-pill" aria-hidden="true" />
                    )}
                    <span className="cmf-pill-label">{id}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="cmf-quick-actions" role="group" aria-label="方案快捷操作">
              <button
                type="button"
                className="cmf-quick-btn"
                disabled={!canUndo}
                title="撤销 (Ctrl+Z)"
                aria-label="撤销"
                onClick={event => undo(event.currentTarget)}
              >
                <Undo2 size={11} aria-hidden="true" />
                <span>撤销</span>
              </button>
              <button
                type="button"
                className="cmf-quick-btn"
                disabled={!canRedo}
                title="重做 (Ctrl+Shift+Z)"
                aria-label="重做"
                onClick={event => redo(event.currentTarget)}
              >
                <Redo2 size={11} aria-hidden="true" />
                <span>重做</span>
              </button>
              <button
                type="button"
                className="cmf-quick-btn"
                title="将方案 A 的全部配色与工艺复制到方案 B"
                onClick={event => copyAtoB(event.currentTarget)}
              >
                <Copy size={11} aria-hidden="true" />
                <span>A→B</span>
              </button>
              <button
                type="button"
                className="cmf-quick-btn"
                title="互换方案 A 与方案 B"
                onClick={event => swapAB(event.currentTarget)}
              >
                <ArrowLeftRight size={11} aria-hidden="true" />
                <span>A↔B</span>
              </button>
            </div>
          </div>

          {/* Row 2: Single-line Focus Telemetry Banner + 4-Tab FlipTabs Switcher */}
          <RangeHint flow={flow} project={project} preview={()=>viewer.current?.highlightRegion(variant,region.id)}/>
          <FlipTabs
            items={INSPECTOR_TABS}
            activeId={inspectorTab}
            onSelect={id => selectInspectorTab(id as InspectorTab)}
            variant="pill"
            className="cmf-inspector-tabs cmf-inspector-flip-tabs"
            ariaLabel="参数面板切换"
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
                <div className="cmf-preset-filters" role="group" aria-label="按汇报类别筛选配色预设">
                  {PRESET_FILTERS.map(filter => (
                    <button
                      key={filter.id}
                      type="button"
                      aria-pressed={presetFilter === filter.id}
                      onClick={() => setPresetFilter(filter.id)}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>

                <div
                  className="cmf-preset-grid"
                  data-dense={presetFilter === "all" ? "true" : "false"}
                  role="group"
                  aria-label="安踏×同济折纸汇报 12 套官方 CMF 预设"
                >
                  {filteredPresets.map(preset => {
                    const isActive = recipe.name === preset.name || recipe.name === preset.label;
                    return (
                      <GlareSwatch
                        key={preset.id}
                        active={isActive}
                        className="cmf-preset-card"
                        title={`${preset.name} (${preset.sourceTag}) · ${preset.subtitle}`}
                        onClick={event => applyPreset(preset.id, event.currentTarget)}
                      >
                        <div className="cmf-preset-card-top">
                          <strong className="cmf-preset-name">{preset.shortName}</strong>
                          <span
                            className="cmf-preset-source technical"
                            data-selected={preset.category === "selected"}
                          >
                            {preset.sourceTag}
                          </span>
                        </div>
                        <div className="cmf-preset-card-mid">
                          <span className="cmf-preset-series">{preset.name.split(" · ")[0]}</span>
                          <span className="cmf-preset-finish">{preset.finishBadge}</span>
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
                      <em className="technical">方案 {variant}</em>
                      <strong>{activePreset ? activePreset.name : recipe.name}</strong>
                    </span>
                    <span className="cmf-preset-footer-sub">
                      {activePreset
                        ? `${activePreset.sourceTag} · ${activePreset.subtitle}`
                        : "自定义分区配方 · 点击上方预设一键切换全套材质与工艺"}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="cmf-inline-link"
                    onClick={() => selectInspectorTab("appearance")}
                  >
                    <span>细调分区</span>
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
                      <span>鞋底</span>
                      <span className="technical">({soleRegions.length})</span>
                    </div>
                    <div className="cmf-zones" role="group" aria-label="选择鞋底分区">
                      {soleRegions.map(item => (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={region.id === item.id}
                          onClick={() => selectVariantAndRegion(variant, item.id)}
                        >
                          <i className="cmf-swatch-xs" aria-hidden="true" style={{ background: recipe.assignments[item.id].color }} />
                          <span>{regionLabel(item)}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {upperRegions.length > 0 && (
                    <div className="cmf-zone-group">
                      <div className="cmf-group-label">
                        <span>鞋面</span>
                        <span className="technical">({upperRegions.length})</span>
                      </div>
                      <div className="cmf-zones" role="group" aria-label="选择鞋面分区">
                        {upperRegions.map(item => (
                          <button
                            key={item.id}
                            type="button"
                            aria-pressed={region.id === item.id}
                            onClick={() => selectVariantAndRegion(variant, item.id)}
                          >
                            <i className="cmf-swatch-xs" aria-hidden="true" style={{ background: recipe.assignments[item.id].color }} />
                            <span>{regionLabel(item)}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Active Region Surface & Texture Telemetry Editor */}
                <div className="cmf-editor-panel">
                  <div className="cmf-editor-head">
                    <span className="cmf-editor-region">{activeRegionLabel}</span>
                    <span className="cmf-editor-meta technical">
                      方案 {variant} · {assignment.knit ? "针织鞋面" : isTrim ? "饰件" : "结构件"}
                    </span>
                  </div>

                  {/* 2-Column Row: Color + Material Select */}
                  <div className="cmf-grid-2">
                    <div className="cmf-field">
                      <span className="cmf-field-label">{isUpperRegion(region) ? "基础配色" : "主色调 HEX"}</span>
                      <ColorInput key={stableKey + "/base"} color={assignment.color} onChange={color => edit({ color })} />
                    </div>

                    {!isTrim ? (
                      <label className="cmf-field">
                        <span className="cmf-field-label">{assignment.knit ? "织纹类型" : "预览材质"}</span>
                        <select
                          aria-label={assignment.knit ? "织纹类型" : "材质"}
                          value={assignment.material}
                          onChange={event => {
                            const material = event.target.value as MaterialPreset;
                            edit({ material, repeatMm: MATERIALS[material].repeatMm });
                          }}
                        >
                          {(assignment.knit ? KNIT_PRESETS : ["foam", "weave", "rubber", "film"] as const).map(id => (
                            <option key={id} value={id}>{MATERIALS[id].label}</option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <div className="cmf-field">
                        <span className="cmf-field-label">结构属性</span>
                        <div className="cmf-static-pill">{MATERIALS[assignment.material].label}</div>
                      </div>
                    )}
                  </div>

                  {!isTrim&&<Samples a={assignment} edit={edit}/>}
                  <button className="sample-link" onClick={()=>selectInspectorTab("tasks")}>{sampleState(assignment)}　{assignment.sampleId||"材料与打样"} →</button>
                  {/* Finish 4-Segment Bar: 哑光 | 缎面 | 光面 | 磨砂半透 */}
                  <div className="cmf-field">
                    <span className="cmf-field-label">表面效果</span>
                    <div className="cmf-finish-seg" role="group" aria-label="表面效果">
                      {FINISH_OPTIONS.map(option => (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={assignment.finish === option.id}
                          onClick={() => edit({ finish: option.id })}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Compact 2-Column Telemetry Sliders */}
                  {(hasBump || assignment.knit) && (
                    <div className="cmf-grid-2 cmf-sliders-grid">
                      {hasBump && (
                        <Slider
                          label={assignment.knit ? "织纹周期" : "纹理周期"}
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
                            label="织纹方向"
                            min={-180}
                            max={180}
                            step={1}
                            value={assignment.knit.directionDeg}
                            display={assignment.knit.directionDeg + "°"}
                            onChange={directionDeg => edit({ knit: { ...assignment.knit!, directionDeg } })}
                          />
                          <Slider
                            label="织纹凹凸"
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
                        {assignment.film ? `覆膜:${assignment.film.enabled ? "开" : "关"}` : ""}
                        {assignment.film && assignment.print ? " · " : ""}
                        {assignment.print ? `胶印:${assignment.print.enabled ? "开" : "关"}` : ""}
                      </span>
                      <button type="button" className="cmf-inline-link" onClick={() => selectInspectorTab("craft")}>
                        <span>调整覆膜/胶印</span>
                        <ArrowRight size={11} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Compact Shoe-Space Functional Streamline Pattern Controls */}
                {whole && (
                  <div className="cmf-pattern-card" aria-label="鞋面流线肌理">
                    <div className="cmf-pattern-head">
                      <span>鞋面流线肌理</span>
                      <span className="technical">{UPPER_PATTERNS[patternRecipe.pattern].label}</span>
                    </div>
                    <div className="cmf-pattern-chips" role="group" aria-label="鞋面功能肌理结构">
                      {PATTERN_OPTIONS.map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.desc}
                          aria-pressed={patternRecipe.pattern === opt.id}
                          onClick={event => {
                            editPattern({ pattern: opt.id });
                            pulseElement(event.currentTarget);
                          }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <div className="cmf-pattern-micro">
                      <label className="cmf-mini-swatch" title="流线渐变副色">
                        <span className="cmf-mini-swatch-dot" style={{ background: patternRecipe.secondaryColor }} aria-hidden="true" />
                        <input
                          type="color"
                          aria-label="流线副色"
                          value={patternRecipe.secondaryColor}
                          onChange={event => editPattern({ secondaryColor: event.target.value })}
                        />
                        <span>副色</span>
                      </label>
                      <label className="cmf-mini-swatch" title="热熔 TPU 骨架 / 鞍座饰条色">
                        <span className="cmf-mini-swatch-dot" style={{ background: patternRecipe.accentColor }} aria-hidden="true" />
                        <input
                          type="color"
                          aria-label="热熔饰条色"
                          value={patternRecipe.accentColor}
                          onChange={event => editPattern({ accentColor: event.target.value })}
                        />
                        <span>热熔</span>
                      </label>
                      <label className="cmf-mini-slider" title="热熔骨架与渐变对比强度">
                        <span>强度</span>
                        <input
                          type="range"
                          aria-label="鞋面流线肌理强度"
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
                  <span className="cmf-field-label">方案 {variant}</span>
                  <input
                    maxLength={40}
                    value={recipe.name}
                    aria-label={"方案 " + variant + " 名称"}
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
                  <div className="cmf-m4-toggles" role="group" aria-label="高级工艺与力学标注">
                    <button
                      type="button"
                      className="cmf-m4-toggle"
                      aria-pressed={bridgeAccent.enabled}
                      disabled={bridgeFacetCount === 0}
                      title="对中足 A 桥单折面施加局部点色"
                      onClick={() => setBridgeAccent(prev => ({ ...prev, enabled: !prev.enabled }))}
                    >
                      <span>A桥单折面点色</span>
                    </button>
                    <button
                      type="button"
                      className="cmf-m4-toggle"
                      aria-pressed={dustShield}
                      title="工艺候选 · 实样防尘和耐久待验证" disabled={proceduralActive||!fold}
                      onClick={()=>change(recipe,undefined,!dustShield)}
                    >
                      <span>防尘膜候选</span>
                    </button>
                    <button type="button" className="cmf-m4-toggle" onClick={()=>selectInspectorTab("tasks")}>打样清单</button>
                  </div>
                  <div className={"cmf-facet-bar" + (bridgeAccent.enabled ? "" : " cmf-facet-bar--dim")}>
                    <span className="cmf-field-label">A桥折面</span>
                    <div className="cmf-facet-stepper" role="group" aria-label="A桥折面序号">
                      <button
                        type="button"
                        aria-label="上一折面"
                        disabled={bridgeFacetCount === 0}
                        onClick={() => stepBridgeFacet(-1)}
                      >
                        <ChevronLeft size={11} aria-hidden="true" />
                      </button>
                      <span className="technical">{safeFacetDisplay}</span>
                      <button
                        type="button"
                        aria-label="下一折面"
                        disabled={bridgeFacetCount === 0}
                        onClick={() => stepBridgeFacet(1)}
                      >
                        <ChevronRight size={11} aria-hidden="true" />
                      </button>
                    </div>
                    <label className="cmf-facet-color" title="A桥单折面点色（默认鼠尾草绿 #697D75）">
                      <span className="cmf-mini-swatch-dot" style={{ background: bridgeAccent.color }} aria-hidden="true" />
                      <input
                        type="color"
                        aria-label="A桥折面点色"
                        value={bridgeAccent.color}
                        onChange={event => {
                          const color = event.target.value;
                          setBridgeAccent(prev => ({ ...prev, enabled: true, color }));
                        }}
                      />
                      <span className="technical">{bridgeAccent.color.toUpperCase()}</span>
                    </label>
                  </div>
                </div>

                {/* Upper TPU Film & 3D Print Craft Controls */}
                {(assignment.film || assignment.print) ? (
                  <div className="cmf-craft-cards">
                    {assignment.film && (
                      <div className="cmf-craft-card">
                        <div className="cmf-craft-card-head">
                          <span>TPU 覆膜 · {activeRegionLabel}</span>
                          <ProcessToggle
                            label="启用"
                            enabled={assignment.film.enabled}
                            onChange={enabled => edit({ film: { ...assignment.film!, enabled } })}
                          />
                        </div>
                        {assignment.film.enabled && (
                          <div className="cmf-craft-fields">
                            <div className="cmf-grid-2">
                              <div className="cmf-field">
                                <span className="cmf-field-label">覆膜罩色</span>
                                <ColorInput
                                  key={stableKey + "/film"}
                                  label="覆膜罩色"
                                  color={assignment.film.tint}
                                  onChange={tint => edit({ film: { ...assignment.film!, tint } })}
                                />
                              </div>
                              <Slider
                                label="罩色强度"
                                value={assignment.film.strength}
                                onChange={strength => edit({ film: { ...assignment.film!, strength } })}
                              />
                            </div>
                            <Slider
                              label="覆膜光泽"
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
                          <span>3D 胶印 · {activeRegionLabel}</span>
                          <ProcessToggle
                            label="启用"
                            enabled={assignment.print.enabled}
                            onChange={enabled => edit({ print: { ...assignment.print!, enabled } })}
                          />
                        </div>
                        {assignment.print.enabled && (
                          <div className="cmf-craft-fields">
                            <div className="cmf-grid-2">
                              <div className="cmf-field">
                                <span className="cmf-field-label">胶印颜色</span>
                                <ColorInput
                                  key={stableKey + "/print"}
                                  label="胶印颜色"
                                  color={assignment.print.color}
                                  onChange={color => edit({ print: { ...assignment.print!, color } })}
                                />
                              </div>
                              <Slider
                                label="胶印光泽"
                                value={assignment.print.gloss}
                                onChange={gloss => edit({ print: { ...assignment.print!, gloss } })}
                              />
                            </div>
                            <Slider
                              label="胶印凸感"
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
                    <span>当前部位「{activeRegionLabel}」无鞋面覆膜或胶印层。</span>
                    {craftRegion && (
                      <button
                        type="button"
                        className="cmf-inline-link"
                        onClick={() => selectVariantAndRegion(variant, craftRegion.id)}
                      >
                        <span>切至{regionLabel(craftRegion)}</span>
                        <ArrowRight size={11} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}

                {/* Region BOM Metadata */}
                <div className="cmf-bom-card">
                  <div className="cmf-craft-card-head">
                    <span>BOM 制样元数据 · {activeRegionLabel}</span>
                    <span className="technical">{region.id}</span>
                  </div>
                  <div className="cmf-grid-2">
                    <label className="cmf-field">
                      <span className="cmf-field-label">材料编号</span>
                      <input
                        maxLength={80}
                        value={assignment.materialCode}
                        placeholder="供应商/内部编号"
                        onChange={event => edit({ materialCode: event.target.value })}
                      />
                    </label>
                    <label className="cmf-field">
                      <span className="cmf-field-label">实物样号</span>
                      <input
                        maxLength={80}
                        value={assignment.sampleId}
                        placeholder="色板/材料样号"
                        onChange={event => edit({ sampleId: event.target.value,recheck:true })}
                      />
                    </label>
                  </div>
                  <label className="cmf-field">
                    <span className="cmf-field-label">表面工艺备注</span>
                    <input
                      maxLength={120}
                      value={assignment.process}
                      placeholder="例如 模压哑光 / 磨砂半透 TPU / 局部压纹"
                      onChange={event => edit({ process: event.target.value })}
                    />
                  </label>
                </div>
              </div>
            )}
          </AnimatedPanel>
        </aside>
      )}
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
            <h2 id="cmf-bom-dialog-title">完整 {manifest.regions.length} 部位 CMF BOM 对照表</h2>
            <p className="technical">{geometryRevision} · {dimensionSummary} · 点击任意单元格直达编辑</p>
          </div>
          <div className="cmf-bom-header-actions">
            <button type="button" className="button" onClick={exportCsv}>
              <FileSpreadsheet size={13} aria-hidden="true" />
              <span>导出 CSV</span>
            </button>
            <button
              type="button"
              className="button icon-button"
              aria-label="关闭 BOM 表"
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
                <th scope="col">分区</th>
                <th scope="col">部位</th>
                <th scope="col">A · {variantTitle(project, "A")}</th>
                <th scope="col">B · {variantTitle(project, "B")}</th>
              </tr>
            </thead>
            <tbody>
              {manifest.regions.map(item => {
                const label = regionLabel(item);
                const groupTag = isUpperRegion(item) ? "鞋面" : "鞋底";
                return (
                  <tr key={item.id} data-selected={region.id === item.id}>
                    <td className="cmf-bom-group technical">{groupTag}</td>
                    <th scope="row">{label}</th>
                    {VARIANT_IDS.map(id => {
                      const entry = project.variants[id].assignments[item.id];
                      const flags = [
                        entry.film?.enabled ? "覆膜" : "",
                        entry.print?.enabled ? "胶印" : "",
                        entry.materialCode,
                        entry.sampleId,
                      ].filter(Boolean).join(" · ");
                      return (
                        <td key={id}>
                          <button
                            type="button"
                            className="cmf-bom-cell"
                            aria-label={"编辑 " + id + " " + label}
                            aria-pressed={variant === id && region.id === item.id}
                            onClick={() => {
                              selectVariantAndRegion(id, item.id);
                              bomDialogRef.current?.close();
                            }}
                          >
                            <i className="cmf-swatch-xs" style={{ background: entry.color }} aria-hidden="true" />
                            <span className="technical">{entry.color.toUpperCase()}</span>
                            <span className="cmf-bom-spec">
                              {MATERIALS[entry.material].label} / {finishShortLabel(entry.finish)}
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
            <h2 id="cmf-techpack-title">SUPER A · Tech-Pack 评审单</h2>
            <p className="technical">
              {geometryRevision} · {dimensionSummary}
              {proceduralSole?.atssl ? ` · 估算 DS I ${proceduralSole.atssl.ds1.toFixed(1)} / ER ${proceduralSole.atssl.energyReturnPct.toFixed(0)}%` : ""}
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
                <span>下载 PNG</span>
              </button>
            )}
            <button
              type="button"
              className="button"
              onClick={() => window.print()}
            >
              <Printer size={13} aria-hidden="true" />
              <span>打印评审单</span>
            </button>
            <button
              type="button"
              className="button icon-button"
              aria-label="关闭 Tech-Pack 评审单"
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
              alt="SUPER A Tech-Pack CMF 与力学评审单"
            />
          )}
        </div>
      </div>
    </dialog>
  </div>;
}