import { useState } from "react";
import { Plus, PanelLeftClose, Check } from "lucide-react";
import { templates, template, freeze, seriesOf, tasks, sampleState, blankTask, plan } from "../portfolio.ts";
import { Swatches, strategies } from "../StudioStage.tsx";
import { FOLD_TELEMETRY } from "../journey/journeyData.ts";
import { rangeLabel, versionName } from "../StudioWorkspace.tsx";
import type { Flow } from "../WorkbenchShell.tsx";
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
    source = r.assignments["upper.vamp"]?.color ?? a.color;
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
    <aside className="rail6">
      <div>
        <h3>设计方案</h3>
        <button aria-label="收起方案栏" onClick={collapse}>
          <PanelLeftClose size={16} />
        </button>
      </div>
      <input
        maxLength={40}
        aria-label="工作方案名称"
        value={r.name}
        onChange={(e) => change({ ...r, name: e.target.value }, "title")}
      />
      {latest.map((c) => (
        <button
          className="version-chip"
          key={c.id}
          onClick={() => flow.restore(c)}
          aria-pressed={seriesOf(c) === (r.series ?? "slot-" + flow.variant)}
        >
          <span>
            {versionName(c)}
            {p.primary === c.id ? " · 主推" : ""}
          </span>
          <Swatches recipe={c.recipe} />
        </button>
      ))}
      <div>
        <button className="outline6" onClick={create}>
          <Plus size={14} />
          新建
        </button>
        <button className="cta6" onClick={() => flow.pin()}>
          保存版本
        </button>
      </div>
      <details>
        <summary>历史版本 · {vs.length}</summary>
        {vs.map((c) => (
          <button className="version-chip" key={c.id} onClick={() => flow.restore(c)}>
            {versionName(c)}
            {c.id === p.primary ? "　主推" : ""}
            <Swatches recipe={c.recipe} />
          </button>
        ))}
      </details>
      {shoeFold(m) && !templates.every((_, i) => latest.some((v) => v.recipe.series === "template-" + i)) && (
        <details>
          <summary>通勤设计模板</summary>
          {templates.map((name, i) => (
            <button
              key={name}
              onClick={() => {
                flow.setBook((b) => freeze(b, project, flow.variant, flow.region));
                change(template(project, i));
                flow.patch({ shield: false });
              }}
            >
              {name}
            </button>
          ))}
        </details>
      )}
      <h3>联动配色</h3>
      <select aria-label="配色范围" value={pool} onChange={(e) => setPool(e.target.value)}>
        <option value="custom">当前分区与多选</option>
        <option value="main">主色 · 鞋面</option>
        <option value="secondary">辅色 · 中底</option>
        <option value="accent">强调色 · 桥与鞋带</option>
      </select>
      <details>
        <summary>影响 {group.length} 个分区</summary>
        {m.regions.map((f) => (
          <label key={f.id}>
            <input
              type="checkbox"
              checked={group.includes(f.id)}
              disabled={pool !== "custom" || f.id === flow.region}
              onChange={(e) =>
                choose(e.target.checked ? [...selected, f.id] : selected.filter((x) => x !== f.id))
              }
            />{" "}
            {f.label}
          </label>
        ))}
      </details>
      <input
        type="color"
        disabled={!group.length}
        value={r.assignments[group[0]]?.color ?? a.color}
        aria-label="批量着色"
        onChange={(e) => tint(e.target.value)}
      />
      <div className="region-swatches">
        {m.regions.map((f) => (
          <button
            key={f.id}
            style={{ background: r.assignments[f.id].color }}
            title={"取色 · " + f.label}
            aria-label={"取色 · " + f.label}
            onClick={() => tint(r.assignments[f.id].color)}
          />
        ))}
      </div>
      <button onClick={() => tint(source)}>取鞋面色</button>
      <button onClick={() => tint(source, 0.66)}>低对比</button>
      <button onClick={() => tint(source, 0.78, ids)}>同色系</button>
      <button onClick={() => tint("#b99b62", 1, roles.accent)}>局部强调</button>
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
  return (
    <div className="range-hint6">
      <b>观察　{f?.label ?? m.regions.find((x) => x.id === flow.region)?.label}</b>
      <span>着色　{rangeLabel(m, flow.region)}</span>
      <button type="button" onClick={preview}>
        预览范围
      </button>
    </div>
  );
}
export function Samples({ a, edit }: { a: CmfAssignment; edit: (change: Partial<CmfAssignment>) => void }) {
  return (
    <div className="samples6">
      {(a.knit ? KNIT_PRESETS : (["foam", "weave", "rubber", "film"] as const)).map((k) => (
        <button
          key={k}
          data-mat={k}
          title={MATERIALS[k].label}
          aria-pressed={a.material === k}
          onClick={() => edit({ material: k, repeatMm: MATERIALS[k].repeatMm })}
        >
          <i style={{ backgroundColor: a.color }} />
          {MATERIALS[k].label}
        </button>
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
    <div className="tasks6">
      <h3>工艺与打样</h3>
      <p>{fold ? strategies[fold].risk : "实验装配需独立打样。"} 弯折区的印刷与覆膜需要样件确认。</p>
      <strong className={a.recheck ? "warn6" : ""}>{sampleState(a)}</strong>
      <label>
        材料编号
        <input
          maxLength={80}
          value={a.materialCode}
          onChange={(e) => edit({ materialCode: e.target.value })}
        />
      </label>
      <label>
        实物样号
        <input
          maxLength={80}
          value={a.sampleId}
          onChange={(e) => edit({ sampleId: e.target.value, recheck: true })}
        />
      </label>
      <label>
        工艺备注
        <input maxLength={120} value={a.process} onChange={(e) => edit({ process: e.target.value })} />
      </label>
      {a.recheck && (
        <button className="outline6" disabled={!a.sampleId.trim()} onClick={() => edit({ recheck: false })}>
          <Check size={14} />
          复核并关联样板
        </button>
      )}
      <h4>
        打样清单　{items.filter((t) => t.status === "已验证").length} / {items.length}
      </h4>
      {items.map((t) => (
        <details key={t.label}>
          <summary>
            {t.label}
            <span className={t.status === "需修改" ? "red6" : t.status === "待确认" ? "warn6" : ""}>
              {t.status}
            </span>
          </summary>
          {(["owner", "sample", "date", "record"] as const).map((k, i) => (
            <label key={k}>
              {["负责人", "样号", "日期", "验证记录"][i]}
              <input
                type={k === "date" ? "date" : "text"}
                maxLength={i === 3 ? 1000 : 80}
                value={t[k]}
                onChange={(e) => revise(t.label, { [k]: e.target.value })}
              />
            </label>
          ))}
          <label>
            验证状态
            <select
              value={t.status}
              onChange={(e) => revise(t.label, { status: e.target.value as TrialTask["status"] })}
            >
              {taskStates.map((v) => (
                <option key={v} disabled={v === "已验证" && !t.record.trim()}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {!t.record.trim() && <p>填写验证记录后方可标为已验证。</p>}
        </details>
      ))}
    </div>
  );
}
