import { SideOverlay } from "./SideOverlay.tsx";
import { PlacementInfo } from "./PlacementInfo.tsx";
import { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Expand,
  Layers3,
  RotateCcw,
  X,
} from "lucide-react";
import { StudioStage, strategyFor } from "../StudioStage.tsx";
import { lineup, type FoldEntry } from "../cmf/cmfCatalog.ts";
import { FOLD_NAMES, type CmfView, type ShoeFold } from "../cmf/cmfProject.ts";
import { getLanguage, uiText } from "../i18n.ts";
import { MouldSketch, PaperPlot, PaperStep, degreeLabel } from "./PaperStep.tsx";
import { reference, studyFor, type StudyRecord } from "./registry.ts";

import { Landmarks, ProbeReadout, ProbeTable, SourceMarker } from "./Probe.tsx";
import { foldSpec, paper, miuraDimensions } from "./folds.ts";
import { ocean, viewFor } from "./appearance.ts";
import { story, tr } from "./story.ts";
import p24 from "./reference/p24.jpg";
import p25 from "./reference/p25.jpg";
import p26 from "./reference/p26.jpg";
import p28 from "./reference/p28.jpg";
import p29 from "./reference/p29.jpg";
import p30 from "./reference/p30.jpg";
import w47 from "./reference/p47-w.jpg";
import y47 from "./reference/p47-y.jpg";
import "./study.css";

