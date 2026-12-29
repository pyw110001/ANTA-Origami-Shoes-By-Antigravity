import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Box,
  Check,
  ChevronDown,
  CircleHelp,
  Download,
  FileCode2,
  FileText,
  FolderOpen,
  History,
  Layers3,
  ScanLine,
  Save,
  X,
} from "lucide-react";
import { getLanguage, setLanguage } from "../i18n.ts";
import { initialProject } from "../review.ts";
import { workingProject } from "../portfolio.ts";
import { download } from "../files.ts";
import type { CmfAsset, CmfProject, VariantId } from "../cmf/cmfProject.ts";
import {
  baseline,
  clamp,
  slice,
  stationX,
  stations,
  views,
  type Station,
  type V2,
  type View,
} from "./geometry.ts";
import {
  calibrate,
  freezeVersion,
  fresh,
  maxFile,
  newUndo,
  parseSheet,
  platePoint,
  revLabel,
  signed,
  step,
  update,
  type Change,
  type Mark,
  type Plate,
  type Sheet,
  type Tool,
  type Undo,
} from "./model.ts";
import { modelById, modelName, options, tr, useDrawing, viewName } from "./work.ts";
import { example, originalPlate, fitPlate, rasterFile } from "./reference.ts";
import { Layers } from "./Layers.tsx";
import { InspectionPanel } from "./InspectionPanel.tsx";
import { Preview } from "./Preview.tsx";
import { HistoryPanel, MarkEditor, Notes } from "./Review.tsx";
import { DrawingBoard, fit, focusRow, type Frame } from "./DrawingBoard.tsx";
import { Icon, Modal, SectionCard } from "./controls.tsx";
import type { readPdf } from "./pdfImport.ts";
import "./engineering.css";

