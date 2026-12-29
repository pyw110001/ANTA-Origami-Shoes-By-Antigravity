import { records, type StudyRecord } from "../study/registry.ts";
import {
  baseline,
  isSole,
  round,
  stations,
  views,
  type Drawing,
  type Station,
  type V2,
  type View,
} from "./geometry.ts";
import {
  atStation,
  drop,
  keelAt,
  keelPoints,
  markId,
  measure,
  revLabel,
  signed,
  type Plate,
  type Sheet,
} from "./model.ts";
import { modelName, statusName, tr, viewName, type CutsResult } from "./work.ts";

export type Output = {
  sheet: Sheet;
  record: StudyRecord;
  sections: CutsResult;
  drawing: Drawing;
  includePlates: boolean;
  includePhotos: boolean;
  date: string;
  filename: string;
};
export interface ImageItem {
  type: "image";
  url: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Label {
  type: "label";
  value: string;
  x: number;
  y: number;
  size: number;
  color: string;
  align: "start" | "middle" | "end";
  bold: boolean;
  max?: number;
}
interface Line {
  type: "line";
  d: string;
  x: number;
  y: number;
  color: string;
  width: number;
  dash: number[];
  fill?: string;
  part?: string;
}
export type Item = (Label | Line | ImageItem) & { layer: string };
export const W = 420,
  H = 594;
const ink = "#152529",
  dim = "#51676c",
  grid = "#c7d1d3",
  accent = "#007c6d",
  orange = "#a84a16";
const xOrigin = 70,
  yOrigin = 44;
const vpos = (v: View) => yOrigin + baseline[v];
export class Page {
  items: Item[] = [];
  layer = "frame";
  path(d: string, x = 0, y = 0, width = 0.25, color = ink, dash: number[] = [], fill?: string, part?: string) {
    if (d) this.items.push({ type: "line", layer: this.layer, d, x, y, width, color, dash, fill, part });
  }
  line(x: number, y: number, x2: number, y2: number, width = 0.25, color = ink, dash: number[] = []) {
    this.path(`M${round(x)} ${round(y)}L${round(x2)} ${round(y2)}`, 0, 0, width, color, dash);
  }
  rect(x: number, y: number, w: number, h: number, fill: string, border = fill) {
    this.path(`M0 0H${w}V${h}H0Z`, x, y, 0.15, border, [], fill);
  }
  text(
    value: string,
    x: number,
    y: number,
    size = 4,
    color = ink,
    align: Label["align"] = "start",
    bold = false,
    max?: number,
  ) {
    this.items.push({
      type: "label",
      layer: this.layer,
      value: value.replace(/[\r\n\t]/g, " "),
      x,
      y,
      size,
      color,
      align,
      bold,
      max,
    });
  }
  header(o: Output, name: string) {
    const { sheet: p, record: r } = o;
    this.layer = "frame";
    this.rect(12, 12, 396, 2, accent);
    this.text("SUPER A", 16, 26, 8.6, ink, "start", true);
    this.line(63, 18, 63, 28, 0.45, grid);
    this.text(name, 69, 25.5, 6.5, ink, "start", true, 156);
    this.text(modelName(r) + "  /  " + revLabel(p.rev), 267, 25.5, 5.3, accent, "start", true, 95);
    this.text(o.date, 404, 25.5, 4.4, dim, "end");
    this.text(
      p.title + "   /   " + r.revision + "   /   " + r.sha256.slice(0, 12),
      16,
      34,
      3.75,
      dim,
      "start",
      false,
      285,
    );
    this.text("A2     ·     1 : 1     /     mm", 404, 34, 4, ink, "end");
    this.line(12, 38, 408, 38, 0.35, ink);
    this.line(12, 565, 408, 565, 0.45, ink);
    this.text(
      tr(
        "设计评审用   /   模型未受载。开模前需用正式楦底和工程文件复核。",
        "DESIGN REVIEW   /   Unloaded study. Confirm with the approved last and engineering files before tooling.",
      ),
      16,
      574,
      4,
      ink,
      "start",
      true,
      248,
    );
    this.text("SUPER A   /   7.1", 16, 582, 3.7, dim);
    this.text(
      tr(
        "鞋头朝左，内侧同向展开。底面上方和带撇端对应外侧。",
        "Toe left. Medial unfolded. Primed ends and top of bottom view are lateral.",
      ),
      65,
      582,
      3.7,
      dim,
      "start",
      false,
      187,
    );
    this.layer = "scale-100mm";
    this.line(271, 578, 371, 578, 0.38);
    for (let i = 0; i <= 10; i++)
      this.line(271 + i * 10, 578, 271 + i * 10, i === 0 || i === 10 ? 573 : 575.5, 0.38);
    this.text("0", 271, 583, 3.3, dim, "middle");
    this.text("100 mm", 371, 583, 3.3, dim, "end");
    this.text(tr("按实际大小打印", "Print at actual size"), 321, 573, 3.3, dim, "middle");
  }
}

// Clip diagonal hatch lines to the closed intersection paths with an even-odd test.
export function hatch(d: string) {
  if (!d) return "";
  const crossings = new Map<number, number[]>();
  for (const loop of d.split("Z")) {
    if (!loop) continue;
    const pts = loop
      .slice(1)
      .split("L")
      .map((p) => p.split(",").map(Number));
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length],
        u = a[0] + a[1],
        v = b[0] + b[1];
      for (let k = Math.ceil(Math.min(u, v) / 2); k < Math.max(u, v) / 2; k++) {
        const x = a[0] + ((b[0] - a[0]) * (k * 2 - u)) / (v - u);
        if (!crossings.has(k)) crossings.set(k, []);
        crossings.get(k)!.push(x);
      }
    }
  }
  let path = "";
  for (const [k, xs] of crossings) {
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const a = xs[i],
        b = xs[i + 1];
      path += `M${round(a)} ${round(2 * k - a)}L${round(b)} ${round(2 * k - b)}`;
    }
  }
  return path;
}