const illustrations = { 24: p24, 25: p25, 26: p26, 28: p28, 29: p29, 30: p30, 47: w47 };
type Page = keyof typeof illustrations;
function pageLabel(page: Page) {
  return {
    24: tr("分区草图", "Zoning sketch"),
    25: tr("侧视原案", "Side elevation"),
    26: tr("桥脚与尾翼", "Heel study"),
    28: tr("海报原图", "Campaign image"),
    29: tr("多视图", "Orthographic views"),
    30: tr("鞋面与后跟", "Upper and heel"),
    47: tr("折纸母型", "Paper family"),
  }[page];
}
function imageSource(page: Page, family: ShoeFold) {
  return page === 47 && family === "yoshimura" ? y47 : illustrations[page];
}
export function OriginButton({ open }: { open: () => void }) {
  return (
    <button
      type="button"
      className="sa-origins"
      title={tr("查看原稿、折痕动画与三维分区", "See references, animated folds and 3D zones")}
      onClick={open}
    >
      <Layers3 size={17} />
      {tr("原案与推导", "Design origins")}
    </button>
  );
}
export type Selection = { entry: FoldEntry; wide: boolean; zone?: string; view: CmfView };
type Props = {
  initial: ShoeFold;
  wide: boolean;
  close: () => void;
  onDesign: (s: Selection) => void;
};
function studySheet(e: FoldEntry) {
  return { id: e.asset.manifest.revision, asset: e.asset, recipe: ocean(e) };
}
const chapters = () => [
  tr("原稿对照", "Reference"),
  tr("纸样折叠", "Paper fold"),
  tr("分区成型", "Moulding"),
  tr("整鞋装配", "Assembly"),
];
const familyNames: ShoeFold[] = ["waterbomb", "miura", "yoshimura"];
function SourceView({ family, entry, wide }: { family: ShoeFold; entry: FoldEntry; wide: boolean }) {
  const [mark, markPoint] = useState("");
  const [page, show] = useState<Page>(25),
    [zoom, enlarge] = useState(false);
  const [mode, set] = useState<"ref" | "compare" | "new" | "overlay">("ref"),
    [split, slide] = useState(48);
  const [reset, recenter] = useState(0);
  const before = lineup(wide, true).find((f) => f.key === family)!;
  const compare = mode === "compare",
    img = imageSource(page, family);
  const pages: Page[] = family === "miura" ? [24, 25, 26, 28, 29, 30] : [24, 25, 26, 28, 29, 30, 47];
  const text = story(family);
  const tracking = mode === "ref" && page === 25 && family === "waterbomb";
  const poster = mode === "ref" && page === 28;
  const toolbar = (
    <div className="study-options">
      {(["ref", "overlay", "compare", "new"] as const).map((k, i) => (
        <button key={k} aria-pressed={mode === k} onClick={() => set(k)}>
          {
            [
              tr("原稿 + 重建", "Source + model"),
              tr("侧图叠合", "Overlay P.25"),
              tr("旧版 / 新版", "Before / after"),
              tr("只看新款", "New model"),
            ][i]
          }
        </button>
      ))}
      {mode !== "overlay" && (
        <button
          className="study-reset"
          aria-label={tr("复位视图", "Reset camera")}
          onClick={() => recenter((i) => i + 1)}
        >
          <RotateCcw size={16} />
        </button>
      )}
    </div>
  );
  if (mode === "overlay")
    return (
      <SideOverlay toolbar={toolbar} record={studyFor(entry.asset.manifest)!} sheet={studySheet(entry)} />
    );
  return (
    <>
      <div className="study-visual source-visual">
        {toolbar}
        <div className={"source-grid" + (mode === "ref" ? " paired" : "")}>
          {mode === "ref" && (
            <button
              className={"study-figure" + (poster ? " poster" : "")}
              aria-label={tr("放大原图", "Enlarge reference")}
              onClick={() => enlarge(true)}
            >
              <img src={img} alt={pageLabel(page)} />
              {tracking && <SourceMarker id={mark} />}
              <span>
                P.{page} · {pageLabel(page)} <Expand size={14} />
              </span>
            </button>
          )}
          <div className={"study-canvas" + (poster ? " poster" : "")}>
            <StudioStage
              key={mode + page}
              reset={reset}
              study={{ mode: "whole", poster, probe: tracking ? mark : "" }}
              items={compare ? [studySheet(before), studySheet(entry)] : [studySheet(entry)]}
              lighting={poster ? "dark-rim" : "office"}
              view={page === 30 && !compare ? "rear" : "lateral"}
              split={compare ? split : null}
            />
            {compare ? (
              <>
                <i className="study-divider" style={{ left: split + "%" }} />
                <div className="study-tags">
                  <span>6.1 · GH</span>
                  <span>7.0 · {text.status}</span>
                </div>
              </>
            ) : (
              <small>3D · {text.status}</small>
            )}
          </div>
        </div>
        {mode === "ref" ? (
          <div className="study-pages">
            {pages.map((v) => (
              <button title={pageLabel(v)} key={v} aria-pressed={page === v} onClick={() => show(v)}>
                P.{v}
              </button>
            ))}
          </div>
        ) : compare ? (
          <label className="study-compare">
            6.1
            <input
              aria-label={tr("新旧模型分屏", "Before / after split")}
              type="range"
              min="0"
              max="100"
              value={split}
              onChange={(e) => slide(+e.target.value)}
            />
            7.0
          </label>
        ) : (
          <small>{tr("拖动旋转，滚轮缩放", "Drag to orbit, scroll to zoom")}</small>
        )}
        {zoom && (
          <div className="study-zoom" role="group" aria-label={pageLabel(page)}>
            <button
              className="zoom-close"
              aria-label={tr("收起原图", "Close reference")}
              onClick={() => enlarge(false)}
            >
              <X size={20} />
            </button>
            <img src={img} alt={pageLabel(page)} onClick={() => enlarge(false)} />
            <span>
              P.{page} · {pageLabel(page)}　/　
              {tr("安踏 × 同济大学 折纸交流汇报", "ANTA × Tongji · Origami presentation")}
            </span>
          </div>
        )}
      </div>
      <aside className="study-notes">
        <small>{mode === "compare" ? "GH 6.1　→　07" : "SUPER A　/　P.24–30"}</small>
        <h2>{text.title}</h2>
        <p>{mode === "compare" ? text.old : text.source}</p>
        <h3>
          {mode === "compare" ? tr("保留的参照", "Reference basis") : tr("推导边界", "What is inferred")}
        </h3>
        <p>{mode === "compare" ? text.source : text.basis}</p>
        {mode === "compare" ? (
          <button className="study-textlink" onClick={() => set("ref")}>
            {tr("回到原稿", "Return to the source")}
            <ArrowRight size={15} />
          </button>
        ) : (
          <button className="study-textlink" onClick={() => set("compare")}>
            {tr("旧版为什么不同", "Why 6.1 differed")}
            <ArrowRight size={15} />
          </button>
        )}
        {tracking && (
          <Landmarks
            record={studyFor(entry.asset.manifest)!}
            id={mark}
            select={(id) => {
              markPoint(id);
              if (id) recenter((n) => n + 1);
            }}
          />
        )}
        <div className="study-credit">
          {tr(
            "图源《cn折纸交流汇报-安踏&同济大学》节选。",
            "Source excerpts from the ANTA × Tongji origami presentation.",
          )}
        </div>
      </aside>
    </>
  );
}

