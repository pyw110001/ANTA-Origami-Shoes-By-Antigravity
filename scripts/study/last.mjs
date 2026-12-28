import { curve, seq, sm, clamp, cleanStations } from "./mesh.mjs";
import { waterbombStations } from "../../src/study/folds.ts";

// p.25 outer side, p.29 bottom and top views. The reference supplies proportions,
// not a factory last. X from heel, half-width, center offset, seat, ground line.
// The heel flare rolls under the back, then lifts at the A shank and toe spring.
export const stations = [
  [0, 1, 0, 37.4, 24.2],
  [1, 8, 0, 38.4, 20.2],
  [3, 16, 0.2, 40, 16.6],
  [6, 23, 0.4, 41.8, 13],
  [10, 28, 0, 43.7, 10],
  [17, 33.6, -1, 44.8, 6.1],
  [26, 37.5, -1.4, 45.8, 3.4],
  [37, 39.3, -1.6, 46.3, 1.1],
  [50, 40.1, -1.7, 46.5, 0],
  [66, 39.4, -0.7, 46.4, 0.2],
  [73, 38.1, 0, 46.6, 1],
  [81, 35, 0.5, 47.1, 3.9],
  [96, 31.9, 2.1, 48.1, 9],
  [105, 31.6, 3.2, 48.2, 10],
  [117, 32.5, 3.7, 47.7, 9.2],
  [128, 34.2, 3.6, 46.6, 6.7],
  [140, 37.2, 3.1, 44.6, 1.5],
  [148, 40, 2.6, 42.8, 0.2],
  [162, 44.4, 1.6, 39.6, 0],
  [175, 48.1, 1.3, 37.1, 0],
  [187, 50.4, 0.9, 35.7, 0.1],
  [200, 52, 0.5, 35.5, 1.1],
  [211, 52.5, -0.2, 35.5, 2.6],
  [222, 52, -1, 36.7, 4.7],
  [235, 50.2, -1.7, 38.1, 8.1],
  [244, 47.7, -2.3, 39.1, 11.2],
  [252, 44.4, -3.1, 40.2, 14.5],
  [261, 38.8, -4.3, 42.6, 19],
  [268, 31.2, -5.6, 45.3, 23.2],
  [274, 22.3, -6.9, 47.5, 27.4],
  [278, 13, -7.5, 48.6, 32.4],
  [279.5, 6.2, -7.6, 49, 35.3],
  [280, 1, -7.6, 49, 37],
];
export const W = curve(stations, 1),
  C = curve(stations, 2),
  seat = curve(stations, 3),
  ground = curve(stations, 4);
// These are the two mold parting lines for all three designs. The A bridge
// and four windows span the full shoe width between them.
export const roof = curve([
  [0, 30],
  [8, 32.5],
  [21, 34.5],
  [54, 35.6],
  [72, 36],
  [105, 37.6],
  [123, 36.8],
  [144, 33.1],
  [163, 28.7],
  [181, 27],
  [201, 27],
  [223, 28.4],
  [246, 31],
  [261, 35],
  [272, 39],
  [280, 43],
]);
export const floor = (x) => ground(x) + curveFloor(x);
const curveFloor = curve([
  [0, 3.8],
  [14, 6.8],
  [45, 7.4],
  [70, 7.3],
  [80, 6.6],
  [96, 4.7],
  [105, 4.5],
  [117, 4.8],
  [129, 5.8],
  [148, 7.3],
  [175, 7.7],
  [205, 7.4],
  [235, 6.6],
  [258, 5.6],
  [280, 3.4],
]);
export const width = (x, f = 1) => W(x) * f,
  side = (x, hand, f = 1) => C(x) + hand * width(x, f);
export const notchPositions = waterbombStations.filter((n) => n.x > 143).map((n) => n.x);
export const notches = (x, k = 1) =>
  Math.max(0, ...notchPositions.map((s, i) => (i === 0 ? 0.67 : 1) * sm(k * 3.7, k * 0.78, Math.abs(s - x))));
