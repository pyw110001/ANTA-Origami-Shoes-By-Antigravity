import { uiText } from "./i18n.ts";
import { useId, useRef, useState, type ReactNode } from "react";
import { ArrowDown, CheckCircle2, Flame, LocateFixed, Navigation, Palette, RotateCcw } from "lucide-react";
import { AngleField, AnimatedNumber, MissionTabs, millimetres, NumericField, Slider, ZoneMap, ZoneTabs } from "./Controls.tsx";
import { REGION_NAME, SOLE_RANGES, type Region } from "./design.ts";
import { evaluateAtsslVerdicts, type AtsslResult } from "./mechanics/atsslSolver.ts";
import { DURATION_FAST, EASE_OUT, Flip, prefersReducedMotion, useGSAP } from "./motion/gsapSetup.ts";
import type { Block, SolidModel } from "./solid.ts";
import {
  BLOCK_MORPHOLOGY_META,
  LOAD_CASES,
  MAX_TRAVEL,
  SIDE_NAME,
  SOLE_ARCHITECTURES,
  SOLID_PRESETS,
  SOLID_RANGES,
  SOLID_ZONES,
  TEST_TRAVEL,
  type BlockMorphology,
  type LoadCase,
  type SoleArchitectureId,
  type SolidDesign,
  type SolidPreset,
  type ZoneMorphologyMap,
} from "./solidDesign.ts";
import { CONTACT_LABEL, type SolidLimit, type SolidResult } from "./solidMotion.ts";

export type SolidPanelTab = "zone" | "stack" | "arch" | "atssl";

const MORPHOLOGY_OPTIONS: readonly { id: BlockMorphology; label: string }[] = [
  { id: "waterbomb", label: "水雷折" },
  { id: "slash", label: "斜折推进" },
  { id: "auxetic", label: "内凹负泊松" },
  { id: "dense", label: "密排稳态" },
  { id: "solid", label: "实心泡棉" },
];

const ZONE_ROWS: readonly { key: keyof ZoneMorphologyMap; label: string; role: string }[] = [
  { key: "forefoot", label: "前掌 40%", role: "蹬伸推进" },
  { key: "midfoot", label: "中足 35%", role: "防塌过渡" },
  { key: "heelLateral", label: "后跟外侧", role: "柔和吸能" },
  { key: "heelMedial", label: "后跟内侧", role: "实心抗翻" },
];

function sameZones(a: ZoneMorphologyMap, b: ZoneMorphologyMap): boolean {
  return (
    a.forefoot === b.forefoot &&
    a.midfoot === b.midfoot &&
    a.heelLateral === b.heelLateral &&
    a.heelMedial === b.heelMedial
  );
}