function dimension(p: Page, x1: number, x2: number, y: number, label: string) {
  p.line(x1, y, x2, y, 0.24, dim);
  for (const x of [x1, x2]) {
    p.line(x, y - 2.5, x, y + 2.5, 0.25, dim);
    const s = x === x1 ? 1 : -1;
    p.path(`M0 0L${s * 3} -0.85L${s * 3} 0.85Z`, x, y, 0.1, dim, [], dim);
  }
  if (x2 - x1 > 21) p.text(label, (x1 + x2) / 2, y - 1.6, 3.65, ink, "middle", true);
}
function section(p: Page, o: Output, key: Station, x: number) {
  const s = o.sections[key];
  const y = 546 + s.minY;
  p.layer = key + "-section";
  p.text(
    key +
      "–" +
      key +
      "′    " +
      (key === "C" ? tr("前掌", "Forefoot") : tr("后跟", "Heel")) +
      "    X = " +
      s.x +
      " mm",
    x - 89,
    487,
    4.4,
    accent,
    "start",
    true,
  );
  p.text(tr("外", "LAT"), x - 77, 525, 3.8, dim, "middle");
  p.text(tr("内", "MED"), x + 85, 525, 3.8, dim, "middle");
  p.text(key + "′", x - 77, 518, 4.5, accent, "middle", true);
  p.text(key, x + 85, 518, 4.5, accent, "middle", true);
  for (const path of s.paths) {
    p.path(hatch(path.closed), x, y, 0.18, accent);
    p.path(path.closed + path.open, x, y, 0.31, ink, [], undefined, path.part);
  }
  p.layer = key + "-dimensions";
  const left = x + s.minZ,
    right = x + s.maxZ;
  dimension(p, left, right, 556, s.width.toFixed(2));
  p.line(left, 549, left, 558, 0.2, dim);
  p.line(right, 549, right, 558, 0.2, dim);
  p.line(right + 4, 546, right + 4, 546 - s.height, 0.24, dim);
  for (const yy of [546, 546 - s.height]) p.line(right + 1, yy, right + 8, yy, 0.24, dim);
  p.text(s.height.toFixed(2), right + 6, 547 - s.height / 2, 3.65, dim);
  p.text(
    tr("外包宽 × 高", "Envelope W × H") + "    " + s.width.toFixed(2) + " × " + s.height.toFixed(2),
    x + 89,
    487,
    3.6,
    dim,
    "end",
  );
}
export function drawingPage(o: Output, bases: Partial<Record<View, ImageItem>>) {
  const p = new Page();
  const { sheet: s, record } = o;
  p.header(o, tr("鞋底工程图   /   三视图与横剖面", "Sole drawings   /   Views & sections"));
  for (const v of views) {
    const base = bases[v];
    p.layer = v + "-reference";
    const y = vpos(v);
    if (base) p.items.push({ ...base, layer: p.layer });
    if (s.layers.datum) {
      p.layer = v + "-datum";
      p.line(66, y, 354, y, 0.17, "#96a4a8", [4, 1, 0.8, 1]);
      for (const x of [70, 350])
        p.line(
          x,
          y - (v === "bottom" ? 61 : 126),
          x,
          y + (v === "bottom" ? 61 : 1),
          0.17,
          "#96a4a8",
          [4, 1, 0.8, 1],
        );
    }
    for (const stroke of o.drawing[v]) {
      const sole = isSole(stroke.part);
      if (!sole && !s.layers.upper) continue;
      p.layer = v + "-" + (sole ? "sole" : "upper") + "-" + stroke.kind;
      p.path(
        stroke.d,
        xOrigin,
        y,
        stroke.kind === "outline" ? 0.36 : 0.18,
        stroke.kind === "outline" ? ink : dim,
        [],
        undefined,
        stroke.part + (stroke.zone ? "-" + stroke.zone : ""),
      );
    }
    if (s.layers.keel) {
      const pts = keelPoints(s, v).filter(([x, y]) => x >= -12 && x <= 292 && y >= -133 && y <= 7);
      if (pts.length > 1) {
        p.layer = v + "-last-datum";
        p.path("M" + pts.map((pt) => pt.map((n) => round(n)).join(",")).join("L"), xOrigin, y, 0.44, "#205eb3");
        p.text(tr("蓝线 · 龙骨线描点", "Blue · traced last"), 365, y - 19, 3.3, "#205eb3");
      }
    }
    p.layer = v + "-label";
    const mid = y - (v === "bottom" ? 0 : 62);
    p.text("0" + (views.indexOf(v) + 1), 16, mid - 7, 4, accent, "start", true);
    p.text(viewName(v), 16, mid + 2, 6, ink, "start", true);
    p.text({ outer: "−Z", inner: "+Z", bottom: "−Y" }[v], 16, mid + 10, 3.9, dim);
    const ref = s.plates[v];
    if (ref) {
      p.text(ref.example ? tr("校准示例", "Example") : tr("参考底图", "Reference"), 365, mid - 5, 3.8, dim);
      p.text(
        !ref.calibration
          ? tr("未校准", "Uncalibrated")
          : base
            ? tr("已叠图", "Included")
            : tr("未嵌入", "Hidden"),
        365,
        mid + 2,
        3.6,
        base ? accent : dim,
      );
    }
  }
  p.layer = "section-lines";
  for (const k of stations) {
    const x = xOrigin + 280 - s.cuts[k];
    p.line(x, 50, x, 460, 0.35, accent, [4, 1.8]);
    p.text(k + "′", x, 48.5, 5.5, accent, "middle", true);
    p.text(k, x, 466, 5.5, accent, "middle", true);
  }
  p.layer = "dimensions";
  dimension(p, xOrigin, xOrigin + 280, 192, tr("设计基准 280.00", "Design datum 280.00"));
  p.text(tr("趾端基准", "Toe datum"), xOrigin - 5, 193.4, 3.5, dim, "end");
  p.text(tr("后跟 X = 0", "Heel X = 0"), 355, 193.4, 3.5, dim);
  dimension(p, 350 - s.cuts.C, 350 - s.cuts.E, 472, round(s.cuts.C - s.cuts.E, 2) + " mm");
  p.line(12, 477, 408, 477, 0.28, grid);
  p.line(210, 481, 210, 561, 0.22, grid);
  section(p, o, "C", 111);
  section(p, o, "E", 309);
  const occupied: V2[] = [];
  for (const m of s.marks) {
    p.layer = "annotation-" + markId(m);
    const color = m.status === "checked" ? accent : m.status === "changed" ? "#2a63a2" : orange;
    const x = xOrigin + m.at[0],
      y = vpos(m.view) + m.at[1];
    const ex = m.end ? xOrigin + m.end[0] : x,
      ey = m.end ? vpos(m.view) + m.end[1] : y;
    const text =
      markId(m) + (m.end ? "   " + measure(m) + " mm" : m.delta != null ? "   " + signed(m.delta) + " mm" : "");
    const w = text.length * 2.3 + 5;
    let labelX = Math.min(402 - w, Math.max(18, (x + ex) / 2 + (x > 216 ? -w - 8 : 8)));
    let labelY = (y + ey) / 2 - 12;
    if (labelY < 49) labelY = (y + ey) / 2 + 12;
    while (occupied.some((a) => Math.abs(a[0] - labelX) < w + 1 && Math.abs(a[1] - labelY) < 10)) {
      labelY += 10;
      if (labelY > 452) {
        labelY = 50;
        labelX += w + 1;
        if (labelX > 405 - w) {
          labelX = 17;
          break;
        }
      }
    }
    occupied.push([labelX, labelY]);
    if (m.end) p.line(x, y, ex, ey, 0.45, color);
    p.line((x + ex) / 2, (y + ey) / 2, labelX + w / 2, labelY, 0.34, color);
    p.rect(x - 0.85, y - 0.85, 1.7, 1.7, color);
    if (m.end) p.rect(ex - 0.85, ey - 0.85, 1.7, 1.7, color);
    p.rect(labelX, labelY - 4, w, 8, "#ffffff", color);
    p.text(text, labelX + w / 2, labelY + 1.45, 3.85, color, "middle", true, w - 2);
  }
  p.layer = "information";
  p.text(tr("鞋底外包尺寸，含边墙", "Envelope includes walls."), 16, 317, 3.8, dim);
  p.text(
    tr(
      "闭合轮廓加剖面线   /   脚下厚度与包裹高度单独校核",
      "Hatch = closed contours. Verify stack & wrap separately.",
    ),
    404,
    317,
    3.8,
    dim,
    "end",
    false,
    146,
  );
  p.text(
    record.family === "waterbomb"
      ? "H1  " + record.probes[0].height.toFixed(3) + " mm"
      : record.family.toUpperCase(),
    16,
    54,
    4.2,
    accent,
    "start",
    true,
  );
  p.text(tr("局部测线净高", "Local clearance"), 16, 61, 3.5, dim);
  return p;
}
export function embedPlate(v: View, plate: Plate): Promise<ImageItem> {
  return (async () => {
    const img = new Image();
    img.src = plate.url;
    await img.decode();
    const canvas = document.createElement("canvas");
    const y = v === "bottom" ? -64 : -133;
    const h = v === "bottom" ? 127 : 140;
    const dpi = 12;
    canvas.width = 304 * dpi;
    canvas.height = h * dpi;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(dpi, dpi);
    ctx.translate(12 + plate.x, plate.y - y);
    ctx.rotate((plate.angle * Math.PI) / 180);
    ctx.scale(plate.scale * (plate.flip ? -1 : 1), plate.scale);
    ctx.globalAlpha = plate.opacity;
    ctx.drawImage(img, 0, 0);
    return { type: "image", url: canvas.toDataURL(), x: xOrigin - 12, y: vpos(v) + y, w: 304, h };
  })();
}