function PaperNotes({ family }: { family: ShoeFold }) {
  const info = story(family);
  return (
    <aside className="study-notes">
      <small>
        {degreeLabel(family)}　/　{foldSpec[family].degrees}°
      </small>
      <h2>{info.law}</h2>
      <p>{info.motion}</p>
      <div className="study-math">
        <code>{info.formula}</code>
        <p>{info.notation}</p>
      </div>
      <p className="study-footnote">
        {tr(
          "滑动只改变纸样。成鞋使用上方固定角度，再单独裁切、加厚。",
          "Scrubbing moves the paper only. The shoe starts at the angle above, then follows a separate moulding step.",
        )}
      </p>
      <a
        className="study-textlink"
        target="_blank"
        rel="noopener noreferrer"
        href={
          family === "miura"
            ? "https://www-g.eng.cam.ac.uk/advancedstructures/files/pdf/2013GuestD.pdf#page=2"
            : "https://origami.c.u-tokyo.ac.jp/~tachi/cg/rigid-origami-tessellation.pdf#page=11"
        }
      >
        {family === "miura" ? "Schenk & Guest · Fig. 1" : "Tachi · Figs. 9–10"}
        <ArrowUpRight size={14} />
      </a>
    </aside>
  );
}
function ZoneStrip({
  record,
  id,
  choose,
}: {
  record: StudyRecord;
  id: string;
  choose: (id: string) => void;
}) {
  return (
    <div className="study-zones">
      <span>{tr("鞋头", "Toe")}</span>
      <div>
        {[...record.zones].reverse().map((z) => (
          <button
            key={z.id}
            aria-pressed={id === z.id}
            onClick={() => choose(z.id)}
            title={(getLanguage() === "zh" ? z.name : z.en) + " · " + z.x.join("–") + " mm"}
          >
            {z.id}
          </button>
        ))}
      </div>
      <span>{tr("后跟", "Heel")}</span>
    </div>
  );
}
function MouldView({
  measure,
  record,
  id,
  select,
  entry,
}: {
  record: StudyRecord;
  id: string;
  select: (id: string) => void;
  measure: (code: string) => void;
  entry: FoldEntry;
}) {
  const [stage, toggle] = useState<"unit" | "array" | "sole">("array"),
    [reset, recenter] = useState(0);
  const storyData = story(record.family),
    active = record.zones.find((z) => z.id === id)!;
  const name = getLanguage() === "zh" ? active.name : active.en;
  const unit = stage === "unit";
  const raw = paper(record.family);
  const { L, V } = miuraDimensions(foldSpec.miura.degrees);
  const conversion =
    record.family === "waterbomb"
      ? tr(
          "肩宽取半收口与 b 之比的 24%，再按各折心宽度适配。两个横铰点拉到外缘，W00 另延展为后跟尾翼。",
          "Scale each shoulder to 24% of v/b and fit it to the node. Pull the side hinges to its edges. W00 extends into the heel fin.",
        )
      : record.family === "miura"
        ? tr("中排偏移 V/L = ", "Middle row shift V/L = ") +
          (V / L).toFixed(3) +
          tr(
            " 个列距。两列为一组，其中一列上下开窗，再加厚连接两侧。",
            " of a column. Open both panels of one column per pair and connect the mirrored sides.",
          )
        : tr("中排错开半格，局部起伏取弦高 ", "Stagger the middle row by half a step. Use a sag of ") +
          raw.height.toFixed(2) +
          tr(
            " mm。两排交替冲孔，裁到桥脚或鞋头时只保留末端半格。",
            " mm. Alternate the cutouts and truncate each band at the boundary.",
          );
  return (
    <>
      <div className="study-visual mould-visual">
        <div className="study-options">
          <button aria-pressed={unit} onClick={() => toggle("unit")}>
            {tr("单元对照", "Cell study")}
          </button>
          <button aria-pressed={stage === "array"} onClick={() => toggle("array")}>
            {tr("折胞与桥", "Core + bridge")}
          </button>
          <button aria-pressed={stage === "sole"} onClick={() => toggle("sole")}>
            {tr("加承托层", "Add rails")}
          </button>
          <button
            className="study-reset"
            aria-label={tr("复位视图", "Reset camera")}
            onClick={() => recenter((i) => i + 1)}
          >
            <RotateCcw size={16} />
          </button>
        </div>
        {!unit && (
          <div className="study-mold-row">
            <MouldSketch family={record.family} />
            <p>{storyData.form}</p>
          </div>
        )}
        <div className={unit ? "study-unit" : "study-band"}>
          {unit && (
            <>
              <div>
                <span>{tr("折叠纸样", "Folded paper")}</span>
                <PaperPlot
                  label={storyData.law}
                  net={raw}
                  folded
                  hover={-1}
                  setHover={() => {}}
                  angle={-23}
                  pitch={-27}
                />
              </div>
              <ArrowRight size={18} />
              <div>
                <span>{tr("取形与裁切", "Trim + shape")}</span>
                <MouldSketch family={record.family} zone={id} />
              </div>
              <ArrowRight size={18} />
            </>
          )}
          <div className="study-canvas">
            <StudioStage
              items={[studySheet(entry)]}
              reset={reset}
              study={{ mode: stage, zone: id }}
              view="lateral"
              lighting="office"
              pick={(_i, _region, _x, _y, f) => {
                if (f && record.zones.some((z) => z.feature === f)) select(f.toUpperCase());
              }}
            />
            {unit && <small>GLB　/　{id}</small>}
          </div>
        </div>
        {unit && (
          <div className="study-mold-row">
            <p>{conversion}</p>
          </div>
        )}
        <ZoneStrip record={record} id={id} choose={select} />
        <div className="study-zone-readout">
          <strong>
            {id}　{name}
          </strong>
          <span>
            {tr("距后跟", "From heel")} {active.x.join("–")} mm　·　{active.count} {tr("面", "faces")}
          </span>
        </div>
      </div>
      <aside className="study-notes">
        <small>
          {tr("模压形态推演", "Mould study")}　/　{foldSpec[record.family].degrees}°
        </small>
        <h2>{storyData.cut}</h2>
        <p>{storyData.placement}</p>
        <PlacementInfo record={record} id={id} measure={measure} />
        <h3>{tr("怎样核对", "How to read the model")}</h3>
        <p>
          {unit
            ? tr(
                "切换编号，旋转查看右侧从整鞋中抽出的着色网格。孔壁、连接体与 A 桥单独分区，此处不显示。",
                "Select a code. Rotate the actual paint mesh isolated from the shoe. Throat walls, connectors and the A-bridge have separate regions and are hidden.",
              )
            : tr(
                "点击下方编号或直接点折面。青色显示实际的独立着色范围，读数来自该分区网格。",
                "Choose a code or click a facet. Teal marks its actual paint region. Dimensions come from that mesh.",
              )}
        </p>
        <p className="study-footnote">
          {tr(
            "按约 280 mm 鞋长估算布置。裁切、压痕、开窗会改变边长与拓扑。",
            "Layout assumes a 280 mm last. Trimming, impressions and apertures change lengths and topology.",
          )}
        </p>
        <details>
          <summary>{tr("网格对应", "Mesh mapping")}</summary>
          <code>
            cmf_midsole_folds
            <br />
            {active.id} · [{active.first}, {active.first + active.count})<br />
            {record.sha256.slice(0, 16)}
          </code>
        </details>
      </aside>
    </>
  );
}
function AssemblyView({
  initialProbe,
  entry,
  record,
  wide,
  changeWide,
  view,
  change,
}: {
  entry: FoldEntry;
  record: StudyRecord;
  wide: boolean;
  initialProbe: string;
  changeWide: (v: boolean) => void;
  view: CmfView;
  change: (v: CmfView) => void;
}) {
  const [gap, setGap] = useState(initialProbe ? 0 : 55),
    [reset, recenter] = useState(0),
    [poster, setPoster] = useState(false);
  const info = story(entry.key);
  const [id, select] = useState(initialProbe);
  const probe = record.probes.find((p) => p.id === id);
  const inspect = (code: string) => {
    select(code);
    setGap(0);
    setPoster(false);
    change("lateral");
    recenter((n) => n + 1);
  };
  const options = [
    ["oblique", tr("斜侧", "Angle")],
    ["lateral", tr("侧面", "Side")],
    ["rear", tr("后斜", "Heel")],
    ["top", tr("俯视", "Top")],
    ["bottom", tr("底视", "Sole")],
    ["section", tr("剖面", "Section")],
  ] as const;
  return (
    <>
      <div className="study-visual assembly-visual">
        <div className="study-options">
          {options.map(([v, name]) => (
            <button
              key={v}
              aria-pressed={!poster && !probe && view === v}
              onClick={() => {
                select("");
                setPoster(false);
                change(v);
                recenter((n) => n + 1);
              }}
            >
              {name}
            </button>
          ))}
          <button
            aria-pressed={poster}
            onClick={() => {
              select("");
              change("lateral");
              setGap(0);
              setPoster(true);
              recenter((n) => n + 1);
            }}
          >
            P.28
          </button>
          <button aria-pressed={!!probe} onClick={() => inspect(probe ? "" : record.probes[0].id)}>
            {tr("量测", "Measure")}
          </button>
        </div>
        <div className={"study-canvas" + (poster ? " poster" : "")}>
          <StudioStage
            key={entry.asset.manifest.revision}
            items={[studySheet(entry)]}
            study={{ mode: gap ? "exploded" : "whole", poster, separation: gap / 100, probe: probe?.id }}
            view={view}
            reset={reset}
            lighting={poster ? "dark-rim" : "office"}
          />
        </div>
        {probe ? (
          <ProbeReadout probe={probe} />
        ) : (
          <div className="study-scrub">
            <button
              onClick={() => {
                setGap(gap ? 0 : 75);
                setPoster(false);
              }}
            >
              {gap ? tr("合拢", "Assemble") : tr("分解", "Explode")}
            </button>
            <label>
              {tr("分解距离", "Separation")}
              <input
                type="range"
                aria-label={tr("分解距离", "Separation")}
                value={gap}
                min="0"
                max="100"
                onChange={(e) => {
                  setPoster(false);
                  setGap(+e.target.value);
                }}
              />
            </label>
            <output>{gap}%</output>
            <button
              aria-label={tr("复位视图", "Reset camera")}
              onClick={() => {
                setPoster(false);
                change("oblique");
                recenter((n) => n + 1);
              }}
            >
              <RotateCcw size={16} />
            </button>
          </div>
        )}
      </div>
      <aside key={probe ? "measure" : "model"} className="study-notes">
        {record.family === "waterbomb" && (
          <div className="study-throat">
            <h3>{tr("后掌孔喉 · 设计值", "Rear throat · design value")}</h3>
            <div>
              {[false, true].map((w) => (
                <button
                  key={+w}
                  aria-pressed={wide === w}
                  onClick={() => {
                    changeWide(w);
                    if (probe) inspect("H1");
                  }}
                >
                  {w ? "1.12×" : "1.00×"} · {w ? "9.184" : "8.200"} mm
                </button>
              ))}
            </div>
          </div>
        )}
        {probe ? (
          <ProbeTable record={record} id={probe.id} select={inspect} />
        ) : (
          <>
            <small>{tr("装配示意", "Assembly study")}　/　07</small>
            <h2>{tr("从折胞到整鞋", "From core to shoe")}</h2>
            <p>{info.assembly}</p>

            <h3>{tr("样件核对", "Sample checks")}</h3>
            <p>{info.test}</p>
            <details>
              <summary>{tr("几何记录", "Geometry record")}</summary>
              <code>
                {record.revision}
                <br />
                GLB · {record.sha256.slice(0, 16)}
                <br />
                PDF · {reference.sha256.slice(0, 16)}
                <br />
                {tr("生成脚本", "Build")} · {record.sourceHash.slice(0, 16)}
                <br />
                {tr("纸样", "Pattern")} · {record.paperSha.slice(0, 16)}
              </code>
            </details>
          </>
        )}
      </aside>
    </>
  );
}

