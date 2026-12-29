import { clamp, distance, round, stationX, views, type V2, type Station, type View } from "./geometry.ts";
import type { StudyRecord } from "../study/registry.ts";

export type Tool =
  | "select"
  | "pan"
  | "ruler"
  | "note"
  | "move"
  | "calibrate"
  | "heel"
  | "toe"
  | "ground"
  | "keel";
export type Status = "open" | "changed" | "checked";
export type Layer = "outline" | "detail" | "upper" | "marks" | "cuts" | "datum" | "grid" | "base" | "keel";
export interface Plate {
  url: string;
  name: string;
  w: number;
  h: number;
  x: number;
  y: number;
  scale: number;
  angle: number;
  flip: boolean;
  opacity: number;
  calibration?: { a: V2; b: V2; mm: number };
  keel?: V2[]; // digitised source pixels, updated by registration, never guessed from the top shell
  example?: boolean;
  original?: boolean;
}
export interface Mark {
  id: number;
  view: View;
  at: V2;
  end?: V2;
  region: string;
  body: string;
  delta?: number;
  status: Status;
  photo?: string;
}
export type Cuts = Record<Station, number>;
export type Reading = { x: number; stack?: number; lateral?: number; medial?: number; rubber?: number };
export type Inspection = { basis: string; readings: Partial<Record<Station, Reading>> };
export interface Revision {
  rev: number;
  date: string;
  cuts: Cuts;
  marks: Omit<Mark, "photo">[];
  references: string[];
  inspection?: Inspection;
}
export interface Sheet {
  format: "super-a-engineering";
  version: 1;
  sha256: string;
  revision: string;
  rev: number;
  title: string;
  cuts: Cuts;
  layers: Record<Layer, boolean>;
  plates: Partial<Record<View, Plate>>;
  marks: Mark[];
  nextId: number;
  history: Revision[];
  inspection?: Inspection;
}
export interface Undo {
  past: Sheet[];
  now: Sheet;
  future: Sheet[];
  saved?: Sheet;
}
export type Change = (patch: Partial<Sheet>, merge?: boolean) => void;
export const revLabel = (rev: number) => "V" + String(rev).padStart(2, "0");
export const signed = (n: number) => (n > 0 ? "+" : "") + round(n);
export const markId = (m: Mark) => (m.end ? "D" : "N") + String(m.id).padStart(2, "0");
export const measure = (m: Mark) => (m.end ? round(distance(m.at, m.end), 2) : undefined);
export const platePoint = (p: Plate, uv: V2): V2 => {
  const r = (p.angle * Math.PI) / 180,
    u = uv[0] * (p.flip ? -1 : 1);
  return [
    p.x + p.scale * (Math.cos(r) * u - Math.sin(r) * uv[1]),
    p.y + p.scale * (Math.sin(r) * u + Math.cos(r) * uv[1]),
  ];
};
export function sourcePixel(p: Plate, at: V2): V2 {
  const x = (at[0] - p.x) / p.scale,
    y = (at[1] - p.y) / p.scale;
  const r = (-p.angle * Math.PI) / 180;
  return [(Math.cos(r) * x - Math.sin(r) * y) * (p.flip ? -1 : 1), Math.sin(r) * x + Math.cos(r) * y];
}
export function aboutPixel(plate: Plate, uv: V2, patch: Partial<Plate>): Plate {
  const a = platePoint(plate, uv),
    p = { ...plate, ...patch },
    b = platePoint(p, uv);
  return { ...p, x: p.x + a[0] - b[0], y: p.y + a[1] - b[1] };
}
export function calibrate(p: Plate, a: V2, b: V2, mm: number): Plate {
  const length = distance(a, b);
  if (!Number.isFinite(mm) || mm <= 0 || mm > 10000 || length < 1 || !Number.isFinite(length))
    throw Error("Invalid calibration");
  return aboutPixel(p, a, { scale: mm / length, calibration: { a, b, mm } });
}
export function placeDatum(plate: Plate, at: V2, tool: "heel" | "toe" | "ground"): Plate {
  return tool === "ground"
    ? { ...plate, y: plate.y - at[1] }
    : { ...plate, x: plate.x - at[0] + (tool === "heel" ? 280 : 0) };
}
export function plateTransform(p: Plate) {
  return `translate(${p.x} ${p.y}) rotate(${p.angle}) scale(${p.scale * (p.flip ? -1 : 1)} ${p.scale})`;
}

