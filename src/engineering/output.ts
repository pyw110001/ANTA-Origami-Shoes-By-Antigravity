import { download } from "../files.ts";
import { views, type View } from "./geometry.ts";
import {
  drawingPage,
  embedPlate,
  H,
  registerPages,
  W,
  type ImageItem,
  type Output,
  type Page,
} from "./reviewSheet.ts";
import { markId, revLabel, drop, atStation } from "./model.ts";
import { modelName } from "./work.ts";

const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
export function vectorSvg(page: Page, o: Output) {
  const data = {
    version: "7.1",
    unit: "mm",
    source: o.record.revision,
    sha256: o.record.sha256,
    project: o.sheet.title,
    edition: o.sheet.rev,
    cuts: o.sheet.cuts,
    drop: drop(o.sheet),
    inspection: { basis: o.sheet.inspection?.basis, C: atStation(o.sheet, "C"), E: atStation(o.sheet, "E") },
    marks: o.sheet.marks.map((m) => ({ ...m, id: markId(m), photo: undefined })),
  };
  // Keep the layer stack manageable in Illustrator and Inkscape. Each mark
  // remains an independent group, with its original review text as a tooltip.
  const layers = new Map<string, typeof page.items>();
  for (const it of page.items) {
    if (!layers.has(it.layer)) layers.set(it.layer, []);
    layers.get(it.layer)!.push(it);
  }
  let groups = "";
  for (const [name, items] of layers) {
    groups += '<g id="' + name + '" inkscape:groupmode="layer" inkscape:label="' + name + '">\n';
    const mark = data.marks.find((m) => "annotation-" + m.id === name);
    if (mark) groups += "<title>" + escape([mark.id, mark.region, mark.body].join(" · ")) + "</title>\n";
    for (const it of items) {
      if (it.type === "image")
        groups += `<image x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" href="${it.url}"/>\n`;
      if (it.type === "line")
        groups += `<path${it.part ? ' data-part="' + escape(it.part) + '"' : ""} transform="translate(${it.x} ${it.y})" stroke="${it.color}" stroke-width="${it.width}" fill="${it.fill ?? "none"}"${it.dash.length ? ' stroke-dasharray="' + it.dash.join(" ") + '"' : ""} d="${it.d}"/>\n`;
      if (it.type === "label") {
        const est = Array.from(it.value).reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 1 : 0.58), 0);
        const size = it.max ? Math.min(it.size, it.max / Math.max(1, est)) : it.size;
        groups += `<text x="${it.x}" y="${it.y}" fill="${it.color}" font-size="${size}" text-anchor="${it.align}" font-weight="${it.bold ? 650 : 400}">${escape(it.value)}</text>\n`;
      }
    }
    groups += "</g>\n";
  }
  return `<?xml version="1.0" encoding="utf-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" font-family="Arial, Microsoft YaHei, Noto Sans SC, sans-serif" stroke-linecap="round" stroke-linejoin="round">
<title>${escape(o.sheet.title + " · " + modelName(o.record) + " " + revLabel(o.sheet.rev))}</title>
<metadata>${escape(JSON.stringify(data))}</metadata>
${groups}</svg>`;
}
export async function exportReview(o: Output, format: "svg" | "pdf") {
  const bases: Partial<Record<View, ImageItem>> = {};
  if (o.includePlates)
    for (const v of views) {
      const p = o.sheet.plates[v];
      if (p?.calibration) bases[v] = await embedPlate(v, p);
    }
  const page = drawingPage(o, bases);
  if (format === "svg") download(o.filename + ".svg", vectorSvg(page, o), "image/svg+xml;charset=utf-8");
  else {
    const { makePdf } = await import("./pdfWriter.ts");
    const bytes = await makePdf([page, ...registerPages(o)], o);
    download(o.filename + ".pdf", Uint8Array.from(bytes).buffer, "application/pdf");
  }
}
