import {designName} from "./cmfProject.ts";
import { uiText } from "../i18n.ts";
import { useState } from "react";
import { Plus, PanelLeftClose, Check, Eye } from "lucide-react";
import { templates, template, freeze, seriesOf, tasks, sampleState, blankTask, plan } from "../portfolio.ts";
import { Swatches, strategies } from "../StudioStage.tsx";
import { FOLD_TELEMETRY } from "../journey/journeyData.ts";
import { rangeLabel, versionName } from "../StudioWorkspace.tsx";
import type { Flow } from "../WorkbenchShell.tsx";
import { GlareSwatch, MagneticButton, ShinyBadge, SpotlightCard } from "../ui/bits/index.ts";
import {
  KNIT_PRESETS,
  MATERIALS,
  shoeFold,
  taskStates,
  type CmfAssignment,
  type CmfProject,
  type CmfVariant,
  type TrialTask,
} from "./cmfProject.ts";

type Props = { project: CmfProject; flow: Flow; change: (v: CmfVariant, key?: string) => void };

const mix = (source: string, target: string, t: number) =>
  "#" +
  [1, 3, 5]
    .map((i) =>
      Math.round(parseInt(source.slice(i, i + 2), 16) * (1 - t) + parseInt(target.slice(i, i + 2), 16) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");

export function DesignRail({ flow, project, change, collapse }: Props & { collapse: () => void }) {
  const r = project.variants[flow.variant],
    { manifest: m } = project.asset,
    a = r.assignments[flow.region],
    vs = flow.book.candidates.filter((c) => c.sha === m.sha256),
    p = plan(flow.book, m.sha256);
  const latest = vs.filter((v, i) => vs.findIndex((x) => seriesOf(x) === seriesOf(v)) === i);
  const [selected, choose] = useState<string[]>([]),
    [pool, setPool] = useState("custom");
  const ids = Object.keys(r.assignments);
  const roles: Record<string, string[]> = {
    custom: Array.from(new Set([flow.region, ...selected])),
    main: ids.filter((x) => x.startsWith("upper.") && !/laces|collar/.test(x)),
    secondary: ids.filter((x) => x.startsWith("midsole.") && !x.endsWith(".bridge")),
    accent: ids.filter((x) => /bridge|laces/.test(x)),
  };
  const group = roles[pool],
    source = r.assignments["upper.vamp"]?.color ?? a.color,
    activeGroupColor = (r.assignments[group[0]]?.color ?? a.color).toLowerCase();

  const tint = (target: string, t = 1, keys = group) =>
    change(
      {
        ...r,
        assignments: Object.fromEntries(
          Object.entries(r.assignments).map(([id, x]) => [
            id,
            keys.includes(id) ? { ...x, color: mix(x.color, target, t) } : x,
          ]),
        ),
      },
      "tint-" + keys.join(),
    );

  function create() {
    flow.setBook((b) => freeze(b, project, flow.variant, flow.region));
    change({ ...structuredClone(r), series: crypto.randomUUID(), name: "新方向 " + (latest.length + 1) });
  }

  return (
    <aside className="rail6 cmf-rail" aria-label={uiText("设计方案栏")}>
      <div className="cmf-rail-head">
        <h3>{uiText("设计方案")}</h3>
        <button
          type="button"
          className="cmf-rail-collapse"
          aria-label={uiText("收起方案栏")}
          title={uiText("收起方案栏")}
          onClick={collapse}
        >
          <PanelLeftClose size={15} aria-hidden="true" />
        </button>
      </div>

      <input
        className="cmf-rail-input"
        maxLength={40}
        aria-label={uiText("工作方案名称")}
        placeholder={uiText("输入方案名称")}
        value={designName(r.name)}
        onChange={(e) => change({ ...r, name: e.target.value }, "title")}
      />

      <div className="cmf-version-list" role="group" aria-label={uiText("系列版本")}>
        {latest.map((c) => {
          const isCurrent = seriesOf(c) === (r.series ?? "slot-" + flow.variant);
          const isPrimary = p.primary === c.id;
          return (
            <SpotlightCard
              as="button"
              key={c.id}
              active={isCurrent}
              spotlightSize={180}
              className="version-chip cmf-version-card"
              onClick={() => flow.restore(c)}
              aria-pressed={isCurrent}
            >
              <span className="cmf-version-card-head">
                <span className="cmf-version-card-name">{versionName(c)}</span>
                {isPrimary && <span className="cmf-version-primary">{uiText("主推")}</span>}
              </span>
              <Swatches recipe={c.recipe} />
            </SpotlightCard>
          );
        })}
      </div>

      <div className="cmf-rail-actions">
        <MagneticButton variant="outline" className="outline6 cmf-rail-btn" maxOffset={3} onClick={create}>
          <Plus size={13} aria-hidden="true" />
          <span>{uiText("新建")}</span>
        </MagneticButton>
        <MagneticButton variant="primary" className="cta6 cmf-rail-btn" maxOffset={3} onClick={() => flow.pin()}>
          <span>{uiText("保存版本")}</span>
        </MagneticButton>
      </div>

      <details className="cmf-rail-details">
        <summary>
          <span>{uiText("历史版本")}</span>
          <span className="cmf-rail-count technical">{vs.length}</span>
        </summary>
        <div className="cmf-rail-details-body">
          {vs.map((c) => (
            <GlareSwatch
              className="version-chip cmf-history-chip"
              key={c.id}
              active={c.id === p.primary}
              onClick={() => flow.restore(c)}
            >
              <span className="cmf-version-card-head">
                <span className="cmf-version-card-name">{versionName(c)}</span>
                {c.id === p.primary && <span className="cmf-version-primary">{uiText("主推")}</span>}
              </span>
              <Swatches recipe={c.recipe} />
            </GlareSwatch>
          ))}
        </div>
      </details>

      {shoeFold(m) && !templates.every((_, i) => latest.some((v) => v.recipe.series === "template-" + i)) && (
        <details className="cmf-rail-details">
          <summary>
            <span>{uiText("通勤设计模板")}</span>
          </summary>
          <div className="cmf-rail-details-body cmf-template-list">
            {templates.map((name, i) => (
              <button
                type="button"
                className="cmf-template-btn"
                key={name}
                onClick={() => {
                  flow.setBook((b) => freeze(b, project, flow.variant, flow.region));
                  change(template(project, i));
                  flow.patch({ shield: false });
                }}
              >
                {uiText(name)}
              </button>
            ))}
          </div>
        </details>
      )}

      <div className="cmf-rail-section">
        <h3 className="cmf-rail-section-title">{uiText("联动配色")}</h3>
        <select
          className="cmf-rail-select"
          aria-label={uiText("配色范围")}
          value={pool}
          onChange={(e) => setPool(e.target.value)}
        >
          <option value="custom">{uiText("当前分区与多选")}</option>
          <option value="main">{uiText("主色 · 鞋面")}</option>
          <option value="secondary">{uiText("辅色 · 中底")}</option>
          <option value="accent">{uiText("强调色 · 桥与鞋带")}</option>
        </select>

        <details className="cmf-rail-details cmf-rail-details--compact">
          <summary>
            <span>{uiText("影响")} {group.length} {uiText("个分区")}</span>
          </summary>
          <div className="cmf-rail-checks">
            {m.regions.map((f) => (
              <label key={f.id} className="cmf-rail-check">
                <input
                  type="checkbox"
                  checked={group.includes(f.id)}
                  disabled={pool !== "custom" || f.id === flow.region}
                  onChange={(e) =>
                    choose(e.target.checked ? [...selected, f.id] : selected.filter((x) => x !== f.id))
                  }
                />
                <span>{uiText(f.label)}</span>
              </label>
            ))}
          </div>
        </details>

        <label className="cmf-bulk-color" data-disabled={!group.length ? "true" : undefined}>
          <span className="cmf-bulk-swatch" style={{ background: activeGroupColor }} aria-hidden="true" />
          <span className="cmf-bulk-hex technical">{uiText(activeGroupColor.toUpperCase())}</span>
          <span className="cmf-bulk-caption">{uiText("批量着色")}</span>
          <input
            type="color"
            className="cmf-bulk-native"
            disabled={!group.length}
            value={activeGroupColor}
            aria-label={uiText("批量着色")}
            onChange={(e) => tint(e.target.value)}
          />
        </label>

        <div className="region-swatches cmf-region-swatches" role="group" aria-label={uiText("快速取色")}>
          {m.regions.map((f) => (
            <button
              type="button"
              key={f.id}
              style={{ background: r.assignments[f.id].color }}
              title={uiText("取色 · " + f.label)}
              aria-label={uiText("取色 · " + f.label)}
              onClick={() => tint(r.assignments[f.id].color)}
            />
          ))}
        </div>

        <div className="cmf-harmony-grid" role="group" aria-label={uiText("配色协调快捷动作")}>
          <button type="button" className="cmf-harmony-btn" onClick={() => tint(source)}>
            {uiText("取鞋面色")}
          </button>
          <button type="button" className="cmf-harmony-btn" onClick={() => tint(source, 0.66)}>
            {uiText("低对比")}
          </button>
          <button type="button" className="cmf-harmony-btn" onClick={() => tint(source, 0.78, ids)}>
            {uiText("同色系")}
          </button>
          <button type="button" className="cmf-harmony-btn" onClick={() => tint("#b99b62", 1, roles.accent)}>
            {uiText("局部强调")}
          </button>
        </div>
      </div>
    </aside>
  );
}

export function RangeHint({ project, flow, preview }: Omit<Props, "change"> & { preview: () => void }) {
  const m = project.asset.manifest,
    fold = shoeFold(m),
    f = fold
      ? FOLD_TELEMETRY[fold].interactiveFeatures.find(
          (x) => x.id === flow.feature && x.region === flow.region,
        )
      : null;
  const focusName = f?.label ?? m.regions.find((x) => x.id === flow.region)?.label ?? "";
  const scope = rangeLabel(m, flow.region);
  return (
    <div className="range-hint6 cmf-range-banner">
      <ShinyBadge className="cmf-range-badge">{uiText(focusName)}</ShinyBadge>
      <span className="cmf-range-scope" title={uiText(`着色 · ${scope}`)}>
        {uiText("着色 ·")} {uiText(scope)}
      </span>
      <button type="button" className="cmf-range-preview" onClick={preview} title={uiText("在 3D 视口高亮着色范围")}>
        <Eye size={11} aria-hidden="true" />
        <span>{uiText("预览范围")}</span>
      </button>
    </div>
  );
}

export function Samples({ a, edit }: { a: CmfAssignment; edit: (change: Partial<CmfAssignment>) => void }) {
  return (
    <div className="samples6 cmf-samples" role="group" aria-label={uiText("材质表面样板")}>
      {(a.knit ? KNIT_PRESETS : (["foam", "weave", "rubber", "film"] as const)).map((k) => (
        <GlareSwatch
          key={k}
          active={a.material === k}
          className="cmf-sample-chip"
          data-mat={k}
          title={uiText(MATERIALS[k].label)}
          aria-pressed={a.material === k}
          onClick={() => edit({ material: k, repeatMm: MATERIALS[k].repeatMm })}
        >
          <i style={{ backgroundColor: a.color }} aria-hidden="true" />
          <span>{uiText(MATERIALS[k].label)}</span>
        </GlareSwatch>
      ))}
    </div>
  );
}

export function Tasks({
  flow,
  project,
  change,
  edit,
}: Props & { edit: (change: Partial<CmfAssignment>) => void }) {
  const r = project.variants[flow.variant],
    a = r.assignments[flow.region],
    items = tasks(r, flow.review.shield),
    fold = shoeFold(project.asset.manifest);

  function revise(k: string, patch: Partial<TrialTask>) {
    const t = { ...(r.tasks?.[k] ?? blankTask()), ...patch };
    if (t.status === "已验证" && !t.record.trim()) t.status = "待确认";
    change({ ...r, tasks: { ...r.tasks, [k]: t } }, "task-" + k);
  }

  return (
    <div className="tasks6 cmf-tasks">
      <div className="cmf-tasks-card">
        <div className="cmf-tasks-head">
          <h3>{uiText("工艺与打样")}</h3>
          <strong className={"cmf-tasks-state " + (a.recheck ? "warn6" : "")}>{uiText(sampleState(a))}</strong>
        </div>
        <p className="cmf-tasks-note">
          {uiText(fold ? strategies[fold].risk : "实验装配需独立打样。")} {uiText("弯折区的印刷与覆膜需要样件确认。")}
        </p>

        <div className="cmf-grid-2">
          <label className="cmf-field">
            <span className="cmf-field-label">{uiText("材料编号")}</span>
            <input
              maxLength={80}
              value={a.materialCode}
              onChange={(e) => edit({ materialCode: e.target.value })}
            />
          </label>
          <label className="cmf-field">
            <span className="cmf-field-label">{uiText("实物样号")}</span>
            <input
              maxLength={80}
              value={a.sampleId}
              onChange={(e) => edit({ sampleId: e.target.value, recheck: true })}
            />
          </label>
        </div>

        <label className="cmf-field">
          <span className="cmf-field-label">{uiText("工艺备注")}</span>
          <input maxLength={120} value={a.process} onChange={(e) => edit({ process: e.target.value })} />
        </label>

        {a.recheck && (
          <MagneticButton
            variant="outline"
            className="outline6 cmf-recheck-btn"
            maxOffset={3}
            disabled={!a.sampleId.trim()}
            onClick={() => edit({ recheck: false })}
          >
            <Check size={13} aria-hidden="true" />
            <span>{uiText("复核并关联样板")}</span>
          </MagneticButton>
        )}
      </div>

      <div className="cmf-tasks-list-card">
        <div className="cmf-tasks-head">
          <h4>{uiText("打样清单")}</h4>
          <span className="technical cmf-tasks-ratio">
            {items.filter((t) => t.status === "已验证").length} / {items.length}
          </span>
        </div>

        <div className="cmf-tasks-accordions">
          {items.map((t) => (
            <details key={t.label} className="cmf-task-item">
              <summary>
                <span className="cmf-task-label">{uiText(t.label)}</span>
                <span
                  className={
                    "cmf-task-status " +
                    (t.status === "需修改" ? "red6" : t.status === "待确认" ? "warn6" : "ok6")
                  }
                >
                  {uiText(t.status)}
                </span>
              </summary>
              <div className="cmf-task-fields">
                {(["owner", "sample", "date", "record"] as const).map((k, i) => (
                  <label key={k} className="cmf-field">
                    <span className="cmf-field-label">{uiText(["负责人", "样号", "日期", "验证记录"][i])}</span>
                    <input
                      type={k === "date" ? "date" : "text"}
                      maxLength={i === 3 ? 1000 : 80}
                      value={t[k]}
                      onChange={(e) => revise(t.label, { [k]: e.target.value })}
                    />
                  </label>
                ))}
                <label className="cmf-field">
                  <span className="cmf-field-label">{uiText("验证状态")}</span>
                  <select
                    value={t.status}
                    onChange={(e) => revise(t.label, { status: e.target.value as TrialTask["status"] })}
                  >
                    {taskStates.map((v) => (
                      <option key={v} value={v} disabled={v === "已验证" && !t.record.trim()}>
                        {uiText(v)}
                      </option>
                    ))}
                  </select>
                </label>
                {!t.record.trim() && <p className="cmf-task-hint">{uiText("填写验证记录后方可标为已验证。")}</p>}
              </div>
            </details>
          ))}
        </div>
      </div>
    </div>
  );
}
