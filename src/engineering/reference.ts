import { type Plate } from "./model.ts";
import type { Drawing, View } from "./geometry.ts";
import p25 from "../study/reference/p25.jpg?url";
import { ground } from "../study/registration.ts";
import { reference } from "../study/registry.ts";

export type Raster = Pick<Plate, "url" | "name" | "w" | "h">;
export const MAX_SOURCE = 64 * 1024 * 1024;
export function canvasRaster(canvas: HTMLCanvasElement, name: string, photo = false): Raster {
  const url = photo ? canvas.toDataURL("image/jpeg", 0.9) : canvas.toDataURL("image/png");
  if (url === "data:," || url.length > 32 * 1024 * 1024) throw Error("size");
  return { name: name.slice(0, 255), url, w: canvas.width, h: canvas.height };
}
export async function rasterFile(file: File, photo = false): Promise<Raster> {
  if (file.size > MAX_SOURCE) throw Error("size");
  const svg = /\.svg$/i.test(file.name) || file.type === "image/svg+xml";
  // Never put supplied SVG markup in the DOM. Only store its decoded pixels.
  let blob: Blob = file;
  if (svg) {
    const xml = new DOMParser().parseFromString(await file.text(), "image/svg+xml");
    const root = xml.documentElement;
    if (root.localName !== "svg" || xml.querySelector("parsererror,script,foreignObject")) throw Error("svg");
    const vb = root
      .getAttribute("viewBox")
      ?.split(/[\s,]+/)
      .map(Number);
    if (vb?.length === 4 && vb[2] > 0 && vb[3] > 0) {
      const factor = 3600 / Math.max(vb[2], vb[3]);
      root.setAttribute("width", String(Math.round(vb[2] * factor)));
      root.setAttribute("height", String(Math.round(vb[3] * factor)));
    }
    blob = new Blob([new XMLSerializer().serializeToString(root)], { type: "image/svg+xml" });
  }
  const objectURL = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = objectURL;
    await img.decode();
    const scale = Math.min(
      photo ? 1 : svg ? 16 : 1,
      (photo ? 1280 : 3900) / Math.max(img.naturalWidth, img.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    if (!canvas.width || !canvas.height) throw Error("empty");
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvasRaster(canvas, file.name, photo);
  } finally {
    URL.revokeObjectURL(objectURL);
  }
}

export function fitPlate(img: Raster, view: View): Plate {
  const scale = Math.min(302 / img.w, (view === "bottom" ? 130 : 137) / img.h);
  return {
    ...img,
    x: 140 - (img.w * scale) / 2,
    y: (view === "bottom" ? 0 : -63) - (img.h * scale) / 2,
    angle: 0,
    scale,
    flip: false,
    opacity: 0.42,
  };
}

// The P.25 crop has three manually estimated anchors. Keep this distinct
// from a measured dimension even when it appears well aligned on screen.
export async function originalPlate(): Promise<Plate> {
  const response = await fetch(p25);
  if (!response.ok) throw Error("P.25");
  const source = await rasterFile(
    new File([await response.blob()], "SUPER A · P.25.jpg", { type: "image/jpeg" }),
    true,
  );
  const { heel, toe, length } = reference.side;
  const scale = length / (heel - toe);
  return {
    ...fitPlate(source, "outer"),
    x: -toe * scale,
    y: -ground * scale,
    scale,
    original: true,
    opacity: 0.47,
  };
}

export function exampleSvg(drawing: Drawing, view: View) {
  const top = view === "bottom" ? -65 : -130;
  const lines = drawing[view]
    .map((s) => `<path d="${s.d}" stroke-width="${s.kind === "detail" ? 0.24 : 0.44}"/>`)
    .join("");
  const y = top + 9;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 ${top} 300 136" width="300mm" height="136mm">
   <rect x="-10" y="${top}" width="300" height="136" fill="#fff"/>
   <g stroke="#1474ae" fill="none">${lines}<path d="M0 0H280 M0 -4V4 M280 -4V4" stroke-width=".27" stroke-dasharray="1 1"/></g>
   <g stroke="#07699c" stroke-width=".48"><path d="M0 ${y}h64.5 M0 ${y - 3}v6 M64.5 ${y - 3}v6"/></g>
   <g fill="#075b95" font-family="Arial,sans-serif"><text x="32.25" y="${y - 2}" text-anchor="middle" font-size="4">64.5 mm</text>
   <text x="0" y="${y + 9}" font-size="3.7">SUPER A  /  STUDY 07  ·  DEMO</text></g></svg>`;
}
export async function example(drawing: Drawing, view: View): Promise<Plate> {
  const img = await rasterFile(
    new File([exampleSvg(drawing, view)], "SUPER-A-demo-" + view + ".svg", { type: "image/svg+xml" }),
  );
  // The two ticks are synthetic control points 64.5 mm apart, never a reported shoe measurement.
  const px = img.w / 300;
  return {
    ...fitPlate(img, view),
    x: -10,
    y: view === "bottom" ? -65 : -130,
    scale: 1 / px,
    example: true,
    opacity: 0.6,
    calibration: { a: [10 * px, 9 * px], b: [74.5 * px, 9 * px], mm: 64.5 },
  };
}