export function fresh(record: StudyRecord): Sheet {
  return {
    format: "super-a-engineering",
    version: 1,
    revision: record.revision,
    sha256: record.sha256,
    rev: 1,
    title: "SUPER A",
    cuts: { C: 184, E: 47 },
    layers: {
      outline: true,
      detail: true,
      upper: true,
      marks: true,
      cuts: true,
      datum: false,
      grid: true,
      base: true,
      keel: true,
    },
    marks: [],
    plates: {},
    nextId: 1,
    history: [],
  };
}
export function freezeVersion(p: Sheet, date: string): Partial<Sheet> {
  const snapshot: Revision = {
    rev: p.rev,
    date,
    cuts: p.cuts,
    inspection: p.inspection,
    marks: p.marks.map((m) => ({ ...m, photo: undefined })),
    references: views.flatMap((v) => (p.plates[v] ? [v + " · " + p.plates[v]!.name] : [])),
  };
  return { rev: p.rev + 1, history: [...p.history, snapshot] };
}
export function newUndo(now: Sheet): Undo {
  return { past: [], now, future: [], saved: now };
}
export function update(h: Undo, change: Partial<Sheet>, merge = false): Undo {
  const past = merge && h.past.length ? h.past : [...h.past.slice(-39), h.now];
  return { past, now: { ...h.now, ...change }, future: [], saved: h.saved };
}
export function step(h: Undo, redo = false): Undo {
  const from = redo ? h.future : h.past,
    now = from.at(-1);
  if (!now) return h;
  return redo
    ? { ...h, past: [...h.past, h.now], now, future: from.slice(0, -1) }
    : { ...h, past: from.slice(0, -1), now, future: [...h.future, h.now] };
}

const number = (v: number, limit = 1e6) => Number.isFinite(v) && Math.abs(v) <= limit;
const label = (v: string, max: number) =>
  typeof v === "string" && v.length <= max && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v);
const point = (v: V2) => Array.isArray(v) && v.length === 2 && number(v[0]) && number(v[1]);
const png = (s: string) =>
  typeof s === "string" &&
  s.length <= 32 * 1024 * 1024 &&
  /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(s);
