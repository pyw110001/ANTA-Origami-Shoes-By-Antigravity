import { bridge } from "./folds.ts";
import { placement } from "./placement.ts";
import { reference, type StudyRecord } from "./registry.ts";
import { tr } from "./story.ts";

const mm = (x: number) => String(+x.toFixed(2));
const along = (x: number) => 10 + reference.side.length - x;

export function PlacementInfo({
  record,
  id,
  measure,
}: {
  record: StudyRecord;
  id: string;
  measure: (probe: string) => void;
}) {
  const s = placement(record, id);
  const eq =
    s.kind === "fan"
      ? "X = " + s.center + " ± " + s.r + " mm"
      : "p = (" +
        s.band.end +
        " − " +
        s.band.start +
        ") / " +
        (s.kind === "pleat" ? "(" + s.band.columns + " + " + s.shift.toFixed(3) + ")" : s.band.columns) +
        " ≈ " +
        mm(s.pitch) +
        " mm";
  const remark =
    s.kind === "fan"
      ? s.heel
        ? tr(
            "依第 25 页后掌窗留出两端，W00 拉长到尾端，W01 收在桥脚前。中心与半宽来自侧图比例和留边取舍。",
            "Leave a gap for the rear window on p. 25. W00 stretches to the heel and W01 stops near the bridge. Centres and half-widths reflect the silhouette and chosen margins.",
          )
        : tr(
            "第 25 页前掌折心向鞋头收小。按侧图估计中心和半宽，在相邻折心之间留孔，端部压入上下沿。",
            "The forefoot nodes shrink towards the toe on p. 25. Estimate centres and half-widths from the silhouette, then leave a slot between nodes and seat the tips in the rails.",
          )
      : s.kind === "pleat"
        ? tr(
            "在端点之间预留中排的错移量，每组占两列。中排顺鞋长错移 ",
            "Allow space for the middle row at the end. Each group spans two columns. The middle row shifts by ",
          ) +
          mm(s.shift * s.pitch) +
          " mm" +
          tr("。", ".")
        : tr(
            "将这一段等分，中排沿鞋长错开半格，跨格菱面计入后跟侧的一格。半格为 ",
            "Divide the band evenly. Each diamond spanning two cells belongs to the one closer to the heel. Half a step is ",
          ) +
          mm(s.shift * s.pitch) +
          " mm" +
          tr("。", ".");
  return (
    <details className="study-position">
      <summary>
        {tr("怎样定位 ", "How to place ")}
        {id}
        {tr("？", "?")}
      </summary>
      <svg
        className="study-axis"
        viewBox="0 0 300 58"
        role="img"
        aria-label={tr("相对鞋头、后跟和中足桥的位置", "Nominal location relative to toe, heel and A-bridge")}
      >
        <rect x="10" y="18" width="280" height="13" rx="3" fill="currentColor" opacity=".12" />
        <path
          d={
            "M" +
            along(bridge.foot[1]) +
            " 31 L" +
            along(bridge.center) +
            " 9 L" +
            along(bridge.foot[0]) +
            " 31"
          }
          fill="none"
          stroke="currentColor"
          opacity=".8"
          strokeWidth="3"
        />
        {record.zones.map((z) => {
          const b = placement(record, z.id);
          return (
            <rect
              key={z.id}
              x={along(b.end)}
              y="18"
              width={b.end - b.start}
              height="13"
              rx="1.8"
              stroke="var(--stroke)"
              fill={z.id === id ? "var(--teal)" : "currentColor"}
              opacity={z.id === id ? 1 : 0.33}
            />
          );
        })}
        <circle cx={along(s.center)} cy="9" r="3" fill="var(--teal)" />
        <text x="10" y="49">
          {tr("鞋头", "Toe")} 280
        </text>
        <text x={along(bridge.center)} textAnchor="middle" y="49">
          A · {bridge.center}
        </text>
        <text x="290" textAnchor="end" y="49">
          0 {tr("后跟", "Heel")}
        </text>
      </svg>
      <p>{remark}</p>
      <code>{eq}</code>
      <p>
        {tr("名义区间", "Nominal span")} {mm(s.start)}–{mm(s.end)} mm
        {tr("。网格读数包含倒圆、错位和端部裁切。", ". Mesh bounds include rounding, stagger and end cuts.")}
      </p>
      <div>
        {s.probes.map((p) => (
          <button key={p.id} type="button" onClick={() => measure(p.id)}>
            {tr("量测", "Measure")} {p.id} · {p.height.toFixed(3)} mm ↗
          </button>
        ))}
      </div>
    </details>
  );
}
