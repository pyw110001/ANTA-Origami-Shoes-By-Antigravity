import { uiText } from "./i18n.ts";
import { useId, useRef, useState } from "react";
import { ArrowDown, ArrowUp, LocateFixed, RotateCcw } from "lucide-react";
import { REGIONS, REGION_NAME, SOLE_RANGES, type Region, type SoleSettings } from "./design.ts";
import { COMPARISON_TRAVEL, CONNECTED_RANGES, PRESETS, connectedMaxAngle, type ConnectedDesign, type PresetId } from "./connectedDesign.ts";
import type { Sheet, SheetCell } from "./connected.ts";
import { AngleField, AnimatedNumber, MissionTabs, NumericField, Slider, ZoneMap, ZoneTabs, millimetres } from "./Controls.tsx";
import { DURATION_FAST, EASE_OUT, Flip, prefersReducedMotion, useGSAP } from "./motion/gsapSetup.ts";
import { bounds2, planar } from "./trim.ts";

export const percent = (n: number) => (n * 100).toFixed(1) + "%";
const mm = (n: number) => n.toFixed(2);

type SheetPanelTab = "zone" | "outline";

export function TemplateRow({ active, onPreset }: { active: PresetId; onPreset: (preset: PresetId) => void }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const flipState = useRef<Flip.FlipState | null>(null);
  const flipId = useId();

  useGSAP(
    () => {
      const state = flipState.current;
      flipState.current = null;
      if (!state || prefersReducedMotion()) return;
      const pill = rowRef.current?.querySelector<HTMLElement>(".template-active-pill");
      if (!pill) return;
      Flip.from(state, {
        targets: pill,
        duration: DURATION_FAST,
        ease: EASE_OUT,
        simple: true,
        prune: true,
      });
    },
    { scope: rowRef, dependencies: [active] },
  );

  function choose(preset: PresetId) {
    if (preset === active) return;
    if (!prefersReducedMotion()) {
      const pill = rowRef.current?.querySelector<HTMLElement>(".template-active-pill");
      flipState.current = pill ? Flip.getState(pill) : null;
    } else {
      flipState.current = null;
    }
    onPreset(preset);
  }

  return (
    <div ref={rowRef} className="template-row" role="group" aria-label={uiText("预设模板")} data-gsap="reveal">
      {PRESETS.map(preset => {
        const isActive = preset.id === active;
        return (
          <button
            type="button"
            key={preset.id}
            className="template-button"
            aria-pressed={isActive}
            title={uiText(preset.hint)}
            onClick={() => choose(preset.id)}
          >
            {isActive && <span className="template-active-pill" data-flip-id={"tpl-" + flipId} aria-hidden="true" />}
            <strong className="template-label">{uiText(preset.name)}</strong>
          </button>
        );
      })}
    </div>
  );
}

