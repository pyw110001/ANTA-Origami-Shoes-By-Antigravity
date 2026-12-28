import { reference, type StudyRecord } from "./registry.ts";
import { waterbombStations } from "./folds.ts";

// Rectangles within the unwarped 1278 × 632 px crop, not shoe dimensions.
export const crops = {
  whole: [0, 0, 1278, 632],
  fore: [72, 320, 646, 306],
  mid: [533, 312, 505, 320],
  heel: [822, 300, 456, 332],
} as const;
export type Crop = keyof typeof crops;

const { heel, toe, length, landmarks } = reference.side;
const pxPerMm = (heel - toe) / length;
export const ground = 602;
export const station = (u: number) => (heel - u) / pxPerMm;
export const sourceU = (x: number) => heel - x * pxPerMm;

export function sideFrame(crop: Crop) {
  const [u, v, w, h] = crops[crop];
  // The cmf viewer centres the mesh separately. These are original GLB
  // coordinates in metres. Keep one scale on both axes, even in close-up.
  return {
    x: station(u + w / 2) / 1000,
    y: (ground - v - h / 2) / (1000 * pxPerMm),
    halfWidth: w / (2000 * pxPerMm),
    halfHeight: h / (2000 * pxPerMm),
  };
}

// Read by eye on the P.25 source. A split tail has no unique centre, so W00
// is deliberately omitted. These are independent of the design stations.
const observed = { W01: 955, W02: 624, W03: 444, W04: 296, W05: 172 };
export function sideMarks(record: StudyRecord) {
  const points = landmarks
    .filter((p) => p.id === "A" || record.family === "waterbomb")
    .map((p) => ({
      id: p.id,
      u: p.u,
      x: record.probes.find((s) => s.id === p.id)!.x,
    }));
  if (record.family === "waterbomb")
    for (const s of waterbombStations) {
      if (s.id === "W00") continue;
      points.push({ id: s.id, u: observed[s.id], x: s.x });
    }
  return points.sort((a, b) => a.u - b.u);
}
