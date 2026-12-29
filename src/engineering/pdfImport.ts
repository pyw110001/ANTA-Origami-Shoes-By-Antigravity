import { getDocument, PDFWorker } from "pdfjs-dist";
import workerText from "pdfjs-dist/build/pdf.worker.min.mjs?raw";
import { canvasRaster, MAX_SOURCE } from "./reference.ts";

// Local resources even when launched as a single file:// HTML. No PDF script
// evaluation, remote CMap URL, iframe or document upload.
const data = import.meta.glob<string>(
  [
    "/node_modules/pdfjs-dist/cmaps/*GB*.bcmap",
    "/node_modules/pdfjs-dist/standard_fonts/*.{ttf,pfb}",
    "/node_modules/pdfjs-dist/wasm/{openjpeg,jbig2,qcms_bg}.wasm",
  ],
  { eager: true, import: "default", query: "?url&inline" },
);
class BinaryDataFactory {
  async fetch({ filename }: { filename: string }) {
    const entry = Object.entries(data).find(([key]) => key.split("/").at(-1) === filename);
    if (!entry) throw Error("Unsupported PDF resource");
    const res = await fetch(entry[1]);
    return new Uint8Array(await res.arrayBuffer());
  }
}
let workerUri: Promise<string> | undefined;
function localWorkerUri() {
  // A data module avoids blob:null module restrictions on a file:// origin.
  return (workerUri ??= new Promise<string>((resolve, reject) => {
    const blob = new Blob([workerText], { type: "text/javascript" });
    if (location.protocol !== "file:") {
      resolve(URL.createObjectURL(blob));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  }));
}
export async function readPdf(file: File) {
  if (file.size > MAX_SOURCE) throw Error("size");
  const [data, src] = await Promise.all([file.arrayBuffer(), localWorkerUri()]);
  const port = new Worker(src, { type: "module", name: "SUPER A PDF" });
  const worker = PDFWorker.create({ port });
  const task = getDocument({
    data,
    worker,
    useWorkerFetch: false,
    BinaryDataFactory,
    cMapPacked: true,
    enableXfa: false,
    useSystemFonts: true,
    maxImageSize: 80000000,
  });
  const close = async () => {
    try {
      await task.destroy();
    } finally {
      worker.destroy();
      port.terminate();
    }
  };
  try {
    const pdf = await Promise.race([
      task.promise,
      new Promise<never>((_, reject) => {
        port.onerror = () => reject(Error("PDF worker unavailable"));
      }),
    ]);
    return {
      count: pdf.numPages,
      async render(n: number) {
        const page = await pdf.getPage(n);
        const bounds = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 3900 / Math.max(bounds.width, bounds.height) });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvas, viewport, background: "#fff" }).promise;
        page.cleanup();
        return canvasRaster(canvas, file.name + " · p." + n);
      },
      close,
    };
  } catch (e) {
    await close();
    throw e;
  }
}
