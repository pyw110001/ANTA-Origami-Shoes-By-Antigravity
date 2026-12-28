import {
  bridge,
  foldSpec,
  miuraBands,
  miuraDimensions,
  waterbombBays,
  waterbombStations,
  yoshimuraBands,
} from "./folds.ts";
import type { StudyRecord } from "./registry.ts";

// Nominal stations used by the mould generator. Zone.x, in contrast, is
// measured on the painted triangles, including their bevels and overlaps.
export function placement(record: StudyRecord, id: string) {
  const i = record.zones.findIndex((z) => z.id === id);
  if (i < 0) throw new RangeError("Unknown zone: " + id);
  if (record.family === "waterbomb") {
    const { x, r } = waterbombStations[i];
    const bays = waterbombBays.filter((b) => b.from === i || b.to === i);
    const probes = record.probes.filter((p) => bays.some((b) => b.id === p.id));
    return { kind: "fan" as const, center: x, r, probes, start: x - r, end: x + r, heel: x < bridge.center };
  }
  const isM = record.family === "miura";
  const bands = isM ? miuraBands : yoshimuraBands;
  const group = isM ? 2 : 1;
  const heel = i * group < bands[0].columns;
  const band = bands[heel ? 0 : 1];
  const first = i * group - (heel ? 0 : bands[0].columns);
  const { V, L } = miuraDimensions(foldSpec.miura.degrees);
  const shift = isM ? V / L : 0.5;
  const pitch = (band.end - band.start) / (band.columns + (isM ? shift : 0));
  const start = band.start + first * pitch,
    end = start + group * pitch;
  const probes = record.probes.filter((p) => p.id.startsWith(id));
  return {
    kind: isM ? ("pleat" as const) : ("stagger" as const),
    band,
    first,
    group,
    start,
    end,
    center: (start + end) / 2,
    shift,
    pitch,
    heel,
    probes,
  };
}
