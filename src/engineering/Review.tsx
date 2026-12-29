import { useRef, useState } from "react";
import { History, Camera, Trash2, Check, MessageSquareText, Pencil, X, Plus } from "lucide-react";
import { rasterFile } from "./reference.ts";
import { markId, measure, revLabel, signed, type Mark, type Sheet, type Status } from "./model.ts";
import { modelName, statusName, tr, viewName, type Model } from "./work.ts";
import { Icon, Modal, Num } from "./controls.tsx";
import { distance, type V2 } from "./geometry.ts";

export function MarkEditor({
  sheet,
  model,
  initial,
  close,
  save,
  remove,
}: {
  sheet: Sheet;
  model: Model;
  initial: Mark;
  close: () => void;
  save: (mark: Mark) => void;
  remove: () => void;
}) {
  const [m, set] = useState(initial);
  const update = (patch: Partial<Mark>) => set((s) => ({ ...s, ...patch }));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [delta, setDelta] = useState(initial.delta?.toString() ?? "");
  const input = useRef<HTMLInputElement>(null);
  const exists = sheet.marks.some((a) => a.id === m.id);
  async function attach(f: File) {
    setPending(true);
    setError("");
    try {
      update({ photo: (await rasterFile(f, true)).url });
    } catch {
      setError(tr("无法读取图片，请选择 JPG 或 PNG。", "Cannot read image. Choose JPG or PNG."));
    } finally {
      setPending(false);
    }
  }
  const ids = Array.from(
    new Set([...model.record.probes.map((z) => z.id), ...model.record.zones.map((z) => z.id)]),
  );
  const v = m.view === "bottom" ? "Z" : "Y";
  const coordinate = (name: "at" | "end", pt: V2) => {
    const axis = v === "Z" ? 1 : -1;
    const updatePoint = (q: V2) => update({ [name]: q });
    return (
      <div className="eg-fields">
        <label>
          {name === "at" ? "A" : "B"} · X
          <Num
            label={name + " X"}
            value={280 - pt[0]}
            min={-12}
            max={292}
            digits={3}
            step={0.001}
            onValue={(x) => updatePoint([+(280 - x).toFixed(3), pt[1]])}
          />
        </label>
        <label>
          {name === "at" ? "A" : "B"} · {v}
          <Num
            label={name + " " + v}
            value={pt[1] * axis}
            min={v === "Z" ? -64 : -7}
            max={v === "Z" ? 63 : 133}
            digits={3}
            step={0.001}
            onValue={(y) => updatePoint([pt[0], axis * y])}
          />
        </label>
      </div>
    );
  };
  return (
    <Modal
      title={markId(m) + "  ·  " + (m.end ? tr("尺寸标注", "Dimension") : tr("工程批注", "Review note"))}
      close={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!m.end && !m.body.trim()) {
            setError(tr("请填写修改或复核内容", "Add a note before saving"));
            return;
          }
          if (m.end && distance(m.at, m.end) < 0.01) {
            setError(tr("请指定两个不同的端点", "Choose distinct endpoints"));
            return;
          }
          if (delta !== "" && (!Number.isFinite(+delta) || Math.abs(+delta) > 1000)) return;
          save({
            ...m,
            region: m.region.trim(),
            body: m.body.trim(),
            delta: delta === "" ? undefined : +delta,
          });
        }}
      >
        <div className="eg-coordinate">
          <b>{viewName(m.view)}</b> X {(280 - m.at[0]).toFixed(2)} · {v}{" "}
          {(m.at[1] * (v === "Z" ? 1 : -1)).toFixed(2)} mm
          {m.end && <strong>{measure(m)?.toFixed(2)} mm</strong>}
        </div>
        {m.end && (
          <p className="eg-muted">
            {tr("两点在当前正投影面的直线距离。", "Straight-line distance on this projection.")}
          </p>
        )}
        <details className="eg-positions">
          <summary>{tr("编辑定位坐标", "Edit coordinates")} (mm)</summary>
          {coordinate("at", m.at)}
          {m.end && coordinate("end", m.end)}
        </details>
        <div className="eg-fields">
          <label>
            {tr("关联位置", "Location")}
            <input
              maxLength={40}
              list="eg-regions"
              value={m.region}
              onChange={(e) => update({ region: e.target.value })}
              placeholder={tr("如 W03、内侧边墙", "e.g. W03, medial wall")}
            />
            <datalist id="eg-regions">
              {ids.map((id) => (
                <option key={id} value={id} />
              ))}
            </datalist>
          </label>
          <label>
            {tr("建议改变量", "Proposed change")} Δ mm
            <input
              type="number"
              min={-1000}
              max={1000}
              step=".001"
              value={delta}
              placeholder={tr("可留空，有正负", "Optional, signed")}
              onChange={(e) => setDelta(e.target.value)}
            />
          </label>
        </div>
        <label className="eg-formfield">
          {tr("复核与修改说明", "Review comments")}
          <textarea
            autoFocus
            maxLength={480}
            rows={4}
            value={m.body}
            placeholder={tr("需要确认哪一处、怎样调整、如何复核？", "What should be changed or checked?")}
            onChange={(e) => update({ body: e.target.value })}
          />
        </label>
        <div className="eg-switch">
          {(["open", "changed", "checked"] as Status[]).map((s) => (
            <button type="button" key={s} aria-pressed={s === m.status} onClick={() => update({ status: s })}>
              {statusName(s)}
            </button>
          ))}
        </div>
        <input
          hidden
          type="file"
          ref={input}
          accept="image/png,image/jpeg,image/webp"
          aria-label={tr("选择照片", "Select photo")}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void attach(f);
          }}
        />
        <div className="eg-row eg-attach">
          {m.photo && (
            <>
              <img src={m.photo} alt={tr("现场照片", "Reference photo")} />
              <Icon title={tr("移除照片", "Remove photo")} action={() => update({ photo: undefined })}>
                <X size={16} />
              </Icon>
            </>
          )}
          <button type="button" className="eg-link" onClick={() => input.current?.click()}>
            <Camera size={16} />
            {m.photo ? tr("更换照片", "Change photo") : tr("添加现场或木模照片", "Attach a sample photo")}
          </button>
        </div>
        {error && <p className="eg-warn">{error}</p>}
        <div className="eg-actions">
          {exists && (
            <button type="button" className="eg-delete" onClick={remove}>
              <Trash2 size={16} />
              {tr("删除", "Delete")}
            </button>
          )}
          <button className="eg-outline" type="button" onClick={close}>
            {tr("取消", "Cancel")}
          </button>
          <button type="submit" className="eg-primary" disabled={pending}>
            <Check size={16} />
            {tr("保存标注", "Save mark")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function Notes({
  sheet,
  edit,
  add,
  history,
}: {
  sheet: Sheet;
  edit: (m: Mark) => void;
  add: () => void;
  history: () => void;
}) {
  return (
    <section className="eg-notes">
      <div className="eg-title">
        <h2>
          <MessageSquareText size={16} />
          {tr("评审批注", "Review notes")} <span>{sheet.marks.length}</span>
        </h2>
        <div className="eg-row">
          <Icon title={tr("版本记录", "Revisions")} action={history}>
            <History size={16} />
          </Icon>
          <Icon title={tr("新建批注", "New note")} action={add}>
            <Plus size={17} />
          </Icon>
        </div>
      </div>
      {sheet.marks.length === 0 ? (
        <p className="eg-muted">
          {tr("选择批注工具，在图上点选需要复核的位置。", "Use the note tool to mark a point on a view.")}
        </p>
      ) : (
        sheet.marks.map((m) => (
          <button key={m.id} data-note={m.id} className="eg-note" onClick={() => edit(m)}>
            <span>
              <b>{markId(m)}</b> {viewName(m.view)} {m.region}{" "}
              <small data-status={m.status}>{statusName(m.status)}</small>
            </span>
            <span>
              {m.end && measure(m) + " mm "}
              {m.delta != null ? "Δ " + signed(m.delta) + " mm  " : ""}
              {m.body}
              {m.photo && <Camera size={14} />}
              <Pencil size={13} />
            </span>
          </button>
        ))
      )}
    </section>
  );
}
export function HistoryPanel({
  sheet,
  model,
  close,
  next,
}: {
  sheet: Sheet;
  model: Model;
  close: () => void;
  next: (title: string, freeze: boolean) => void;
}) {
  const [title, setTitle] = useState(sheet.title);
  const [idx, setIdx] = useState(sheet.history.length - 1);
  const prior = sheet.history[idx];
  const previous = prior?.marks ?? [];
  const changes = sheet.marks
    .map((m) => {
      const old = previous.find((p) => p.id === m.id);
      if (
        old &&
        m.status === old.status &&
        m.body === old.body &&
        m.delta === old.delta &&
        m.region === old.region &&
        String(old.at) === String(m.at) &&
        String(old.end) === String(m.end)
      )
        return null;
      return (
        <p key={m.id}>
          <b>{markId(m)}</b> {m.region} · {old ? statusName(old.status) : tr("新增", "New")} →{" "}
          {statusName(m.status)} {m.delta !== undefined && " Δ " + signed(m.delta) + " mm"}
          <br />
          {old && (
            <del>
              {old.body} {old.delta !== undefined && signed(old.delta) + " mm"}
            </del>
          )}{" "}
          {m.body}
        </p>
      );
    })
    .filter(Boolean);
  return (
    <Modal title={tr("工程版本", "Drawing revisions") + "  ·  " + modelName(model.record)} close={close} large>
      <label className="eg-formfield">
        {tr("图纸项目名", "Project")}
        <input maxLength={48} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="eg-title">
        <h3>
          {tr("当前", "Current")} {revLabel(sheet.rev)}
        </h3>
        {prior && (
          <select
            aria-label={tr("选择对照版", "Compare to")}
            value={idx}
            onChange={(e) => setIdx(+e.target.value)}
          >
            {sheet.history.map((h, i) => (
              <option value={i} key={h.rev}>
                {revLabel(h.rev)} · {h.date}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="eg-coordinate">
        C {sheet.cuts.C} mm {prior && "(" + signed(sheet.cuts.C - prior.cuts.C) + ")"} 　E {sheet.cuts.E} mm{" "}
        {prior && "(" + signed(sheet.cuts.E - prior.cuts.E) + ")"}
      </div>
      {prior && (
        <div className="eg-changes">
          {changes.length ? changes : <p>{tr("无新增或修改的文字批注。", "No new or amended text notes.")}</p>}
          {previous
            .filter((p) => !sheet.marks.some((m) => m.id === p.id))
            .map((m) => (
              <p key={m.id}>
                <del>
                  {markId(m)} {m.body}
                </del>{" "}
                {tr("已移除", "Removed")}
              </p>
            ))}
          {prior.references.map((s, i) => (
            <p key={i}>{s}</p>
          ))}
        </div>
      )}
      <p className="eg-muted">
        {tr(
          "新建版本会保留剖位、底图文件名和批注文字快照。历史不重复保存图片。请另存工程文件保留完整底图和照片。",
          "Revisions track cuts, file names and note text. Save a project file to keep images for each edition.",
        )}
      </p>
      <div className="eg-actions">
        <button className="eg-outline" disabled={!title.trim()} onClick={() => next(title.trim(), false)}>
          {tr("应用名称", "Apply name")}
        </button>
        <button className="eg-primary" disabled={!title.trim()} onClick={() => next(title.trim(), true)}>
          {tr("新建", "Start")} {revLabel(sheet.rev + 1)}
        </button>
      </div>
    </Modal>
  );
}