export function SheetLayoutControls({ design, sheet, region, onRegion, onPreset, onSole, onDesign }: {
  design: ConnectedDesign;
  sheet: Sheet;
  region: Region;
  onRegion: (region: Region) => void;
  onPreset: (id: PresetId) => void;
  onSole: (patch: Partial<SoleSettings>) => void;
  onDesign: (patch: Partial<ConnectedDesign>) => void;
}) {
  const [panelTab, setPanelTab] = useState<SheetPanelTab>("zone");
  const { sole } = design;
  const safeAngle = connectedMaxAngle(design);
  const regionDensity = (sheet.counts[region] * 10000 / sheet.zoneArea[region]).toFixed(1);

  return (
    <>
      <div className="inspector-head" data-gsap="reveal">
        <h2>{uiText("排布参数")}</h2>
        <span className="inspector-meta technical">{sole.length} × {sole.width} mm</span>
      </div>
      <TemplateRow active={design.preset} onPreset={onPreset} />
      <MissionTabs
        ariaLabel={uiText("排布参数面板")}
        active={panelTab}
        onChange={setPanelTab}
        tabs={[
          { id: "zone", label: "分区与参数" },
          { id: "outline", label: "鞋底轮廓", meta: sole.length + "×" + sole.width },
        ]}
      />
      {panelTab === "zone" ? (
        <div className="mission-panel-stack" data-gsap="reveal">
          <section className="inspector-section zone-section v2-zone">
            <div className="section-title">
              <h3>{uiText("分区密度")}</h3>
              <span className="fine technical">
                {uiText(REGION_NAME[region])} <strong data-testid="region-count">{sheet.counts[region]}</strong> {uiText("单元 ·")} {uiText(percent(sheet.coverage[region]))}
              </span>
            </div>
            <ZoneTabs region={region} onRegion={onRegion} />
            <ZoneMap outline={sheet.outline} sole={sole} region={region} />
            <div className="density-facts">
              <span>{uiText(REGION_NAME[region])}{uiText("分布密度")}</span>
              <span className="technical">{uiText(regionDensity)} {uiText("个/100 cm²")}</span>
            </div>
          </section>
          <section className="inspector-section param-block">
            <div className="param-grid-2">
              <div className="param-cell" key={region}>
                <div className="param-cell-head">
                  <span>{uiText("节距缩减")}</span>
                  <NumericField
                    label={uiText("节距缩减")}
                    unit="%"
                    value={design.density[region]}
                    range={CONNECTED_RANGES.density}
                    compact
                    onChange={value => onDesign({ density: { ...design.density, [region]: value } })}
                  />
                </div>
                <Slider
                  label={uiText("节距缩减滑块")}
                  value={design.density[region]}
                  range={CONNECTED_RANGES.density}
                  onChange={value => onDesign({ density: { ...design.density, [region]: value } })}
                />
              </div>
              <div className="param-cell">
                <div className="param-cell-head">
                  <span>{uiText("整体方向")}</span>
                  <NumericField
                    label={uiText("整体方向")}
                    unit="°"
                    value={design.rotation}
                    range={CONNECTED_RANGES.rotation}
                    compact
                    onChange={rotation => onDesign({ rotation })}
                  />
                </div>
                <Slider
                  label={uiText("整体方向滑块")}
                  value={design.rotation}
                  range={CONNECTED_RANGES.rotation}
                  onChange={rotation => onDesign({ rotation })}
                />
              </div>
              <NumericField
                label={uiText("名义展开长")}
                unit="mm"
                value={design.unitLength}
                range={CONNECTED_RANGES.unitLength}
                step={0.5}
                onChange={unitLength => onDesign({ unitLength })}
              />
              <NumericField
                label={uiText("名义展开宽")}
                unit="mm"
                value={design.unitWidth}
                range={CONNECTED_RANGES.unitWidth}
                step={0.5}
                onChange={unitWidth => onDesign({ unitWidth })}
              />
            </div>
            <div className="angles-compact">
              <div className="section-title">
                <span className="param-label">{uiText("参考折角")}</span>
                <span className="fine technical">{uiText("上限")} {uiText(safeAngle.toFixed(1))}°</span>
              </div>
              <AngleField
                label={uiText("参考折角")}
                unit="°"
                value={design.angle}
                range={[0, safeAngle]}
                step={0.1}
                onChange={angle => onDesign({ angle })}
              />
            </div>
          </section>
        </div>
      ) : (
        <div className="mission-panel-stack" data-gsap="reveal">
          <section className="inspector-section">
            <div className="section-title">
              <h3>{uiText("鞋底轮廓尺寸")}</h3>
              <span className="fine technical">{uiText("概念右脚")}</span>
            </div>
            <div className="outline-fields outline-fields--flat">
              <NumericField label={uiText("鞋底长度")} unit="mm" value={sole.length} range={SOLE_RANGES.length} onChange={length => onSole({ length })} />
              <NumericField label={uiText("鞋底宽度")} unit="mm" value={sole.width} range={SOLE_RANGES.width} onChange={width => onSole({ width })} />
              <NumericField label={uiText("边缘留量")} unit="mm" value={sole.margin} range={SOLE_RANGES.margin} step={0.5} onChange={margin => onSole({ margin })} />
            </div>
          </section>
          <section className="inspector-section">
            <div className="section-title">
              <h3>{uiText("覆盖率遥测")}</h3>
              <span className="status-badge status-badge--ok">{uiText("全区连通")}</span>
            </div>
            <div className="telemetry-grid">
              <div className="telemetry-card">
                <span>{uiText("留边内总覆盖")}</span>
                <strong>{uiText(percent(sheet.coverage.total))}</strong>
              </div>
              <div className="telemetry-card">
                <span>{uiText("可见共边单元")}</span>
                <strong><span data-testid="region-count">{sheet.cells.length}</span> {uiText("个")}</strong>
              </div>
              <div className="telemetry-card">
                <span>{uiText("初始芯层高度")}</span>
                <strong><AnimatedNumber value={sheet.initialHeight} decimals={2} suffix=" mm" /></strong>
              </div>
              <div className="telemetry-card">
                <span>{uiText("参考折角上限")}</span>
                <strong className="telemetry-amber">{uiText(safeAngle.toFixed(1))}°</strong>
              </div>
            </div>
          </section>
          <section className="inspector-section">
            <div className="section-title">
              <h3>{uiText("三区分布统计")}</h3>
              <span className="fine technical">{uiText("单元 / 覆盖 / 密度")}</span>
            </div>
            <div className="zone-stats">
              {REGIONS.map(zone => (
                <div key={zone} className="zone-stat">
                  <span>{uiText(REGION_NAME[zone])}</span>
                  <strong>{sheet.counts[zone]} {uiText("单元 ·")} {uiText(percent(sheet.coverage[zone]))}</strong>
                  <span className="muted">{uiText((sheet.counts[zone] * 10000 / sheet.zoneArea[zone]).toFixed(1))}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function CellDiagram({ sheet, index }: { sheet: Sheet; index: number }) {
  const cell = sheet.cells[index];
  const indices = new Set(cell.faces.flatMap(face => [...sheet.faces[face].vertices]));
  const toSvg = (point: (typeof sheet.flat)[number]) => {
    const [x, y] = planar(point);
    return [x, -y] as const;
  };
  const points = sheet.flat.map(toSvg);
  const { minX, maxX, minY, maxY } = bounds2([...indices].map(i => points[i]));
  return (
    <svg
      className="pattern-diagram sheet-pattern"
      viewBox={[minX - 4, minY - 4, maxX - minX + 8, maxY - minY + 8].join(" ")}
      role="img"
      aria-label={uiText("单元 " + cell.id + " 的展开折痕和共享边")}
    >
      <g className="pattern-facets">
        {cell.faces.map(i => (
          <polygon key={i} points={sheet.faces[i].vertices.map(v => points[v].join(",")).join(" ")} />
        ))}
      </g>
      {sheet.edges.map(({ assignment, faces, vertices: [a, b] }, i) => {
        if (!faces.some(face => sheet.faces[face].cell === index) || assignment === "F") return null;
        const [x, y] = points[a], [p, q] = points[b];
        const color = assignment === "M" ? "pattern-mountain" : assignment === "V" ? "pattern-valley" : "pattern-outline";
        return <line key={i} className={color} x1={x} y1={y} x2={p} y2={q} />;
      })}
    </svg>
  );
}

function angleBand(values: number[]) {
  if (!values.length) return "—";
  const min = Math.min(...values).toFixed(1), max = Math.max(...values).toFixed(1);
  return (min === max ? min : min + "–" + max) + "°";
}

export function SheetUnitControls({ sheet, index, angles, fraction, onFraction, onSelect }: {
  sheet: Sheet;
  index: number;
  angles: number[];
  fraction: number;
  onFraction: (fraction: number) => void;
  onSelect: (id: string) => void;
}) {
  const cell: SheetCell = sheet.cells[index];
  const mountains = cell.creases.filter(i => sheet.edges[i].assignment === "M").map(i => Math.abs(angles[i]));
  const valleys = cell.creases.filter(i => sheet.edges[i].assignment === "V").map(i => Math.abs(angles[i]));
  return (
    <>
      <div className="inspector-head" data-gsap="reveal">
        <h2>{uiText("共边单元")}</h2>
        <span className="status-badge">{uiText(cell.id)}</span>
      </div>
      <label className="cell-picker" data-gsap="reveal">
        <span>{uiText("选择单元")}</span>
        <select aria-label={uiText("选择单元")} value={cell.id} onChange={event => onSelect(event.currentTarget.value)}>
          {sheet.cells.map(item => (
            <option key={item.id} value={item.id}>{uiText(REGION_NAME[item.region])} · {uiText(item.id)}</option>
          ))}
        </select>
      </label>
      <section className="inspector-section pattern-section" data-gsap="reveal">
        <div className="section-title">
          <h3>{uiText("二维折痕")}</h3>
          <span className="fine technical">{uiText(REGION_NAME[cell.region])}</span>
        </div>
        <CellDiagram sheet={sheet} index={index} />
        <div className="legend">
          <span><i className="legend-mountain" />{uiText("山折")}</span>
          <span><i className="legend-valley" />{uiText("谷折")}</span>
          <span><i />{uiText("裁边")}</span>
        </div>
      </section>
      <section className="inspector-section" data-gsap="reveal">
        <div className="telemetry-grid">
          <div className="telemetry-card">
            <span>{uiText("实际山折角")}</span>
            <strong className="telemetry-amber">{uiText(angleBand(mountains))}</strong>
          </div>
          <div className="telemetry-card">
            <span>{uiText("实际谷折角")}</span>
            <strong className="telemetry-cyan">{uiText(angleBand(valleys))}</strong>
          </div>
        </div>
        <div className="shared-list">
          <h3>{uiText("共边邻居")}</h3>
          <div>
            {cell.neighbors.map(id => (
              <button type="button" key={id} className="button" onClick={() => onSelect(sheet.cells[id].id)}>
                {uiText(sheet.cells[id].id)}
              </button>
            ))}
          </div>
        </div>
      </section>
      <section className="inspector-section preview-fold" data-gsap="reveal">
        <div className="section-title">
          <h3>{uiText("整片折展")}</h3>
          <output><AnimatedNumber value={Math.round(fraction * 100)} decimals={0} suffix="%" /></output>
        </div>
        <Slider label={uiText("整片折展")} value={100 * fraction} range={[0, 100]} onChange={value => onFraction(value / 100)} disabled={!sheet.initialParameter} />
        <div className="slider-endpoints">
          <button type="button" className="button subtle" onClick={() => onFraction(0)}><ArrowUp size={13} />{uiText("展开")}</button>
          <button type="button" className="button subtle" onClick={() => onFraction(1)}><ArrowDown size={13} />{uiText("初始姿态")}</button>
        </div>
      </section>
    </>
  );
}

export function SheetTravel({ value, max, onPress }: { value: number; max: number; onPress: (value: number) => void }) {
  return (
    <div className="travel" data-gsap="reveal">
      <div className="section-title">
        <h3>{uiText("压板位移")}</h3>
        <output data-testid="compression"><AnimatedNumber value={value} decimals={2} suffix=" mm" /></output>
      </div>
      <Slider
        label={uiText("压板位移")}
        valueText={millimetres(value)}
        value={max > 0 ? value / max * 1000 : 0}
        range={[0, 1000]}
        step={1}
        disabled={max <= 0}
        onChange={fraction => onPress(fraction / 1000 * max)}
      />
      <div className="travel-range"><span>0.00 mm</span><span>{uiText(millimetres(max))}</span></div>
      <div className="travel-buttons">
        <button type="button" className="button" onClick={() => onPress(0)} disabled={value === 0}><RotateCcw size={13} />{uiText("释放")}</button>
        <button type="button" className="button primary" onClick={() => onPress(COMPARISON_TRAVEL)} disabled={max < COMPARISON_TRAVEL}><ArrowDown size={13} />{uiText("下压 4 mm")}</button>
      </div>
    </div>
  );
}

export function SheetPressControls({ value, max, height, expansion, crossing, outside, onPress, onLocate }: {
  value: number;
  max: number;
  height: number;
  expansion: number;
  crossing: number | null;
  outside: boolean;
  onPress: (value: number) => void;
  onLocate: () => void;
}) {
  return (
    <>
      <div className="inspector-head" data-gsap="reveal">
        <h2>{uiText("压缩模拟")}</h2>
        <span className={"status-badge " + (outside ? "status-badge--danger" : "status-badge--ok")}>
          {uiText(outside ? "已越界" : "轮廓内")}
        </span>
      </div>
      <SheetTravel value={value} max={max} onPress={onPress} />
      <section className="inspector-section" data-gsap="reveal">
        <div className="section-title">
          <h3>{uiText("当前几何")}</h3>
          <span className="fine technical">{uiText("刚性折面")}</span>
        </div>
        <div className="telemetry-grid">
          <div className="telemetry-card">
            <span>{uiText("芯层高度")}</span>
            <strong><AnimatedNumber value={height} decimals={2} suffix=" mm" /></strong>
          </div>
          <div className="telemetry-card">
            <span>{uiText("横向展开量")}</span>
            <strong className="telemetry-cyan"><AnimatedNumber value={Math.max(0, expansion)} decimals={2} prefix="+" suffix=" mm" /></strong>
          </div>
          <div className="telemetry-card telemetry-card--wide">
            <span>{uiText("首次越过外底")}</span>
            <strong data-testid="crossing" className={crossing !== null ? "telemetry-amber" : ""}>
              {uiText(crossing === null ? "行程内未越界" : <AnimatedNumber value={crossing} decimals={2} suffix=" mm" />)}
            </strong>
          </div>
        </div>
      </section>
      <section className="inspector-section" data-gsap="reveal">
        <div className={outside ? "contact-note" : "model-note"} role="status">
          <strong>{uiText(outside ? "芯层已越过外底" : "芯层可在底面滑移")}</strong>
          <span>{uiText(outside ? "视窗内红线标记越过外底的芯层边界。" : "横向展开使芯层靠近外底边界，可在俯视下查看首次越界位置。")}</span>
          {crossing !== null && (
            <button type="button" className="button subtle" onClick={onLocate}><LocateFixed size={13} />{uiText("查看首次越界")}</button>
          )}
        </div>
      </section>
    </>
  );
}

export interface ComparisonRow {
  id: PresetId;
  label: string;
  counts: Sheet["counts"];
  height: number;
  expansion: number;
  crossing: number | null;
}

export function SheetCompareControls({ rows, value, max, height, snapshot, onPress, onPreset, onBaseline }: {
  rows: ComparisonRow[];
  value: number;
  max: number;
  height: number;
  snapshot: { height: number; expansion: number; currentExpansion: number } | null;
  onPress: (value: number) => void;
  onPreset: (id: PresetId) => void;
  onBaseline: () => void;
}) {
  return (
    <>
      <div className="inspector-head" data-gsap="reveal">
        <h2>{uiText("方案对比")}</h2>
        <span className="inspector-meta technical">{uiText("下压 4 mm")}</span>
      </div>
      <SheetTravel value={value} max={max} onPress={onPress} />
      <section className="inspector-section" data-gsap="reveal">
        <div className="section-title">
          <h3>{uiText("标准模板")}</h3>
          <span className="fine">{uiText("前 / 中 / 后掌")}</span>
        </div>
        <table className="compare-table v2-comparison">
          <thead>
            <tr>
              <th scope="col">{uiText("模板")}</th>
              <th scope="col">{uiText("高度")}</th>
              <th scope="col">{uiText("展开")}</th>
              <th scope="col">{uiText("首越界")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.id}>
                <th scope="row">
                  <button type="button" onClick={() => onPreset(row.id)} className="table-link" aria-label={uiText("应用 " + row.label)}>
                    {uiText(row.label)}
                  </button>
                  <small>{uiText(REGIONS.map(zone => row.counts[zone]).join("/"))}</small>
                </th>
                <td>{uiText(mm(row.height))}</td>
                <td>+{uiText(mm(row.expansion))}</td>
                <td>{uiText(row.crossing === null ? "—" : mm(row.crossing))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="inspector-section" data-gsap="reveal">
        <div className="section-title">
          <h3>{uiText("自存基准")}</h3>
          {snapshot && <span className="fine technical">{uiText("位移")} {uiText(mm(value))} mm</span>}
        </div>
        {snapshot && (
          <table className="compare-table compare-table--compact">
            <thead>
              <tr><th scope="col">{uiText("指标")}</th><th scope="col">{uiText("基准")}</th><th scope="col">{uiText("当前")}</th></tr>
            </thead>
            <tbody>
              <tr><th scope="row">{uiText("高度")}</th><td>{uiText(mm(snapshot.height))}</td><td>{uiText(mm(height))}</td></tr>
              <tr><th scope="row">{uiText("横向展开")}</th><td>+{uiText(mm(snapshot.expansion))}</td><td>+{uiText(mm(snapshot.currentExpansion))}</td></tr>
            </tbody>
          </table>
        )}
        <button type="button" className="button full-width" onClick={onBaseline}>
          <RotateCcw size={13} />{uiText(snapshot ? "更新基准方案" : "保存当前方案为基准")}
        </button>
      </section>
    </>
  );
}
