import { useState } from "react";
import { Check, Spline } from "lucide-react";
import {
  atStation,
  drop,
  keelAt,
  keelPoints,
  signed,
  type Inspection,
  type Reading,
  type Sheet,
} from "./model.ts";
import { stations, type Station } from "./geometry.ts";
import { tr, viewName } from "./work.ts";
import { Modal } from "./controls.tsx";

export function InspectionPanel({
  sheet,
  apply,
  close,
  trace,
}: {
  sheet: Sheet;
  apply: (v: Inspection) => void;
  close: () => void;
  trace: (v: "outer" | "inner", i: Inspection) => void;
}) {
  const [basis, setBasis] = useState(sheet.inspection?.basis ?? "");
  const [readings, setReadings] = useState<Inspection["readings"]>(sheet.inspection?.readings ?? {});
  const draft = { ...sheet, inspection: { basis, readings } };
  const hasInput = Object.values(readings).some((r) =>
    [r.stack, r.lateral, r.medial, r.rubber].some((v) => v != null),
  );
  const valid = !hasInput || !!basis.trim();
  const committed = { basis: basis.trim(), readings };
  function field(key: Station, column: keyof Omit<Reading, "x">, name: string) {
    const r = atStation(draft, key);
    return (
      <input
        type="number"
        aria-label={key + " " + name}
        placeholder="—"
        min={0}
        max={150}
        step=".001"
        value={r?.[column] ?? ""}
        onChange={(e) =>
          setReadings((prev) => ({
            ...prev,
            [key]: { ...r, x: sheet.cuts[key], [column]: e.target.value === "" ? undefined : +e.target.value },
          }))
        }
      />
    );
  }
  const labels = [
    tr("脚下厚度", "Stack"),
    tr("外侧包裹", "Lateral wrap"),
    tr("内侧包裹", "Medial wrap"),
    tr("橡胶厚度", "Rubber"),
  ];
  return (
    <Modal title={tr("工程尺寸校核", "Engineering dimensions") + "  ·  mm"} close={close} large>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) apply(committed);
        }}
      >
        <p>
          {tr(
            "按同一测量口径填写底图或样件读数。剖位改变时，该处旧读数暂停使用，回到原位可查看。",
            "Use the same method for both stations. Changing X suspends its prior readings until the station returns or new readings are entered.",
          )}
        </p>
        <label className="eg-formfield">
          {tr("底图版号与测量口径", "Source and measurement method")}
          <input
            value={basis}
            maxLength={96}
            required={hasInput}
            placeholder={tr("填写来源、是否含鞋垫等", "Specify the source and sockliner treatment")}
            onChange={(e) => setBasis(e.target.value)}
          />
        </label>
        <div className="eg-inspect">
          <span>X</span>
          {labels.map((v) => (
            <span key={v}>{v}</span>
          ))}
          {stations.map((k) => (
            <div key={k}>
              <b>
                {k} · {sheet.cuts[k]}
              </b>
              {(["stack", "lateral", "medial", "rubber"] as const).map((v, i) => (
                <div key={v}>{field(k, v, labels[i])}</div>
              ))}
            </div>
          ))}
        </div>
        {stations.map((k) => {
          const old = readings[k];
          if (old && old.x !== sheet.cuts[k])
            return (
              <p className="eg-warn" key={k}>
                {k} · X {old.x} mm{" "}
                {tr("的读数已停用。录入本剖位后将替换旧值。", "inactive. New readings replace this set.")}
              </p>
            );
          if (old?.lateral != null && old.medial != null)
            return (
              <p className="eg-muted" key={k}>
                {k} · {tr("内侧减外侧", "Medial minus lateral")} {signed(old.medial - old.lateral)} mm
              </p>
            );
        })}
        <div className="eg-coordinate">
          {tr("跟差  ·  后跟脚下厚度减前掌脚下厚度", "Drop  ·  heel stack minus forefoot stack")}
          <b>{drop(draft) == null ? tr("待核", "Pending") : signed(drop(draft)!) + " mm"}</b>
        </div>
        <h3>{tr("龙骨线", "Last bottom line")}</h3>
        <p className="eg-muted">
          {tr(
            "沿已校准侧视底图逐点描线。只有一条时两侧共用，另一侧可独立描线。下列高度按相邻点直线插值，不等于脚下厚度。",
            "Trace points on a calibrated side. The second side can share the line or have its own. Interpolated datum Y is separate from stack.",
          )}
        </p>
        {(["outer", "inner"] as const).map((v) => (
          <div className="eg-trace" key={v}>
            <b>{viewName(v)}</b>
            <span>
              {keelPoints(sheet, v).length} {tr("点", "pts")}
            </span>
            {stations.map((k) => (
              <span key={k}>
                {k} · Y {keelAt(sheet, v, sheet.cuts[k]) ?? "—"}
              </span>
            ))}
            <button
              className="eg-outline"
              type="button"
              disabled={!sheet.plates[v]?.calibration || !valid}
              onClick={(e) => {
                if (e.currentTarget.form?.reportValidity()) trace(v, committed);
              }}
            >
              <Spline size={15} />
              {tr("描线", "Trace")}
            </button>
          </div>
        ))}
        {!sheet.plates.outer?.calibration && !sheet.plates.inner?.calibration && (
          <p className="eg-muted">
            {tr("导入并校准侧视底图后可描龙骨线。", "Calibrate a side underlay to enable tracing.")}
          </p>
        )}
        <div className="eg-actions">
          <button type="button" className="eg-outline" onClick={close}>
            {tr("取消", "Cancel")}
          </button>
          <button type="submit" className="eg-primary">
            <Check size={15} />
            {tr("保存校核", "Save checks")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
