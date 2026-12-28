// Trace each section from the paper and nominal stations to the real triangles.
// Keep the ID and source digest in every row, so filtering in a spreadsheet is safe.
import { mkdirSync, writeFileSync } from "node:fs";
import { placement } from "../../src/study/placement.ts";
import { records } from "../../src/study/registry.ts";
const dir = "output/study/tables";
mkdirSync(dir, { recursive: true });
const csv = (name, rows) => {
  const escape = (v) => '"' + String(v).replaceAll('"', '""') + '"';
  writeFileSync(
    dir + "/" + name + ".csv",
    "\ufeff" + rows.map((r) => r.map(escape).join(",")).join("\r\n") + "\r\n",
    "utf8",
  );
};
const mm = (x) => Number(x).toFixed(3);
const prefix = ["整鞋版本", "构型", "依据", "纸样取形角_deg", "纸样角定义"];
const ending = ["整鞋_SHA256", "鞋底_SHA256", "脚本组_SHA256", "纸样_SHA256"];
const zones = [
  [
    ...prefix,
    "着色组",
    "部位",
    "部位_EN",
    "名义起点_X_mm",
    "名义终点_X_mm",
    "网格起点_X_mm",
    "网格终点_X_mm",
    "名义中心_X_mm",
    "列距_mm",
    "中排错移_mm",
    "关联孔位",
    "网格节点",
    "三角面起始_含_0基",
    "三角面终止_不含",
    "三角面数",
    ...ending,
  ],
];
const apertures = [
  [
    ...prefix,
    "孔位",
    "相邻着色组",
    "中心线_X_mm",
    "探针_Y_mm",
    "中心线_Z_mm",
    "下缘_Y_mm",
    "上缘_Y_mm",
    "局部净高_mm",
    "检查线1_Y_mm",
    "检查线2_Y_mm",
    "检查线3_Y_mm",
    "横向抽查贯通",
    "范围",
    ...ending,
  ],
];
for (const r of records) {
  const water = r.family === "waterbomb";
  const a = [
    r.revision,
    r.family,
    water ? "原案外形重建" : "同楦衍生设计",
    r.paper.degrees,
    water ? "q 对折角" : r.family === "miura" ? "θ 面倾角" : "α 单格圆心角",
  ];
  const b = [r.sha256, r.soleSha256, r.sourceHash, r.paperSha];
  const ids = new Map();
  for (const z of r.zones) {
    const p = placement(r, z.id);
    for (const probe of p.probes) ids.set(probe.id, [...(ids.get(probe.id) || []), z.id]);
    const pitch = p.kind === "fan" ? ["", ""] : [mm(p.pitch), mm(p.shift * p.pitch)];
    zones.push([
      ...a,
      z.id,
      z.name,
      z.en,
      mm(p.start),
      mm(p.end),
      ...z.x.map(mm),
      mm(p.center),
      ...pitch,
      p.probes.map((q) => q.id).join(" / "),
      "cmf_midsole_folds",
      z.first,
      z.first + z.count,
      z.count,
      ...b,
    ]);
  }
  for (const p of r.probes) {
    const y = [0.25, 0.5, 0.75].map((f) => mm(p.bottom + p.height * f));
    apertures.push([
      ...a,
      p.id,
      p.id === "A" ? "中足桥" : ids.get(p.id).join(" / "),
      mm(p.x),
      mm(p.y),
      mm(p.z),
      mm(p.bottom),
      mm(p.top),
      mm(p.height),
      ...y,
      p.through ? "是" : "否",
      "未受力 GLB 局部射线，非实样。检查线坐标由三位小数的测量记录重算。",
      ...b,
    ]);
  }
}
csv("zones", zones);
csv("apertures", apertures);
console.log(zones.length - 1, "zone records /", apertures.length - 1, "aperture records");