export function Origins({ initial, wide: initialWide, close, onDesign }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [index, jump] = useState(0),
    [family, changeFamily] = useState(initial),
    [wide, changeWide] = useState(initialWide);
  const [zone, select] = useState(""),
    [view, changeView] = useState<CmfView>("oblique");
  const entry = lineup(wide).find((e) => e.key === family)!,
    record = studyFor(entry.asset.manifest)!;
  const active =
    zone || record.zones.find((z) => z.feature === strategyFor(entry).feature)?.id || record.zones[0].id;
  useLayoutEffect(() => {
    const win = ref.current!;
    win.showModal();
    return () => win.close();
  }, []);
  const [probeCode, setProbeCode] = useState("");
  const go = (i: number, code = "") => {
    setProbeCode(code);
    if (code) changeView("lateral");
    jump(i);
    ref.current?.querySelector(".study-body")?.scrollTo(0, 0);
  };
  return (
    <dialog
      className="sa-investigate"
      ref={ref}
      aria-label={tr("原案与推导", "Design origins")}
      onCancel={(e) => {
        e.preventDefault();
        const zoom = ref.current?.querySelector<HTMLButtonElement>(".zoom-close");
        if (zoom) zoom.click();
        else close();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (
          ref.current?.querySelector(".zoom-close") ||
          (e.target as HTMLElement).matches("input,select,summary")
        )
          return;
        if (e.key === "ArrowLeft") go(Math.max(0, index - 1));
        if (e.key === "ArrowRight") go(Math.min(3, index + 1));
      }}
    >
      <div className="study-window">
        <div className="study-bar">
          <div className="study-wordmark">
            <Layers3 size={20} /> {tr("原案与推导", "Design origins")}
          </div>
          <label className="study-family">
            <select
              aria-label={tr("推导构型", "Fold family")}
              value={family}
              onChange={(e) => {
                select("");
                setProbeCode("");
                changeFamily(e.target.value as ShoeFold);
              }}
            >
              {familyNames.map((f) => (
                <option value={f} key={f}>
                  {uiText(FOLD_NAMES[f])}
                </option>
              ))}
            </select>
            <ChevronDown size={16} />
          </label>
          <span className="study-badge">{story(family).status}</span>
          <button aria-label={tr("关闭推导", "Close design origins")} onClick={close}>
            <X size={22} />
          </button>
        </div>
        <nav aria-label={tr("推导步骤", "Derivation steps")}>
          {chapters().map((v, i) => (
            <button key={i} aria-current={index === i ? "step" : undefined} onClick={() => go(i)}>
              <span>0{i + 1}</span>
              {v}
            </button>
          ))}
        </nav>
        <section className="study-body" key={family + index}>
          {index === 0 ? (
            <SourceView family={family} entry={entry} wide={wide} />
          ) : index === 1 ? (
            <>
              <PaperStep family={family} />
              <PaperNotes family={family} />
            </>
          ) : index === 2 ? (
            <MouldView
              measure={(code) => go(3, code)}
              record={record}
              id={active}
              select={select}
              entry={entry}
            />
          ) : (
            <AssemblyView
              initialProbe={probeCode}
              entry={entry}
              record={record}
              view={view}
              change={changeView}
              wide={wide}
              changeWide={changeWide}
            />
          )}
        </section>
        <div className="study-actions">
          <button disabled={index === 0} onClick={() => go(index - 1)}>
            <ArrowLeft size={16} />
            {tr("上一步", "Back")}
          </button>
          <span>
            {tr("形态研究 · 性能与工艺待实样验证", "Form study · performance and processes require samples")}
          </span>
          {index === 2 && (
            <button
              className="study-textlink"
              onClick={() =>
                onDesign({
                  entry,
                  zone: active.toLowerCase(),
                  view: viewFor(active.toLowerCase(), "lateral"),
                  wide,
                })
              }
            >
              {tr("定位到", "Focus")} {active}
            </button>
          )}
          <button
            className="study-next"
            onClick={() => (index === 3 ? onDesign({ entry, wide, view }) : go(index + 1))}
          >
            {index === 3 ? tr("进入 CMF 设计", "Open CMF Design") : chapters()[index + 1]}
            <ArrowRight size={17} />
          </button>
        </div>
      </div>
    </dialog>
  );
}