function wrap(text: string, limit: number) {
  const lines: string[] = [];
  let line = "",
    n = 0;
  for (const c of text.replace(/\r/g, "")) {
    const u = c.charCodeAt(0) < 128 ? 0.65 : 1;
    if (c === "\n" || n + u > limit) {
      lines.push(line);
      line = "";
      n = 0;
    }
    if (c !== "\n") {
      line += c;
      n += u;
    }
  }
  if (line) lines.push(line);
  return lines;
}
export function registerPages(o: Output) {
  const { sheet: s, record: r } = o;
  const pages: Page[] = [];
  function add() {
    const p = new Page();
    p.header(o, tr("评审记录   /   尺寸与修改意见", "Review record   /   Probes & notes"));
    p.layer = "register";
    pages.push(p);
    return p;
  }
  let p = add();
  p.text(tr("01    局部孔位净高", "01    Local aperture clearances"), 16, 55, 6, ink, "start", true);
  p.text(
    tr("单条竖直测线，非全孔最小值。", "One vertical probe per opening, not a global minimum."),
    404,
    55,
    4,
    dim,
    "end",
  );
  const xx = [22, 89, 147, 211, 279, 344];
  p.rect(16, 63, 388, 13, "#e6f3f0");
  ["ID", "X", "Z", tr("下交点 Y", "Lower Y"), tr("上交点 Y", "Upper Y"), tr("净高 mm", "Gap mm")].forEach(
    (v, i) => p.text(v, xx[i], 72, 4.3, accent, "start", true),
  );
  let y = 76;
  for (const a of r.probes) {
    [a.id, ...[a.x, a.z, a.bottom, a.top, a.height].map((n) => n.toFixed(3))].forEach((v, i) =>
      p.text(v, xx[i], y + 9, 4.2, i === 5 ? accent : ink, "start", i === 0 || i === 5),
    );
    y += 13;
    p.line(16, y, 404, y, 0.18, grid);
  }
  if (r.family === "waterbomb") {
    const h1 = (wide: boolean) =>
      records
        .find((row) => row.family === "waterbomb" && Boolean(row.wide) === wide)!
        .probes.find((a) => a.id === "H1")!;
    const nominal = h1(false),
      other = h1(true);
    p.rect(16, y + 3, 388, 13, "#f1f5f5");
    p.text(
      tr("同一截线 H1", "Same H1 probe") + "    X = " + nominal.x + "    Z = " + nominal.z,
      22,
      y + 12,
      4.2,
      ink,
    );
    p.text(
      tr("标准", "Standard") +
        "   " +
        nominal.height.toFixed(3) +
        "     /     1.12×   " +
        other.height.toFixed(3) +
        "     /     Δ " +
        signed(other.height - nominal.height) +
        " mm",
      394,
      y + 12,
      4.2,
      accent,
      "end",
      true,
    );
    y += 17;
  }
  y += 16;
  p.text(tr("02    校核状态", "02    Checks and sources"), 16, y, 6, ink, "start", true);
  y += 11;
  p.text(
    tr(
      "X 从后跟基准起算。外包高含边墙，脚下厚度和包裹高度独立录入。龙骨线由已校准底图手动描取。",
      "X starts at heel datum. Envelope includes walls. Stack and wrap are manual inputs. Last lines are traced from calibrated references.",
    ),
    16,
    y,
    4.3,
    dim,
    "start",
    false,
    380,
  );
  y += 11;
  p.text(
    tr("形态来源", "Source") + "   ·   " + r.revision + "    /    SHA-256    " + r.sha256,
    16,
    y,
    3.9,
    ink,
    "start",
    false,
    380,
  );
  y += 10;
  const prev = s.history.at(-1);
  for (const k of stations) {
    const cut = o.sections[k];
    p.text(
      k +
        "–" +
        k +
        "′    X = " +
        cut.x +
        "     " +
        tr("外侧 Z", "Lateral Z") +
        " " +
        cut.minZ.toFixed(2) +
        "    " +
        tr("内侧 Z", "Medial Z") +
        " +" +
        cut.maxZ.toFixed(2) +
        "    Y " +
        cut.minY.toFixed(2) +
        " – " +
        cut.maxY.toFixed(2) +
        " mm" +
        (prev
          ? "      " +
            revLabel(prev.rev) +
            tr(" 至 ", " to ") +
            revLabel(s.rev) +
            "   ΔX " +
            signed(cut.x - prev.cuts[k]) +
            " mm"
          : ""),
      16,
      y,
      4.35,
    );
    y += 10;
  }
  for (const v of views) {
    const plate = s.plates[v];
    const source = plate
      ? (plate.example
          ? tr("模型校准示例", "Model example")
          : plate.original
            ? tr("P.25 设计原稿估读", "P.25 estimated reference")
            : plate.calibration && o.includePlates
              ? plate.name
              : tr("本地底图", "Local reference")) +
        "   /   " +
        (plate.calibration
          ? tr("两点长度 ", "Two-point span ") +
            plate.calibration.mm +
            " mm  ·  " +
            (o.includePlates ? tr("已嵌入", "Included") : tr("未嵌入", "Excluded"))
          : tr("未校准，已排除", "Uncalibrated, excluded"))
      : tr("未提供底图", "No underlay supplied");
    p.text(viewName(v), 16, y, 4.1, dim);
    p.text(source, 51, y, 4.1, plate ? accent : dim, "start", false, 348);
    y += 9;
  }
  y += 5;
  const delta = drop(s);
  p.rect(16, y, 388, 13, "#e6f3f0");
  p.text(
    tr("录入尺寸", "Input readings") +
      "   /   " +
      (s.inspection?.basis || tr("待项目底图或样件确认", "Pending reference or sample")),
    21,
    y + 8.8,
    4.2,
    accent,
    "start",
    true,
    298,
  );
  p.text(
    tr("跟差", "Drop") + "  " + (delta != null ? signed(delta) + " mm" : tr("待核", "Pending")),
    397,
    y + 8.8,
    4.2,
    accent,
    "end",
    true,
  );
  y += 13;
  const columns = [22, 65, 118, 170, 224, 284, 348];
  [
    tr("剖位", "Station"),
    tr("脚下厚度", "Stack"),
    tr("外侧包裹", "Lateral wrap"),
    tr("内侧包裹", "Medial wrap"),
    tr("橡胶厚度", "Rubber"),
    tr("外侧龙骨线 Y", "Lateral datum Y"),
    tr("内侧龙骨线 Y", "Medial datum Y"),
  ].forEach((v, i) => p.text(v, columns[i], y + 8, 4, dim));
  y += 12;
  for (const k of stations) {
    const a = atStation(s, k);
    p.line(16, y, 404, y, 0.2, grid);
    const values = [
      k,
      a?.stack,
      a?.lateral,
      a?.medial,
      a?.rubber,
      keelAt(s, "outer", s.cuts[k]),
      keelAt(s, "inner", s.cuts[k]),
    ];
    values.forEach((v, i) => p.text(String(v ?? "—"), columns[i], y + 8, 4.3, ink));
    y += 12;
  }
  p.line(16, y, 404, y, 0.2, grid);
  p.text(
    tr(
      "空项表示未提供或剖位已变更。龙骨线 Y 是设计坐标高度，跟差仅使用相同口径的脚下厚度。",
      "Dashes indicate missing or off-station readings. Datum Y is coordinate height. Drop uses matching stack readings.",
    ),
    16,
    y + 8,
    3.8,
    dim,
  );
  y += 24;
  const notesHeading = () => {
    p.text(
      tr("03    标注与修改建议", "03    Marks and proposed edits") + "   /   " + s.marks.length,
      16,
      y,
      6,
      ink,
      "start",
      true,
    );
    p.text(
      tr("Δ 为建议改变量，未写回模型。", "Δ is a proposal only. Geometry is unchanged."),
      404,
      y,
      4.2,
      orange,
      "end",
    );
    y += 8;
    p.line(16, y, 404, y, 0.4, ink);
  };
  notesHeading();
  if (!s.marks.length) p.text(tr("本版无批注。", "No notes for this edition."), 16, y + 13, 4.4, dim);
  for (const m of s.marks) {
    const prior = prev?.marks.find((a) => a.id === m.id);
    const photo = o.includePhotos && m.photo;
    const details = [m.body || tr("两点投影尺寸", "Projected distance")];
    if (
      prior &&
      (prior.status !== m.status ||
        prior.body !== m.body ||
        prior.delta !== m.delta ||
        prior.region !== m.region)
    )
      details.push(
        revLabel(prev!.rev) +
          "   " +
          statusName(prior.status) +
          "   " +
          (prior.delta == null ? "" : "Δ " + signed(prior.delta) + " mm   ") +
          prior.body,
      );
    const lines = wrap(details.join("\n").replace(/\n{3,}/g, "\n\n"), photo ? 63 : 83);
    const block = Math.max(photo ? 65 : 32, 26 + lines.length * 7);
    if (y + block > 555) {
      p = add();
      y = 55;
      notesHeading();
    }
    const color = m.status === "checked" ? accent : m.status === "changed" ? "#2965a4" : orange;
    p.text(
      markId(m) + "   /   " + viewName(m.view) + "   " + m.region,
      16,
      y + 10,
      4.7,
      color,
      "start",
      true,
      144,
    );
    const point = (xy: V2) =>
      "X " +
      round(280 - xy[0], 2) +
      "   " +
      (m.view === "bottom" ? "Z " : "Y ") +
      round(xy[1] * (m.view === "bottom" ? 1 : -1), 2);
    p.text(
      point(m.at) + (m.end ? tr(" 至 ", " to ") + point(m.end) : ""),
      164,
      y + 10,
      4.15,
      dim,
      "start",
      false,
      135,
    );
    p.text(
      (m.end ? measure(m) + " mm   " : "") +
        (m.delta !== undefined ? "Δ " + signed(m.delta) + " mm   " : "") +
        statusName(m.status),
      404,
      y + 10,
      4.6,
      color,
      "end",
      true,
      98,
    );
    if (photo) p.items.push({ type: "image", layer: p.layer, url: photo, x: 316, y: y + 15, w: 85, h: 46 });
    lines.forEach((s, i) => p.text(s, 16, y + 21 + i * 7, 4.25, ink, "start", false, photo ? 288 : 385));
    y += block;
    p.line(16, y, 404, y, 0.25, grid);
  }
  const removed = prev?.marks.filter((m) => !s.marks.some((n) => n.id === m.id)) ?? [];
  for (const m of removed) {
    if (y + 19 > 555) {
      p = add();
      y = 55;
      notesHeading();
    }
    p.text(
      revLabel(prev!.rev) + "  " + markId(m) + " · " + tr("本版移除", "Removed") + "  " + m.body,
      16,
      y + 9,
      3.9,
      dim,
      "start",
      false,
      385,
    );
    y += 14;
  }
  return pages;
}
