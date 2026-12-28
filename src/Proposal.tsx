import {studyFor} from "./study/registry.ts";
import { uiText, builtIn, getLanguage } from "./i18n.ts";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Printer,
  FileSpreadsheet,
  ListOrdered,
  PencilLine,
  Pause,
  Play,
  X,
} from "lucide-react";
import { Drawer } from "./StudioControls.tsx";
import { editionName, foldRows, foldRegion } from "./cmf/foldColors.ts";
import { download } from "./files.ts";
import { LanguageButton } from "./WorkbenchShell.tsx";
import { designName, FOLD_NAMES, FINISHES, MATERIALS, shoeFold, type CmfView } from "./cmf/cmfProject.ts";
import { survey, type Candidate } from "./review.ts";
import { pageNames, defaultBrief, ordered, plan, withPlan, leadCsv, sampleState, studio, tasks, type Plan } from "./portfolio.ts";
import {
  sheet,
  StudioStage,
  studioView,
  sameColor,
  strategyFor,
  views,
  Swatches,
  type Sheet,
} from "./StudioStage.tsx";
import type { StudioProps } from "./StudioWorkspace.tsx";
import { Observer } from "./motion/gsapSetup.ts";
import {
  AnimatedPanel,
  BlurText,
  DecryptedMetric,
  MagneticButton,
  StudioDock,
  type StudioDockItem,
} from "./ui/bits/index.ts";
type Page = Plan["pages"][number];
type Shots = Record<string, string>;
const label = (c: Candidate) => designName(c.recipe.name) + " · v" + (c.revision ?? 1);
function materialName(r: Candidate["recipe"]["assignments"][string]) {
  return (
    MATERIALS[r.material].label +
    " · " +
    FINISHES[r.finish].label +
    (r.film?.enabled ? " · 覆膜" : "") +
    (r.print?.enabled ? " · 胶印" : "")
  );
}
function content(props: StudioProps) {
  const {
      project,
      bindings: { flow },
    } = props,
    m = project.asset.manifest,
    sha = m.sha256,
    fold = shoeFold(m),
    s = studio(flow.book),
    p = plan(flow.book, sha);
  const list = ordered(flow.book, sha, true),
    c = list[0],
    spec = fold ? strategyFor({key:fold,label:fold,asset:project.asset}) : undefined;
  return {
    m,
    sha,
    s,
    p,
    list,
    c,
    spec,
    name: fold ? FOLD_NAMES[fold] : "独立装配",
    pages: p.pages.filter((x) => !x.hidden),
  };
}
function Slide({
  props,
  page,
  shots,
  active,
  view,
  choose,
  animateTitle = false,
  slideTrigger,
}: {
  props: StudioProps;
  page: Page;
  shots?: Shots;
  active?: Candidate;
  view?: CmfView;
  choose?: (id: string) => void;
  animateTitle?: boolean;
  slideTrigger?: string | number;
}) {
  const { m, s, p, list, c, spec, name, pages } = content(props),
    k = page.key;
  if (!c) return null;
  const {
      forms,
      project,
      bindings: { flow },
    } = props,
    r = c.recipe,
    n = s.notes[c.id],
    t = tasks(r, c.review.shield),
    title = label(c);
  const picture = (key: string, items: Sheet[], v: CmfView) => (
    <div className="slide-image">
      {shots ? (
        <img src={shots[key]} alt={builtIn(page.title, pageNames)} />
      ) : (
        <StudioStage
          items={items}
          suspended={flow.presenting && slideTrigger === undefined}
          lighting={flow.lighting}
          view={view ?? v}
          pick={(i) => {
            if (k === 4) choose?.(list[i].id);
          }}
        />
      )}
    </div>
  );
  const hero = (key: string, v: CmfView) => picture(key, [sheet(project, active ?? c)], v);
  return (
    <article className={"slide6 page" + k}>
      <header>
        <b>SUPER A</b>
        <span>{uiText("折纸鞋履 · CMF 设计提案")}</span>
        <span>
          {uiText(String(pages.findIndex((x) => x.key === k) + 1).padStart(2, "0"))} /{" "}
          {uiText(String(pages.length).padStart(2, "0"))}
        </span>
      </header>
      {animateTitle ? (
        <BlurText as="h2" text={builtIn(page.title, pageNames) || uiText("无标题")} triggerKey={slideTrigger ?? page.key} />
      ) : (
        <h2>{builtIn(page.title, pageNames)}</h2>
      )}
      <div className="slide-body">
        {k === 0 && (
          <>
            <div>
              <h3>{uiText(name)}</h3>
              <h4>{label(active ?? c)}</h4>
              <Swatches recipe={(active ?? c).recipe} />
              <p>{builtIn(s.brief.goal,[defaultBrief.goal])}</p>
            </div>
            {hero("cover", "oblique")}
          </>
        )}
        {k === 1 && (
          <>
            <div>
              <h3>{builtIn(s.brief.goal,[defaultBrief.goal])}</h3>
              <h4>{builtIn(s.brief.people,[defaultBrief.people])}</h4>
              <p>{builtIn(s.brief.words,[defaultBrief.words])}</p>
              <p>{uiText("安踏折纸创新设计研讨会整合纪要 · 2026.12.03")}</p>
              <p>{uiText("72 人定性调研，按提及人数统计，可重复提及。")}</p>
            </div>
            <div>
              {survey.map(([t, n, d]) => (
                <section key={t}>
                  <b>{n} {uiText("人")}</b>
                  <strong>{uiText(t)}</strong>
                  <p>{uiText(d)}</p>
                </section>
              ))}
            </div>
          </>
        )}
        {k === 2 && (
          <>
            {picture("forms", sameColor(forms), "lateral")}
            <div className="slide-series">
              {forms.map((f) => (
                <div key={f.key}>
                  <b>
                    {uiText(f.label)} · {uiText(strategyFor(f).aim)}
                  </b>
                  <p>
                    {uiText(strategyFor(f).focus)}
                    {uiText(f.key === "waterbomb" ? (flow.wide ? " · 1.12×" : " · 1.00×") : "")}
                  </p>
                </div>
              ))}
            </div>
            <p>
              {uiText(studyFor(forms[0].asset.manifest)?"海雾蓝同色对照 /":"石墨灰同色对照 /")}　{uiText(name)}　{p.reason && p.reason !== spec?.reason ? p.reason : uiText(spec?.reason || "独立实验装配，三款 GH 仅作造型参照。")}
            </p>
          </>
        )}
        {k === 3 && (
          <>
            {hero("feature", spec?.view ?? "detail")}
            <div>
              <h3>{uiText(spec?.focus ?? "实验中底")}</h3>
              <h4>{uiText(spec?.words)}</h4>
              {studyFor(m)&&<p>{uiText(studyFor(m)?.family==="waterbomb"?"P.24–30 · 水雷折外形重建":"P.24–30 · 共用鞋楦上的衍生设计")}　{uiText("性能待实样验证")}</p>}
              <p>{uiText(spec?.color ?? "从分区用色与织纹衔接观察结构层次。")}</p>
              <p>{uiText(spec?.upper)}</p>
              <p>{uiText(spec?.risk)}</p>
            </div>
          </>
        )}
        {k === 4 && (
          <>
            {picture(
              "series",
              list.map((x) => sheet(project, x)),
              "oblique",
            )}
            <div className="slide-series">
              {list.map((x) => (
                <div key={x.id}>
                  <Swatches recipe={x.recipe} />
                  <b>
                    {uiText(x.id === p.primary ? "主推　" : x.id === p.alternate ? "备选　" : "")}
                    {label(x)}
                  </b>
                  <p>
                    {s.notes[x.id]?.reason?.slice(0, 40) ||
                      s.notes[x.id]?.pros?.slice(0, 40) ||
                      uiText(materialName(
                        x.recipe.assignments["midsole.folds"] ?? Object.values(x.recipe.assignments)[0],
                      ))}
                  </p>
                </div>
              ))}
            </div>
          </>
        )}
        {k === 5 && (
          <>
            <div className="hero-angles">
              {hero("side", "lateral")}
              {shots && hero("rear", "rear")}
            </div>
            <div>
              <h3>{label(active ?? c)}</h3>
              <p>
                {s.notes[(active ?? c).id]?.reason?.slice(0,115) || builtIn(p.reason || spec?.reason || s.brief.words, [spec?.reason ?? "", defaultBrief.words]).slice(0,115)}
              </p>
              <p>{s.notes[(active ?? c).id]?.pros?.slice(0, 80)}</p>
              <Swatches recipe={(active ?? c).recipe} />
            </div>
          </>
        )}
        {k === 6 && (
          <>
            <div>
              <Swatches recipe={r} />
              <h3>{uiText(name)}</h3>
              <p>{title}</p>
              <p>
                {uiText(r.bridge?.enabled
                  ? "A 桥折面 " + (r.bridge.facetIndex + 1) + " · " + r.bridge.color
                  : r.foldColors
                    ? "过渡折面局部分色"
                    : "常规折面配色")}
              </p>
              <p>{uiText(c.review.shield ? "防尘膜候选" : "未启用防尘膜")}</p>
              <p>{uiText("屏幕颜色仅供预览，最终以实物样板为准。")}</p>
            </div>
            <table>
              <thead>
                <tr>
                  <th>{uiText("分区")}</th>
                  <th>{uiText("色值")}</th>
                  <th>{uiText("材料与工艺")}</th>
                  <th>{uiText("样号 / 状态")}</th>
                </tr>
              </thead>
              <tbody>
                {m.regions
                  .flatMap((f) => {
                    const rows = f.id === foldRegion ? foldRows(m, r) : [];
                    return rows.length
                      ? rows.map((z) => ({ id: f.id, key: z.id, label: z.name, color: z.color }))
                      : [{ id: f.id, key: f.id, label: f.label, color: r.assignments[f.id].color }];
                  })
                  .map((f) => {
                    const a = { ...r.assignments[f.id], color: f.color };
                    return (
                      <tr key={f.key}>
                        <td>{uiText(f.label)}</td>
                        <td>
                          <i style={{ background: a.color }} />
                          {uiText(a.color)}
                        </td>
                        <td>{uiText(materialName(a))}</td>
                        <td>
                          {a.sampleId} {uiText(sampleState(a))}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </>
        )}
        {k === 7 && (
          <>
            <div>
              <h3>{p.primary ? uiText("主推 ·") + " " + title : uiText("待评审")}</h3>
              <p>{n?.feedback?.slice(0, 90) || uiText("等待甲方反馈")}</p>
              <p>{n?.risk?.slice(0, 90) || uiText(spec?.risk)}</p>
              <h4>
                {uiText("已验证")}　{t.filter((x) => x.status === "已验证").length} / {t.length}
              </h4>
            </div>
            <table>
              <thead>
                <tr>
                  <th>{uiText("打样事项")}</th>
                  <th>{uiText("进度")}</th>
                  <th>{uiText("负责人")}</th>
                  <th>{uiText("样号")}</th>
                  <th>{uiText("日期")}</th>
                </tr>
              </thead>
              <tbody>
                {t.map((x) => (
                  <tr key={x.label}>
                    <td>{uiText(x.label)}</td>
                    <td>{uiText(x.status)}</td>
                    <td>{x.owner || uiText("待分配")}</td>
                    <td>{x.sample || "—"}</td>
                    <td>{uiText(x.date || "—")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
      <p className="slide-copy">{page.copy}</p>
      <footer>
        <span>
          {uiText(m.revision)}　/　{label(active ?? c)}　{uiText("/ 鞋面")} {uiText(editionName((active ?? c).recipe))}　
          {uiText(!p.primary ? " · 待指定主推" : "")}
        </span>
        <span>{uiText((active ?? c).id)}</span>
      </footer>
    </article>
  );
}
async function capture(props: StudioProps, alive: () => boolean) {
  const {
      project,
      forms,
      bindings: { flow },
    } = props,
    { list, c, spec, pages } = content(props);
  const shots: Shots = {};
  const host = document.createElement("div");
  host.className = "sa-print-capture";
  host.style.cssText =
    "position:fixed;left:-4000px;top:0;pointer-events:none;width:2048px;height:1120px;opacity:0";
  document.body.append(host);
  async function group(items: Sheet[], poses: [number, string, CmfView][], wide = false) {
    const use = poses.filter(([i]) => pages.some((x) => x.key === i));
    if (!use.length || !alive()) return;
    host.style.width = wide ? "2800px" : "1920px";
    host.style.height = wide ? "720px" : "1100px";
    const viewer = await studioView(host, items, use[0][2], flow.lighting);
    if (!viewer) throw Error("无法生成提案画面");
    try {
      for (const [, id, view] of use) {
        if (!alive()) return;
        shots[id] = viewer.snapshotAt(view);
        await new Promise((r) => setTimeout(r, 10));
      }
    } finally {
      viewer.dispose();
    }
  }
  try {
    await group(
      [sheet(project, c)],
      [
        [0, "cover", "oblique"],
        [3, "feature", spec?.view ?? "detail"],
        [5, "side", "lateral"],
        [5, "rear", "rear"],
      ],
    );
    await group(sameColor(forms), [[2, "forms", "lateral"]], true);
    await group(
      list.map((x) => sheet(project, x)),
      [[4, "series", "oblique"]],
      true,
    );
    return shots;
  } finally {
    host.remove();
  }
}
export function Delivery(props: StudioProps) {
  const {
    bindings: { flow, setNotice },
    project,
  } = props;
  const { p, pages, c, sha } = content(props);
  const [drawer, setDrawer] = useState<"order" | "copy">();
  const patch = (data: Partial<Plan>) => flow.setBook((b) => withPlan(b, sha, data));
  const [key, setKey] = useState(pages[0].key),
    [printing, setPrinting] = useState(false);
  const [print, setPrint] = useState<{ shots: Shots; props: StudioProps }>();
  const alive = useRef(true);
  const idx = p.pages.findIndex((x) => x.key === key),
    page = p.pages[idx];
  useEffect(() => {
    alive.current = true;
    const done = () => {
      setPrint(undefined);
      setPrinting(false);
    };
    window.addEventListener("afterprint", done);
    return () => {
      alive.current = false;
      window.removeEventListener("afterprint", done);
    };
  }, []);
  useEffect(() => {
    if (!print) return;
    let stop = false;
    Promise.all(Array.from(document.querySelectorAll<HTMLImageElement>(".print6 img")).map((i) => i.decode()))
      .then(() => {
        if (!stop) window.print();
      })
      .catch(() => {
        if (!stop) {
          setPrint(undefined);
          setNotice({ text: "提案画面无法解码，请重新生成。", error: true });
        }
      })
      .finally(() => {
        if (!stop) setPrinting(false);
      });
    return () => {
      stop = true;
    };
  }, [print]);
  function change(data: Partial<Page>) {
    patch({ pages: p.pages.map((x) => (x.key === key ? { ...x, ...data } : x)) });
  }
  function move(delta: number) {
    const next = [...p.pages];
    next.splice(idx, 1);
    next.splice(idx + delta, 0, page);
    patch({ pages: next });
  }
  async function pdf() {
    if (printing) return;
    setNotice(null);
    setPrinting(true);
    try {
      const shots = await capture(props, () => alive.current);
      if (alive.current) setPrint({ props, shots });
    } catch (e) {
      setPrinting(false);
      setNotice({ text: String(e), error: true });
    }
  }
  const prev = p.pages
    .slice(0, idx)
    .reverse()
    .find((x) => !x.hidden);
  const next = p.pages.slice(idx + 1).find((x) => !x.hidden);
  useEffect(() => {
    if (drawer || flow.presenting || printing) return;
    const navigate = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest("input,textarea,select,[open]")) return;
      if (event.key === "ArrowLeft" && prev) setKey(prev.key);
      if (event.key === "ArrowRight" && next) setKey(next.key);
    };
    window.addEventListener("keydown", navigate);
    return () => window.removeEventListener("keydown", navigate);
  }, [drawer, flow.presenting, printing, prev, next]);
  if (!c) return null;
  return (
    <section className="sa-scene sa-delivery" aria-busy={printing}>
      <div className="sa-sheet">
        <div className="sa-turn">
          <button aria-label={uiText("上一页")} disabled={!prev} onClick={() => prev && setKey(prev.key)}>
            <ChevronLeft />
          </button>
          <button aria-label={uiText("下一页")} disabled={!next} onClick={() => next && setKey(next.key)}>
            <ChevronRight />
          </button>
        </div>
        <Slide props={props} page={page} />
        {page.hidden && <strong>{uiText("已隐藏，演示与打印会跳过本页")}</strong>}
      </div>
      <div className="sa-bottom" inert={printing}>
        <div className="sa-lens">
          <button onClick={() => setDrawer("order")}>
            <ListOrdered size={18} />
            {uiText("页面编排")}
          </button>
          <button onClick={() => setDrawer("copy")}>
            <PencilLine size={16} />
            {uiText("编辑本页")}
          </button>
        </div>
        <div className="sa-pager">
          {pages.map((x, i) => (
            <button
              key={x.key}
              title={builtIn(x.title, pageNames)}
              aria-label={uiText(`第 ${i + 1} 页 ${x.title}`)}
              aria-pressed={x.key === key}
              onClick={() => setKey(x.key)}
            />
          ))}
        </div>
        <div className="sa-end">
          {p.primary ? (
            <>
              <button
                onClick={() =>
                  download(
                    "SUPER-A-" + c.id + "-v" + (c.revision ?? 1) + ".csv",
                    leadCsv(project, flow.book, getLanguage()),
                    "text/csv;charset=utf-8",
                  )
                }
              >
                <FileSpreadsheet size={18} />
                {uiText("主推用料表")}
              </button>
              <button className="sa-primary" onClick={pdf}>
                <Printer size={17} />
                {uiText(printing ? "生成高清图…" : "打印 / PDF")}
              </button>
            </>
          ) : (
            <button className="sa-primary" onClick={() => flow.go(5)}>
              {uiText("去指定主推")}
              <ChevronRight size={16} />
            </button>
          )}
        </div>
      </div>
      {drawer === "order" && (
        <Drawer title={uiText("页面编排")} side="left" close={() => setDrawer(undefined)}>
          <aside className="delivery-aside">
            <div className="delivery-aside-head">
              <h3>{uiText("提案编排")}</h3>
              <span className="delivery-page-count">
                <DecryptedMetric value={pages.length} decimals={0} suffix={uiText(" 页")} />
              </span>
            </div>
            <div className="delivery-slide-list">
              {p.pages.map((x, i) => (
                <button
                  type="button"
                  key={x.key}
                  className="delivery-slide-item"
                  aria-pressed={x.key === key}
                  data-hidden={x.hidden}
                  onClick={() => setKey(x.key)}
                >
                  <span className="delivery-slide-idx">
                    {uiText(x.hidden ? "隐藏" : String(i + 1).padStart(2, "0"))}
                  </span>
                  <span className="delivery-slide-name">{builtIn(x.title, pageNames) || uiText("无标题")}</span>
                </button>
              ))}
            </div>
            <div className="delivery-order-bar">
              <button type="button" disabled={!idx} aria-label={uiText("上移")} onClick={() => move(-1)}>
                <ArrowUp size={14} />
                {uiText("上移")}
              </button>
              <button type="button" disabled={idx === 7} aria-label={uiText("下移")} onClick={() => move(1)}>
                <ArrowDown size={14} />
                {uiText("下移")}
              </button>
              <button
                type="button"
                disabled={pages.length === 1 && !page.hidden}
                onClick={() => change({ hidden: !page.hidden })}
              >
                {page.hidden ? <Eye size={14} /> : <EyeOff size={14} />}
                {uiText(page.hidden ? "显示" : "隐藏")}
              </button>
            </div>
          </aside>
        </Drawer>
      )}
      {drawer === "copy" && (
        <Drawer title={uiText("编辑本页")} side="left" close={() => setDrawer(undefined)}>
          <div className="copy-editor">
            <label>
              <span>{uiText("页面标题")}</span>
              <input value={builtIn(page.title,pageNames)} maxLength={30} onChange={(e) => change({ title: e.target.value })} />
            </label>
            <label>
              <span>{uiText("本页文案")}</span>
              <input
                placeholder={uiText("补充提案说明")}
                maxLength={74}
                value={page.copy}
                onChange={(e) => change({ copy: e.target.value })}
              />
            </label>
          </div>
        </Drawer>
      )}
      {print &&
        createPortal(
          <div className="print6">
            {content(print.props).pages.map((x) => (
              <Slide key={x.key} props={print.props} page={x} shots={print.shots} />
            ))}
          </div>,
          document.body,
        )}
    </section>
  );
}
export function PresentationDeck(props: StudioProps & { slide: number; setSlide: (i: number) => void }) {
  const {
      slide,
      setSlide,
      bindings: { flow },
    } = props,
    { pages, list } = content(props),
    page = pages[slide];
  const [playing, play] = useState(false),
    [view, setView] = useState<CmfView>(),
    [id, choose] = useState("");
  const deckRef = useRef<HTMLDivElement>(null);
  const lastStepRef = useRef(0);
  function show(i: number) {
    setView(undefined);
    choose("");
    setSlide(i);
  }
  const latestRef = useRef({ slide, count: pages.length, show });
  latestRef.current = { slide, count: pages.length, show };

  // GSAP Observer for smooth wheel / touch slide stepping outside interactive 3D canvas & controls
  useEffect(() => {
    const target = deckRef.current;
    if (!target) return;
    const stepBy = (delta: number, event?: Event) => {
      const el = event?.target;
      if (el instanceof Element && el.closest(".studio-canvas, select, button, nav, .presentation-dock")) {
        return;
      }
      const now = performance.now();
      if (now - lastStepRef.current < 420) return;
      const { slide: cur, count, show: goTo } = latestRef.current;
      const next = Math.max(0, Math.min(count - 1, cur + delta));
      if (next === cur) return;
      lastStepRef.current = now;
      play(false);
      goTo(next);
    };
    const obs = Observer.create({
      target,
      type: "wheel,touch",
      tolerance: 24,
      wheelSpeed: 1,
      onDown: (self) => stepBy(1, self.event),
      onUp: (self) => stepBy(-1, self.event),
      onLeft: (self) => stepBy(1, self.event),
      onRight: (self) => stepBy(-1, self.event),
    });
    return () => {
      obs.kill();
    };
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLSelectElement) return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        play(false);
        show(Math.max(0, Math.min(pages.length - 1, slide + (e.key === "ArrowLeft" ? -1 : 1))));
      }
      if (e.code === "Space" && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        play(!playing);
      }
    };
    window.addEventListener("keydown", handler);
    const timer = playing
      ? setTimeout(() => (slide === pages.length - 1 ? play(false) : show(slide + 1)), 9000)
      : undefined;
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", handler);
    };
  }, [playing, slide]);

  const dockItems: StudioDockItem[] = [
    {
      id: "prev",
      label: "上一页",
      title: "上一页",
      icon: <ChevronLeft size={15} />,
      onClick: () => {
        if (slide <= 0) return;
        play(false);
        show(slide - 1);
      },
    },
    {
      id: "play",
      label: playing ? "暂停" : "播放",
      title: playing ? "暂停演示" : "播放演示",
      icon: playing ? <Pause size={14} /> : <Play size={14} />,
      active: playing,
      onClick: () => {
        if (!playing && slide === pages.length - 1) show(0);
        play(!playing);
      },
    },
    {
      id: "next",
      label: "下一页",
      title: "下一页",
      icon: <ChevronRight size={15} />,
      onClick: () => {
        if (slide >= pages.length - 1) return;
        play(false);
        show(slide + 1);
      },
    },
  ];

  return (
    <div ref={deckRef} className="studio6 show6">
      <div className="show6-stage" onPointerDown={() => play(false)} onWheel={() => play(false)}>
        <AnimatedPanel direction="fade" duration={0.34} triggerKey={slide} className="show6-slide-anim">
          <Slide
            props={props}
            page={page}
            active={list.find((c) => c.id === id)}
            view={view}
            choose={choose}
            animateTitle
            slideTrigger={slide}
          />
        </AnimatedPanel>
      </div>
      <nav className="presentation-dock" aria-label={uiText("演示控制")}>
        <StudioDock
          items={dockItems}
          magnification={1.12}
          distance={84}
          className="studio-dock-inner"
          ariaLabel={uiText("演示翻页与播放")}
        />
        <span className="bit-dock-divider" aria-hidden="true" />
        <select
          aria-label={uiText("提案页")}
          value={slide}
          onChange={(e) => {
            play(false);
            show(+e.target.value);
          }}
        >
          {pages.map((x, i) => (
            <option key={x.key} value={i}>
              {i + 1} · {builtIn(x.title, pageNames)}
            </option>
          ))}
        </select>
        {![1, 6, 7].includes(page.key) && (
          <select
            aria-label={uiText("演示机位")}
            value={view ?? ""}
            onChange={(e) => {
              play(false);
              setView((e.target.value as CmfView) || undefined);
            }}
          >
            <option value="">{uiText("默认机位")}</option>
            {views.map(([v, t]) => (
              <option key={v} value={v}>
                {uiText(t)}
              </option>
            ))}
          </select>
        )}
        {[0, 3, 5].includes(page.key) && (
          <select
            aria-label={uiText("演示方案")}
            value={id || list[0]?.id}
            onChange={(e) => {
              play(false);
              choose(e.target.value);
            }}
          >
            {list.map((c) => (
              <option key={c.id} value={c.id}>
                {label(c)}
              </option>
            ))}
          </select>
        )}
        <span className="bit-dock-divider" aria-hidden="true" />
        <LanguageButton />
        <MagneticButton variant="outline" className="presentation-exit-btn" onClick={flow.exitPresentation}>
          <X size={15} />
          {uiText("退出")}
        </MagneticButton>
      </nav>
    </div>
  );
}