const validCuts = (c: Cuts) => c && c.C === stationX("C", c.C) && c.E === stationX("E", c.E);
function validMarks(marks: Mark[]) {
  const inView = (p: V2, v: View) => point(p) && distance(p, constrainPoint(p, v)) < 0.001;
  return (
    Array.isArray(marks) &&
    marks.length <= 500 &&
    new Set(marks.map((m) => m.id)).size === marks.length &&
    marks.every(
      (m) =>
        m &&
        Number.isSafeInteger(m.id) &&
        m.id > 0 &&
        views.includes(m.view) &&
        inView(m.at, m.view) &&
        (m.end === undefined || (inView(m.end, m.view) && distance(m.end, m.at) >= 0.01)) &&
        label(m.body, 480) &&
        label(m.region, 40) &&
        ["open", "changed", "checked"].includes(m.status) &&
        (m.delta === undefined || number(m.delta, 1000)) &&
        (m.photo === undefined || png(m.photo)),
    )
  );
}
function validPlate(p: Plate) {
  const c = p.calibration;
  if (
    !Number.isInteger(p.w) ||
    !Number.isInteger(p.h) ||
    p.w < 1 ||
    p.h < 1 ||
    p.w > 6000 ||
    p.h > 6000 ||
    p.w * p.h > 18000000
  )
    return false;
  const inside = (pt: V2) => point(pt) && pt[0] >= 0 && pt[0] <= p.w && pt[1] >= 0 && pt[1] <= p.h;
  return (
    label(p.name, 255) &&
    png(p.url) &&
    number(p.x) &&
    number(p.y) &&
    number(p.scale, 10000) &&
    p.scale > 0 &&
    number(p.angle, 360) &&
    number(p.opacity, 1) &&
    p.opacity >= 0 &&
    typeof p.flip === "boolean" &&
    (p.keel === undefined || (Array.isArray(p.keel) && p.keel.length <= 300 && p.keel.every(inside))) &&
    (!c ||
      (inside(c.a) &&
        inside(c.b) &&
        number(c.mm, 10000) &&
        c.mm > 0 &&
        distance(c.a, c.b) >= 1 &&
        Math.abs(distance(c.a, c.b) * p.scale - c.mm) < 0.00001))
  );
}
function validInspection(i?: Inspection) {
  return (
    i === undefined ||
    (!!i &&
      label(i.basis, 96) &&
      !!i.readings &&
      Object.entries(i.readings).every(
        ([key, r]) =>
          (key === "C" || key === "E") &&
          !!r &&
          number(r.x) &&
          r.x === stationX(key, r.x) &&
          [r.stack, r.lateral, r.medial, r.rubber].every((v) => v === undefined || (number(v, 150) && v >= 0)),
      ))
  );
}
export function atStation(p: Sheet, key: Station) {
  const r = p.inspection?.readings[key];
  return r?.x === p.cuts[key] ? r : undefined;
}
export function drop(p: Sheet) {
  const c = atStation(p, "C")?.stack,
    e = atStation(p, "E")?.stack;
  return c != null && e != null && p.inspection?.basis.trim() ? round(e - c) : undefined;
}
export function keelPoints(p: Sheet, v: View): V2[] {
  if (v === "bottom") return [];
  const a = p.plates[v],
    b = p.plates[v === "outer" ? "inner" : "outer"];
  const source = a?.calibration && a.keel?.length ? a : b;
  if (!source?.calibration || !source.keel) return [];
  return source.keel.map((uv) => platePoint(source, uv)).sort((a, b) => a[0] - b[0]);
}
export function keelAt(p: Sheet, v: View, x: number) {
  const points = keelPoints(p, v);
  const target = 280 - x;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1],
      [x1, y1] = points[i];
    if (x0 <= target && x1 >= target && x1 > x0) return round(-y0 - ((y1 - y0) * (target - x0)) / (x1 - x0), 2);
  }
}
export const maxFile = 96 * 1024 * 1024;
export function parseSheet(text: string, models: StudyRecord[]) {
  if (text.length > maxFile) throw Error("size");
  const p: Sheet = JSON.parse(text.replace(/^\uFEFF/, ""));
  const rec = models.find((m) => m.sha256 === p?.sha256 && m.revision === p.revision);
  if (p?.format !== "super-a-engineering" || p.version !== 1 || !rec) throw Error("version");
  if (
    !label(p.title, 48) ||
    !validCuts(p.cuts) ||
    !Number.isSafeInteger(p.rev) ||
    p.rev < 1 ||
    !Number.isSafeInteger(p.nextId) ||
    p.nextId < 1 ||
    !validMarks(p.marks) ||
    p.marks.some((m) => m.id >= p.nextId) ||
    !p.layers ||
    !(Object.keys(fresh(rec).layers) as Layer[]).every((k) => typeof p.layers[k] === "boolean") ||
    !validInspection(p.inspection) ||
    !p.plates ||
    !Object.entries(p.plates).every(([v, a]) => views.includes(v as View) && a && validPlate(a)) ||
    !Array.isArray(p.history) ||
    p.history.length !== p.rev - 1 ||
    !p.history.every(
      (h, i) =>
        h.rev === i + 1 &&
        label(h.date, 32) &&
        validInspection(h.inspection) &&
        validCuts(h.cuts) &&
        validMarks(h.marks) &&
        Array.isArray(h.references) &&
        h.references.every((n) => label(n, 280)),
    )
  )
    throw Error("document");
  return p;
}
export function constrainPoint(p: V2, view: View): V2 {
  return [
    round(clamp(p[0], -12, 292)),
    round(clamp(p[1], view === "bottom" ? -64 : -133, view === "bottom" ? 63 : 7)),
  ];
}
