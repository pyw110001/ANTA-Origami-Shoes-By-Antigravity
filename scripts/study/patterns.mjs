// Source-unit crease sheets for independent checks. Keep sheet/viewBox units
// equal in mm. The press-formed shell cannot be developed back into this net.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { paper, foldSpec, paperError } from "../../src/study/folds.ts";
const out = "output/study/patterns";
mkdirSync(out, { recursive: true });
const info = JSON.parse(readFileSync("src/study/assets/construction.json", "utf8"));
const all = [];
const names = {
  waterbomb: ["水雷折", "Waterbomb", "q", "折深", "半收口"],
  miura: ["三浦折", "Miura", "θ", "折高", "行错移"],
  yoshimura: ["吉村折", "Yoshimura", "α", "弦高", "行距"],
};
for (const [family, [cn, en, parameter, hLabel, vLabel]] of Object.entries(names)) {
  const spec = foldSpec[family],
    flat = paper(family, 0),
    formed = paper(family);
  const vals = flat.points.map(([x, y]) => [x, -y]);
  const extremes = (i) => [Math.min(...vals.map((a) => a[i])), Math.max(...vals.map((a) => a[i]))];
  const [x0, x1] = extremes(0),
    [y0, y1] = extremes(1);
  const at = (i) => [vals[i][0] - (x0 + x1) / 2 + 105, vals[i][1] - (y0 + y1) / 2 + 122];
  const s = [];
  s.push(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 297" width="210mm" height="297mm" fill="#172326" font-family="Microsoft YaHei,Noto Sans SC,Arial,sans-serif" font-size="3.5">',
  );
  s.push("<title>SUPER A · " + cn + " / " + en + '</title><rect width="210" height="297" fill="#ffffff"/>');
  s.push(
    '<text x="16" y="20" font-weight="700" font-size="5.8">SUPER A</text><text x="194" y="20" text-anchor="end">07　 /　 纸样研究　 1 ∶ 1</text><path d="M16 26 H194" stroke="#dae0df" stroke-width=".3"/>',
  );
  s.push('<text x="16" y="44" font-size="9" font-weight="700">' + cn + "　" + en + "</text>");
  s.push(
    '<text x="16" y="55">a = ' +
      spec.a +
      " mm　　 b = " +
      spec.b +
      " mm" +
      (spec.sector ? "　　 γ = " + spec.sector + "°" : "") +
      "　　 " +
      parameter +
      " = " +
      spec.degrees +
      "°（取形参考角）</text>",
  );
  s.push(
    '<text x="105" y="81" fill="#526266" text-anchor="middle">展开包络　' +
      (x1 - x0).toFixed(2) +
      " × " +
      (y1 - y0).toFixed(2) +
      " mm</text>",
  );
  const line = {
    B: ["#172326", ".32", "裁边　Boundary"],
    M: ["#be5219", ".28", "山折　Mountain"],
    V: ["#0e68ad", ".28", "谷折　Valley"],
  };
  for (const [k, [stroke, thickness, label]] of Object.entries(line)) {
    const x = 20 + Object.keys(line).indexOf(k) * 60;
    s.push(
      '<g id="' +
        k +
        '" fill="none" stroke="' +
        stroke +
        '" stroke-width="' +
        thickness +
        '" ' +
        (k === "V" ? 'stroke-dasharray="1.35 .85"' : "") +
        ">",
    );
    for (const [a, b, r] of flat.creases)
      if (r === k) s.push('<path d="M' + at(a).join(" ") + " L" + at(b).join(" ") + '"/>');
    s.push('<path d="M' + x + ' 167 h12"/></g><text x="' + (x + 16) + '" y="168.3">' + label + "</text>");
  }
  s.push(
    '<g stroke="#0b6056" stroke-width=".35"><path d="M16 194 h50 m-50 -2 v4 M66 192 v4"/></g><text x="72" y="195">50 mm 校验线　/　打印时用实际尺寸，关闭适应页面。</text>',
  );
  s.push('<rect x="16" y="209" width="178" height="45" rx="2" fill="#f0f4f3"/>');
  s.push('<text x="22" y="220" font-weight="700" font-size="4">如何与三维模型核对</text>');
  s.push(
    '<text x="22" y="230">在工作台打开「原案与推导」的「纸样折叠」，把 ' +
      parameter +
      " 调到 " +
      spec.degrees +
      "°。</text>",
  );
  s.push(
    '<text x="22" y="239">' +
      hLabel +
      "应为 " +
      formed.height.toFixed(2) +
      " mm，" +
      vLabel +
      "应为 " +
      formed.offset.toFixed(2) +
      " mm。比较时保持正反面一致。</text>",
  );
  s.push(
    '<text x="22" y="248">只用于核对纸样连接关系。鞋底还经过缩放、裁切、加厚与开孔，不能按此图开模。</text>',
  );
  s.push(
    '<path d="M16 269 H194" stroke="#dae0df" stroke-width=".3"/><text x="16" y="278" fill="#536363">SUPER A　·　' +
      en +
      '　 /　 07</text><text x="194" y="278" text-anchor="end" fill="#536363">纸样　' +
      info.records[0].paperSha.slice(0, 16) +
      "</text></svg>",
  );
  writeFileSync(out + "/" + en + ".svg", s.join("\n"));
  all.push({ family, parameter, spec, flat, formed, maxLengthError: paperError(family, spec.degrees) });
}
writeFileSync(out + "/nets.json", JSON.stringify(all, null, 2) + "\n");
