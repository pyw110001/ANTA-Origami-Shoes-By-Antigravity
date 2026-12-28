// Plate relief digitized as normalized longitudinal / transverse stations from
// pp.26 & 29. The cutouts are shallow tread recesses, not through-holes into
// the upper. Each plate is triangulated with its own asymmetric negative space.
import { Vector2, ShapeUtils } from "three";
import { C, W, ground } from "./last.mjs";
import { rim, orient, seq, sm, lerp, avg, mix } from "./mesh.mjs";

export function buildTread(assembly, carrier) {
  const rubber = assembly.mesh("outsole_rubber", "outsole.rubber");
  const inlay = assembly.mesh("midsole_inlay", "midsole.window");
  const across = (x, z, height = 0) => [
    x,
    ground(x) + height + 0.7 * Math.abs(z / 42) ** 4,
    C(x) + (W(x) * z) / 42,
  ];
  function bevel(p, q, m, d0, d1, ao0, ao1, flip = false) {
    m.grid(
      seq(p.length),
      1,
      (_, t, i) => {
        const [x, z] = lerp(p[i % p.length], q[i % q.length], t);
        const pt = across(x, z, mix(d0, d1, t));
        return { p: pt, ao: mix(ao0, ao1, t), uv: [x, pt[2]] };
      },
      flip,
      "u",
    );
  }
  function plate(outline, holes = [], height = 0.18, outer = carrier) {
    const edge = rim(orient(outline), 1.13, 2);
    const rims = holes.map((h) => rim(orient(h), 1.05, 2));
    const vec = (p) => p.map(([x, z]) => new Vector2(x, z));
    const tris = ShapeUtils.triangulateShape(vec(edge), rims.map(vec));
    const surface = [edge, ...rims].flat().map(([x, z]) => {
      const p = across(x, z, height);
      return outer.v(p, [0, 0, 0], [x, p[2]], 1);
    });
    for (const [a, b, c] of tris) outer.tri(surface[a], surface[b], surface[c]);
    const ctr = avg(edge),
      skirt = edge.map((v) => lerp(v, ctr, -0.019));
    bevel(edge, skirt, outer, height, height + 0.37, 1, 0.95, true);
    bevel(skirt, skirt, outer, height + 0.37, 2.39, 0.92, 0.83, true);
    for (const [i, hole] of rims.entries()) {
      const mid = avg(hole),
        inset = hole.map((v) => lerp(v, mid, 0.122));
      bevel(hole, inset, outer, height, height + 0.75, 0.93, 0.68);
      const inner = hole.map((v) => lerp(v, mid, 0.165));
      bevel(inset, inner, outer, height + 0.75, 1.67, 0.67, 0.5);
      if (outer === carrier && height > 0 && !(i === 0 && height === 0.52)) {
        // Moulded ridges at the base of the grooves, well below the rim.
        const angle = i % 2 ? 0.11 : -0.08;
        const vertices = inner.map(([x, z]) => across(x, z, 1.58 + angle * sm(-8, 8, z)));
        carrier.polygon(vertices, false, 0.58);
      }
    }
  }
  // Heel pods and a divided longitudinal channel.
  plate(
    [
      [11, -27],
      [21, -35],
      [38, -35],
      [64, -35],
      [79, -32],
      [73, -8],
      [58, -1],
      [14, -4],
    ],
    [
      [
        [19, -22],
        [26, -29],
        [38, -30],
        [31, -10],
        [18, -10],
      ],
      [
        [37, -9],
        [44, -30],
        [66, -30],
        [71, -25],
        [59, -9],
      ],
    ],
  );
  plate(
    [
      [13, 1],
      [35, 3],
      [60, 1],
      [72, 6],
      [81, 23],
      [74, 32],
      [50, 35],
      [22, 34],
      [12, 27],
    ],
    [
      [
        [20, 6],
        [39, 8],
        [33, 18],
        [18, 16],
      ],
      [
        [22, 21],
        [30, 22],
        [28, 30],
        [18, 27],
      ],
      [
        [38, 29],
        [46, 6],
        [59, 5],
        [52, 29],
      ],
      [
        [58, 28],
        [65, 10],
        [74, 24],
      ],
    ],
  );
  // Arch window and its two drawn-in sides are divided from the contact pods.
  const half = seq(12, 72, 142).map((x) => [x, 37 - 20 * sm(72, 105, x) * sm(142, 105, x)]);
  const eye = [
    [86, 0],
    [99, -9.7],
    [118, -5.45],
    [126, -2.6],
    [130, 0],
    [123, 3.1],
    [117, 5.68],
    [101, 9.1],
  ];
  plate(
    [
      ...half,
      ...half
        .slice()
        .reverse()
        .map(([x, z]) => [x, -z]),
    ],
    [
      eye,
      [
        [80, -22],
        [86, -11],
        [78, -5],
      ],
      [
        [81, 23],
        [77, 6],
        [87, 13],
      ],
      [
        [120, -13],
        [136, -23],
        [134, -5],
      ],
      [
        [120, 13],
        [134, 5],
        [136, 23],
      ],
    ],
    0.52,
  );
  // The inlay shares the pocket-wall CMF. It follows the lower rail when exploded.
  const left = seq(14, 87, 128);
  for (const h of [-1, 1])
    inlay.grid(
      left,
      [0, 0.52, 0.84, 0.95, 1],
      (x, t) => {
        const f = Math.max(0, x < 100 ? (x - 87) / 13 : (128 - x) / 28);
        const z = h * t * 8.36 * f ** 0.86;
        const p = across(x, z, mix(-0.59, 0.98, t * t) * f + 1.1 * (1 - f));
        return { p, uv: [x, z], ao: [0.76 + 0.2 * t, 1, 1] };
      },
      h < 0,
    );
  // Forefoot web. Alternating slots leave an unbroken diagonal X between
  // narrow triangular openings. Main flex breaks stay clear of the junctions.
  for (const [x, b, hand] of [
    [141.4, 178.5, 1],
    [180.4, 212.2, -1],
    [214.7, 243.4, 1],
    [245.4, 266, -1],
  ]) {
    const notch = b > 264 ? 4 : 0;
    const outline = [
      [x, -36],
      [b - 2, -36],
      [b + 1, -12],
      [b + 1.1, 27 - notch],
      [b - 3, 36 - notch],
      [x, 36],
      [x + 1, 3],
    ];
    const windows = [];
    const at = (u, v) => [mix(x + 4, b - 3, u) + 1.41 * (1 - v * v), v * hand * (30 - notch)];
    if (b < 265)
      for (const [l, r] of [
        [-1, -0.4],
        [-0.27, 0.28],
        [0.4, 1],
      ]) {
        windows.push([at(0, l), at(0.81, l), at(0, r - 0.13)], [at(1, l + 0.13), at(1, r), at(0.19, r)]);
      }
    else
      windows.push(
        [at(0, -1), at(1, -0.64), at(0.11, -0.24)],
        [at(0, 0.09), at(1, -0.27), at(0.82, 0.61)],
        [at(0.02, 0.37), at(0.71, 0.82), at(0.04, 1)],
      );
    plate(outline, windows);
  }
  // Wear rubber at the toe and heel rises over both ends as on p.30.
  for (const sign of [-1, 1]) {
    const tile = (from, to, inner, outer, sweep = 0) => {
      const s = seq(5, from, to);
      const ring = [
        ...s.map((x) => [x, sign * (inner + (sweep * (x - from)) / (to - from))]),
        ...s.reverse().map((x) => [x, sign * outer]),
      ];
      plate(ring, [], -0.19, rubber);
    };
    tile(13, 40, 26, 36, 4);
    tile(43, 70, 31, 37, -1);
    tile(143, 178, 32, 37, 2.5);
    tile(182, 212, 33, 37, -1.25);
    tile(216, 244, 33, 37, 1);
    tile(247, 262, 31, 36, -3);
  }
  // Heel edge rounds into a transverse lip.
  // Surface-following rubber. End the contact on a transverse edge before the
  // next plate, otherwise the toe and heel wraps intersect the recessed tread.
  const back = [
    [4, 1.6, 9],
    [5, 0.05, 13],
    [7, -0.35, 16.7],
    [9, -0.41, 20.5],
    [11, -0.38, 22.8],
    [14, -0.34, 24.3],
    [16, -0.31, 25.1],
    [17, -0.2, 25.45],
    [17.2, 0.11, 25.56],
    [17.24, 1.96, 25.1],
  ];
  rubber.grid(seq(back.length - 1), seq(16, -1, 1), (_, t, i) => {
    const [x, d, w] = back[i],
      xx = x + 1.54 * t * t;
    return { p: [xx, ground(xx) + d + 0.12 * t ** 4, C(xx) + w * t], uv: [xx, 35 * t], ao: 0.86 };
  });
  const cap = [
    [265, 2.2, 26.2],
    [265, 0.29, 26.51],
    [265.25, -0.15, 26.48],
    [265.56, -0.32, 26.35],
    [266, -0.36, 25.9],
    [268, -0.39, 24.53],
    [270, -0.42, 22.7],
    [272, -0.43, 20.5],
    [274, -0.45, 18.4],
    [276, -0.5, 16.9],
    [278, -0.58, 16.7],
    [279.91, 34.4, 15.5],
    [280.55, 38.7, 13.4],
    [280.63, 45.8, 11.75],
    [280.08, 49.6, 10.6],
    [279.5, 52.6, 8.6],
    [278.73, 54.3, 7.3],
  ];
  rubber.grid(seq(cap.length - 1), seq(14, -1, 1), (_, t, i) => {
    const [x, y, w] = cap[i];
    const xx = x - (1.36 + 0.35 * sm(6, 12, i)) * t * t - 0.91 * sm(0.79, 1, Math.abs(t));
    const yy = x <= 278 ? ground(xx) + y + 0.19 * t ** 4 : y - 1.74 * t * t;
    return { p: [xx, yy, C(x) + t * w], uv: [yy, 15 * t], ao: 0.94 };
  });
}