export const baseWidth = (x) => 0.95 - 0.035 * sm(25, 3, x) - 0.01 * sm(140, 109, x);
// Upper and lower chisel-edge rails are swept in cross section so toe grooves,
// the heel shelf and the narrow shank are part of the model in silhouette.
export function buildRails(assembly) {
  const carrier = assembly.mesh("midsole_shell", "midsole.shell");
  const rim = assembly.mesh("midsole_lower_rail", "midsole.shell");
  const xx = cleanStations([
    ...stations.map((a) => a[0]),
    ...seq(32, 0, 280).filter((x) => stations.every((a) => Math.abs(a[0] - x) > 1.65)),
    ...notchPositions.flatMap((x) => [-4, -2.38, -0.92, 0, 0.92, 2.38, 4].map((k) => x + k)),
  ]);
  const contour = [
    // outer flank factor, normalized height, value shaded
    [0, 0, 0.52],
    [0.918, 0, 0.78],
    [0.944, 0.033, 0.88],
    [0.954, 0.078, 0.94],
    [0.983, 0.41, 1],
    [1, 0.67, 1],
    [0.988, 0.75, 1],
    [0.956, 0.939, 1],
    [0.92, 1, 0.98],
    [0.84, 1.007, 0.86],
    [0, 1, 0.7],
  ];
  for (const upper of [true, false]) {
    const mesh = upper ? carrier : rim;
    // Cross-section proceeds in positive Z then positive Y. X cross tangent
    // points outwards. Both rails carry bevels instead of a sharp ribbon.
    const half = upper ? contour : contour.filter((_, i) => ![3, 6, 9].includes(i));
    const ring = [
      ...half,
      ...half
        .slice(0, -1)
        .reverse()
        .map(([u, v, a]) => [-u, v, a]),
    ];
    const rows = mesh.grid(
      xx,
      seq(ring.length - 1),
      (x, _, i, j) => {
        const [u, t, ao] = ring[j];
        const heel = sm(0, 15, x);
        let base = upper ? roof(x) : ground(x) + 1.7 * heel;
        const notch = notches(x);
        let top = upper ? seat(x) : floor(x);
        const h = top - base;
        const step = upper ? (1 - sm(51, 59, x)) * sm(8, 14, x) * 3.5 : 0;
        let factor = upper ? 1 - sm(155, 103, x) * (1 - sm(74, 90, x)) * 0.012 : baseWidth(x);
        // Fold-line chamfers in the upper carrier stop short of the inner footbed.
        const gap = notch * sm(0.48, 0.88, Math.abs(u)) * sm(0.29, 0.96, t);
        const cut = upper ? gap * 3.6 : -((1 - t) ** 2) * notches(x, 0.84) * 2.05;
        const lift = upper ? step * sm(0.84, 1, t) : 0;
        const z =
          C(x) + W(x) * u * (factor - (upper ? 0.032 * gap : 0)) * (upper ? 1 - 0.048 * sm(0.6, 1, t) : 1);
        const y = base + h * t + lift - cut;
        return { p: [x, y, z], uv: [x, u * W(x) - t * h], ao: clamp(ao - (upper ? 0.17 * gap : 0)) };
      },
      false,
      "v",
    );
    mesh.cap(rows[0].slice(1));
    mesh.cap(rows.at(-1).slice(1), true);
  }
  // Compressed upper weld following the seating line. Its dark valley provides
  // a real break between knit and foam, visible in the low heel view.
  for (const h of [-1, 1]) {
    const path = xx
      .filter((x) => x >= 10 && x <= 274)
      .map((x) => [
        x,
        seat(x) - 0.12 + (1 - sm(51, 59, x)) * sm(8, 14, x) * 3.5 - 3.56 * notches(x),
        side(x, h, 0.88 - 0.03 * notches(x)),
      ]);
    carrier.tube(path, [0, 1, 0], 0.38, 0.28, 5, 0.79);
  }
  return rim;
}
