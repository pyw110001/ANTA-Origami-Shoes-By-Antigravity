import {studyFor} from './study/registry.ts';
import {OriginButton} from "./study/Origins.tsx";
import { uiText, builtIn } from "./i18n.ts";
import { useState, useRef, useLayoutEffect } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Columns3,
  SquareSplitHorizontal,
  Blend,
  MessageSquareText,
  X,
  Scan,
  Plus,
} from "lucide-react";
import { Drawer, Menu, Lens, QuickViews, FoldIcon } from "./StudioControls.tsx";
import { editionName } from "./cmf/foldColors.ts";
import { WorkbenchShell, type WorkbenchBindings, type Flow } from "./WorkbenchShell.tsx";
import { lineup, type FoldEntry } from "./cmf/cmfCatalog.ts";
import { designName, FOLD_NAMES, shoeFold, type CmfProject, type CmfView, type CmfManifest } from "./cmf/cmfProject.ts";
import { findTrace } from "./journey/journeyData.ts";
import {featuresFor,viewFor} from "./study/appearance.ts";
import { survey, type Candidate } from "./review.ts";
import {
  studio,
  defaultBrief,
  plan,
  withPlan,
  ordered,
  dimensions,
  blankNotes,
  score,
  tasks,
  type Plan,
} from "./portfolio.ts";
import { StudioStage, Swatches, strategyFor, sameColor, sheet } from "./StudioStage.tsx";
import { Delivery } from "./Proposal.tsx";
import { AnimatedPanel, DecryptedMetric, FlipTabs, MagneticButton } from "./ui/bits/index.ts";
export { PresentationDeck } from "./Proposal.tsx";
export type StudioProps = { project: CmfProject; bindings: WorkbenchBindings; forms: readonly FoldEntry[] };
export function StudioWorkspace(props: StudioProps) {
  const { bindings } = props,
    { flow } = bindings;
  const confirm = useRef<(() => void) | null>(null);
  const openDrawing = useRef<(() => void) | null>(null);
  const navigation = {
    ...flow,
    engineering: () => openDrawing.current ? openDrawing.current() : flow.engineering(),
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
          <Home {...props} confirm={confirm} openDrawing={openDrawing} />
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
  const linked = fold ? featuresFor(manifest).filter((f) => f.region === region) : [];
  const record=studyFor(manifest);
  if (record&&region==="midsole.folds")return record.zones[0].id+" – "+record.zones.at(-1)!.id;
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
  openDrawing,
}: StudioProps & { confirm: { current: (() => void) | null }; openDrawing: { current: (() => void) | null } }) {
  const [wide, setWide] = useState(flow.wide);
  const [archive,setArchive]=useState(!!findTrace(project.asset.manifest));
  const forms=lineup(wide,archive);
  const [blue,setBlue]=useState(!archive && flow.variant!=="B");
  const [idx, setIdx] = useState(
    Math.max(
      0,
      forms.findIndex((f) => f.key === (shoeFold(project.asset.manifest) ?? "waterbomb")),
    ),
  );
  const [focus, setFocus] = useState(""),
    [view, changeView] = useState<CmfView>("oblique"),
    [reset, rerender] = useState(0);
  const [hot, setHot] = useState(false);
  const [guide, setGuide] = useState(false);
  const camera = useRef<Flow["camera"]["current"]>(undefined);
  const dialog = useRef<HTMLDialogElement>(null);
  const { brief } = studio(flow.book),
    form = forms[idx],
    spec = strategyFor(form);
  const manifest = form.asset.manifest,
    features = featuresFor(manifest);
  const feature = features.find((f) => f.id === focus) ?? features.find((f) => f.id === spec.feature)!;
  const sha = manifest.sha256;
  const reason = plan(flow.book, sha).reason || spec.reason;
  const setView = (v: CmfView) => {
    camera.current = undefined;
    changeView(v);
    rerender((r) => r + 1);
  };
  function select(i: number, id = "") {
    setIdx(i);
    setFocus(id);
    if (id)
      setView(
        viewFor(id,strategyFor(forms[i]).view),
      );
  }
  const apply = () => flow.design(form.asset, focus, feature.region, view, reason, wide, camera.current,archive?undefined:blue?"A":"B");
  const designFeature = () =>
    flow.design(
      form.asset,
      feature.id,
      feature.region,
      focus ? view : spec.view,
      reason,
      wide,
      focus ? camera.current : undefined, archive?undefined:blue?"A":"B",
    );
  useLayoutEffect(() => {
    confirm.current = apply;
    openDrawing.current = () => flow.engineering(form.asset,blue?"A":"B",focus);
    return () => {
      confirm.current = null;
      openDrawing.current = null;
    };
  });
  const pick = (i: number, r: string, _x: number, _y: number, id?: string) => {
    if (id) {
      select(i, id);
      setGuide(true);
      return;
    }
    const options = featuresFor(forms[i].asset.manifest).filter((f) => f.region === r);
    select(i, options.length === 1 ? options[0].id : "");
    if (options.length) setGuide(true);
  };
  return (
    <section className="sa-scene sa-home">
      <div className="sa-title">
        <button title={uiText("设计任务书")} aria-label={uiText("设计任务书")} onClick={() => dialog.current?.showModal()}>
          {builtIn(brief.goal, [defaultBrief.goal]).split("·")[0] || uiText("鞋型选评")} <ChevronDown size={19} />
        </button>
        <p>{brief.goal.includes("·") ? builtIn(brief.goal, [defaultBrief.goal]).split("·").slice(1).join("·") : builtIn(brief.words,[defaultBrief.words])}</p>
      </div>
      <div className="sa-top">
        <OriginButton open={()=>flow.origins(form.key,wide)}/>
        <Menu
          title={uiText("比较条件")}
          align="edge"
          label={
            <>
              <i className="sa-graphite" style={!archive&&blue?{background:"linear-gradient(150deg,#bcefe9,#4687a0)"}:undefined}/>
              {uiText(archive?"GH 旧版":blue?"海雾蓝":"石墨灰通勤")} <ChevronDown size={15} />
            </>
          }
        >
          <p>{uiText("三款鞋使用相同配方、机位和灯光")}</p>
          {!archive&&<label>{uiText("配色")}<select aria-label={uiText("配色")} value={blue?"ocean":"graphite"} onChange={e=>setBlue(e.target.value==="ocean")}>
            <option value="ocean">{uiText("海雾蓝")}</option><option value="graphite">{uiText("石墨灰通勤")}</option>
          </select></label>}
          <label>{uiText("几何版本")}<select aria-label={uiText("几何版本")} value={archive?"61":"70"} onChange={e=>{setArchive(e.target.value==="61");setFocus("");setBlue(true);setView("oblique")}}>
            <option value="70">07 · {uiText("原案重建与衍生")}</option><option value="61">06 · {uiText("GH 旧版")}</option></select></label>
          <label>
            {uiText("水雷折腰窗")}
            <select aria-label={uiText("腰窗")} value={String(+wide)} onChange={(e) => setWide(!!+e.target.value)}>
              <option value="0">1.00×</option>
              <option value="1">1.12×</option>
            </select>
          </label>
          <button onClick={() => setHot(!hot)} aria-pressed={hot}>
            <Scan size={16} />
            {uiText("折纸热点")}
          </button>
        </Menu>
      </div>
      <div className="sa-triplet">
        <StudioStage
          live items={sameColor(forms, hot, !archive&&blue)}
          view={view}
          reset={reset}
          lighting={flow.lighting}
          pick={pick}
          camera={camera}
          suspended={flow.presenting}
        />
        <div className="sa-names">
          {forms.map((f, i) => (
            <button
              key={f.key}
              aria-pressed={idx === i}
              title={uiText("选择" + f.label + "并查看设计特征")}
              onClick={() => {
                select(i);
                setGuide(true);
              }}
            >
              <b>
                <FoldIcon index={i} />
                {uiText(f.label)}
                {idx === i && <Check size={16} />}
              </b>
              <span>{uiText(archive?["后跟腰窗","连续折带","菱形折面"][i]:["前掌三窗与后跟单窗","双排连续斜折带","错排菱面与交替三角窗"][i])}{!i&&wide?" · 1.12×":""}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="sa-bottom">
        <Lens flow={flow} view={view} change={setView} sync />
        <QuickViews view={view} change={setView} />
        <div className="sa-end">
          <button
            className="sa-icon"
            aria-label={uiText("折纸热点")}
            title={uiText("折纸热点")}
            aria-pressed={hot}
            onClick={() => setHot(!hot)}
          >
            <Scan size={19} />
          </button>
          <button className="sa-primary" onClick={apply}>
            {uiText("选定")}{uiText(form.label)}
            <ArrowRight size={19} />
          </button>
        </div>
      </div>
      {guide && (
        <Drawer title={uiText(form.label + " · 折纸特征")} close={() => setGuide(false)}>
          <div className="sa-guidance">
            <h3>{uiText(spec.aim)}</h3>
            <p>{builtIn(reason,[spec.reason])}</p>
            <div className="lang-col">
              <div className="caption6">{uiText(form.label)} {uiText("· 观察部位")}</div>
              <FlipTabs
                className="feature-flip-tabs"
                items={features.map((f) => ({ id: f.id, label: f.label }))}
                activeId={feature.id}
                onSelect={(id) => select(idx, id)}
                variant="pill"
                ariaLabel={uiText(`${form.label} 观察部位`)}
              />
              <p className="lang-range">
                {uiText("实际着色范围")}{" "}
                <strong className="lang-range-val">{uiText(rangeLabel(manifest, feature.region))}</strong>
              </p>
            </div>
            <div className="lang-col lang-editorial">
              <div className="caption6">{uiText("色彩与工艺")}</div>
              <p>
                {uiText(featureColor[feature.id] ?? spec.color)}{" "}
                {uiText(spec.upper)}{uiText("。")}
              </p>
              <p className="warn6">{uiText("打样关注 ·")} {uiText(spec.risk)}</p>
            </div>
            <div className="lang-col lang-cta-col">
              <MagneticButton variant="primary" className="cta6" onClick={designFeature}>
                {uiText("选定")}{uiText(form.label)}{uiText("，在此设计")} <ArrowRight size={15} />
              </MagneticButton>
              <small className="lang-rev">
                <DecryptedMetric value={uiText(manifest.revision)} />
              </small>
            </div>
          </div>
        </Drawer>
      )}
      <dialog className="brief-dialog" ref={dialog}>
        <div className="dialog-title">
          <h2>{uiText("设计任务书")}</h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label={uiText("关闭")}>
            <X />
          </button>
        </div>
        {(["goal", "people", "words"] as const).map((k, i) => (
          <label key={k}>
            {uiText(["设计目标", "目标人群", "设计关键词"][i])}
            <input
              maxLength={64}
              value={builtIn(brief[k], [defaultBrief[k]])}
              onChange={(e) => {
                const value = e.target.value;
                flow.setBook((b) => ({ ...b, studio: { ...studio(b), brief: { ...brief, [k]: value } } }));
              }}
            />
          </label>
        ))}
        <label>
          {uiText(form.label)} {uiText("· 选型理由")}
          <textarea
            maxLength={180}
            value={builtIn(reason,[spec.reason])}
            onChange={(e) => {
              const value = e.target.value;
              flow.setBook((b) => withPlan(b, sha, { reason: value }));
            }}
          />
        </label>
        <h3>{uiText("72 人定性调研")}</h3>
        <p>
          {uiText("来源 安踏折纸创新设计研讨会整合纪要 · 2026.12.03")}
          <br />
          {uiText("数字为提及人数，可重复提及，不代表市场份额。")}
        </p>
        {survey.map(([t, n, d]) => (
          <div className="survey-line" key={t}>
            <b>{n} {uiText("人")}</b>
            <span>{uiText(t)}</span>
            <p>{uiText(d)}</p>
          </div>
        ))}
        <MagneticButton variant="primary" className="cta6" onClick={() => dialog.current?.close()}>
          {uiText("完成")}
        </MagneticButton>
      </dialog>
    </section>
  );
}
export const versionName = (c: Candidate) => (designName(c.recipe.name) || uiText("未命名")) + " · v" + (c.revision ?? 1);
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
  const [notes, openNotes] = useState(false),
    [pair, setPair] = useState<string[]>([]);
  const [view, setView] = useState<CmfView>("oblique"),
    [reset, bump] = useState(0);
  const c = all.find((x) => x.id === id) ?? list[0],
    s = studio(book);
  if (!c) return <p>{uiText("正在建立方案库…")}</p>;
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
  const pairItems = pair.map((k) => all.find((x) => x.id === k)).filter((x): x is Candidate => !!x);
  const shown = split !== null && pairItems.length === 2 ? pairItems : list;
  const changeView = (v: CmfView) => {
    setView(v);
    bump((n) => n + 1);
  };
  const setRole = (x: Candidate, value: string) => {
    if (value === "primary")
      patch({ primary: x.id, alternate: p.alternate === x.id ? p.primary : p.alternate });
    else if (value === "alternate")
      patch({ alternate: x.id, primary: p.primary === x.id ? p.alternate : p.primary });
    else
      patch({
        primary: p.primary === x.id ? undefined : p.primary,
        alternate: p.alternate === x.id ? undefined : p.alternate,
      });
  };
  const changeItem = (i: number, value: string) => {
    if (split === null) return choose(i, value);
    const ids = [...pair],
      other = ids.indexOf(value);
    if (other !== -1) ids[other] = ids[i];
    ids[i] = value;
    setPair(ids);
    setId(value);
  };
  return (
    <section className="sa-scene sa-comparison">
      <div className="sa-title">
        <Menu
          title={uiText("选择对照版本")}
          label={
            <>
              {uiText(fold ? FOLD_NAMES[fold] : "独立装配")}
              <ChevronDown size={19} />
            </>
          }
        >
          {list.map((x, i) => (
            <label key={x.id}>
              {uiText("ABC"[i])}
              <select
                aria-label={uiText("对照版本 " + (i + 1))}
                value={x.id}
                onChange={(e) => {
                  choose(i, e.target.value);
                  setSplit(null);
                }}
              >
                {all.map((a) => (
                  <option key={a.id} value={a.id}>
                    {versionName(a)}
                  </option>
                ))}
              </select>
              {list.length > 2 && (
                <button
                  title={uiText("移出对照")}
                  aria-label={uiText("移出对照 " + (i + 1))}
                  onClick={() => {
                    patch({ ids: p.ids.filter((v) => v !== x.id) });
                    setSplit(null);
                  }}
                >
                  <X size={15} />
                </button>
              )}
            </label>
          ))}
          {list.length < 3 && all.length > list.length && (
            <button
              onClick={() => {
                patch({ ids: [...p.ids, all.find((x) => !p.ids.includes(x.id))!.id] });
                setSplit(null);
              }}
            >
              <Plus size={16} />
              {uiText("增加对照")}
            </button>
          )}
          {uiText(p.primary && !list.some((x) => x.id === p.primary) && (
            <button
              onClick={() => {
                choose(0, p.primary!);
                setSplit(null);
              }}
            >
              {uiText("加入主推版本")}
            </button>
          ))}
        </Menu>
        <p>{shown.length} {uiText("套配色方案")}</p>
      </div>
      <div className="sa-top">
        <button
          aria-pressed={split === null && !diff}
          onClick={() => {
            setSplit(null);
            setDiff(false);
          }}
        >
          <Columns3 size={17} />
          {uiText("并排")}
        </button>
        <button
          disabled={all.length < 2}
          aria-pressed={split !== null}
          onClick={() => {
            setPair([...list, ...all.filter((a) => !list.includes(a))].slice(0, 2).map((x) => x.id));
            setSplit(50);
            setDiff(false);
          }}
        >
          <SquareSplitHorizontal size={17} />
          {uiText("滑动分屏")}
        </button>
        <button disabled={shown.length < 2} aria-pressed={diff} onClick={() => setDiff(!diff)}>
          <Blend size={17} />
          {uiText("只看差异")}
        </button>
      </div>
      <div className={"sa-triplet" + (split !== null ? " sa-split" : "")} data-count={shown.length}>
        <StudioStage
          items={shown.map((x) => sheet(project, x))}
          lighting={flow.lighting}
          diff={diff}
          split={split}
          view={view}
          reset={reset}
          suspended={flow.presenting}
          pick={(i) => {
            setId(shown[i].id);
            openNotes(true);
          }}
        />
        {split !== null && (
          <>
            <i className="sa-divider" style={{ left: split + "%" }} />
            <input
              className="sa-split-slider"
              type="range"
              min={0}
              max={100}
              value={split}
              aria-label={uiText("左右分屏比例")}
              onChange={(e) => setSplit(+e.target.value)}
            />
          </>
        )}
        <div className="sa-names">
          {shown.map((x, i) => (
            <div key={x.id} className="sa-option">
              <label title={versionName(x) + " · " + uiText(editionName(x.recipe))}>
                <small>{uiText("ABC"[i])}</small>
                <b>
                  {designName(x.recipe.name)}
                  {uiText((x.revision ?? 1) > 1 ? " · v" + x.revision : "")}
                </b>
                <ChevronDown size={15} />
                <select
                  aria-label={uiText("切换方案 " + "ABC"[i])}
                  value={x.id}
                  onChange={(e) => changeItem(i, e.target.value)}
                >
                  {all.map((a) => (
                    <option key={a.id} value={a.id}>
                      {versionName(a)} · {uiText(editionName(a.recipe))}
                    </option>
                  ))}
                </select>
              </label>
              <div>
                <Swatches recipe={x.recipe} />
                <label className="sa-role" data-lead={p.primary === x.id}>
                  {uiText(p.primary === x.id ? (
                    <>
                      <Check size={14} />
                      {uiText("主推")}
                    </>
                  ) : p.alternate === x.id ? (
                    "备选"
                  ) : (
                    "未指定"
                  ))}
                  <ChevronDown size={14} />
                  <select
                    aria-label={uiText(versionName(x) + " 评审选择")}
                    value={p.primary === x.id ? "primary" : p.alternate === x.id ? "alternate" : ""}
                    onChange={(e) => setRole(x, e.target.value)}
                  >
                    <option value="">{uiText("未指定")}</option>
                    <option value="primary">{uiText("主推")}</option>
                    <option value="alternate">{uiText("备选")}</option>
                  </select>
                </label>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="sa-bottom">
        <Lens view={view} change={changeView} flow={flow} sync />
        <QuickViews view={view} change={changeView} />
        <div className="sa-end">
          <button aria-label={uiText("评审意见")} title={uiText("评审意见")} onClick={() => openNotes(true)}>
            <MessageSquareText size={18} />
            <span>{uiText("评审意见")}</span>
          </button>
          <button className="sa-primary" onClick={() => flow.go(6)}>
            {uiText("查看提案")}
            <ArrowRight size={18} />
          </button>
        </div>
      </div>
      {notes && (
        <Drawer title={uiText("评审意见")} close={() => openNotes(false)}>
          <aside className="notes6">
            <select aria-label={uiText("评审对象")} value={c.id} onChange={(e) => setId(e.target.value)}>
              {all.map((x) => (
                <option key={x.id} value={x.id}>
                  {versionName(x)} · {uiText(editionName(x.recipe))}
                </option>
              ))}
            </select>
            <AnimatedPanel
              direction="right"
              distance={10}
              duration={0.34}
              triggerKey={c.id}
              className="notes6-anim"
            >
              <div className="note-heading">
                <h3>{versionName(c)}</h3>
                <MagneticButton variant="outline" className="outline6" onClick={() => flow.restore(c)}>
                  {uiText("继续设计")}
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
                  {uiText(p.primary === c.id ? "✓ 已设主推" : "设为主推")}
                </MagneticButton>
                <MagneticButton
                  variant="outline"
                  className="outline6"
                  disabled={p.primary === c.id}
                  onClick={() => patch({ alternate: p.alternate === c.id ? undefined : c.id })}
                >
                  {uiText(p.alternate === c.id ? "取消备选" : "设为备选")}
                </MagneticButton>
              </div>
              <div className="lead-status-box">
                <div>
                  <span>{uiText("主推")}</span>
                  <b>{p.primary ? versionName(all.find((x) => x.id === p.primary)!) : uiText("待指定")}</b>
                </div>
                <div>
                  <span>{uiText("备选")}</span>
                  <b>{p.alternate ? versionName(all.find((x) => x.id === p.alternate)!) : uiText("待指定")}</b>
                </div>
              </div>
              {(["reason", "pros", "risk", "feedback"] as const).map((key, i) => (
                <label key={key}>
                  {uiText(["设计理由", "方案优点", "风险与修改建议", "甲方意见"][i])}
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
                  <span>{uiText("CMF 评价")}</span>
                  <span className="summary-metric">
                    <DecryptedMetric value={uiText(currentScore ?? "待评分")} /> / 100
                  </span>
                </summary>
                <p>{uiText("每项 1–5 分，填写全部依据且权重合计为 100% 后计分。可直接指定主推。")}</p>
                {dimensions.map((d, i) => (
                  <div className="criterion6" key={d}>
                    <span>{uiText(d)}</span>
                    <input
                      type="number"
                      aria-label={uiText(d + "权重")}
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
                      aria-label={uiText(d + "评分")}
                      value={n.scores[i]}
                      onChange={(e) =>
                        comment({ scores: n.scores.map((v, j) => (j === i ? +e.target.value : v)) })
                      }
                    >
                      {[0, 1, 2, 3, 4, 5].map((v) => (
                        <option value={v} key={v}>
                          {uiText(v || "—")}
                        </option>
                      ))}
                    </select>
                    <input
                      aria-label={uiText(d + "依据")}
                      placeholder={uiText("评价依据")}
                      maxLength={150}
                      value={n.basis[i]}
                      onChange={(e) =>
                        comment({ basis: n.basis.map((v, j) => (j === i ? e.target.value : v)) })
                      }
                    />
                  </div>
                ))}
                <p>{uiText("权重合计")} {total}%</p>
              </details>
              <details>
                <summary>
                  <span>{uiText("打样进度")}</span>
                  <span className="summary-metric">
                    <DecryptedMetric value={verifiedReady} decimals={0} /> / {ready.length}
                  </span>
                </summary>
                {ready.map((t) => (
                  <p key={t.label}>
                    {uiText(t.label)}　{uiText(t.status)} · {t.owner || uiText("待分配")}
                  </p>
                ))}
              </details>
              <MagneticButton variant="primary" className="cta6 notes6-cta" onClick={() => flow.go(6)}>
                {uiText("编排提案")} <ArrowRight size={15} />
              </MagneticButton>
            </AnimatedPanel>
          </aside>
        </Drawer>
      )}
    </section>
  );
}
