import { uiText } from "./i18n.ts";
import { useCallback, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, RefreshCw } from "lucide-react";
import { AtsslDashboard } from "./components/AtsslDashboard.tsx";
import { MissionTabs } from "./Controls.tsx";
import { REGION_NAME, type Point3, type Region } from "./design.ts";
import { download } from "./files.ts";
import { useSolidSimulation } from "./hooks/useSolidSimulation.ts";
import {
  evaluateAtsslVerdicts,
  solveAtsslMechanics,
  type AtsslBlockRef,
  type AtsslResult,
} from "./mechanics/atsslSolver.ts";
import type { RunnerProfileId } from "./mechanics/benchmarks.ts";

import { useStageEnter } from "./motion/gsapSetup.ts";
import type { HeelSwapConfig } from "./origami/registry.ts";
import type { SolidDraft } from "./project.ts";
import {
  buildSolid,
  defaultBlock,
  heightOnCarrier,
  imposedOffset,
  makeSolidLoad,
  sampleSolid,
  solidAssembly,
  type Block,
  type SolidLoad,
  type SolidModel,
} from "./solid.ts";
import {
  CARRIER,
  DEFAULT_ZONE_MORPHOLOGY,
  LOAD_CASES,
  LOAD_RADIUS,
  MAX_TRAVEL,
  SIDE_NAME,
  SOLE_ARCHITECTURES,
  SOLID_PRESETS,
  TEST_TRAVEL,
  solidPreset,
  type BlockMorphology,
  type BlockSide,
  type LoadCase,
  type SoleArchitectureId,
  type SolidDesign,
  type SolidPreset,
  type ZoneMorphologyMap,
} from "./solidDesign.ts";
import { blockStl, solidObj } from "./solidFiles.ts";
import { CONTACT_LABEL, solidResult } from "./solidMotion.ts";
import { meshBounds, type SolidPart } from "./solidMesh.ts";
import {
  BlockDirectionControls,
  LoadPicker,
  SolidCompareControls,
  SolidLayoutControls,
  SolidPressControls,
  SolidUnitControls,
  SolidZoneEditor,
  ZoneArchitectureControls,
  type SolidPanelTab,
} from "./SolidControls.tsx";
import { Viewport, type ViewportBiomechChip, type ViewportTelemetryBadge } from "./Viewport.tsx";
import type { ForceOverlaySpec, RenderSolid, SceneFrame } from "./viewer.ts";
import { WorkbenchShell, type Mode, type WorkbenchBindings } from "./WorkbenchShell.tsx";

export interface ProceduralSoleHandoff {
  design: SolidDesign;
  parts: SolidPart[];
  heelSwap: HeelSwapConfig | null;
  load: LoadCase;
  travel: number;
  atssl: AtsslResult | null;
  label: string;
}

type PressPanelTab = "press" | "zone" | "arch" | "atssl";

function applyStock(preset: SolidPreset, design: SolidDesign): SolidDesign {
  return {
    ...solidPreset(preset, design.sole),
    stack: { ...design.stack },
    ...(design.zoneMorphology ? { zoneMorphology: { ...design.zoneMorphology } } : {}),
  };
}

function chooseBlock(model: SolidModel, preferred: string | null) {
  return model.blocks.find(block => block.id === preferred) ?? defaultBlock(model);
}

function loadTrace(model: SolidModel, load: SolidLoad, travel: number): Point3[] {
  if (load.kind === "sample" || load.kind === "uniform") return [];
  return Array.from({ length: 72 }, (_, i): Point3 => {
    const angle = (i / 72) * Math.PI * 2;
    const x = load.center[0] + Math.cos(angle) * LOAD_RADIUS;
    const y = load.center[1] + Math.sin(angle) * LOAD_RADIUS;
    const row = model.yBounds(x);
    const onSole = y >= row.ys[0] && y <= row.ys[8];
    const z = onSole
      ? heightOnCarrier(model, load, travel, x, y)
      : model.upper(x) + CARRIER - imposedOffset(load, travel, x, y);
    return [x, y, z + 0.32];
  });
}

