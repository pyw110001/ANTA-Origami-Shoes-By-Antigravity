import { useState } from "react";
import { StudioStage, type Sheet } from "../StudioStage.tsx";
import { tr } from "./story.ts";
import type { StudyRecord } from "./registry.ts";
import { crops, sideMarks, station, sourceU, type Crop } from "./registration.ts";
import original from "./reference/p25.jpg";

type Props = { record: StudyRecord; sheet: Sheet; toolbar: React.ReactNode };
const names = () => ({
  whole: tr("整鞋", "Whole"),
  fore: tr("前掌", "Forefoot"),
  mid: tr("中足", "Midfoot"),
  heel: tr("后跟", "Heel"),
});

export function SideOverlay({ record, sheet, toolbar }: Props) {
  const [crop, select] = useState<Crop>("whole");
  const [blend, mix] = useState(50);
  const [pin, mark] = useState("");
  const points = sideMarks(record);
  const [left, top, w, h] = crops[crop];
  const selected = points.find((p) => p.id === pin);
  const fins = record.family === "waterbomb";
  function setPoint(id: string) {
    if (pin === id) {
      mark("");
      return;
    }
    mark(id);
    const u = points.find((p) => p.id === id)!.u;
    if (crop !== "whole" && (u <= left + 20 || u >= left + w - 20))
      select(u < 665 ? "fore" : u < 893 ? "mid" : "heel");
  }
  const labels = names();
  return (
    <>
      <div className="study-visual source-visual">
        {toolbar}
        <div className="study-options study-crops">
          {(Object.keys(labels) as Crop[]).map((k) => (
            <button
              key={k}
              aria-pressed={k === crop}
              onClick={() => {
                select(k);
                mark("");
              }}
            >
              {labels[k]}
            </button>
          ))}
        </div>
        <div className="reg-field">
          <div
            className="study-canvas reg-shoe"
            style={{ width: "min(100cqw, " + (w / h) * 100 + "cqh)", aspectRatio: w + " / " + h }}
          >
            <StudioStage
              key={record.revision}
              items={[sheet]}
              study={{ mode: "whole", registration: crop }}
              view="lateral"
              lighting="office"
            />
            <svg
              className="reg-ink"
              viewBox={[left, top, w, h].join(" ")}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <image href={original} width={1278} height={632} opacity={1 - blend / 100} />
              {selected && (
                <g fill="none">
                  <path
                    d={`M${selected.u} ${top + 10}V452`}
                    stroke="white"
                    strokeWidth="5"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    d={`M${selected.u} ${top + 10}V452`}
                    stroke="#006e68"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    d={`M${sourceU(selected.x)} 454V622`}
                    stroke="white"
                    strokeWidth="5"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    d={`M${sourceU(selected.x)} 454V622`}
                    stroke="#a23a08"
                    strokeWidth="2"
                    strokeDasharray="6 3"
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              )}
            </svg>
          </div>
        </div>
        <div className="study-compare reg-mix">
          <button onClick={() => mix(0)} aria-pressed={blend === 0}>
            P.25
          </button>
          <input
            type="range"
            value={blend}
            min={0}
            max={100}
            aria-label={tr("侧图叠合比例", "Model opacity")}
            onChange={(e) => mix(Number(e.target.value))}
          />
          <button onClick={() => mix(100)} aria-pressed={blend === 100}>
            GLB {blend}%
          </button>
          <button onClick={() => mix(50)} aria-pressed={blend === 50}>
            {tr("各半", "50 / 50")}
          </button>
        </div>
      </div>
      <aside className="study-notes reg-notes">
        <small aria-live="polite">
          P.25　/　
          {selected ? (
            <>
              {selected.id}　·　{tr("位置差约", "Offset ≈")} {(selected.x - station(selected.u)).toFixed(1)}{" "}
              mm
            </>
          ) : record.wide ? (
            "H1 × 1.12"
          ) : (
            "280 mm"
          )}
        </small>
        <h2>
          {fins
            ? tr("哪些折心与侧图对齐？", "Do the folds line up?")
            : tr("同一鞋楦，替换折胞", "Same last, new folds")}
        </h2>
        <p>
          {tr(
            "拖动滑杆对照原稿与模型。点选表格，绿实线标出原图估读位置，橙虚线标出设计位置。",
            "Blend the source and the model. Pick a row to see the image estimate in teal and the design position in dashed orange.",
          )}
        </p>
        <div className="study-data">
          <table>
            <thead>
              <tr>
                <th>{tr("标记", "ID")}</th>
                <th>{tr("估读 / px", "Est. px")}</th>
                <th>{tr("读图 / mm", "Est. mm")}</th>
                <th>{tr("设计 / mm", "Design mm")}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.id} data-active={p.id === pin} onClick={() => setPoint(p.id)}>
                  <td>
                    <button aria-pressed={p.id === pin}>{p.id}</button>
                  </td>
                  <td>≈{p.u}</td>
                  <td>{station(p.u).toFixed(1)}</td>
                  <td>{p.x.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          {fins
            ? tr(
                "W 为名义折心，F1、A、H1 为孔位。分岔尾翼 W00 无唯一中心，未列入。",
                "W denotes nominal fold centres. F1, A and H1 are apertures. The split fin W00 has no unique centre.",
              )
            : tr(
                "这里借用 SUPER A 侧面核对共用的鞋面和 A 桥。其余孔位为本次衍生设计。",
                "P.25 is a reference for the shared upper and A-bridge. The other openings are new design choices.",
              )}
        </p>
        <p className="study-footnote">
          {tr(
            "鞋头、后跟约在 u 21 和 1,261 px，地面估在 v 602 px。按 280 mm 等比对齐，未校正透视。读图差异不能作为制造公差。",
            "Toe and heel at u ≈ 21 and 1,261 px, ground at v ≈ 602 px. One 280 mm scale, no perspective correction. Image offsets cannot establish manufacturing tolerances.",
          )}
        </p>
        <div className="study-credit">
          {tr(
            "图源《cn折纸交流汇报-安踏&同济大学》第 25 页。",
            "Source · ANTA × Tongji origami presentation, p.25.",
          )}
        </div>
      </aside>
    </>
  );
}