interface Props {
  entry: { asset: CmfAsset; variant: VariantId; zone: string };
  library: Record<string, CmfProject>;
  documents: Map<string, Undo>;
  close: () => void;
}
type PdfSource = Awaited<ReturnType<typeof readPdf>>;
type Dialog = "history" | "export" | "help" | "calibration" | "pdf" | "replace" | "legacy" | "checks" | Station;
const safeFile = (s: string) => s.replace(/[\\/:?*"<>|\r\n]/g, "-").slice(0, 90);
const today = () => new Date().toLocaleDateString("sv-SE");
function bundledSheet() {
  const source = document.getElementById("engineering-example")?.textContent;
  if (!source) return;
  try {
    return parseSheet(
      source,
      options.map((o) => o.record),
    );
  } catch {
    return;
  }
}
export default function Engineering({ entry, library, documents, close }: Props) {
  const start = modelById(entry.asset.manifest.sha256);
  const [id, setId] = useState((start ?? options[0]).record.sha256);
  const model = modelById(id);
  const { record } = model;
  const [pilot] = useState(bundledSheet);
  const [history, setHistory] = useState<Undo>(
    () => documents.get(id) ?? newUndo(pilot?.sha256 === id ? pilot : fresh(record)),
  );
  const sheet = history.now;
  const [tool, setToolState] = useState<Tool>("select");
  const [view, setViewState] = useState<View>("outer");
  const [focus, setFocus] = useState(
    record.zones.find((z) => entry.zone === z.feature || entry.zone === z.id)?.id ?? "",
  );
  const [probeActive, setProbeActive] = useState(false);
  const [frame, setFrame] = useState<Frame>(fit);
  const [dialog, setDialog] = useState<Dialog | undefined>(start ? undefined : "legacy");
  const [edit, setEdit] = useState<Mark>();
  const [incoming, setIncoming] = useState<Sheet>();
  const [compare, setCompare] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [mobile, setMobile] = useState<"left" | "right" | "">("");
  const [points, setPoints] = useState<[V2, V2]>();
  const [mm, setMm] = useState("");
  const [pdf, setPdf] = useState<PdfSource>();
  const [page, setPage] = useState(1);
  const [includePlates, setIncludePlates] = useState(false);
  const [includePhotos, setIncludePhotos] = useState(false);
  const openFile = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const { data, error } = useDrawing(model);
  const { data: other } = useDrawing(
    compare && record.family === "waterbomb" ? options[record.wide ? 0 : 1] : undefined,
  );
  const sections = useMemo(
    () => (data ? { C: slice(data.parts, sheet.cuts.C), E: slice(data.parts, sheet.cuts.E) } : undefined),
    [data, sheet.cuts],
  );
  const recipe = library[id];
  const palette = useMemo(
    () => (recipe ?? workingProject(initialProject(model.asset))).variants[entry.variant],
    [recipe, model, entry.variant],
  );
  const filename = safeFile(
    [sheet.title, record.family + (record.wide ? "-112" : ""), revLabel(sheet.rev)].join("-"),
  );
  const dirty =
    !!Array.from(documents.entries()).some(([k, h]) => k !== id && h.saved !== h.now) ||
    sheet !== history.saved;
  const selectedPlate = sheet.plates[view];
  const change: Change = (patch, merge = false) => setHistory((h) => update(h, patch, merge));
  useLayoutEffect(() => {
    documents.set(id, history);
  }, [documents, id, history]);
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(""), 4500);
    return () => clearTimeout(t);
  }, [message]);
  useEffect(
    () => () => {
      if (pdf) void pdf.close();
    },
    [pdf],
  );
  function setTool(t: Tool) {
    setToolState(t);
    if (t !== "select") setMobile("");
    if (t === "move" && !sheet.layers.base) change({ layers: { ...sheet.layers, base: true } });
  }
  function setView(v: View) {
    setViewState(v);
    setTool("select");
  }
  function reset() {
    setView("outer");
    setFrame(fit);
    setFocus("");
    setCompare(false);
    setDialog(undefined);
    setEdit(undefined);
    setIncoming(undefined);
    setMobile("");
    setMessage("");
  }
  function choose(nextId: string, loaded?: Sheet) {
    setHistory(loaded ? newUndo(loaded) : (documents.get(nextId) ?? newUndo(fresh(modelById(nextId).record))));
    setId(nextId);
    reset();
  }
  const undo = (redo = false) => {
    setTool("select");
    setHistory((h) => step(h, redo));
  };
  function save() {
    const json = JSON.stringify(sheet);
    if (new Blob([json]).size > maxFile) {
      setMessage(tr("文件超过 96 MB，请减少底图或照片。", "Over 96 MB. Reduce image attachments."));
      return;
    }
    download(filename + ".engineering.json", json, "application/json");
    setHistory((h) => ({ ...h, saved: sheet }));
    setMessage(tr("已导出当前鞋型的工程存档", "Current model project exported"));
  }
  async function restore(f: File) {
    setBusy(tr("校验工程存档", "Checking project"));
    try {
      if (f.size > maxFile) throw Error("size");
      const doc = parseSheet(
        await f.text(),
        options.map((o) => o.record),
      );
      for (const bg of Object.values(doc.plates)) {
        const img = new Image();
        img.src = bg.url;
        await img.decode();
        if (img.naturalWidth !== bg.w || img.naturalHeight !== bg.h) throw Error("image");
      }
      const previous = documents.get(doc.sha256);
      if (previous && previous.saved !== previous.now) {
        setIncoming(doc);
        setDialog("replace");
      } else choose(doc.sha256, doc);
    } catch (e) {
      setMessage(
        e instanceof Error && e.message === "size"
          ? tr("工程超过 96 MB", "Project exceeds 96 MB")
          : tr(
              "无法打开。请选择匹配 7.1 模型的工程 JSON。",
              "Use a valid 7.1 engineering JSON for a registered model.",
            ),
      );
    } finally {
      setBusy("");
    }
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        dialog ||
        edit ||
        busy ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      if (e.ctrlKey || e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === "z" || key === "y") {
          e.preventDefault();
          undo(e.shiftKey || key === "y");
        }
        if (key === "s") {
          e.preventDefault();
          save();
        }
      } else if (e.key === "Escape") {
        setMobile("");
        setTool("select");
        setFocus("");
      } else if (e.key === "0") setFrame(fit);
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  function pick(z: string, isProbe = false) {
    if (focus === z && probeActive === isProbe) {
      setFocus("");
      return;
    }
    setFocus(z);
    setProbeActive(isProbe);
    setTool("select");
    const probe = isProbe ? record.probes.find((p) => p.id === z) : undefined;
    const zone = isProbe ? undefined : record.zones.find((r) => r.id === z);
    const x = probe?.x ?? (zone ? (zone.x[0] + zone.x[1]) / 2 : 0);
    const k = x < 130 ? "E" : "C";
    const value = stationX(k, x);
    if (sheet.cuts[k] !== value) change({ cuts: { ...sheet.cuts, [k]: value } });
    setMessage(
      z +
        "  ·  " +
        (zone
          ? tr(zone.name, zone.en)
          : tr("局部净高", "Local clearance") + " " + probe?.height.toFixed(3) + " mm") +
        "  ·  " +
        k +
        " = " +
        value +
        " mm",
    );
  }
  function markAt(z: string) {
    const probe = probeActive ? record.probes.find((p) => p.id === z) : undefined;
    const zone = record.zones.find((r) => r.id === z);
    const x = probe?.x ?? (zone ? (zone.x[0] + zone.x[1]) / 2 : 0);
    const row = view === "bottom" ? "outer" : view;
    setEdit({
      id: sheet.nextId,
      at: [280 - x, -(probe?.y ?? (x < 130 ? 22 : 16))],
      view: row,
      region: z,
      body: "",
      status: "open",
    });
  }
  function applyMark(m: Mark) {
    if (sheet.marks.length >= 500 && m.id === sheet.nextId) {
      setMessage(tr("每份图纸最多 500 条", "Limit of 500 marks per drawing"));
      return;
    }
    const marks = sheet.marks.some((a) => a.id === m.id)
      ? sheet.marks.map((a) => (a.id === m.id ? m : a))
      : [...sheet.marks, m];
    change({ marks, nextId: Math.max(sheet.nextId, m.id + 1), layers: { ...sheet.layers, marks: true } });
    setEdit(undefined);
    setTool("select");
  }
  function install(p: Plate, original = false) {
    change({ plates: { ...sheet.plates, [view]: p }, layers: { ...sheet.layers, base: true, datum: true } });
    setFrame(focusRow(view));
    setToolState(p.calibration || original ? "select" : "move");
    if (original) {
      setMessage(
        tr("P.25 按 280 mm 设计基准估读，未作工程校准。", "P.25 is estimated from the 280 mm design length."),
      );
      return;
    }
    setMessage(
      p.example
        ? tr("蓝线为本模型示例，64.5 mm 仅为校准尺。", "Blue model example · 64.5 mm is a test ruler.")
        : tr("移动底图后，使用两点校准确定比例。", "Position the underlay and calibrate with two points."),
    );
  }
  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setMessage("");
    try {
      await action();
    } catch (e) {
      console.error(e);
      setMessage(
        e instanceof Error && e.message === "size"
          ? tr("源文件或像素过大，请裁切后再试。", "File or image too large. Crop and retry.")
          : label + tr("失败，请检查文件或重试。", " failed. Check the file and retry."),
      );
    } finally {
      setBusy("");
    }
  }
  function importSource(file: File) {
    void run(tr("导入底图", "Import underlay"), async () => {
      if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
        const reader = await (await import("./pdfImport.ts")).readPdf(file);
        if (reader.count > 1) {
          setPdf(reader);
          setPage(1);
          setDialog("pdf");
        } else {
          try {
            install(fitPlate(await reader.render(1), view));
          } finally {
            await reader.close();
          }
        }
      } else install(fitPlate(await rasterFile(file), view));
    });
  }
  function focusPlate() {
    const p = selectedPlate;
    if (!p) return;
    const mid = platePoint(p, [p.w / 2, p.h / 2]);
    const s = Math.abs(Math.sin((p.angle * Math.PI) / 180)),
      c = Math.abs(Math.cos((p.angle * Math.PI) / 180));
    setFrame({
      center: [mid[0], mid[1] + baseline[view]],
      zoom: clamp(
        Math.min(340 / (p.scale * (p.w * c + p.h * s)), 423 / (p.scale * (p.h * c + p.w * s))),
        0.32,
        5,
      ),
    });
    setTool("move");
  }
  function exportFile(format: "svg" | "pdf") {
    if (!data || !sections) return;
    setDialog(undefined);
    void run(tr("生成图纸", "Export drawing"), async () => {
      const { exportReview } = await import("./output.ts");
      await exportReview(
        {
          sheet,
          record,
          sections,
          drawing: data.drawing,
          includePhotos,
          includePlates,
          date: today(),
          filename,
        },
        format,
      );
      setMessage(format.toUpperCase() + tr(" 图纸已生成", " exported"));
    });
  }
  const probe = probeActive ? record.probes.find((p) => p.id === focus) : undefined;
  const altProbe =
    record.family === "waterbomb"
      ? options[record.wide ? 0 : 1].record.probes.find((p) => p.id === focus)
      : undefined;
  const delta = probe && altProbe ? (probe.height - altProbe.height) * (record.wide ? 1 : -1) : undefined;
  const noDialog = () => {
    setDialog(undefined);
    setPdf(undefined);
    setIncoming(undefined);
    setTool("select");
  };
  const nBase = Object.values(sheet.plates).filter((p) => p.calibration).length;
  const hasPhotos = sheet.marks.some((m) => m.photo);
  const setX = (k: Station, n: number) => change({ cuts: { ...sheet.cuts, [k]: stationX(k, n) } });
  return (
    <div
      className="eg"
      ref={root}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={tr("工程评审", "Engineering review")}
      data-mobile={mobile}
    >
      <header className="eg-head">
        <strong className="eg-brand">SUPER A</strong>
        <div className="eg-project">
          <h1>{tr("工程评审", "Engineering review")}</h1>
          <span>/</span>
          <label>
            {modelName(record)} <ChevronDown size={15} />
            <select
              aria-label={tr("工程鞋型", "Drawing model")}
              value={id}
              onChange={(e) => choose(e.target.value)}
            >
              {options.map((m) => (
                <option key={m.record.sha256} value={m.record.sha256}>
                  {modelName(m.record)}
                </option>
              ))}
            </select>
          </label>
          <button title={tr("项目名与版本", "Project and revisions")} onClick={() => setDialog("history")}>
            {revLabel(sheet.rev)}
            {history.saved !== sheet && <i />}
          </button>
        </div>
        <div className="eg-nav">
          <button className="eg-back" title={tr("返回 CMF", "Back to CMF")} onClick={close}>
            <ArrowLeft size={16} />
            <span>{tr("返回 CMF", "Back to CMF")}</span>
          </button>
          <Icon title={tr("使用说明", "Help")} action={() => setDialog("help")}>
            <CircleHelp size={17} />
          </Icon>
          <button
            className="eg-language"
            title={tr("切换至英文", "Switch to Chinese")}
            onClick={() => setLanguage(getLanguage() === "zh" ? "en" : "zh")}
          >
            {tr("EN", "中")}
          </button>
          <Icon title={tr("打开工程", "Open project")} action={() => openFile.current?.click()}>
            <FolderOpen size={17} />
          </Icon>
          <input
            hidden
            type="file"
            accept=".json"
            ref={openFile}
            aria-label={tr("选择工程文件", "Project file")}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void restore(f);
            }}
          />
          <button className="eg-save" title={tr("保存工程", "Save project")} onClick={save}>
            <Save size={16} />
            <span>{tr("保存", "Save")}</span>
          </button>
          <button
            className="eg-primary"
            title={tr("导出图纸", "Export drawings")}
            disabled={!data}
            onClick={() => setDialog("export")}
          >
            <Download size={16} />
            <span>{tr("导出图纸", "Export")}</span>
          </button>
        </div>
      </header>
      <div className="eg-mobilebar">
        <button onClick={() => setMobile(mobile === "left" ? "" : "left")}>
          <Layers3 size={16} />
          {tr("图层与底图", "Layers")}
        </button>
        <button onClick={() => setMobile("")}>
          <ScanLine size={16} />
          {tr("三视图", "Drawing")}
        </button>
        <button onClick={() => setMobile(mobile === "right" ? "" : "right")}>
          <Box size={16} />
          {tr("剖面与批注", "Sections")}
        </button>
      </div>
      <div className="eg-main">
        <aside className="eg-left">
          <Layers
            sheet={sheet}
            change={change}
            model={model}
            view={view}
            setView={setView}
            tool={tool}
            setTool={setTool}
            checks={() => setDialog("checks")}
            open={importSource}
            demo={() =>
              void run(tr("载入示例", "Load demo"), async () => install(await example(data!.drawing, view)))
            }
            original={() =>
              void run(tr("载入原稿", "Load original"), async () => install(await originalPlate(), true))
            }
            resetPlate={() => selectedPlate && install(fitPlate(selectedPlate, view))}
            focusPlate={focusPlate}
            focus={focus}
            probeActive={probeActive}
            pick={pick}
            markAt={markAt}
            comparing={compare}
            compare={() => setCompare(!compare)}
            busy={!data || !!busy}
          />
        </aside>
        {data ? (
          <DrawingBoard
            drawing={data.drawing}
            baseDrawing={compare ? other?.drawing : undefined}
            probe={probe}
            sheet={sheet}
            change={change}
            tool={tool}
            setTool={setTool}
            view={view}
            setView={setView}
            focus={focus}
            pick={pick}
            frame={frame}
            setFrame={setFrame}
            edit={setEdit}
            feedback={setMessage}
            undo={() => undo()}
            redo={() => undo(true)}
            canUndo={!!history.past.length}
            canRedo={!!history.future.length}
            calibrating={(a, b) => {
              setPoints([a, b]);
              setMm("");
              setDialog("calibration");
            }}
          />
        ) : (
          <div className="eg-wait" role="status">
            {error || tr("正在从模型生成三视图…", "Projecting geometry…")}
          </div>
        )}
        <aside className="eg-right">
          <section>
            <div className="eg-title">
              <h2>
                <Box size={16} />
                {tr("模型预览", "Model preview")}
              </h2>
              <small>CMF {entry.variant}</small>
            </div>
            <Preview
              model={model}
              palette={palette}
              cuts={sheet.cuts}
              show={sheet.layers.cuts}
              upper={sheet.layers.upper}
              zone={probeActive ? "" : focus}
              onPick={pick}
            />
            {focus && (
              <div className="eg-focus">
                <b>{focus}</b>
                {probe
                  ? tr("净高 ", "Clear ") + probe.height.toFixed(3) + " mm"
                  : record.zones.filter((z) => z.id === focus).map((z) => tr(z.name, z.en))}
                {compare && delta !== undefined && <span> Δ {signed(delta)}</span>}
                <button className="eg-link" onClick={() => markAt(focus)}>
                  {tr("批注", "Note")}
                </button>
              </div>
            )}
          </section>
          <section className="eg-cuts">
            <div className="eg-title">
              <h2>
                <ScanLine size={17} />
                {tr("鞋底横剖面", "Sole sections")}
              </h2>
              <small>mm</small>
            </div>
            {sections &&
              stations.map((k) => (
                <SectionCard
                  key={k}
                  id={k}
                  section={sections[k]}
                  onX={(n) => setX(k, n)}
                  expand={() => setDialog(k)}
                />
              ))}
            <p className="eg-muted">
              {tr("外包高包含边墙。点击剖面放大。", "Envelope includes walls. Click to enlarge.")}
            </p>
          </section>
          <Notes
            sheet={sheet}
            edit={setEdit}
            add={() => setTool("note")}
            history={() => setDialog("history")}
          />
          {pilot?.sha256 === id && history.saved === sheet && (
            <section className="eg-template">
              <p className="eg-muted">
                {tr("样例中的待确认项是建议讨论的问题。", "The pilot contains proposed review questions.")}
              </p>
              <button
                className="eg-outline"
                onClick={() => {
                  const next = sheet.marks.length || Object.keys(sheet.plates).length ? fresh(record) : pilot;
                  setHistory((h) => ({ ...newUndo(next), past: [...h.past.slice(-39), h.now] }));
                  reset();
                  setMessage(tr("可用撤销恢复上一份图纸。", "Undo to restore the preceding drawing."));
                }}
              >
                {sheet.marks.length || Object.keys(sheet.plates).length
                  ? tr("另开空白图纸", "Start blank drawing")
                  : tr("载入评审样例", "Load pilot")}
              </button>
            </section>
          )}
        </aside>
      </div>
      <footer className="eg-footer">
        <span>
          {tr("设计评审", "Design review")} · {record.wide ? "H1 1.12×" : "STUDY 07"}
        </span>
        <span>{tr("模型未受载，仅供评审", "Unloaded design model · review only")}</span>
        <button
          onClick={() => setDialog("history")}
          title={sheet.title + " · " + tr("版本与项目", "Revisions")}
        >
          <History size={13} />
          <span className="eg-truncate">{sheet.title}</span> · {revLabel(sheet.rev)}
        </button>
        <span>{dirty ? tr("有未保存修改", "Unsaved changes") : tr("就绪", "Ready")}</span>
      </footer>
      {message && (
        <button className="eg-toast" role="status" onClick={() => setMessage("")}>
          {message}
          <X size={14} />
        </button>
      )}
      {busy && (
        <div className="eg-busy" role="status">
          {busy}…
        </div>
      )}

      {edit && (
        <MarkEditor
          sheet={sheet}
          model={model}
          initial={edit}
          close={() => setEdit(undefined)}
          save={applyMark}
          remove={() => {
            change({ marks: sheet.marks.filter((m) => m.id !== edit.id) });
            setEdit(undefined);
          }}
        />
      )}
      {dialog === "checks" && (
        <InspectionPanel
          sheet={sheet}
          close={noDialog}
          apply={(inspection) => {
            change({ inspection });
            noDialog();
          }}
          trace={(v, inspection) => {
            change({ inspection, layers: { ...sheet.layers, base: true, keel: true } });
            setViewState(v);
            setFrame(focusRow(v));
            setDialog(undefined);
            setTool("keel");
          }}
        />
      )}
      {dialog === "history" && (
        <HistoryPanel
          sheet={sheet}
          model={model}
          close={noDialog}
          next={(title, freeze) => {
            change({ title, ...(freeze ? freezeVersion(sheet, today()) : {}) });
            noDialog();
          }}
        />
      )}
      {dialog === "calibration" && points && selectedPlate && (
        <Modal title={tr("两点校准", "Calibrate reference")} close={noDialog}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (+mm <= 0 || +mm > 10000) return;
              const p = calibrate(selectedPlate, points[0], points[1], +mm);
              change({ plates: { ...sheet.plates, [view]: p } });
              noDialog();
              setMessage(tr("已校准", "Calibrated") + " · " + mm + " mm");
            }}
          >
            <label className="eg-formfield">
              {tr("所选两点间的已知长度", "Known distance between picks")} (mm)
              <input
                type="number"
                min=".001"
                step=".001"
                max={10000}
                value={mm}
                autoFocus
                required
                onChange={(e) => setMm(e.target.value)}
              />
            </label>
            <p className="eg-muted">
              {tr(
                "第一点保持不动，按输入长度等比缩放。请再检查另一处已知尺寸。",
                "The first point stays fixed. Verify the new scale at a second known dimension.",
              )}
            </p>
            <div className="eg-actions">
              <button className="eg-primary" type="submit">
                <Check size={16} />
                {tr("应用比例", "Apply scale")}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {dialog === "replace" && incoming && (
        <Modal title={tr("该鞋型还有未保存修改", "Unsaved work on this model")} close={noDialog}>
          <p>
            {tr(
              "打开工程会替换当前鞋型的图纸和撤销记录。",
              "Opening this project replaces its drawing and undo history.",
            )}
          </p>
          <div className="eg-actions">
            <button className="eg-outline" onClick={noDialog}>
              {tr("保留当前", "Keep current")}
            </button>
            <button className="eg-primary" onClick={() => choose(incoming.sha256, incoming)}>
              {tr("打开并替换", "Open and replace")}
            </button>
          </div>
        </Modal>
      )}
      {dialog === "pdf" && pdf && (
        <Modal title={tr("选择 PDF 页码", "Select PDF page")} close={noDialog}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setDialog(undefined);
              void run(tr("读取 PDF", "Render PDF"), async () => {
                try {
                  install(fitPlate(await pdf.render(page), view));
                } finally {
                  setPdf(undefined);
                }
              });
            }}
          >
            <label className="eg-formfield">
              {viewName(view)} · {tr("共 ", "Total ")}
              {pdf.count}
              {tr(" 页", " pages")}
              <input
                type="number"
                autoFocus
                min={1}
                max={pdf.count}
                step={1}
                required
                value={page || ""}
                onChange={(e) => setPage(+e.target.value)}
              />
            </label>
            <div className="eg-actions">
              <button className="eg-primary" type="submit">
                {tr("导入选定页", "Import page")}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {dialog === "export" && (
        <Modal title={tr("导出评审图纸", "Export drawings")} close={noDialog}>
          <div className="eg-coordinate">
            {modelName(record)} · {revLabel(sheet.rev)} <b>A2　1∶1　mm</b>
          </div>
          <p>
            {tr(
              "图纸包含三视图、C / E 横剖面和标注。打印请选实际大小，用图上的 100 mm 校核尺复核。",
              "Three views, C / E sections and annotations. Print at actual size and check the 100 mm rule.",
            )}
          </p>
          <p className="eg-muted">
            {tr(
              "工程线、剖面和标注始终导出。鞋面沿用当前图层。网格与对照版仅供屏幕查看。",
              "Geometry, cuts and notes always export. Upper follows layer settings. Grid and comparison stay on screen.",
            )}
          </p>
          <label className="eg-check">
            <input
              type="checkbox"
              disabled={!nBase}
              checked={includePlates && nBase > 0}
              onChange={(e) => setIncludePlates(e.target.checked)}
            />
            {tr("嵌入已校准底图", "Include calibrated underlays")} ({nBase})
          </label>
          {Object.keys(sheet.plates).length > nBase && (
            <p className="eg-warn">
              {tr("以下底图未校准，已排除", "Uncalibrated and excluded")} ·{" "}
              {views
                .filter((v) => sheet.plates[v] && !sheet.plates[v]?.calibration)
                .map(viewName)
                .join(" / ")}
            </p>
          )}
          {hasPhotos && (
            <label className="eg-check">
              <input
                type="checkbox"
                checked={includePhotos}
                onChange={(e) => setIncludePhotos(e.target.checked)}
              />
              {tr("在 PDF 批注页中嵌入照片", "Attach photos to the PDF note pages")}
            </label>
          )}
          <div className="eg-actions">
            <button className="eg-outline" onClick={() => exportFile("svg")}>
              <FileCode2 size={17} />
              {tr("分层 SVG", "Layered SVG")}
            </button>
            <button className="eg-primary" onClick={() => exportFile("pdf")}>
              <FileText size={17} />
              {tr("评审 PDF", "Review PDF")}
            </button>
          </div>
        </Modal>
      )}
      {(dialog === "C" || dialog === "E") && sections && (
        <Modal title={tr("横剖面 · 鞋底外包尺寸", "Section · sole envelope")} close={noDialog} large>
          <SectionCard id={dialog} section={sections[dialog]} expanded onX={(n) => setX(dialog, n)} />
          <p>
            {tr(
              "剖面来自鞋底网格与 X 定位面的交线，斜线只标识闭合轮廓。外包高度取最高点与最低点之差，不能直接用作脚下厚度、边墙包裹高度或落差。",
              "Intersections of the sole mesh with the X plane. Only closed contours are hatched. Envelope height does not establish stack, wrap or drop.",
            )}
          </p>
        </Modal>
      )}
      {dialog === "legacy" && (
        <Modal title={tr("已切换至水雷折参考模型", "Using the Waterbomb reference")} close={noDialog}>
          <p>
            {tr(
              "原方案的几何版号与工程图模型不一致。工程页已载入独立的水雷折 07 版，原设计保持不变。",
              "The prior model uses different geometry. The engineering view uses a separate Study 07 Waterbomb. The design is preserved.",
            )}
          </p>
          <div className="eg-actions">
            <button className="eg-primary" onClick={noDialog}>
              {tr("知道了", "Continue")}
            </button>
          </div>
        </Modal>
      )}
      {dialog === "help" && (
        <Modal title={tr("使用说明", "Review guide") + " · 7.1"} close={noDialog} large>
          <h3>{tr("01　视图与定位", "01　Navigate")}</h3>
          <p>
            {tr(
              "三视图鞋头朝左。内侧从 +Z 观察后水平展开。底面上方为外侧，剖线带撇端对应外侧。X 从后跟基准向前，Y 向上，Z 向内。点视图名称放大，按 0 复位。",
              "Toe is left. Medial view unfolded. Bottom has lateral at top. Primed ends are lateral. X runs heel to toe, Y up, Z medial. Click view labels to focus, 0 to fit.",
            )}
          </p>
          <h3>{tr("02　套图与校准", "02　Underlay")}</h3>
          <p>
            {tr(
              "先选视图，再导入 PDF 单页、SVG 或照片。底图按像素存储。两点校准后，点后跟或鞋头定位 X，再点地面或中线。两端基准分别为 0 和 280 mm。改变图宽后需重新校准。",
              "Pick a view and import one PDF page, SVG or image as pixels. Calibrate two points, align heel or toe (0 / 280 mm) and ground or centreline. Changing width resets calibration.",
            )}
          </p>
          <h3>{tr("03　复核与保存", "03　Review and save")}</h3>
          <p>
            {tr(
              "拖动绿色剖线或输入 X。点选折心、孔位可联动定位。量测时按 Shift 锁定水平或垂直。批注中 Δ 为建议值，不改变三维模型。Ctrl+Z 撤销，Ctrl+S 保存当前鞋型工程 JSON。CMF 项目需单独保存。",
              "Drag cuts or enter X. Pick folds or apertures to locate. Shift constrains the ruler. Δ is a proposal only. Ctrl+Z undoes. Ctrl+S saves the current engineering JSON. Save CMF separately.",
            )}
          </p>
          <p className="eg-muted">
            {record.revision} · {record.sha256.slice(0, 16)}
          </p>
        </Modal>
      )}
    </div>
  );
}