function cutAt(parts: SolidPart[], block: Block, targetY?: number | null) {
  const hasTarget = targetY !== undefined && targetY !== null && Number.isFinite(targetY);
  let y = (hasTarget ? targetY : block.center[1]) + 0.0023;
  while (parts.some(part => part.points.some(point => Math.abs(point[1] - y) < 1e-5))) y += 0.0031;
  const side: BlockSide = hasTarget ? (targetY < 0 ? "lateral" : "medial") : block.side;
  return { y, side };
}

export function SolidWorkbench({
  draft,
  bindings,
  onDraft,
  onSendToCmf,
}: {
  draft: SolidDraft;
  bindings: WorkbenchBindings;
  onDraft: (patch: Partial<SolidDraft>) => void;
  onSendToCmf?: (payload: ProceduralSoleHandoff) => void;
}) {
  const inspectorRef = useRef<HTMLElement>(null);
  const { design, baseline, mode, view, presentation, displacement: requested, load: loadKind, region, selected } =
    draft;
  const model = useMemo(() => buildSolid(design), [design]);
  const [issue, setIssue] = useState<{ design: SolidDesign; text: string } | null>(null);
  const warning = issue?.design === design ? issue.text : null;
  const { setNotice } = bindings;
  const block = chooseBlock(model, selected);

  // Panel tabs for Layout (排鞋底) and Press (做压缩)
  const [layoutTab, setLayoutTab] = useState<SolidPanelTab>("zone");
  const [ghost,setGhost]=useState(true);
  const [pressTab, setPressTab] = useState<PressPanelTab>("press");

  // 4-Zone Molded-Foam Visuals & ATSSL Biomechanics state (persisted across tab/mode switches)
  const [zoneTintEnabled, setZoneTintEnabled] = useState<boolean>(true);
  const [forceOverlayEnabled, setForceOverlayEnabled] = useState<boolean>(false);
  const {material:atsslMaterial, setMaterial:setAtsslMaterial} = bindings.flow;
  const [atsslProfile, setAtsslProfile] = useState<RunnerProfileId>("novice");
  const [atsslBenchmark, setAtsslBenchmark] = useState<string>("atssl-h1");
  const [atsslGait, setAtsslGait] = useState<number>(0.15);
  const [heatmapEnabled, setHeatmapEnabled] = useState<boolean>(false);

  const activeZoneMorphology: ZoneMorphologyMap = design.zoneMorphology ?? DEFAULT_ZONE_MORPHOLOGY;

  useStageEnter(inspectorRef, [mode]);

  const testVisible = mode === "press" || mode === "compare";
  const activeKind: LoadCase = mode === "unit" ? "sample" : testVisible ? loadKind : "uniform";
  const local = activeKind === "heel" || activeKind === "forefoot";
  const sample = mode === "unit" || activeKind === "sample";
  const load = useMemo(() => makeSolidLoad(model, activeKind, block), [model, activeKind, block]);

  // M1 Web Worker simulation pool (non-blocking analyze & compare)
  const sim = useSolidSimulation({
    enabled: testVisible,
    kind: mode === "compare" ? "compare" : "analyze",
    design,
    loadKind: activeKind,
    blockId: block.id,
    baseline,
    maxTravel: MAX_TRAVEL,
    testTravel: TEST_TRAVEL,
  });
  const limit = sim.limit;
  const comparable = sim.comparable;

  const target = mode === "compare" ? TEST_TRAVEL : mode === "press" ? requested : 0;
  const result = useMemo(() => solidResult(model, load, limit, target), [model, load, limit, target]);
  const effectiveTravel = result.travel;

  const renderedParts = useMemo(
    () => solidAssembly(model, load, effectiveTravel),
    [model, load, effectiveTravel],
  );

  // M3 ATSSL block refs + always-fresh surrogate result driven by live 4-zone morphology
  const atsslBlocks = useMemo<AtsslBlockRef[]>(
    () =>
      model.blocks.map(b => ({
        id: b.id,
        side: b.side,
        region: b.region,
        centerX: b.center[0],
        rib: b.settings.rib,
      })),
    [model.blocks],
  );

  const liveAtssl = useMemo(
    () =>
      solveAtsslMechanics({
        design,
        materialId: atsslMaterial,
        loadKind: activeKind === "sample" ? "heel" : activeKind,
        limit: testVisible ? limit : null,
        family: "waterbomb-block",
        zoneMorphology: activeZoneMorphology,
        gaitProgress: atsslGait,
        blocks: atsslBlocks,
      }),
    [design, atsslMaterial, activeKind, testVisible, limit, activeZoneMorphology, atsslGait, atsslBlocks],
  );

  const activeAtssl = liveAtssl;

  const renderedStressMap = useMemo<Record<string, number> | null>(() => {
    if (!heatmapEnabled || sample) return null;
    return liveAtssl.blockStress;
  }, [heatmapEnabled, sample, liveAtssl.blockStress]);

  const morphologyMap = useMemo<Record<string, BlockMorphology>>(() => {
    const map: Record<string, BlockMorphology> = {};
    for (const b of model.blocks) map[b.id] = b.morphology;
    return map;
  }, [model.blocks]);

  const forceOverlay = useMemo<ForceOverlaySpec>(() => {
    const grfWave = 0.65 + 0.35 * Math.sin(atsslGait * Math.PI);
    return {
      enabled: forceOverlayEnabled && !sample,
      gaitProgress: atsslGait,
      loadN: liveAtssl.peakLoadN * grfWave,
      apPropulsionN: liveAtssl.apPropulsionN * 2.6,
      mlStabilityN: liveAtssl.mlStabilityN * 3.2,
      effectiveNu: liveAtssl.effectiveNu,
      zoneTint: zoneTintEnabled,
    };
  }, [forceOverlayEnabled, sample, atsslGait, liveAtssl, zoneTintEnabled]);

  const handleHeatmapChange = useCallback(
    (enabled: boolean, _stressMap: Record<string, number>, gait: number) => {
      setHeatmapEnabled(enabled);
      setAtsslGait(gait);
    },
    [],
  );

  const trace = useMemo(
    () => (testVisible && presentation === "assembly" ? loadTrace(model, load, effectiveTravel) : []),
    [model, load, effectiveTravel, testVisible, presentation],
  );

  const contact = result.atLimit ? limit.contact : null;
  const activeContactPoint: Point3 | null = contact?.point ?? null;

  // Auto-center longitudinal section plane on contact point when active
  const sectionTargetY = activeContactPoint ? activeContactPoint[1] : null;
  const section = useMemo(
    () => (presentation === "section" ? cutAt(renderedParts, block, sectionTargetY) : undefined),
    [renderedParts, block, presentation, sectionTargetY],
  );

  const restParts = useMemo(()=>presentation==="section" && ghost && testVisible
    ?solidAssembly(model,load,0):undefined,[presentation,ghost,testVisible,model,load]);

  const readings = useMemo(() => {
    if (mode !== "unit") return null;
    const b = meshBounds(renderedParts[0].points);
    return {
      size: b.max.map((value, i) => value - b.min[i]) as [number, number, number],
      gap: result.clearance.gap,
    };
  }, [mode, renderedParts, result.clearance.gap]);

  const outer = block.side === "lateral" ? -1 : 1;
  const toward = block.mount.xy(block.anchor[0], block.anchor[1] + outer * 15);
  const bound = sample ? meshBounds(renderedParts[0].points) : null;
  const markHeight = bound ? bound.max[2] + 3 : model.upper(block.center[0]) + CARRIER + 3;

  const rendered: RenderSolid = {
    parts: renderedParts,
    presentation,
    cut: section,
    restParts,
    trace,
    point: activeContactPoint,
    stressMap: renderedStressMap,
    morphologyMap,
    forceOverlay,
    direction:
      view === "top" && presentation === "assembly"
        ? { from: [...block.center, markHeight], to: [...toward, markHeight] }
        : undefined,
    fixture:
      bound && testVisible && presentation === "assembly"
        ? {
            center: [(bound.min[0] + bound.max[0]) / 2, (bound.min[1] + bound.max[1]) / 2],
            length: bound.max[0] - bound.min[0] + 8,
            width: bound.max[1] - bound.min[1] + 8,
            bottom: block.flatBottom,
            top: block.flatTop - result.travel,
          }
        : undefined,
  };

  const frame: SceneFrame = {
    solid: rendered,
    outline: model.outline,
    poses: [],
    inspect: sample,
    platen: null,
    selected: block.id,
    highlighted: contact?.ids ?? warning?.match(/\b[LM]-[HMF]\d+\b/g) ?? [],
    highlightKind: "contact",
  };

  function changeMode(next: Mode) {
    if (next === mode) return;
    if (next === "press") setPressTab("press");
    onDraft({ mode: next, presentation: "assembly", view: next === "press" ? "side" : "oblique" });
  }

  function changeLoad(kind: LoadCase) {
    onDraft({ load: kind, presentation: "assembly", ...(kind === "sample" ? { view: "oblique" } : {}) });
  }

  function update(next: SolidDesign) {
    const layoutChanged = next.perSide !== design.perSide;
    const candidate = layoutChanged ? { ...next, blockYaw: {} } : next;
    if (JSON.stringify(design) === JSON.stringify(candidate)) {
      setIssue(null);
      return;
    }
    try {
      buildSolid(candidate);
      onDraft({ design: candidate, ...(layoutChanged ? { selected: null } : {}) });
      setIssue(null);
      if (layoutChanged && Object.keys(design.blockYaw ?? {}).length) {
        setNotice({ text: "块数已更新，单块朝向恢复随分区。" });
      }
    } catch (error) {
      setIssue({ design, text: error instanceof Error ? error.message : "当前参数无法完成块体装配。" });
    }
  }

  function changeBlockYaw(value?: number) {
    const blockYaw = { ...design.blockYaw };
    if (value === undefined) delete blockYaw[block.id];
    else blockYaw[block.id] = value;
    update({ ...design, blockYaw });
  }

  function selectRegion(nextRegion: Region) {
    const next =
      model.blocks.find(item => item.region === nextRegion && item.side === block.side) ??
      model.blocks.find(item => item.region === nextRegion);
    onDraft({ region: nextRegion, selected: next?.id ?? null });
  }

  function pick(id: string, open = false) {
    const chosen = model.blocks.find(item => item.id === id);
    if (!chosen) return;
    onDraft({ selected: chosen.id, region: chosen.region });
    if (open) changeMode("unit");
  }

  function locateContact() {
    if (!limit.contact) return;
    pick(limit.contact.ids[0]);
    onDraft({
      displacement: Math.max(requested, Math.min(MAX_TRAVEL, Math.ceil(limit.at / 0.05) * 0.05)),
      presentation: "section",
      view: "side",
    });
  }

  function handleSelectArchitecture(_archId: SoleArchitectureId, zones: ZoneMorphologyMap) {
    const isNonUniform =
      zones.forefoot !== "waterbomb" ||
      zones.midfoot !== "waterbomb" ||
      zones.heelLateral !== "waterbomb" ||
      zones.heelMedial !== "waterbomb";
    if (isNonUniform) setZoneTintEnabled(true);
    update({ ...design, zoneMorphology: { ...zones } });
  }

  function handleZoneMorphologyChange(zoneKey: keyof ZoneMorphologyMap, morphology: BlockMorphology) {
    const nextZones: ZoneMorphologyMap = { ...activeZoneMorphology, [zoneKey]: morphology };
    setZoneTintEnabled(true);
    update({ ...design, zoneMorphology: nextZones });
  }

  function exportStl() {
    try {
      download("water-bomb-" + block.id + "-试样-mm.stl", blockStl(sampleSolid(model, block)), "model/stl");
      setNotice({ text: "已导出 " + block.id + " 单块 STL，切片时使用毫米。" });
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : "无法导出单块试样。" });
    }
  }

  function exportAssembly() {
    const whole = sample ? solidAssembly(model, makeSolidLoad(model, "uniform", block), 0) : renderedParts;
    download("water-bomb-v4-整底-mm.obj", solidObj(whole, sample ? 0 : effectiveTravel), "text/plain");
    setNotice({
      text: sample
        ? "已导出整底装配 OBJ（单块工况下采用整底初始姿态）。"
        : "已按当前 4 分区构型与姿态导出分部件整底 OBJ。",
    });
  }

  function handleSendToCmf() {
    if (!onSendToCmf) {
      bindings.stages.select("cmf");
      return;
    }
    const handoffParts = sample
      ? solidAssembly(model, makeSolidLoad(model, "uniform", block), 0)
      : renderedParts;
    const presetLabel = SOLID_PRESETS.find(p => p.id === design.preset)?.label ?? design.preset;
    const matchedArch = SOLE_ARCHITECTURES.find(
      a =>
        a.zones.forefoot === activeZoneMorphology.forefoot &&
        a.zones.midfoot === activeZoneMorphology.midfoot &&
        a.zones.heelLateral === activeZoneMorphology.heelLateral &&
        a.zones.heelMedial === activeZoneMorphology.heelMedial,
    );
    const archTag =
      matchedArch && matchedArch.id !== "h1-waterbomb"
        ? ` · ${matchedArch.label}`
        : !matchedArch
          ? " · 自定义4分区"
          : "";
    onSendToCmf({
      design,
      parts: handoffParts,
      heelSwap: null,
      load: sample ? "uniform" : activeKind,
      travel: sample ? 0 : effectiveTravel,
      atssl: sample ? null : activeAtssl,
      label: `${presetLabel}${archTag} · ${design.sole.length}×${design.sole.width}mm`,
    });
  }

  const telemetryBadge: ViewportTelemetryBadge | undefined = testVisible
    ? sim.solving
      ? { text: "SOLVING...", active: true, title: "Web Worker 后台接触仿真计算中" }
      : { text: `${Math.max(1, Math.round(sim.elapsedMs))}ms`, active: false, title: "Web Worker 最近一次求解耗时" }
    : undefined;

  const liveVerdicts = useMemo(() => evaluateAtsslVerdicts(liveAtssl), [liveAtssl]);
  const biomechChips = useMemo<ViewportBiomechChip[]>(() => {
    const chips: ViewportBiomechChip[] = [
      {
        key: "ds1",
        label: "脚感 DS I",
        value: liveAtssl.ds1.toFixed(1),
        verdict: liveVerdicts.ds1.label,
        tone: liveVerdicts.ds1.tone,
        title: `100–200 N 初触地刚度 ${liveAtssl.ds1.toFixed(1)} N/mm (${liveVerdicts.ds1.label})`,
      },
      {
        key: "ds2",
        label: "缓震 DS II",
        value: liveAtssl.ds2.toFixed(1),
        verdict: liveVerdicts.ds2.label,
        tone: liveVerdicts.ds2.tone,
        title: `500–750 N 冲击缓震刚度 ${liveAtssl.ds2.toFixed(1)} N/mm (${liveVerdicts.ds2.label})`,
      },
      {
        key: "er",
        label: "回弹 ER",
        value: `${liveAtssl.energyReturnPct.toFixed(1)}%`,
        verdict: liveVerdicts.er.label,
        tone: liveVerdicts.er.tone,
        title: `能量回弹率 ${liveAtssl.energyReturnPct.toFixed(1)}% (${liveVerdicts.er.label})`,
      },
      {
        key: "ml",
        label: "稳定 M-L",
        value: `${liveAtssl.mlStabilityN.toFixed(1)}N`,
        verdict: liveVerdicts.ml.label,
        tone: liveVerdicts.ml.tone,
        title: `内外侧摆动力 ${liveAtssl.mlStabilityN.toFixed(1)} N (${liveVerdicts.ml.label}，越低越稳)`,
      },
      {
        key: "ap",
        label: "推进 A-P",
        value: `${liveAtssl.apPropulsionN.toFixed(1)}N`,
        verdict: liveVerdicts.ap.label,
        tone: liveVerdicts.ap.tone,
        title: `前后向推进分力 ${liveAtssl.apPropulsionN.toFixed(1)} N (${liveVerdicts.ap.label})`,
      },
    ];
    if (liveAtssl.auxeticActive) {
      chips.push({
        key: "nu",
        label: "ν",
        value: liveAtssl.effectiveNu.toFixed(2),
        verdict: "负泊松",
        tone: "cyan",
        title: `外跟内凹单元激活负泊松比吸能 (ν = ${liveAtssl.effectiveNu.toFixed(3)})`,
      });
    }
    return chips;
  }, [liveAtssl, liveVerdicts]);

  const stats = sample
    ? [
        { label: "当前试样", value: block.id },
        { label: "当前孔喉净距", value: result.clearance.gap.toFixed(2), unit: "mm" },
        { label: "主肋厚度", value: block.settings.rib.toFixed(1), unit: "mm" },
      ]
    : [
        {
          label: "装配块体",
          value: String(model.blocks.length),
          unit: "块",
        },
        testVisible
          ? { label: "实际下压", value: effectiveTravel.toFixed(2), unit: "mm" }
          : { label: "后跟 / 前掌堆叠", value: design.stack.heel + " / " + design.stack.forefoot, unit: "mm" },
        { label: local ? "作用区最小孔隙" : "最小孔喉净距", value: result.clearance.gap.toFixed(2), unit: "mm" },
      ];

  const pressLabel = contact
    ? CONTACT_LABEL[contact.kind] + " · " + contact.ids.join(" / ")
    : section
      ? "剖切 Y=" + section.y.toFixed(1) + " · " + SIDE_NAME[section.side]
      : heatmapEnabled && !sample
        ? "ATSSL 应力趋势示意 · t=" + (atsslGait * 0.2).toFixed(2) + "s"
        : forceOverlayEnabled && !sample
          ? "3D 力流矢量 · " +
            (liveAtssl.auxeticActive
              ? `负泊松吸能 ν=${liveAtssl.effectiveNu.toFixed(2)}`
              : `常规正泊松 ν=+${liveAtssl.effectiveNu.toFixed(2)}`)
          : testVisible
            ? LOAD_CASES.find(item => item.id === activeKind)?.label
            : view === "top"
              ? block.id + " · 孔口朝向 " + (block.mount.yaw > 0 ? "+" : "") + block.mount.yaw + "°"
              : undefined;

  const rotation = (
    <BlockDirectionControls
      block={block}
      overridden={design.blockYaw?.[block.id] !== undefined}
      onChange={changeBlockYaw}
      onReset={() => changeBlockYaw()}
    />
  );

  const archPanel = (
    <ZoneArchitectureControls
      zoneMorphology={activeZoneMorphology}
      zoneTint={zoneTintEnabled}
      forceOverlay={forceOverlayEnabled}
      heatmap={heatmapEnabled}
      atssl={liveAtssl}
      onSelectArchitecture={handleSelectArchitecture}
      onZoneMorphologyChange={handleZoneMorphologyChange}
      onToggleZoneTint={() => setZoneTintEnabled(v => !v)}
      onToggleForceOverlay={() => setForceOverlayEnabled(v => !v)}
      onToggleHeatmap={() => setHeatmapEnabled(v => !v)}
    />
  );

  const atsslPanel = (
    <div className="mission-panel-stack atssl-host">
      <AtsslDashboard
        design={design}
        limit={testVisible ? limit : null}
        loadKind={activeKind === "sample" ? "heel" : activeKind}
        family="waterbomb-block"
        zoneMorphology={activeZoneMorphology}
        currentTravelMm={effectiveTravel}
        onTravel={mode==="press"&&!sample ? mm=>onDraft({displacement:Math.min(MAX_TRAVEL,mm),view:"side",presentation:"section"}):undefined}
        blocks={atsslBlocks}
        materialId={atsslMaterial}
        onMaterialChange={setAtsslMaterial}
        runnerProfileId={atsslProfile}
        onRunnerProfileChange={setAtsslProfile}
        benchmarkId={atsslBenchmark}
        onBenchmarkChange={setAtsslBenchmark}
        gaitProgress={atsslGait}
        onGaitProgressChange={setAtsslGait}
        heatmapEnabled={heatmapEnabled}
        onHeatmapChange={handleHeatmapChange}
        forceOverlayEnabled={forceOverlayEnabled}
        onForceOverlayChange={setForceOverlayEnabled}
      />
    </div>
  );

  return (
    <WorkbenchShell
      {...bindings}
      mode={mode}
      onMode={changeMode}
      edition="Water Bomb · 块状中底"
      footer="v4 · 几何位移与接触 · 概念制样"
      onSave={bindings.onProjectSave}
      exports={[
        { format: "obj", label: "分部件整底 OBJ", run: exportAssembly },
        { format: "stl", label: "选中 Block 试样 STL", run: exportStl },
      ]}
    >
      <Viewport
        frame={frame}
        title={uiText(sample ? "Block 试样" : "块状鞋底")}
        subtitle={
          sample
            ? REGION_NAME[block.region] + SIDE_NAME[block.side] + " · " + block.id
            : "概念右脚 · " + design.sole.length + " × " + design.sole.width + " mm"
        }
        view={view}
        onView={nextView => onDraft({ view: nextView, presentation: "assembly" })}
        onPick={pick}
        onInspect={() => changeMode("unit")}
        stats={stats}
        pressLabel={pressLabel}
        telemetryBadge={telemetryBadge}
        biomechChips={biomechChips}
        extraViews={[
          {
            label: "剖切",
            active: presentation === "section",
            run: () => {
              onDraft({ presentation: presentation === "section" ? "assembly" : "section", view: "side" });
            },
          },
          ...(!sample
            ? [
                {
                  label: "分层",
                  active: presentation === "exploded",
                  run: () => {
                    onDraft({
                      presentation: presentation === "exploded" ? "assembly" : "exploded",
                      view: "oblique",
                    });
                  },
                },
              ]
            : []),
        ]}
      />
      <aside ref={inspectorRef} className="inspector solid-inspector" aria-label={uiText("参数与结果")}>
        <div className="inspector-body">
          {uiText(warning && (
            <p role="alert" className="solid-warning">
              {uiText(warning)}
            </p>
          ))}
          {uiText(sim.error && (
            <p role="alert" className="solid-warning">
              {uiText(sim.error)}
            </p>
          ))}
          {mode === "layout" && (
            <SolidLayoutControls
              model={model}
              region={region}
              block={block}
              overridden={design.blockYaw?.[block.id] !== undefined}
              panelTab={layoutTab}
              onPanelTab={setLayoutTab}
              archSlot={archPanel}
              atsslSlot={atsslPanel}
              onRegion={selectRegion}
              onDesign={update}
              onPreset={preset => update(applyStock(preset, design))}
              onSelectBlock={id => pick(id)}
              onChangeBlockYaw={changeBlockYaw}
              onResetBlockYaw={() => changeBlockYaw()}
            />
          )}
          {mode === "unit" && readings && (
            <>
              <SolidUnitControls
                blocks={model.blocks}
                block={block}
                size={readings.size}
                initialGap={readings.gap}
                onSelect={pick}
                onExport={exportStl}
                onPress={() =>
                  onDraft({ displacement: 0, load: "sample", mode: "press", view: "oblique", presentation: "assembly" })
                }
              />
              {rotation}
            </>
          )}
          {mode === "press" && (
            <>
              <div className="inspector-head" data-gsap="reveal">
                <h2>{uiText("压缩试验")}</h2>
                <span className={"status-badge" + (sim.solving ? " status-badge--cyan" : "")}>
                  {uiText(sim.solving
                    ? "SOLVING..."
                    : `${LOAD_CASES.find(item => item.id === loadKind)?.label} · ${Math.max(1, Math.round(sim.elapsedMs))}ms`)}
                </span>
              </div>
              <MissionTabs
                ariaLabel={uiText("压缩试验参数面板")}
                active={pressTab}
                onChange={setPressTab}
                tabs={[
                  { id: "press", label: "压缩" },
                  { id: "zone", label: "分区" },
                  { id: "arch", label: "分区构型" },
                  { id: "atssl", label: "工程估算" },
                ]}
              />
              {presentation==="section"&&<div className="sim-caption">
                <label><input type="checkbox" checked={ghost} onChange={e=>setGhost(e.target.checked)}/> {uiText("叠加初始剖面（琥珀色）")}</label>
                <div>{uiText("几何下压")} {uiText(effectiveTravel.toFixed(2))} mm · {uiText(limit.contact?<button className="button" onClick={locateContact}>{uiText("定位首次接触")} {uiText(limit.at.toFixed(2))} mm</button>:"范围内未触壁")}</div>
              </div>}
              {pressTab === "press" && (
                <div className="mission-panel-stack">
                  <LoadPicker load={loadKind} onLoad={changeLoad} />
                  {loadKind === "sample" && (
                    <label className="cell-picker solid-load" data-gsap="reveal">
                      <span>{uiText("试样")}</span>
                      <select value={block.id} onChange={event => pick(event.currentTarget.value)}>
                        {model.blocks.map(item => (
                          <option key={item.id} value={item.id}>
                            {uiText(item.id)} · {uiText(REGION_NAME[item.region])}
                            {uiText(SIDE_NAME[item.side])}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <SolidPressControls
                    result={result}
                    limit={limit}
                    local={local}
                    onPress={displacement => onDraft({ displacement })}
                    onLocate={locateContact}
                  />
                </div>
              )}
              {pressTab === "zone" && (
                <SolidZoneEditor
                  model={model}
                  region={region}
                  block={block}
                  overridden={design.blockYaw?.[block.id] !== undefined}
                  onRegion={selectRegion}
                  onDesign={update}
                  onSelectBlock={id => pick(id)}
                  onChangeBlockYaw={changeBlockYaw}
                  onResetBlockYaw={() => changeBlockYaw()}
                />
              )}
              {pressTab === "arch" && archPanel}
              {pressTab === "atssl" && atsslPanel}
            </>
          )}
          {mode === "compare" && (
            <>
              <div className="inspector-head" data-gsap="reveal">
                <h2>{uiText("方案对比")}</h2>
                <span className={"status-badge" + (sim.solving ? " status-badge--cyan" : "")}>
                  {uiText(sim.solving
                    ? "SOLVING..."
                    : `${LOAD_CASES.find(item => item.id === loadKind)?.label} · ${Math.max(1, Math.round(sim.elapsedMs))}ms`)}
                </span>
              </div>
              <LoadPicker load={loadKind} onLoad={changeLoad} />
              {loadKind === "sample" && (
                <label className="cell-picker solid-load" data-gsap="reveal">
                  <span>{uiText("试样")}</span>
                  <select value={block.id} onChange={event => pick(event.currentTarget.value)}>
                    {model.blocks.map(item => (
                      <option key={item.id} value={item.id}>
                        {uiText(item.id)} · {uiText(REGION_NAME[item.region])}
                        {uiText(SIDE_NAME[item.side])}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="sim-caption">{uiText("共享工况 ·")} {uiText(atsslMaterial)} {uiText("· 几何对比不预测材料性能")}
                {baseline&&<label>{uiText("固定基准，仅调后跟高度")} {design.stack.heel} mm
                  <input type="range" aria-label={uiText("单变量后跟高度")} min={24} max={40} step={0.5} value={design.stack.heel}
                    onChange={e=>update({...baseline,stack:{...baseline.stack,heel:+e.target.value}})}/>
                </label>}
              </div>
              <SolidCompareControls
                rows={comparable}
                saved={baseline !== null}
                onPreset={preset => update(applyStock(preset, design))}
                onBaseline={() => {
                  onDraft({ baseline: design });
                  setNotice({ text: "已保存当前块状方案为对比基准。" });
                }}
              />
            </>
          )}
        </div>
        <section className="pipeline-handoff-bar pipeline-handoff-bar--solid" aria-label={uiText("阶段流转")}>
          <span className="pipeline-step-tag">{uiText("实验中底")}</span>
          <div className="pipeline-bar-actions">
            <button type="button" className="button pipeline-bar-btn" onClick={() => bindings.stages.select("crease")}>
              <ArrowLeft size={12} />
              {uiText("返回草图")}
            </button>
            <button type="button" className="button pipeline-bar-btn" onClick={bindings.stages.sync}>
              <RefreshCw size={12} />
              {uiText("同步鞋底轮廓")}
            </button>
            <button type="button" className="button primary pipeline-cta-btn" disabled={testVisible && sim.solving} onClick={handleSendToCmf}>
              <span>{uiText("挂载至整鞋")}</span>
              <ArrowRight size={12} />
            </button>
          </div>
        </section>
      </aside>
    </WorkbenchShell>
  );
}
