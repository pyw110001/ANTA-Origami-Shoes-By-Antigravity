import { Origins } from "./study/Origins.tsx";
import { studyFor } from "./study/registry.ts";
import type {ShoeFold} from "./cmf/cmfProject.ts";
import { uiText } from "./i18n.ts";
import { seed, freeze, removeVersion, workingProject, plan, withPlan } from "./portfolio.ts";
import { StudioWorkspace, PresentationDeck } from "./StudioWorkspace.tsx";
import { lazy, Suspense, useMemo, useSyncExternalStore } from "react";
import type { Undo } from "./engineering/model.ts";
import { getLanguage, subscribeLanguage } from "./i18n.ts";
import { chapterFor, restoredWorkspace, readTheme, saveTheme, type Theme, type Workspace } from "./workflow.ts";
import { readArchive, writeArchive } from "./reviewArchive.ts";
import { createExperiment } from "./cmf/experiment.ts";
import {
  reviseBook,
  draftKey,
  emptyReview,
  emptyBook,
  initialProject,
  handoff,
  type Candidate,
} from "./review.ts";
import type { Flow } from "./WorkbenchShell.tsx";
import type { VariantId } from "./cmf/cmfProject.ts";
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
import { isCmfProject, readCmfProject, shoeFold, type CmfAsset, type CmfProject } from "./cmf/cmfProject.ts";
import { CMF_ASSEMBLIES, FOLD_ENTRIES, STUDIO_ENTRIES, STUDIO_WIDE, lineup, openingAsset, WIDE_WATERBOMB } from "./cmf/cmfCatalog.ts";
import type { ProceduralSolePayload } from "./cmf/proceduralBridge.ts";
import { JourneyWorkbench, type ChapterPosition } from "./journey/JourneyWorkbench.tsx";
import { findTrace } from "./journey/journeyData.ts";
import { DURATION_MED, EASE_OUT, gsap, useGSAP } from "./motion/gsapSetup.ts";

export type WaterbombOpening = "nominal" | "wide";
const Engineering = lazy(()=>import("./engineering/Engineering.tsx"));

function openingForAsset(asset: CmfAsset): WaterbombOpening {
  return [WIDE_WATERBOMB,STUDIO_WIDE].some(a=>a.manifest.sha256===asset.manifest.sha256) ? "wide" : "nominal";
}

