import { useRef, useState, type ReactNode } from "react";
import {
  Eye,
  EyeOff,
  FolderOpen,
  Layers3,
  Upload,
  ScanLine,
  Grid3X3,
  Move,
  FlipHorizontal2,
  Trash2,
  RotateCw,
  Focus,
  SquareDashed,
  ArrowLeftRight,
  Waves,
  Ruler,
  PencilRuler,
  Spline,
  Crosshair,
} from "lucide-react";
import { aboutPixel, type Change, type Layer, type Plate, type Sheet, type Tool } from "./model.ts";
import { views, type View } from "./geometry.ts";
import { tr, viewName, type Model } from "./work.ts";
import { Icon, Num } from "./controls.tsx";

type Props = {
  sheet: Sheet;
  change: Change;
  view: View;
  setView: (v: View) => void;
  model: Model;
  tool: Tool;
  setTool: (v: Tool) => void;
  open: (f: File) => void;
  demo: () => void;
  original: () => void;
  focusPlate: () => void;
  resetPlate: () => void;
  focus: string;
  probeActive: boolean;
  pick: (z: string, isProbe?: boolean) => void;
  markAt: (id: string) => void;
  comparing: boolean;
  compare: () => void;
  busy: boolean;
  checks: () => void;
};
export function Layers(o: Props) {
  const {
    sheet,
    change,
    tool,
    view,
    model: { record },
    focus,
    pick,
  } = o;
  const p = sheet.plates[view];
  const input = useRef<HTMLInputElement>(null);
  const [details, setDetails] = useState(false);
  function layer(key: Layer, label: string, icon: ReactNode) {
    const active = sheet.layers[key];
    return (
      <button
        key={key}
        className="eg-layer"
        aria-pressed={active}
        onClick={() => {
          change({ layers: { ...sheet.layers, [key]: !active } });
          if (key === "base") o.setTool("select");
        }}
      >
        {icon}
        <span>{label}</span>
        {active ? <Eye size={16} /> : <EyeOff size={16} />}
      </button>
    );
  }
  function patch(data: Partial<Plate>) {
    if (!p) return;
    change({ plates: { ...sheet.plates, [view]: { ...p, ...data } } });
  }
  function about(data: Partial<Plate>) {
    if (p) patch(aboutPixel(p, [p.w / 2, p.h / 2], data));
  }
  function activate(t: Tool) {
    if (!sheet.layers.base || !sheet.layers.datum)
      change({ layers: { ...sheet.layers, base: true, datum: true } });
    o.setTool(tool === t ? "select" : t);
  }
  return (
    <>
      <section>
        <h2>
          <Layers3 size={17} />
          {tr("图层", "Layers")}
        </h2>
        <details open>
          <summary>
            <FolderOpen />
            {tr("工程线", "Geometry")}
          </summary>
          {layer("outline", tr("外轮廓", "Outlines"), <Spline />)}
          {layer("detail", tr("结构线", "Creases"), <Waves />)}
          {layer("upper", tr("鞋面线稿", "Upper"), <SquareDashed />)}
        </details>
        <details open>
          <summary>
            <FolderOpen />
            {tr("剖切与标注", "Sections & notes")}
          </summary>
          {layer("cuts", tr("剖切线", "Cut lines") + "  C / E", <ScanLine />)}
          {layer("marks", tr("尺寸和批注", "Dimensions & notes"), <Ruler />)}
        </details>
        <details open>
          <summary>
            <FolderOpen />
            {tr("辅助", "Guides")}
          </summary>
          {layer("grid", tr("网格", "Grid") + "  ·  10 mm", <Grid3X3 />)}
          {layer("datum", tr("基准线", "Datums"), <Crosshair />)}
          {(sheet.plates.outer?.keel || sheet.plates.inner?.keel) &&
            layer("keel", tr("龙骨线", "Last bottom"), <Spline />)}
          {p && layer("base", tr("显示底图", "Underlays"), <Layers3 />)}
        </details>
        <button className="eg-link eg-check-open" onClick={o.checks}>
          <PencilRuler size={15} />
          {tr("龙骨线与尺寸校核", "Last & dimensions")}
        </button>
      </section>
      <section className="eg-base">
        <div className="eg-title">
          <h2>{tr("底图", "Underlay")}</h2>
          <input
            hidden
            ref={input}
            type="file"
            accept=".pdf,.svg,.png,.jpg,.jpeg,.webp"
            aria-label={tr("选择底图", "Select underlay")}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) o.open(f);
            }}
          />
          <button className="eg-outline" disabled={o.busy} onClick={() => input.current?.click()}>
            <Upload size={14} />
            {p ? tr("更换", "Replace") : tr("导入底图", "Import")}
          </button>
        </div>
        <div className="eg-switch" role="group" aria-label={tr("底图所在视图", "Underlay view")}>
          {views.map((v) => (
            <button key={v} onClick={() => o.setView(v)} aria-pressed={v === view}>
              {viewName(v)}
              {sheet.plates[v] && <i />}
            </button>
          ))}
        </div>
        {!p ? (
          <>
            <p className="eg-muted">{tr("支持 PDF、SVG、PNG 和 JPG。", "PDF, SVG, PNG and JPG.")}</p>
            {record.family === "waterbomb" && view === "outer" && (
              <div>
                <button className="eg-link" disabled={o.busy} onClick={o.original}>
                  <Layers3 size={14} />
                  {tr("叠合水雷折原稿 P.25", "Overlay original P.25")}
                </button>
              </div>
            )}
            <button className="eg-link" disabled={o.busy} onClick={o.demo}>
              <PencilRuler size={14} />
              {tr("载入校准示例", "Try a calibrated example")}
            </button>
          </>
        ) : (
          <>
            <div className="eg-title">
              <span className="eg-truncate" title={p.name}>
                {p.example ? tr("模型校准示例", "Model example") : p.name}
              </span>
              <Icon
                title={tr("移除底图", "Remove underlay")}
                action={() => {
                  const plates = { ...sheet.plates };
                  delete plates[view];
                  change({ plates });
                  o.setTool("select");
                }}
              >
                <Trash2 size={14} />
              </Icon>
            </div>
            <label className="eg-slide">
              {tr("不透明度", "Opacity")}
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={Math.round(p.opacity * 100)}
                onChange={(e) => patch({ opacity: +e.target.value / 100 })}
              />
              <b>{Math.round(p.opacity * 100)}%</b>
            </label>
            <p className={p.calibration ? "eg-ok" : "eg-warn"}>
              {p.calibration
                ? tr("已校准", "Calibrated") + " · " + p.calibration.mm + " mm"
                : p.original
                  ? tr("原稿估读，导出时隐藏", "Estimated · excluded from export")
                  : tr("比例未校准，导出时隐藏", "Uncalibrated · excluded from export")}
            </p>
            <div className="eg-row">
              <button
                className="eg-outline"
                aria-pressed={tool === "calibrate"}
                onClick={() => activate("calibrate")}
              >
                {tr("两点校准", "Calibrate")}
              </button>
              <Icon
                title={tr("平移底图", "Move underlay")}
                pressed={tool === "move"}
                action={() => activate("move")}
              >
                <Move size={16} />
              </Icon>
              <Icon title={tr("查看完整底图", "Fit underlay")} action={o.focusPlate}>
                <Focus size={16} />
              </Icon>
              <Icon title={tr("水平翻转", "Flip horizontally")} action={() => about({ flip: !p.flip })}>
                <FlipHorizontal2 size={16} />
              </Icon>
            </div>
            <div className="eg-row eg-align">
              {(["heel", "toe", "ground"] as const).map((t, i) => (
                <button className="eg-outline" aria-pressed={tool === t} key={t} onClick={() => activate(t)}>
                  {
                    [
                      tr("后跟", "Heel"),
                      tr("鞋头", "Toe"),
                      view === "bottom" ? tr("中线", "Axis") : tr("地面", "Ground"),
                    ][i]
                  }
                </button>
              ))}
            </div>
            {view !== "bottom" && p.calibration && (
              <div className="eg-row">
                <button className="eg-link" aria-pressed={tool === "keel"} onClick={() => activate("keel")}>
                  <Spline size={14} />
                  {tr("描龙骨线", "Trace last")} {p.keel?.length || ""}
                </button>
                {!!p.keel?.length && (
                  <Icon title={tr("清除此侧龙骨线", "Clear trace")} action={() => patch({ keel: undefined })}>
                    <Trash2 size={14} />
                  </Icon>
                )}
              </div>
            )}
            <details open={details} onToggle={(e) => setDetails(e.currentTarget.open)}>
              <summary>{tr("微调位置与角度", "Position & rotation")}</summary>
              <div className="eg-fields">
                {(["x", "y"] as const).map((k) => (
                  <label key={k}>
                    {k.toUpperCase()} (mm)
                    <Num
                      label={"Offset " + k}
                      min={-99999}
                      max={99999}
                      value={p[k]}
                      onValue={(v) => patch({ [k]: v })}
                    />
                  </label>
                ))}
                <label>
                  {tr("角度", "Rotation")} °
                  <Num
                    label={tr("角度", "Rotation")}
                    min={-360}
                    max={360}
                    value={p.angle}
                    onValue={(a) => about({ angle: a })}
                  />
                </label>
                <label>
                  {tr("图宽", "Width")} mm
                  <Num
                    label={tr("图宽", "Width")}
                    min={0.1}
                    max={10000}
                    value={p.scale * p.w}
                    onValue={(w) => about({ scale: w / p.w, calibration: undefined })}
                  />
                </label>
              </div>
              <button className="eg-link" onClick={o.resetPlate}>
                <RotateCw size={14} />
                {tr("重置底图与比例", "Reset placement and scale")}
              </button>
            </details>
          </>
        )}
      </section>
      <section className="eg-ids">
        <div className="eg-title">
          <h2>{tr("孔位与折心", "Apertures & folds")}</h2>
          <small>mm</small>
        </div>
        {record.family === "waterbomb" && (
          <button className="eg-compare" aria-pressed={o.comparing} onClick={o.compare}>
            <ArrowLeftRight size={14} />
            {tr("标准与放宽叠图", "Compare openings")}
          </button>
        )}
        {o.comparing && (
          <p className="eg-muted">
            {tr("棕线为对照版，差值按放宽减标准。", "Ochre is the other version. Δ = wide minus standard.")}
          </p>
        )}
        <div className="eg-probes eg-cols">
          <span>ID</span>
          <span>X</span>
          <span>{tr("净高", "Clear")}</span>
        </div>
        {record.probes.map((r) => (
          <button
            key={r.id}
            className="eg-probes"
            onClick={() => pick(r.id, true)}
            aria-pressed={o.probeActive && focus === r.id}
          >
            <b>{r.id}</b>
            <span>{r.x}</span>
            <span>{r.height.toFixed(3)}</span>
          </button>
        ))}
        <p className="eg-muted">{tr("局部测线，模型未受载。", "Local rays, unloaded model.")}</p>
        <div className="eg-zones">
          {record.zones.map((z) => (
            <button
              key={z.id}
              aria-pressed={!o.probeActive && focus === z.id}
              onClick={() => pick(z.id)}
              title={tr(z.name, z.en)}
            >
              {z.id}
            </button>
          ))}
        </div>
        {focus && (
          <button className="eg-link" onClick={() => o.markAt(focus)}>
            <PencilRuler size={14} />
            {tr("批注", "Annotate")} {focus}
          </button>
        )}
      </section>
    </>
  );
}
