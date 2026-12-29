import {
  PDFDocument,
  rgb,
  LineCapStyle,
  setLineJoin,
  LineJoinStyle,
  setTextRenderingMode,
  TextRenderingMode,
  setStrokingColor,
  setLineWidth,
  pushGraphicsState,
  popGraphicsState,
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import fontUrl from "./fonts/ReviewSC.woff?url";
import { W, H, type Page, type Output } from "./reviewSheet.ts";

const pt = 72 / 25.4;
const color = (hex: string) =>
  rgb(
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  );
export async function makePdf(pages: Page[], o: Output) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(o.sheet.title + " · " + o.record.revision);
  pdf.setCreator("SUPER A 7.1");
  pdf.setSubject("Sole engineering review · mm · A2");
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(await (await fetch(fontUrl)).arrayBuffer(), { subset: true });
  const supported = new Set(font.getCharacterSet());
  for (const [i, source] of pages.entries()) {
    const page = pdf.addPage([W * pt, H * pt]);
    page.pushOperators(setLineJoin(LineJoinStyle.Round));
    source.layer = "folio";
    source.text(i + 1 + "  /  " + pages.length, 404, 580, 4.5, "#152529", "end", true);
    for (const item of source.items) {
      const x = item.x * pt,
        y = (H - item.y) * pt;
      if (item.type === "line") {
        page.drawSvgPath(item.d, {
          x,
          y,
          scale: pt,
          borderColor: color(item.color),
          borderWidth: item.width,
          borderDashArray: item.dash,
          borderLineCap: LineCapStyle.Round,
          color: item.fill ? color(item.fill) : undefined,
        });
      } else if (item.type === "label") {
        // Rare personal names outside the shipped CJK subset retain their
        // appearance via a high-resolution local text run, not missing glyphs.
        if (Array.from(item.value).some((c) => !supported.has(c.codePointAt(0)!))) {
          const canvas = document.createElement("canvas"),
            ctx = canvas.getContext("2d")!;
          const css = (item.bold ? "bold " : "") + "110px Arial, Microsoft YaHei, sans-serif";
          ctx.font = css;
          const w = ctx.measureText(item.value).width;
          canvas.width = Math.ceil(w) + 10;
          canvas.height = 156;
          ctx.font = css;
          ctx.fillStyle = item.color;
          ctx.fillText(item.value, 5, 120);
          const scale = Math.min(item.size / 110, (item.max ?? W) / canvas.width) * pt;
          const pic = await pdf.embedPng(canvas.toDataURL());
          page.drawImage(pic, {
            x: x - (item.align === "middle" ? w / 2 : item.align === "end" ? w : 0) * scale - 5 * scale,
            y: y - 36 * scale,
            width: canvas.width * scale,
            height: 156 * scale,
          });
          continue;
        }
        const natural = font.widthOfTextAtSize(item.value, item.size * pt);
        const width = Math.min(natural, (item.max ?? W) * pt);
        const size = item.size * pt * (natural ? width / natural : 1);
        const left = x - (item.align === "middle" ? width / 2 : item.align === "end" ? width : 0);
        if (item.bold)
          page.pushOperators(
            pushGraphicsState(),
            setLineWidth(size * 0.024),
            setStrokingColor(color(item.color)),
            setTextRenderingMode(TextRenderingMode.FillAndOutline),
          );
        page.drawText(item.value, { font, size, x: left, y, color: color(item.color) });
        if (item.bold) page.pushOperators(popGraphicsState());
      } else {
        const img = await (item.url.startsWith("data:image/jpeg")
          ? pdf.embedJpg(item.url)
          : pdf.embedPng(item.url));
        const s = Math.min(item.w / img.width, item.h / img.height) * pt;
        const w = img.width * s,
          h = img.height * s;
        page.drawImage(img, {
          x: x + (item.w * pt - w) / 2,
          y: y - (item.h * pt + h) / 2,
          width: w,
          height: h,
        });
      }
    }
  }
  return pdf.save();
}