export default function App() {
  // Re-render the existing tree in place. Do not remount any WebGL viewers or editors.
  useSyncExternalStore(subscribeLanguage, getLanguage);
  const [project, setProject] = useState(newProject);
  const [cmf, setCmf] = useState(() => workingProject(initialProject(STUDIO_ENTRIES[0].asset)));
  const camera = useRef<Flow["camera"]["current"]>(undefined);
  const cache = useRef<Record<string, CmfProject>>({});
  const [stage, setStage] = useState<WorkbenchStage | "legacy">("journey");
  const [chapter, setChapter] = useState(0);
  const [theme, setTheme] = useState<Theme>(readTheme);
  // Present over the mounted workspace so even local editor state (e.g. a CMF split) survives.
  const [slide, setSlide] = useState<number | null>(null);
  const chapterPosition = useRef<ChapterPosition | null>(null);

  const focusReturn = useRef<HTMLElement | null>(null);
  const [book, setBook] = useState(() => seed(emptyBook(), cmf));
  const [wide, setWide] = useState(false);
  const [origin,setOrigin]=useState<{family:ShoeFold;wide:boolean}|null>(null);
  const drawings = useRef(new Map<string,Undo>());
  useEffect(()=>{
    const warnOnExit=(event:BeforeUnloadEvent)=>{
      if (Array.from(drawings.current.values()).some(h=>h.saved!==h.now)) {
        event.preventDefault();
        event.returnValue=true;
      }
    };
    window.addEventListener("beforeunload",warnOnExit);
    return ()=>window.removeEventListener("beforeunload",warnOnExit);
  },[]);
  const [engineering,setEngineering] = useState<{asset:CmfAsset; variant:VariantId; zone:string}|null>(()=>
    location.hash==="#engineering" || document.documentElement.dataset.engineering
      ? {asset:STUDIO_ENTRIES[0].asset,variant:"A",zone:""} : null);
  const [studioOpened,setStudioOpened]=useState(!engineering);
  const [forceFlow, setForce] = useState(false);
  const [feature, setFeature] = useState("");
  const [lighting, setLighting] = useState<Flow["lighting"]>("dark-rim");
  const [material, setMaterial] = useState<Flow["material"]>("nitrogen-80");
  const [variant, setVariant] = useState<VariantId>("A");
  const [region, setRegion] = useState("midsole.folds");
  const [labAsset, setLabAsset] = useState<CmfAsset>();
  const [busy, setBusy] = useState(false);
  const stageHostRef = useRef<HTMLDivElement>(null);
  const [editorEntry, setEditorEntry] = useState(0);
  const [legacy, setLegacy] = useState<{ id: number; scheme: Scheme } | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const currentSha = cmf.asset.manifest.sha256;
  const library = { ...cache.current, [currentSha]: cmf };
  const forms = useMemo(
    () => lineup(wide, !!findTrace(cmf.asset.manifest)),
    [wide,cmf.asset.manifest],
  );
  const key = draftKey(cmf, variant);
  const review = book.drafts[key] ?? emptyReview();
  const resolvedFocusRegion = cmf.variants.A.assignments[region] ? region : cmf.asset.manifest.regions[0].id;
  useEffect(() => {
    const prev = cache.current[currentSha];
    if (prev && prev !== cmf) setBook((b) => reviseBook(b, prev, cmf));
    cache.current[currentSha] = cmf;
    setBook((b) => seed(b, cmf));
  }, [cmf, currentSha]);
  useEffect(() => {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "dark" ? "#050608" : "#ffffff");
  }, [theme]);

  function present() {
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const openedViaKeyboard = Boolean(active?.matches?.(":focus-visible"));
    focusReturn.current = openedViaKeyboard ? active : null;
    if (!openedViaKeyboard) active?.blur();
    commitDraft();
    setSlide(0);
    // Embedded browsers may disallow native fullscreen. The viewport presentation still works.
    if (document.fullscreenEnabled && !document.fullscreenElement) {
      document
        .getElementById("root")
        ?.requestFullscreen?.()
        .catch(() => {});
    }
  }
  function exitPresentation() {
    setSlide(null);
    if (document.fullscreenElement?.id === "root") void document.exitFullscreen().catch(() => {});
    requestAnimationFrame(() => {
      const target = focusReturn.current;
      focusReturn.current = null;
      if (target) {
        target.focus({ preventScroll: true });
      } else if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    });
  }
  const presenting = slide !== null;
  useEffect(() => {
    if (!presenting) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") exitPresentation();
    };
    const onFullscreen = () => {
      if (!document.fullscreenElement) exitPresentation();
    };
    document.addEventListener("fullscreenchange", onFullscreen);
    window.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreen);
      window.removeEventListener("keydown", escape);
    };
  }, [presenting]);
  const activeFold = shoeFold(cmf.asset.manifest) ?? cmf.journey?.fold ?? "independent";
  const waterbombOpening = openingForAsset(cmf.asset);
  useEffect(() => {
    if (activeFold === "waterbomb") setWide(waterbombOpening === "wide");
  }, [activeFold, waterbombOpening]);
  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = window.setTimeout(() => setNotice(null), 3400);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Smooth compositor-only GSAP stage transition wrapper around workspace content (never transforms fixed overlays)
  useGSAP(
    () => {
      const host = stageHostRef.current;
      if (!host || host.querySelector(".atelier")) return;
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

  function chooseFold(asset: CmfAsset, keepComparison = false) {
    commitDraft();
    const next = cache.current[asset.manifest.sha256] ?? workingProject(initialProject(asset));
    setBook((b) => seed(b, next));
    const fold = shoeFold(asset.manifest);
    if (fold === "waterbomb") setWide(openingForAsset(asset) === "wide");
    const same = fold && fold === shoeFold(cmf.asset.manifest) && !!findTrace(asset.manifest)===!!findTrace(cmf.asset.manifest);
    const r = same
      ? resolvedFocusRegion
      : (findTrace(asset.manifest)?.feature.editorRegion ?? (fold?"midsole.folds":asset.manifest.regions[0].id));
    if (!same) setFeature("");
    const variants = next.variants;
    setCmf(handoff({ ...next, variants, view: cmf.view }, variant, r, stage === "cmf"));
    setRegion(r);
    if (!keepComparison) setEditorEntry((n) => n + 1);
  }
  function editCrease(change: Partial<CreaseDraft>) {
    setProject((current) => ({ ...current, crease: { ...current.crease, ...change } }));
  }

  function editSolid(change: Partial<SolidDraft>) {
    setProject((current) => ({ ...current, solid: { ...current.solid, ...change } }));
  }

  function navigate(index: number, next: Workspace) {
    if (index !== chapter) chapterPosition.current = null;
    setChapter(index);
    setLegacy(null);
    if (next === "solid" || next === "crease") setProject((p) => ({ ...p, activeStage: next }));
    setStage(next);
  }
  function commitDraft() {
    if (stage === "cmf") setBook((b) => freeze(b, cmf, variant, resolvedFocusRegion, { lighting }));
  }
  function go(index: number) {
    const ref=studyFor(cmf.asset.manifest);
    if(index===1&&ref){setOrigin({family:ref.family,wide});return;}
    if (index !== 4) commitDraft();
    navigate(index, index === 4 ? "cmf" : "journey");
  }
  function select(next: WorkbenchStage) {
    commitDraft();
    navigate(next === "journey" ? chapter : chapterFor(next), next);
  }
  async function handleSendToCmf(payload: ProceduralSolePayload) {
    if (busy) return;
    setBusy(true);
    try {
      const { asset, experiment } = await createExperiment(FOLD_ENTRIES[0].asset, payload);
      const next = initialProject(asset);
      for (const v of ["A", "B"] as const) {
        const dest = next.variants[v],
          src = cmf.variants[v];
        dest.patternRecipe = src.patternRecipe;
        dest.name = src.name;
        for (const id in dest.assignments)
          if (src.assignments[id]) {
            const a = src.assignments[id];
            dest.assignments[id] = a.sampleId || a.materialCode ? { ...a, recheck: true } : a;
          }
      }
      setCmf({ ...next, view: cmf.view });
      setRegion("midsole.folds");
      setFeature("");
      setLabAsset(asset);
      setBook((b) => ({ ...b, experiments: { ...b.experiments, [asset.manifest.sha256]: experiment } }));
      select("cmf");
      setNotice({ text: "已创建独立实验整鞋 · " + payload.label });
    } catch (err) {
      setNotice({ text: String(err), error: true });
    } finally {
      setBusy(false);
    }
  }
  function restore(c: Candidate) {
    commitDraft();
    const saved = library[c.sha];
    const next = { ...saved, variants: { ...saved.variants, [c.variant]: c.recipe } };
    const sameAsset = c.sha === currentSha && stage === "cmf";
    if (!sameAsset && c.lighting) setLighting(c.lighting);
    cache.current[c.sha] = next;
    setCmf(next);
    setFeature("");
    setRegion(c.region);
    setVariant(c.variant);
    if (shoeFold(next.asset.manifest) === "waterbomb") setWide(openingForAsset(next.asset) === "wide");
    if (book.experiments[c.sha]) setLabAsset(next.asset);
    setBook((b) => ({ ...b, drafts: { ...b.drafts, [draftKey(next, c.variant)]: c.review } }));
    if (!sameAsset) setEditorEntry((n) => n + 1);
    navigate(4, "cmf");
  }
  async function save() {
    try {
      const data = await writeArchive({
        currentSha,
        feature,
        chapter,
        lab: stage === "crease" || stage === "solid" || stage === "cmf",
        wide,
        lighting,
        material,
        variant,
        region: resolvedFocusRegion,
        labSha: labAsset?.manifest.sha256,
        library,
        book: stage === "cmf" ? freeze(book, cmf, variant, resolvedFocusRegion, { lighting }) : book,
        work: project,
      });
      download("SUPER-A-" + cmf.asset.manifest.revision + ".json", data, "application/json");
      setNotice({ text: "已打包整鞋、结构草稿、候选与验证记录。" });
    } catch (err) {
      setNotice({ text: String(err), error: true });
    }
  }
  async function openFile(source: string, name: string, current: () => boolean) {
    let value: unknown;
    try {
      value = JSON.parse(source);
    } catch {
      throw new Error("请打开有效的工作台方案 JSON。");
    }
    if (value && typeof value === "object" && "format" in value && value.format === "super-a-review") {
      const a = await readArchive(value);
      const { library: projects, work } = a;
      const loaded = projects[a.currentSha];
      for (const p of Object.values(projects)) await verifyCmfAsset(p.asset);
      buildSheet(work.crease.design);
      buildSolid(work.solid.design);
      if (!current()) return;
      chapterPosition.current = null;
      cache.current = projects;
      setBook(seed(a.book, loaded));
      setProject(work);
      setCmf(loaded);
      setMaterial(a.material);
      setLabAsset(a.labSha ? projects[a.labSha]?.asset : undefined);
      setFeature(a.feature ?? "");
      setWide(a.wide);
      setLighting(a.lighting);
      setVariant(a.variant);
      setRegion(a.region);
      navigate(a.chapter, restoredWorkspace(a.chapter, a.lab));
      setEditorEntry((n) => n + 1);
      setNotice({ text: "已恢复 " + name });
      return;
    }
    if (isCmfProject(value)) {
      const loaded = readCmfProject(value);
      const loadedTrace = findTrace(loaded.asset.manifest);
      if (
        loaded.journey &&
        (loadedTrace?.feature.id !== loaded.journey.feature || loadedTrace.fold !== loaded.journey.fold)
      ) {
        throw new Error("此存档的设计演进位置与 GLB 版号或校验值不匹配。");
      }
      await verifyCmfAsset(loaded.asset);
      if (!current()) return;
      setFeature("");
      chapterPosition.current = null;
      setCmf(loaded);
      setRegion(
        loaded.journey?.editorRegion ??
          loadedTrace?.feature.editorRegion ??
          loaded.asset.manifest.regions[0].id,
      );
      setVariant(loaded.journey?.variant ?? "A");
      setWide(openingForAsset(loaded.asset) === "wide");
      setBook(emptyBook());
      cache.current = {};
      setLabAsset(undefined);
      setLegacy(null);
      setEditorEntry((entry) => entry + 1);
      const index = loaded.journey?.step === "sketch" ? 0 : loaded.journey?.step === "solid" ? 3 : 4;
      navigate(index, restoredWorkspace(index, !loaded.journey || loaded.journey.editing));
      setNotice({ text: "已打开 " + name });
    } else if (current()) {
      open(readWorkbenchScheme(source), name);
    }
  }

  function open(scheme: WorkbenchScheme, name: string) {
    chapterPosition.current = null;
    setChapter(
      scheme.version === 2 || (scheme.version === 4 && scheme.data.activeStage === "crease") ? 2 : 3,
    );
    if (scheme.version === 1) {
      setLegacy((current) => ({ id: (current?.id ?? 0) + 1, scheme: scheme.data }));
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
      if (scheme.version === 2)
        setProject((current) => ({ ...current, activeStage: "crease", crease: creaseDraft(scheme.data) }));
      if (scheme.version === 3)
        setProject((current) => ({ ...current, activeStage: "solid", solid: solidDraft(scheme.data) }));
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
      setNotice({
        error: true,
        text: target + "同步失败。" + (error instanceof Error ? error.message : "该鞋形无法装配。"),
      });
    }
  }

  function legacyToSolid(sole: SoleSettings) {
    const stock = solidPreset("staggered", sole);
    let issue = "";
    for (const perSide of [7, 6, 5]) {
      const design = { ...stock, perSide };
      try {
        buildSolid(design);
        const draft = solidDraft({
          design,
          baseline: null,
          displacement: 0,
          load: "uniform",
          selected: null,
        });
        setProject((current) => ({ ...current, activeStage: "solid", solid: draft }));
        setLegacy(null);
        select("solid");
        setNotice({ text: "已沿用原鞋底长宽与留边，在实体调校生成每侧 " + perSide + " 块的样件。" });
        return;
      } catch (error) {
        if (error instanceof Error) issue = error.message;
      }
    }
    setNotice({ error: true, text: "沿用当前鞋形时安装空间不足。" + issue });
  }

  const flow: Flow = {
    engineering:(asset=cmf.asset, v=variant, zone=feature)=>setEngineering({asset,variant:v,zone}),
    origins:(family,expanded)=>setOrigin({family,wide:expanded??wide}),
    camera,
    forceFlow,
    toggleForce: () => setForce((f) => !f),
    setBook,
    design: (asset, id, region, view, reason, comparisonWide, pose, slot) => {
      if(slot)setVariant(slot);
      if (comparisonWide !== undefined) setWide(comparisonWide);
      camera.current = pose;
      chooseFold(asset);
      setFeature(id);
      setRegion(region);
      setCmf((p) => ({ ...p, view }));
      if (reason !== undefined) setBook((b) => withPlan(b, asset.manifest.sha256, { reason }));
      navigate(4, "cmf");
    },
    feature,
    setFeature,
    chapter,
    theme,
    toggleTheme: () => {
      const next: Theme = theme === "light" ? "dark" : "light";
      saveTheme(next);
      setTheme(next);
    },
    presenting,
    present,
    exitPresentation,
    go,
    lighting,
    setLighting,
    variant,
    region: resolvedFocusRegion,
    book,
    library,
    labAsset,
    wide,
    setWide: (next) => {
      if (activeFold === "waterbomb") chooseFold(openingAsset(cmf.asset,next), true);
      else setWide(next);
    },
    material,
    setMaterial,
    pick: (v, r) => {
      if (v !== variant) commitDraft();
      setVariant(v);
      if (r !== region) setFeature("");
      setRegion(r);
    },
    review,
    save,
    patch: (patch) =>
      setBook((b) => {
        const old = b.drafts[key] ?? review;
        const base =
          patch.shield !== undefined && patch.shield !== old.shield
            ? {
                ...old,
                scores: emptyReview().scores,
                evidence: emptyReview().evidence,
                outcome: "待评审",
                trials: undefined,
              }
            : old;
        return { ...b, drafts: { ...b.drafts, [key]: { ...base, ...patch } } };
      }),
    pin: (snapshot) => {
      setBook((b) => freeze(b, cmf, variant, resolvedFocusRegion, { snapshot, lighting }));
      setNotice({ text: "版本已保存在方案库，主推与备选仍指向原版本。" });
    },
    restore,
    restoreDraft: (next, reviews) => {
      // This history entry already carries evidence for both recipes.
      cache.current[next.asset.manifest.sha256] = next;
      setBook((b) => ({
        ...b,
        drafts: { ...b.drafts, [draftKey(next, "A")]: reviews[0], [draftKey(next, "B")]: reviews[1] },
      }));
      setCmf(next);
    },
    remove: (id) => {
      const p = plan(book, book.candidates.find((c) => c.id === id)?.sha ?? currentSha);
      if (p.primary === id || p.alternate === id) {
        setNotice({ text: "请先在方案对比中更改主推或备选。" });
        return;
      }
      setBook((b) => removeVersion(b, id));
    },
  };
  const bindings: WorkbenchBindings = {
    flow,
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
  if (stage === "journey" && [0, 5, 6].includes(chapter)) {
    activeWorkspace = <StudioWorkspace key={editorEntry} project={cmf} bindings={bindings} forms={forms} />;
  } else if (stage === "journey") {
    activeWorkspace = (
      <JourneyWorkbench
        position={chapterPosition}
        design={project.crease.design}
        project={cmf}
        onProject={setCmf}
        bindings={bindings}
        forms={forms}
        choose={chooseFold}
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
        forms={forms}
        onChooseForm={chooseFold}
      />
    );
  } else if (legacy) {
    activeWorkspace = (
      <LegacyWorkbench
        key={legacy.id}
        initial={legacy.scheme}
        bindings={bindings}
        onSolid={legacyToSolid}
        onUpgrade={(sole) => {
          const design = makePreset("uniform", sole);
          setProject((current) => ({
            ...current,
            activeStage: "crease",
            crease: creaseDraft({ design, baseline: null, displacement: 0 }),
          }));
          setLegacy(null);
          select("crease");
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
    <>
      <div
        inert={presenting || !!engineering}
        ref={stageHostRef}
        className="stage-transition-host"
        data-stage={stage}
        data-theme={theme}
        data-fold={activeFold}
        data-opening={waterbombOpening}
        data-focus-region={resolvedFocusRegion ?? ""}
      >
        {studioOpened&&activeWorkspace}
        {origin&&<Origins initial={origin.family} wide={origin.wide} close={()=>setOrigin(null)}
          onDesign={({entry,wide:nextWide,zone,view})=>{
            setOrigin(null);
            const sha=entry.asset.manifest.sha256;
            const same=sha===currentSha&&stage==="cmf";
            flow.design(entry.asset,zone??(same?feature:""),zone||!same?"midsole.folds":resolvedFocusRegion,view,
              undefined,nextWide,undefined,same?variant:"A");
          }}/>}
        {busy && (
          <div className="lab-busy" role="status">
            {uiText("正在校验实验整鞋与分区…")}
          </div>
        )}
      </div>
      {engineering && (
        <Suspense fallback={<div className="lab-busy" role="status">SUPER A · 7.1</div>}>
          <Engineering entry={engineering} library={library} documents={drawings.current}
            close={()=>{
              setStudioOpened(true);
              setEngineering(null);
              requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>(".sa-drawing")?.focus({preventScroll:true}));
            }}/>
        </Suspense>
      )}
      {slide !== null && (
        <div
          className="stage-transition-host presentation"
          data-stage="journey"
          data-theme={theme}
          role="dialog"
          aria-modal="true"
          aria-label={uiText("设计演示")}
        >
          <PresentationDeck
            project={cmf}
            bindings={bindings}
            forms={forms}
            slide={slide}
            setSlide={setSlide}
          />
        </div>
      )}
    </>
  );
}