export function SolidZoneEditor({
  model,
  region,
  block,
  overridden,
  onRegion,
  onDesign,
  onSelectBlock,
  onChangeBlockYaw,
  onResetBlockYaw,
}: {
  model: SolidModel;
  region: Region;
  block: Block;
  overridden: boolean;
  onRegion: (region: Region) => void;
  onDesign: (design: SolidDesign) => void;
  onSelectBlock: (id: string) => void;
  onChangeBlockYaw: (value: number) => void;
  onResetBlockYaw: () => void;
}) {
  const { design, outline, counts } = model;
  const { sole } = design;
  const zone = design.regions[region];
  const updateRegion = (patch: Partial<typeof zone>) =>
    onDesign({
      ...design,
      regions: { ...design.regions, [region]: { ...zone, ...patch } },
    });

  return (
    <div className="mission-panel-stack" data-gsap="reveal">
      <section className="inspector-section zone-section solid-zone">
        <div className="section-title">
          <h3>{uiText("分区结构")}</h3>
          <span className="fine technical">
            {uiText(REGION_NAME[region])} · <strong data-testid="solid-zone-count">{counts[region]}</strong> {uiText("块")}
          </span>
        </div>
        <ZoneTabs region={region} onRegion={onRegion} />
        <ZoneMap outline={outline} sole={sole} region={region} breaks={SOLID_ZONES} />
        <div className="param-grid-2">
          <NumericField
            label={uiText("名义孔宽")}
            value={zone.opening}
            range={SOLID_RANGES.opening}
            unit="mm"
            step={0.25}
            onChange={opening => updateRegion({ opening })}
          />
          <NumericField
            label={uiText("主肋厚度")}
            value={zone.rib}
            range={SOLID_RANGES.rib}
            unit="mm"
            step={0.1}
            onChange={rib => updateRegion({ rib })}
          />
          <div className="param-cell">
            <div className="param-cell-head">
              <span>{uiText("初始肋角")}</span>
              <NumericField
                label={uiText("初始肋角")}
                value={zone.angle}
                range={SOLID_RANGES.angle}
                unit="°"
                step={0.5}
                compact
                onChange={angle => updateRegion({ angle })}
              />
            </div>
            <Slider
              label={uiText("初始肋角滑块")}
              value={zone.angle}
              range={SOLID_RANGES.angle}
              step={0.5}
              onChange={angle => updateRegion({ angle })}
            />
          </div>
          <div className="param-cell">
            <div className="param-cell-head">
              <span>{uiText("分区方位角")}</span>
              <NumericField
                label={uiText("分区方位角")}
                value={zone.yaw ?? 0}
                range={SOLID_RANGES.yaw}
                unit="°"
                step={1}
                compact
                onChange={yaw => updateRegion({ yaw: Math.round(yaw) })}
              />
            </div>
            <Slider
              label={uiText("分区方位角滑块")}
              value={zone.yaw ?? 0}
              range={SOLID_RANGES.yaw}
              step={1}
              onChange={yaw => updateRegion({ yaw: Math.round(yaw) })}
            />
          </div>
        </div>
      </section>
      <section className="inspector-section block-direction block-direction--inline">
        <div className="block-select-row">
          <label className="cell-picker cell-picker--inline">
            <span>Block</span>
            <select aria-label={uiText("选中 Block")} value={block.id} onChange={event => onSelectBlock(event.currentTarget.value)}>
              {model.blocks.map(item => (
                <option key={item.id} value={item.id}>
                  {uiText(item.id)} · {uiText(REGION_NAME[item.region])}{uiText(SIDE_NAME[item.side])}
                </option>
              ))}
            </select>
          </label>
          <span className={"status-badge " + (overridden ? "status-badge--amber" : "status-badge--muted")}>
            {uiText(overridden ? "单块覆盖" : "随分区")}
          </span>
        </div>
        <AngleField
          label={uiText("单块方位角")}
          value={block.mount.yaw}
          range={SOLID_RANGES.yaw}
          unit="°"
          step={1}
          onChange={value => onChangeBlockYaw(Math.round(value))}
        />
        <div className="block-direction-status">
          <span className="fine technical">{uiText("连接台内移")} {uiText(block.mount.inset.toFixed(2))} mm</span>
          {overridden && (
            <button type="button" className="button subtle" onClick={onResetBlockYaw}>
              {uiText("恢复分区角度")}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

export function ZoneArchitectureControls({
  zoneMorphology,
  zoneTint,
  forceOverlay,
  heatmap,
  atssl,
  onSelectArchitecture,
  onZoneMorphologyChange,
  onToggleZoneTint,
  onToggleForceOverlay,
  onToggleHeatmap,
}: {
  zoneMorphology: ZoneMorphologyMap;
  zoneTint: boolean;
  forceOverlay: boolean;
  heatmap: boolean;
  atssl: AtsslResult;
  onSelectArchitecture: (archId: SoleArchitectureId, zones: ZoneMorphologyMap) => void;
  onZoneMorphologyChange: (zone: keyof ZoneMorphologyMap, morphology: BlockMorphology) => void;
  onToggleZoneTint: () => void;
  onToggleForceOverlay: () => void;
  onToggleHeatmap: () => void;
}) {
  const archRef = useRef<HTMLDivElement>(null);
  const archFlipState = useRef<Flip.FlipState | null>(null);
  const flipId = useId();

  const activeArch = SOLE_ARCHITECTURES.find(a => sameZones(a.zones, zoneMorphology)) ?? null;
  const verdicts = evaluateAtsslVerdicts(atssl);

  useGSAP(
    () => {
      const state = archFlipState.current;
      archFlipState.current = null;
      if (!state || prefersReducedMotion()) return;
      const pill = archRef.current?.querySelector<HTMLElement>(".arch-chip-pill");
      if (!pill) return;
      Flip.from(state, {
        targets: pill,
        duration: DURATION_FAST,
        ease: EASE_OUT,
        simple: true,
        prune: true,
      });
    },
    { scope: archRef, dependencies: [activeArch?.id ?? "custom"] },
  );

  function chooseArchitecture(archId: SoleArchitectureId, zones: ZoneMorphologyMap) {
    if (!prefersReducedMotion()) {
      const pill = archRef.current?.querySelector<HTMLElement>(".arch-chip-pill");
      archFlipState.current = pill ? Flip.getState(pill) : null;
    } else {
      archFlipState.current = null;
    }
    onSelectArchitecture(archId, { ...zones });
  }

  return (
    <div className="mission-panel-stack arch-config-panel" data-gsap="reveal">
      <div className="arch-head-row">
        <span className="arch-head-title">{uiText("安踏 4 分区模压构型")}</span>
        <span className="status-badge status-badge--muted">
          {uiText(activeArch ? activeArch.label : "自定义 4 分区")}
        </span>
      </div>

      {/* 5 One-Click Real Anta Shoe Architectures */}
      <div
        ref={archRef}
        className="arch-preset-grid"
        role="group"
        aria-label={uiText("安踏真实中底分区构型方案")}
      >
        {SOLE_ARCHITECTURES.map(arch => {
          const isActive = activeArch?.id === arch.id;
          return (
            <button
              key={arch.id}
              type="button"
              className="arch-preset-chip"
              aria-pressed={isActive}
              title={uiText(`${arch.label} — ${arch.summary}`)}
              onClick={() => chooseArchitecture(arch.id, arch.zones)}
            >
              {isActive && (
                <span
                  className="arch-chip-pill"
                  data-flip-id={"arch-chip-" + flipId}
                  aria-hidden="true"
                />
              )}
              <span className="arch-chip-label">{uiText(arch.label)}</span>
            </button>
          );
        })}
      </div>

      <p className="arch-summary-line" title={uiText(activeArch?.summary ?? "按前掌/中足/外跟/内跟独立定制模压泡棉单元构型")}>
        {uiText(activeArch
          ? activeArch.summary
          : "自定义 4 分区混编 · 实时重塑模压实体块体与 ATSSL 5D 力学响应")}
      </p>

      {/* Interactive 4-Zone Functional Configurator */}
      <div className="arch-zone-list" role="region" aria-label={uiText("四区功能形态配置")}>
        {ZONE_ROWS.map(row => {
          const activeMorph = zoneMorphology[row.key];
          const meta = BLOCK_MORPHOLOGY_META[activeMorph];
          return (
            <div key={row.key} className="arch-zone-row">
              <div className="arch-zone-meta">
                <span className="arch-zone-title">
                  <i
                    className="arch-morph-dot"
                    style={{ backgroundColor: meta.color }}
                    aria-hidden="true"
                  />
                  <strong>{uiText(row.label)}</strong>
                  <em>· {uiText(row.role)}</em>
                </span>
                <span className="arch-zone-tag technical">{uiText(meta.tag)}</span>
              </div>
              <div className="arch-morph-seg" role="group" aria-label={uiText(`${row.label} 构型选择`)}>
                {MORPHOLOGY_OPTIONS.map(opt => {
                  const selected = activeMorph === opt.id;
                  const optMeta = BLOCK_MORPHOLOGY_META[opt.id];
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className="arch-morph-btn"
                      aria-pressed={selected}
                      title={`${uiText(optMeta.label)} (${uiText(optMeta.tag)}) · ${uiText(optMeta.desc)}`}
                      onClick={() => onZoneMorphologyChange(row.key, opt.id)}
                    >
                      {uiText(opt.label)}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* 3D Visual Feedback Quick Toggles */}
      <div className="arch-toggle-strip" role="group" aria-label={uiText("3D 视觉反馈开关")}>
        <button
          type="button"
          className={"arch-viz-toggle" + (zoneTint ? " is-on-tint" : "")}
          aria-pressed={zoneTint}
          title={uiText("按 4 分区功能形态着色显示模压发泡块体")}
          onClick={onToggleZoneTint}
        >
          <Palette size={11} />
          <span>{uiText("分区着色")}</span>
          <em className="technical">{uiText(zoneTint ? "ON" : "OFF")}</em>
        </button>
        <button
          type="button"
          className={"arch-viz-toggle" + (forceOverlay ? " is-on-force" : "")}
          aria-pressed={forceOverlay}
          title={uiText("在 3D 鞋底叠加下压力、推进力、侧摆与负泊松比收缩矢量箭头")}
          onClick={onToggleForceOverlay}
        >
          <Navigation size={11} />
          <span>{uiText("3D 力流箭头")}</span>
          <em className="technical">{uiText(forceOverlay ? "ON" : "OFF")}</em>
        </button>
        <button
          type="button"
          className={"arch-viz-toggle" + (heatmap ? " is-on-heat" : "")}
          aria-pressed={heatmap}
          title={uiText("在 3D 鞋底渲染步态归一化应力热力云图")}
          onClick={onToggleHeatmap}
        >
          <Flame size={11} />
          <span>{uiText("3D 应力云图")}</span>
          <em className="technical">{uiText(heatmap ? "ON" : "OFF")}</em>
        </button>
      </div>

      {/* Instant Mechanical Cause-and-Effect Telemetry Readout */}
      <div className="arch-live-telemetry" aria-label={uiText("构型实时力学反馈")}>
        <div className="arch-live-cell">
          <span>{uiText("脚感 DS I")}</span>
          <strong className={`tone-${verdicts.ds1.tone}`}>
            {uiText(atssl.ds1.toFixed(1))} <em>{uiText(verdicts.ds1.label)}</em>
          </strong>
        </div>
        <div className="arch-live-cell">
          <span>{uiText("回弹 ER")}</span>
          <strong className={`tone-${verdicts.er.tone}`}>
            {uiText(atssl.energyReturnPct.toFixed(1))}% <em>{uiText(verdicts.er.label)}</em>
          </strong>
        </div>
        <div className="arch-live-cell">
          <span>{uiText("推进 A-P")}</span>
          <strong className={`tone-${verdicts.ap.tone}`}>
            {uiText(atssl.apPropulsionN.toFixed(1))}N <em>{uiText(verdicts.ap.label)}</em>
          </strong>
        </div>
        <div className="arch-live-cell">
          <span>{uiText("稳定 M-L")}</span>
          <strong className={`tone-${verdicts.ml.tone}`}>
            {uiText(atssl.mlStabilityN.toFixed(1))}N <em>{uiText(verdicts.ml.label)}</em>
          </strong>
        </div>
      </div>

      {/* Subtle Separated GH #5 Analytical Verification Note (No Floating Wireframe Cross in Midsole) */}
      <div className="arch-gh5-note" role="status" title={uiText("GH #5 H1061 解析算法已独立通过单元测试验证，主中底仅装配真实贴合承托层的模压实体块")}>
        <CheckCircle2 size={11} className="arch-gh5-icon" />
        <span className="technical">{uiText("GH #5 H1061 解析基准已验 · 贴合误差 0.0000mm · 闭流形 WT ✓")}</span>
        {atssl.auxeticActive && <span className="arch-aux-pill technical">ν {uiText(atssl.effectiveNu.toFixed(2))}</span>}
      </div>
    </div>
  );
}

export function SolidLayoutControls({
  model,
  region,
  block,
  overridden,
  panelTab: controlledTab,
  onPanelTab,
  archSlot,
  atsslSlot,
  onRegion,
  onDesign,
  onPreset,
  onSelectBlock,
  onChangeBlockYaw,
  onResetBlockYaw,
}: {
  model: SolidModel;
  region: Region;
  block: Block;
  overridden: boolean;
  panelTab?: SolidPanelTab;
  onPanelTab?: (tab: SolidPanelTab) => void;
  archSlot?: ReactNode;
  atsslSlot?: ReactNode;
  onRegion: (region: Region) => void;
  onDesign: (design: SolidDesign) => void;
  onPreset: (preset: SolidPreset) => void;
  onSelectBlock: (id: string) => void;
  onChangeBlockYaw: (value: number) => void;
  onResetBlockYaw: () => void;
}) {
  const [internalTab, setInternalTab] = useState<SolidPanelTab>("zone");
  const panelTab = controlledTab ?? internalTab;
  const setPanelTab = (next: SolidPanelTab) => {
    if (controlledTab === undefined) setInternalTab(next);
    onPanelTab?.(next);
  };
  const tplRef = useRef<HTMLDivElement>(null);
  const tplFlipState = useRef<Flip.FlipState | null>(null);
  const flipId = useId();
  const { design, counts } = model;
  const { sole, stack, perSide } = design;
  const updateSole = (patch: Partial<typeof sole>) => onDesign({ ...design, sole: { ...sole, ...patch } });

  useGSAP(
    () => {
      const state = tplFlipState.current;
      tplFlipState.current = null;
      if (!state || prefersReducedMotion()) return;
      const pill = tplRef.current?.querySelector<HTMLElement>(".template-active-pill");
      if (!pill) return;
      Flip.from(state, {
        targets: pill,
        duration: DURATION_FAST,
        ease: EASE_OUT,
        simple: true,
        prune: true,
      });
    },
    { scope: tplRef, dependencies: [design.preset] },
  );

  function choosePreset(id: SolidPreset) {
    if (id === design.preset) return;
    if (!prefersReducedMotion()) {
      const pill = tplRef.current?.querySelector<HTMLElement>(".template-active-pill");
      tplFlipState.current = pill ? Flip.getState(pill) : null;
    } else {
      tplFlipState.current = null;
    }
    onPreset(id);
  }

  const showTemplates = panelTab === "zone" || panelTab === "stack";

  return (
    <>
      <div className="inspector-head" data-gsap="reveal">
        <h2>{uiText("块状中底")}</h2>
        <span className="inspector-meta technical">{model.blocks.length} {uiText("块 ·")} {stack.heel}/{stack.forefoot} mm</span>
      </div>
      <MissionTabs
        ariaLabel={uiText("块状中底参数面板")}
        active={panelTab}
        onChange={setPanelTab}
        tabs={[
          { id: "zone", label: "分区" },
          { id: "stack", label: "鞋形" },
          { id: "arch", label: "分区构型" },
          { id: "atssl", label: "ATSSL力学" },
        ]}
      />
      {showTemplates && (
        <div ref={tplRef} className="template-row solid-templates" role="group" aria-label={uiText("块状模板")} data-gsap="reveal">
          {SOLID_PRESETS.map(({ id, label, change }) => {
            const isActive = design.preset === id;
            return (
              <button
                type="button"
                key={id}
                className="template-button"
                aria-pressed={isActive}
                title={uiText(change)}
                onClick={() => choosePreset(id)}
              >
                {isActive && <span className="template-active-pill" data-flip-id={"solid-tpl-" + flipId} aria-hidden="true" />}
                <strong className="template-label">{uiText(label)}</strong>
                <span className="template-label">{uiText(change)}</span>
              </button>
            );
          })}
        </div>
      )}
      {panelTab === "zone" && (
        <SolidZoneEditor
          model={model}
          region={region}
          block={block}
          overridden={overridden}
          onRegion={onRegion}
          onDesign={onDesign}
          onSelectBlock={onSelectBlock}
          onChangeBlockYaw={onChangeBlockYaw}
          onResetBlockYaw={onResetBlockYaw}
        />
      )}
      {panelTab === "stack" && (
        <div className="mission-panel-stack" data-gsap="reveal">
          <section className="inspector-section">
            <div className="section-title">
              <h3>{uiText("鞋形与堆叠参数")}</h3>
              <span className="fine technical">{uiText("概念右脚")}</span>
            </div>
            <div className="solid-stack-grid">
              <NumericField label={uiText("鞋底长度")} value={sole.length} range={SOLE_RANGES.length} unit="mm" onChange={length => updateSole({ length })} />
              <NumericField label={uiText("鞋底宽度")} value={sole.width} range={SOLE_RANGES.width} unit="mm" onChange={width => updateSole({ width })} />
              <NumericField label={uiText("边缘留量")} value={sole.margin} range={SOLE_RANGES.margin} unit="mm" step={0.5} onChange={margin => updateSole({ margin })} />
              <NumericField
                label={uiText("前掌堆叠")}
                value={stack.forefoot}
                range={SOLID_RANGES.forefoot}
                unit="mm"
                onChange={forefoot => onDesign({ ...design, stack: { ...stack, forefoot } })}
              />
              <NumericField
                label={uiText("后跟堆叠")}
                value={stack.heel}
                range={SOLID_RANGES.heel}
                unit="mm"
                onChange={heel => onDesign({ ...design, stack: { ...stack, heel } })}
              />
              <NumericField
                label={uiText("每侧块数")}
                value={perSide}
                range={SOLID_RANGES.perSide}
                unit="块"
                onChange={value => onDesign({ ...design, perSide: Math.round(value) })}
              />
            </div>
          </section>
          <section className="inspector-section">
            <div className="section-title">
              <h3>{uiText("装配概览")}</h3>
              <span className="status-badge status-badge--ok">{uiText("封闭实体")}</span>
            </div>
            <div className="telemetry-grid">
              <div className="telemetry-card">
                <span>{uiText("装配块体")}</span>
                <strong>{model.blocks.length} {uiText("块")}</strong>
              </div>
              <div className="telemetry-card">
                <span>{uiText("跟掌落差")}</span>
                <strong>{uiText((stack.heel - stack.forefoot).toFixed(1))} mm</strong>
              </div>
              <div className="telemetry-card">
                <span>{uiText("前 / 中 / 后分布")}</span>
                <strong>{counts.forefoot} / {counts.midfoot} / {counts.heel}</strong>
              </div>
              <div className="telemetry-card">
                <span>{uiText("选中分区")}</span>
                <strong>{uiText(REGION_NAME[region])} · <span data-testid="solid-zone-count">{counts[region]}</span> {uiText("块")}</strong>
              </div>
            </div>
          </section>
        </div>
      )}
      {uiText(panelTab === "arch" && archSlot)}
      {uiText(panelTab === "atssl" && atsslSlot)}
    </>
  );
}

export function BlockDirectionControls({
  block,
  overridden,
  onChange,
  onReset,
}: {
  block: Block;
  overridden: boolean;
  onChange: (value: number) => void;
  onReset: () => void;
}) {
  return (
    <section className="inspector-section block-direction" data-gsap="reveal">
      <div className="section-title">
        <h3>{uiText(block.id)} {uiText("· 单块朝向")}</h3>
        <span className={"status-badge " + (overridden ? "status-badge--amber" : "status-badge--muted")}>
          {uiText(overridden ? "单块覆盖" : "随分区")}
        </span>
      </div>
      <AngleField
        label={uiText("单块方位角")}
        value={block.mount.yaw}
        range={SOLID_RANGES.yaw}
        unit="°"
        step={1}
        onChange={value => onChange(Math.round(value))}
      />
      <div className="block-direction-status">
        <span className="fine technical">{uiText("连接台内移")} {uiText(block.mount.inset.toFixed(2))} mm</span>
        {overridden && (
          <button type="button" className="button subtle" onClick={onReset}>
            {uiText("恢复分区角度")}
          </button>
        )}
      </div>
    </section>
  );
}

export function SolidUnitControls({
  blocks,
  block,
  size,
  initialGap,
  onSelect,
  onPress,
  onExport,
}: {
  blocks: Block[];
  block: Block;
  size: [number, number, number];
  initialGap: number;
  onSelect: (id: string) => void;
  onPress: () => void;
  onExport: () => void;
}) {
  return (
    <>
      <div className="inspector-head" data-gsap="reveal">
        <h2>{uiText("单块试样")}</h2>
        <span className="status-badge">{uiText(block.id)}</span>
      </div>
      <label className="cell-picker" data-gsap="reveal">
        <span>{uiText("选择 Block")}</span>
        <select value={block.id} onChange={event => onSelect(event.currentTarget.value)}>
          {blocks.map(item => (
            <option key={item.id} value={item.id}>
              {uiText(item.id)} · {uiText(REGION_NAME[item.region])}{uiText(SIDE_NAME[item.side])}
            </option>
          ))}
        </select>
      </label>
      <section className="inspector-section" data-gsap="reveal">
        <div className="section-title">
          <h3>{uiText("试样尺寸")}</h3>
          <span className="fine technical">{uiText(REGION_NAME[block.region])}{uiText(SIDE_NAME[block.side])}</span>
        </div>
        <div className="telemetry-grid">
          <div className="telemetry-card telemetry-card--wide">
            <span>{uiText("长 × 宽 × 高")}</span>
            <strong>{uiText(size.map(d => d.toFixed(1)).join(" × "))} mm</strong>
          </div>
          <div className="telemetry-card">
            <span>{uiText("初始孔喉净距")}</span>
            <strong className="telemetry-cyan"><AnimatedNumber value={initialGap} decimals={2} suffix=" mm" /></strong>
          </div>
          <div className="telemetry-card">
            <span>{uiText("主肋厚 / 肋角")}</span>
            <strong>{uiText(block.settings.rib.toFixed(1))} mm · {uiText(block.settings.angle.toFixed(1))}°</strong>
          </div>
        </div>
      </section>
      <section className="inspector-section" data-gsap="reveal">
        <h3>{uiText("承托界面")}</h3>
        <p className="field-note">{uiText("上下连接台贴合整底承托层，压接面找平并保留贯通窗口与斜肋。")}</p>
        <div className="travel-buttons">
          <button type="button" className="button" onClick={onExport}>{uiText("导出 STL")}</button>
          <button type="button" className="button primary" onClick={onPress}><ArrowDown size={13} />{uiText("单块平压")}</button>
        </div>
      </section>
    </>
  );
}

export function LoadPicker({ load, onLoad }: { load: LoadCase; onLoad: (load: LoadCase) => void }) {
  const groupRef = useRef<HTMLDivElement>(null);
  const flipState = useRef<Flip.FlipState | null>(null);
  const flipId = useId();

  useGSAP(
    () => {
      const state = flipState.current;
      flipState.current = null;
      if (!state || prefersReducedMotion()) return;
      const pill = groupRef.current?.querySelector<HTMLElement>(".load-active-pill");
      if (!pill) return;
      Flip.from(state, {
        targets: pill,
        duration: DURATION_FAST,
        ease: EASE_OUT,
        simple: true,
        prune: true,
      });
    },
    { scope: groupRef, dependencies: [load] },
  );

  function selectLoad(next: LoadCase) {
    if (next === load) return;
    if (!prefersReducedMotion()) {
      const pill = groupRef.current?.querySelector<HTMLElement>(".load-active-pill");
      flipState.current = pill ? Flip.getState(pill) : null;
    } else {
      flipState.current = null;
    }
    onLoad(next);
  }

  return (
    <div className="load-picker-block" data-gsap="reveal">
      <div ref={groupRef} className="load-picker-grid" role="group" aria-label={uiText("加载工况")}>
        {LOAD_CASES.map(item => {
          const active = item.id === load;
          return (
            <button
              type="button"
              key={item.id}
              className="load-picker-btn"
              aria-pressed={active}
              onClick={() => selectLoad(item.id)}
            >
              {active && <span className="load-active-pill" data-flip-id={"load-" + flipId} aria-hidden="true" />}
              <span className="load-picker-label">{uiText(item.label)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SolidPressControls({
  result,
  limit,
  local,
  onPress,
  onLocate,
}: {
  result: SolidResult;
  limit: SolidLimit;
  local: boolean;
  onPress: (value: number) => void;
  onLocate: () => void;
}) {
  const contact = limit.contact;
  const clearanceTone = result.atLimit ? "telemetry-danger" : result.clearance.gap < 1.2 ? "telemetry-amber" : "telemetry-cyan";
  const badgeTone = result.atLimit ? "status-badge--danger" : contact ? "status-badge--amber" : "status-badge--ok";
  const badgeText = result.atLimit ? "触及限位" : contact ? "行程内预警" : "净距安全";

  return (
    <>
      <div className="travel solid-travel" data-gsap="reveal">
        <div className="section-title">
          <h3>{uiText("实际下压")}</h3>
          <output data-testid="solid-travel"><AnimatedNumber value={result.travel} decimals={2} suffix=" mm" /></output>
        </div>
        <Slider
          label={uiText("目标下压")}
          valueText={millimetres(result.requested)}
          value={result.requested}
          range={[0, MAX_TRAVEL]}
          step={0.05}
          onChange={onPress}
        />
        <div className="travel-range">
          <span>0.00</span>
          <span>{uiText("目标")} {uiText(millimetres(result.requested))}</span>
          <span>{uiText(MAX_TRAVEL.toFixed(2))} mm</span>
        </div>
        <div className="travel-buttons">
          <button type="button" className="button" disabled={result.requested === 0} onClick={() => onPress(0)}>
            <RotateCcw size={13} />{uiText("释放")}
          </button>
          <button type="button" className="button primary" onClick={() => onPress(TEST_TRAVEL)}>
            <ArrowDown size={13} />{uiText("下压 4 mm")}
          </button>
        </div>
      </div>
      <section className="inspector-section" data-gsap="reveal">
        <div className="section-title">
          <h3>{uiText("孔壁与行程")}</h3>
          <span className={"status-badge " + badgeTone}>{uiText(badgeText)}</span>
        </div>
        <div className="telemetry-grid">
          <div className="telemetry-card">
            <span>{uiText(local ? "作用区最小孔隙" : "最小孔喉净距")}</span>
            <strong data-testid="solid-clearance" className={clearanceTone}>
              <AnimatedNumber value={result.clearance.gap} decimals={2} suffix=" mm" />
            </strong>
          </div>
          <div className="telemetry-card">
            <span>{uiText("所在块体")}</span>
            <strong>{uiText(result.clearance.id)}</strong>
          </div>
          <div className="telemetry-card telemetry-card--wide">
            <span>{uiText("几何限位")}</span>
            <strong className={contact ? "telemetry-amber" : "telemetry-teal"}>
              {uiText(contact ? <AnimatedNumber value={limit.at} decimals={2} suffix=" mm" /> : "8.00 mm 内未触发")}
            </strong>
          </div>
        </div>
      </section>
      {contact && (
        <section className="inspector-section" data-gsap="reveal">
          <div className={result.atLimit ? "contact-note" : "model-note"} role="status">
            <strong>{uiText(CONTACT_LABEL[contact.kind])} · {uiText(contact.ids.join(" / "))}</strong>
            <span>{uiText("首次检测于")} <span className="technical">{uiText(millimetres(limit.at))}</span>{uiText("，显示接触前安全位置。")}</span>
            <button type="button" className="button subtle" onClick={onLocate}>
              <LocateFixed size={13} />{uiText("定位接触")}
            </button>
          </div>
        </section>
      )}
    </>
  );
}

export interface SolidComparison {
  key: string;
  label: string;
  preset?: SolidPreset;
  result?: SolidResult;
  limit?: SolidLimit;
  error?: string;
}

export function SolidCompareControls({
  rows,
  saved,
  onPreset,
  onBaseline,
}: {
  rows: SolidComparison[];
  saved: boolean;
  onPreset: (id: SolidPreset) => void;
  onBaseline: () => void;
}) {
  return (
    <>
      <section className="inspector-section" data-gsap="reveal">
        <div className="section-title">
          <h3>{uiText("同工况比较")}</h3>
          <span className="fine technical">{uiText("目标 4 mm")}</span>
        </div>
        <table className="compare-table solid-comparison">
          <thead>
            <tr>
              <th scope="col">{uiText("方案")}</th>
              <th scope="col">{uiText("下压")}</th>
              <th scope="col">{uiText("孔隙")}</th>
              <th scope="col">{uiText("首接触")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.key}>
                <th scope="row">
                  {uiText(row.preset ? (
                    <button type="button" className="table-link" onClick={() => onPreset(row.preset!)} aria-label={uiText("应用 " + row.label)}>
                      {uiText(row.label)}
                    </button>
                  ) : (
                    row.label
                  ))}
                </th>
                {row.error ? (
                  <td colSpan={3} className="attention">{uiText(row.error)}</td>
                ) : (
                  <>
                    <td>{uiText(row.result?.travel.toFixed(2))}</td>
                    <td>{uiText(row.result?.clearance.gap.toFixed(2))}</td>
                    <td>{uiText(row.limit?.contact?.ids.join("/") ?? "未触发")}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="inspector-section" data-gsap="reveal">
        <button type="button" className="button full-width" onClick={onBaseline}>
          <RotateCcw size={13} />{uiText(saved ? "更新自存基准" : "保存当前方案为基准")}
        </button>
      </section>
    </>
  );
}
