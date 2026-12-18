import { useState, useRef, useLayoutEffect } from "react";
import { ArrowRight, Check, BookOpen, ChevronsLeftRight, Plus, X } from "lucide-react";
import { WorkbenchShell, type WorkbenchBindings, type Flow } from "./WorkbenchShell.tsx";
import { FOLD_ENTRIES, WIDE_WATERBOMB, type FoldEntry } from "./cmf/cmfCatalog.ts";
import { FOLD_NAMES, shoeFold, type CmfProject, type CmfView, type CmfManifest } from "./cmf/cmfProject.ts";
import { FOLD_TELEMETRY } from "./journey/journeyData.ts";
import { survey, type Candidate } from "./review.ts";
import {
  studio,
  plan,
  withPlan,
  ordered,
  dimensions,
  blankNotes,
  score,
  tasks,
  type Plan,
} from "./portfolio.ts";
import { StudioStage, Swatches, ViewControls, strategies, sameColor, sheet } from "./StudioStage.tsx";
import { Delivery } from "./Proposal.tsx";
import {
  AnimatedPanel,
  BlurText,
  DecryptedMetric,
  FlipTabs,
  GlareSwatch,
  MagneticButton,
  ShinyBadge,
  SpotlightCard,
} from "./ui/bits/index.ts";
export { PresentationDeck } from "./Proposal.tsx";
export type StudioProps = { project: CmfProject; bindings: WorkbenchBindings; forms: readonly FoldEntry[] };
export function StudioWorkspace(props: StudioProps) {
  const { bindings } = props,
    { flow } = bindings;
  const confirm = useRef<(() => void) | null>(null);
  const navigation = {
    ...flow,
    go: (route: number) => {
      if (route === 4 && flow.chapter === 0 && confirm.current) confirm.current();
      else flow.go(route);
    },
  };
  return (
    <WorkbenchShell
      {...bindings}
      flow={navigation}
      mode={null}
      edition="折纸鞋履 CMF 设计工作台"
      footer=""
      exports={[]}
      onSave={flow.save}
    >
      <div className="studio6">
        {flow.chapter === 0 ? (
          <Home {...props} confirm={confirm} />
        ) : flow.chapter === 5 ? (
          <Compare {...props} />
        ) : (
          <Delivery {...props} />
        )}
      </div>
    </WorkbenchShell>
  );
}
export function rangeLabel(manifest: CmfManifest, region: string) {
  const fold = shoeFold(manifest);
  const linked = fold ? FOLD_TELEMETRY[fold].interactiveFeatures.filter((f) => f.region === region) : [];
  return linked.length > 1
    ? linked.map((f) => f.label).join("、")
    : (manifest.regions.find((r) => r.id === region)?.label ?? region);
}
const featureColor: Record<string, string> = {
  "upper-fold": "上折壁用半哑光承接鞋面，保留折线的高光。",
  "lower-fold": "下折壁用深一级的哑光色，检查折尖积灰。",
  pinches: "用低光泽平衡收口的密集阴影，避免厚印花堆积。",
  "waist-window": "内壁略深于外壁，比较开窗与半透膜的层次。",
  "slant-1": "首段从中底主色起笔，用侧光检查折带起点。",
  "slant-2": "在中段比较哑光和缎面，保持三段色彩连续。",
  "slant-3": "前段以同色细纹收尾，避免在弯折线堆叠覆膜。",
  "all-slants": "降低槽壁明度，沿连续斜槽组织色彩节奏。",
  "diamond-heel": "后跟以深色细磨砂收边，减弱密集切面的反光。",
  "diamond-fore": "前掌用同色半哑表面，检查明暗的连续性。",
  "a-bridge": "中足桥延续中底主色，桥脚局部点色。",
};
function Home({
  project,
  bindings: { flow },
  confirm,
}: StudioProps & { confirm: { current: (() => void) | null } }) {
  const [wide, setWide] = useState(flow.wide);
  const forms = FOLD_ENTRIES.map((e, i) => (i === 0 && wide ? { ...e, asset: WIDE_WATERBOMB } : e));
  const [idx, setIdx] = useState(
    Math.max(
      0,
      forms.findIndex((f) => f.key === (shoeFold(project.asset.manifest) ?? "yoshimura")),
    ),
  );
  const [focus, setFocus] = useState(""),
    [view, changeView] = useState<CmfView>("oblique"),
    [reset, rerender] = useState(0);
  const [hot, setHot] = useState(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const { brief } = studio(flow.book),
    form = forms[idx],
    spec = strategies[form.key];
  const manifest = form.asset.manifest,
    features = FOLD_TELEMETRY[form.key].interactiveFeatures;
  const feature = features.find((f) => f.id === focus) ?? features.find((f) => f.id === spec.feature)!;
  const sha = manifest.sha256;
  const reason = plan(flow.book, sha).reason || spec.reason;
  const setView = (v: CmfView) => {
    changeView(v);
    rerender((r) => r + 1);
  };
  function select(i: number, id = "") {
    setIdx(i);
    setFocus(id);
    if (id)
      setView(
        id === "diamond-fore" ? "fore" : id === "diamond-heel" ? "detail" : strategies[forms[i].key].view,
      );
  }
  const apply = () =>
    flow.design(form.asset, feature.id, feature.region, focus ? view : "oblique", reason, wide);
  useLayoutEffect(() => {
    confirm.current =
      focus ||
      (shoeFold(project.asset.manifest) && (sha !== project.asset.manifest.sha256 || wide !== flow.wide))
        ? apply
        : null;
    return () => {
      confirm.current = null;
    };
  });
  const pick = (i: number, r: string, x: number, y: number, id?: string) => {
    if (id) {
      select(i, id);
      return;
    }
    const fold = forms[i].key,
      opts = FOLD_TELEMETRY[fold].interactiveFeatures.filter((f) => f.region === r);
    const f =
      opts.length <= 1
        ? opts[0]
        : fold === "yoshimura"
          ? opts[x > 0 ? 1 : 0]
          : fold === "miura"
            ? opts[x < 0.15 ? 0 : x < 0.27 ? 1 : 2]
            : opts[y > 0.21 ? 0 : 1];
    select(i, f?.id);
  };
  return (
    <section className="model-home">
      <div className="selection-head">
        <div className="selection-title-block">
          <BlurText as="h2" text={brief.goal || "鞋型选评"} triggerKey={brief.goal || "home"} />
          <p>{brief.words}</p>
        </div>
        <div className="baseline">
          <Swatches recipe={sameColor(forms)[0].recipe} />
          <span>石墨灰通勤 · 同色对照</span>
          <label>
            腰窗
            <select aria-label="腰窗" value={String(+wide)} onChange={(e) => setWide(!!+e.target.value)}>
              <option value="0">1.00×</option>
              <option value="1">1.12×</option>
            </select>
          </label>
          <MagneticButton variant="outline" className="outline6" onClick={() => dialog.current?.showModal()}>
            <BookOpen size={14} />
            设计任务书
          </MagneticButton>
        </div>
      </div>
      <div className="triptych">
        <div className="model-list">
          {forms.map((f, i) => (
            <SpotlightCard
              as="button"
              key={f.key}
              active={i === idx}
              aria-pressed={i === idx}
              className="fold-bay-card"
              onClick={() => select(i)}
            >
              <span className="tile-number">0{i + 1}</span>
              <b>{f.label}</b>
              <span className="fold-bay-aim">{strategies[f.key].aim}</span>
              {i === idx ? (
                <Check className="tick" size={17} />
              ) : i === 2 ? (
                <ShinyBadge active={false} className="fold-rec-badge">
                  通勤推荐
                </ShinyBadge>
              ) : null}
            </SpotlightCard>
          ))}
        </div>
        <div className="shoe-row">
          <StudioStage
            items={sameColor(forms, hot)}
            view={view}
            reset={reset}
            lighting={flow.lighting}
            pick={pick}
          />
          <ViewControls
            floating
            view={view}
            setView={setView}
            flow={flow}
            hot={hot}
            onToggleHot={() => setHot(!hot)}
          />
        </div>
        <div className="model-tags">
          {forms.map((f, i) => (
            <button
              type="button"
              key={f.key}
              aria-pressed={i === idx}
              onClick={() => select(i, strategies[f.key].feature)}
            >
              {strategies[f.key].focus}
              <span>{strategies[f.key].words}</span>
            </button>
          ))}
        </div>
      </div>
      <AnimatedPanel direction="up" distance={8} duration={0.34} className="language-panel language-panel-card">
        <div className="lang-col">
          <div className="caption6">{form.label} · 观察部位</div>
          <FlipTabs
            className="feature-flip-tabs"
            items={features.map((f) => ({ id: f.id, label: f.label }))}
            activeId={feature.id}
            onSelect={(id) => select(idx, id)}
            variant="pill"
            ariaLabel={`${form.label} 观察部位`}
          />
          <p className="lang-range">
            实际着色范围 <strong className="lang-range-val">{rangeLabel(manifest, feature.region)}</strong>
          </p>
        </div>
        <div className="lang-col lang-editorial">
          <div className="caption6">色彩与工艺</div>
          <p>
            {featureColor[feature.id] ?? spec.color}
            {spec.upper}。
          </p>
          <p className="warn6">打样关注 · {spec.risk}</p>
        </div>
        <div className="lang-col lang-cta-col">
          <MagneticButton variant="primary" className="cta6" onClick={apply}>
            选定{form.label}，在此设计 <ArrowRight size={15} />
          </MagneticButton>
          <small className="lang-rev">
            <DecryptedMetric value={manifest.revision} />
          </small>
        </div>
      </AnimatedPanel>
      <dialog className="brief-dialog" ref={dialog}>
        <div className="dialog-title">
          <h2>设计任务书</h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="关闭">
            <X />
          </button>
        </div>
        {(["goal", "people", "words"] as const).map((k, i) => (
          <label key={k}>
            {["设计目标", "目标人群", "设计关键词"][i]}
            <input
              maxLength={64}
              value={brief[k]}
              onChange={(e) => {
                const value = e.target.value;
                flow.setBook((b) => ({ ...b, studio: { ...studio(b), brief: { ...brief, [k]: value } } }));
              }}
            />
          </label>
        ))}
        <label>
          {form.label} · 选型理由
          <textarea
            maxLength={180}
            value={reason}
            onChange={(e) => {
              const value = e.target.value;
              flow.setBook((b) => withPlan(b, sha, { reason: value }));
            }}
          />
        </label>
        <h3>72 人定性调研</h3>
        <p>
          来源　安踏折纸创新设计研讨会整合纪要 · 2026.12.03
          <br />
          数字为提及人数，可重复提及，不代表市场份额。
        </p>
        {survey.map(([t, n, d]) => (
          <div className="survey-line" key={t}>
            <b>{n} 人</b>
            <span>{t}</span>
            <p>{d}</p>
          </div>
        ))}
        <MagneticButton variant="primary" className="cta6" onClick={() => dialog.current?.close()}>
          完成
        </MagneticButton>
      </dialog>
    </section>
  );
}
export const versionName = (c: Candidate) => (c.recipe.name || "未命名") + " · v" + (c.revision ?? 1);
export function usePlan(flow: Flow, sha: string) {
  const p = plan(flow.book, sha);
  const patch = (v: Partial<Plan>) => flow.setBook((b) => withPlan(b, sha, v));
  return { p, patch };
}
function Compare({ project, bindings: { flow } }: StudioProps) {
  const { book } = flow,
    sha = project.asset.manifest.sha256;
  const list = ordered(book, sha),
    { p, patch } = usePlan(flow, sha);
  const all = book.candidates.filter((c) => c.sha === sha);
  const [id, setId] = useState(""),
    [split, setSplit] = useState<number | null>(null),
    [diff, setDiff] = useState(false);
  const [view, setView] = useState<CmfView>("oblique"),
    [reset, bump] = useState(0);
  const c = list.find((x) => x.id === id) ?? list[0],
    s = studio(book);
  if (!c) return <p>正在建立方案库…</p>;
  const n = s.notes[c.id] ?? blankNotes();
  function comment(data: Partial<typeof n>) {
    flow.setBook((b) => ({ ...b, studio: { ...s, notes: { ...s.notes, [c.id]: { ...n, ...data } } } }));
  }
  const ready = tasks(c.recipe, c.review.shield);
  const fold = shoeFold(project.asset.manifest);
  const total = p.weights.reduce((a, b) => a + b, 0);
  function choose(index: number, value: string) {
    const ids = [...p.ids],
      old = ids.indexOf(value);
    if (old !== -1) ids[old] = ids[index];
    ids[index] = value;
    patch({ ids });
    setId(value);
  }
  const currentScore = score(n, p.weights);
  const verifiedReady = ready.filter((x) => x.status === "已验证").length;
  return (
    <section className="compare6">
      <div className="compare-stage">
        <header>
          <BlurText
            as="h2"
            text={`${fold ? FOLD_NAMES[fold] : "独立装配"} · 方案对比`}
            triggerKey={fold ?? "ind"}
          />
          <div className="compare-header-actions">
            <button
              type="button"
              className="compare-tool-btn"
              aria-pressed={!!(split !== null)}
              onClick={() => {
                if (split === null) {
                  patch({ ids: p.ids.slice(0, 2) });
                  setSplit(50);
                } else setSplit(null);
              }}
              disabled={list.length < 2}
            >
              <ChevronsLeftRight size={15} />
              滑动分屏
            </button>
            <button
              type="button"
              className="compare-tool-btn"
              disabled={list.length < 2}
              aria-pressed={diff}
              onClick={() => setDiff(!diff)}
            >
              仅看外观差异
            </button>
            {list.length < 3 && all.length > list.length && (
              <button
                type="button"
                className="compare-tool-btn"
                onClick={() => {
                  patch({ ids: [...p.ids, all.find((x) => !p.ids.includes(x.id))!.id] });
                  setSplit(null);
                }}
              >
                <Plus size={14} />
                增加对照
              </button>
            )}
          </div>
        </header>
        <div className="compare-picks">
          {list.map((item, i) => (
            <div key={item.id} className="compare-pick-pill" data-active={item.id === c.id}>
              <span className="pick-index">0{i + 1}</span>
              <select
                aria-label={"对照版本 " + (i + 1)}
                value={item.id}
                onChange={(e) => choose(i, e.target.value)}
              >
                {all.map((x) => (
                  <option key={x.id} value={x.id}>
                    {versionName(x)}
                  </option>
                ))}
              </select>
              {list.length > 2 && (
                <button
                  type="button"
                  className="pick-remove-btn"
                  aria-label={"移出对照 " + (i + 1)}
                  title="移出对照"
                  onClick={() => patch({ ids: p.ids.filter((x) => x !== item.id) })}
                >
                  <X size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
        <div className="compare-shoes">
          <StudioStage
            items={list.map((x) => sheet(project, x))}
            lighting={flow.lighting}
            diff={diff}
            split={split}
            view={view}
            reset={reset}
            pick={(i) => setId(list[i].id)}
          />
          {split !== null && (
            <>
              <i style={{ left: split + "%" }} />
              <input
                className="compare-split-range"
                type="range"
                min={0}
                max={100}
                value={split}
                aria-label="左右分屏比例"
                onChange={(e) => setSplit(+e.target.value)}
              />
            </>
          )}
          <ViewControls
            floating
            flow={flow}
            view={view}
            setView={(v) => {
              setView(v);
              bump((n) => n + 1);
            }}
          />
        </div>
        <div className="compare-labels">
          {list.map((x) => {
            const cardScore = score(s.notes[x.id] ?? blankNotes(), p.weights);
            const isActive = x.id === c.id;
            return (
              <SpotlightCard
                as="div"
                key={x.id}
                role="button"
                tabIndex={0}
                active={isActive}
                aria-pressed={isActive}
                className="compare-card"
                onClick={() => setId(x.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setId(x.id);
                  }
                }}
              >
                <GlareSwatch
                  active={isActive}
                  className="compare-swatch-glare"
                  aria-label={`查看 ${x.recipe.name} 配色`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setId(x.id);
                  }}
                >
                  <Swatches recipe={x.recipe} />
                </GlareSwatch>
                <div className="compare-card-head">
                  <b>{x.recipe.name}</b>
                  {x.id === p.primary ? (
                    <ShinyBadge active>主推</ShinyBadge>
                  ) : x.id === p.alternate ? (
                    <ShinyBadge active={false}>备选</ShinyBadge>
                  ) : (
                    <span className="compare-role-muted">候选</span>
                  )}
                </div>
                <div className="compare-card-meta">
                  <span>v{x.revision ?? 1}</span>
                  <span>
                    <DecryptedMetric value={cardScore ?? "未评分"} />
                  </span>
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      </div>
      <aside className="notes6">
        <AnimatedPanel direction="right" distance={10} duration={0.34} triggerKey={c.id} className="notes6-anim">
          <div className="note-heading">
            <h3>{versionName(c)}</h3>
            <MagneticButton variant="outline" className="outline6" onClick={() => flow.restore(c)}>
              继续设计
            </MagneticButton>
          </div>
          <div className="lead-actions">
            <MagneticButton
              variant="primary"
              className="cta6"
              onClick={() =>
                patch({ primary: c.id, alternate: p.alternate === c.id ? p.primary : p.alternate })
              }
            >
              {p.primary === c.id ? "✓ 已设主推" : "设为主推"}
            </MagneticButton>
            <MagneticButton
              variant="outline"
              className="outline6"
              disabled={p.primary === c.id}
              onClick={() => patch({ alternate: p.alternate === c.id ? undefined : c.id })}
            >
              {p.alternate === c.id ? "取消备选" : "设为备选"}
            </MagneticButton>
          </div>
          <div className="lead-status-box">
            <div>
              <span>主推</span>
              <b>{p.primary ? versionName(all.find((x) => x.id === p.primary)!) : "待指定"}</b>
            </div>
            <div>
              <span>备选</span>
              <b>{p.alternate ? versionName(all.find((x) => x.id === p.alternate)!) : "待指定"}</b>
            </div>
          </div>
          {(["reason", "pros", "risk", "feedback"] as const).map((key, i) => (
            <label key={key}>
              {["设计理由", "方案优点", "风险与修改建议", "甲方意见"][i]}
              <textarea
                rows={2}
                maxLength={200}
                value={n[key]}
                onChange={(e) => comment({ [key]: e.target.value })}
              />
            </label>
          ))}
          <details>
            <summary>
              <span>CMF 评价</span>
              <span className="summary-metric">
                <DecryptedMetric value={currentScore ?? "待评分"} /> / 100
              </span>
            </summary>
            <p>每项 1–5 分，填写全部依据且权重合计为 100% 后计分。可直接指定主推。</p>
            {dimensions.map((d, i) => (
              <div className="criterion6" key={d}>
                <span>{d}</span>
                <input
                  type="number"
                  aria-label={d + "权重"}
                  min={0}
                  max={100}
                  value={p.weights[i]}
                  onChange={(e) =>
                    patch({
                      weights: p.weights.map((w, j) =>
                        j === i ? Math.min(100, Math.max(0, Math.round(+e.target.value))) : w,
                      ),
                    })
                  }
                />
                %
                <select
                  aria-label={d + "评分"}
                  value={n.scores[i]}
                  onChange={(e) => comment({ scores: n.scores.map((v, j) => (j === i ? +e.target.value : v)) })}
                >
                  {[0, 1, 2, 3, 4, 5].map((v) => (
                    <option value={v} key={v}>
                      {v || "—"}
                    </option>
                  ))}
                </select>
                <input
                  aria-label={d + "依据"}
                  placeholder="评价依据"
                  maxLength={150}
                  value={n.basis[i]}
                  onChange={(e) => comment({ basis: n.basis.map((v, j) => (j === i ? e.target.value : v)) })}
                />
              </div>
            ))}
            <p>权重合计 {total}%</p>
          </details>
          <details>
            <summary>
              <span>打样进度</span>
              <span className="summary-metric">
                <DecryptedMetric value={verifiedReady} decimals={0} /> / {ready.length}
              </span>
            </summary>
            {ready.map((t) => (
              <p key={t.label}>
                {t.label}　{t.status} · {t.owner || "待分配"}
              </p>
            ))}
          </details>
          <MagneticButton variant="primary" className="cta6 notes6-cta" onClick={() => flow.go(6)}>
            编排提案 <ArrowRight size={15} />
          </MagneticButton>
        </AnimatedPanel>
      </aside>
    </section>
  );
}
