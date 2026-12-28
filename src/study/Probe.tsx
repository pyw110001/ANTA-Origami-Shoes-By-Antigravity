import { reference, type StudyRecord } from "./registry.ts";
import { tr } from "./story.ts";
import {station as fromHeel} from "./registration.ts";

type Probe = StudyRecord["probes"][number];
const { landmarks } = reference.side;
const mm = (v: number) => v.toFixed(3);
function name(id: string) {
  if (id === "A") return tr("中足桥", "A-bridge");
  if (id === "H1") return tr("后掌窗", "Heel");
  if (id === "F1") return tr("前掌首窗", "First forefoot");
  return id;
}
export function SourceMarker({ id }: { id: string }) {
  const pt = landmarks.find((p) => p.id === id);
  return pt ? (
    <svg className="study-landmark" aria-hidden="true" viewBox="0 0 1278 632">
      <line
        x1={pt.u}
        x2={pt.u}
        y1={pt.v - 70}
        y2={pt.v + 80}
        stroke="#087265"
        strokeWidth="5"
        strokeDasharray="10 8"
      />
      <path d={`M${pt.u} ${pt.v + 55}H1261v-45`} fill="none" stroke="#087265" strokeWidth="4" />
      <circle cx={pt.u} cy={pt.v} r="25" fill="#27dec03f" stroke="white" strokeWidth="11" />
      <circle cx={pt.u} cy={pt.v} r="25" fill="none" stroke="#087265" strokeWidth="6" />
    </svg>
  ) : null;
}
type ProbeProps = { record: StudyRecord; id: string; select: (id: string) => void };
export function Landmarks({ record, id, select }: ProbeProps) {
  return (
    <details className="study-data" onToggle={(e) => select(e.currentTarget.open ? "A" : "")}>
      <summary>{tr("第 25 页 · 从像素到鞋长", "P.25 · From pixels to length")}</summary>
      <p>
        {tr(
          "点选一行，对照同一孔位。取 280 mm 示意鞋长，鞋头 u≈21，后跟 u≈1261 px。以此估算纵向位置，未校正透视。",
          "Choose a row to locate the same aperture. Assuming 280 mm from toe (u≈21) to heel (u≈1261 px), without perspective correction.",
        )}
      </p>
      <code>x ≈ 280 × (1261 − u) / 1240</code>
      <table>
        <thead>
          <tr>
            <th>{tr("孔位", "Point")}</th>
            <th>u / px</th>
            <th>{tr("读图", "Est.")}</th>
            <th>{tr("模型", "Mesh")}</th>
          </tr>
        </thead>
        <tbody>
          {landmarks.map((p) => (
            <tr key={p.id} data-active={p.id === id} onClick={() => select(p.id)}>
              <td>
                <button aria-pressed={p.id === id}>{name(p.id)}</button>
              </td>
              <td>{p.u}</td>
              <td>≈{fromHeel(p.u).toFixed(1)}</td>
              <td>{record.probes.find((z) => z.id === p.id)?.x} mm</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
export function ProbeReadout({ probe: p }: { probe: Probe }) {
  return (
    <div className="study-sample">
      <b>
        {p.id}　{mm(p.height)} mm
      </b>
      <span>
        Y　{mm(p.bottom)} → {mm(p.top)} mm
      </span>
      <span>
        X　{mm(p.x)}　Z　{mm(p.z)}
      </span>
    </div>
  );
}
export function ProbeTable({ record, id, select }: ProbeProps) {
  return (
    <div className="study-data">
      <h3>{tr("孔道量测 · GLB 射线", "Apertures · GLB ray tests")}</h3>
      <p>
        {tr(
          "点选孔位查看测线。X 从后跟起算，沿 Y 找到上下壁，再沿横向检查 ¼、½、¾ 净高处是否贯通。单位 mm。",
          "Select a point. X starts at the heel. Vertical rays find both walls, then transverse rays check ¼, ½ and ¾ of the local opening. All values in mm.",
        )}
      </p>
      {record.family === "miura" && (
        <p>
          {tr(
            "同一组斜窗中，a 在下排，b 在上排。",
            "Within a pleat, a is the lower slot and b the upper slot.",
          )}
        </p>
      )}
      <table>
        <thead>
          <tr>
            <th>{tr("孔位", "Point")}</th>
            <th>X</th>
            <th>{tr("垂直净高", "Height")}</th>
            <th>{tr("横向贯通", "Through")}</th>
          </tr>
        </thead>
        <tbody>
          {record.probes.map((p) => (
            <tr key={p.id} data-active={id === p.id} onClick={() => select(p.id)}>
              <td>
                <button aria-pressed={id === p.id}>{p.id}</button>
              </td>
              <td>{mm(p.x)}</td>
              <td>{mm(p.height)}</td>
              <td>{p.through ? tr("是", "Yes") : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="study-footnote">
        {tr(
          "这是未受力网格上的局部净高，不代表全孔最小净距、压缩行程或样品尺寸。",
          "A local clearance on the unloaded mesh. It does not measure the global minimum, compression travel or a physical sample.",
        )}
      </p>
    </div>
  );
}
