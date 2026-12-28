import {
  PI,
  TAU,
  clamp,
  mix,
  sm,
  add,
  sub,
  mul,
  unit,
  cross,
  lerp,
  emboss,
  seq,
  curve,
  cleanStations,
} from "./mesh.mjs";
import { W, C, seat } from "./last.mjs";

// Silhouette stations from the lateral and top views on pp.25, 29, 30.
// Longitudinal station, top edge, forefoot/quarter half breadth, arc fraction at
// the opening. Actual volume and seam offsets are design choices, all in mm.
const topTable = [
  [9.8, 59, 0.6, 1],
  [10.5, 74, 7.7, 1],
  [12, 88, 14, 1],
  [14.5, 97, 19.8, 1],
  [17.9, 101.6, 24, 1],
  [18.3, 102, 24.4, 0.911],
  [19.4, 102.5, 25.5, 0.82],
  [22, 102.1, 27.7, 0.735],
  [27, 100.5, 30.2, 0.658],
  [36, 96.5, 32.8, 0.599],
  [48, 91.5, 34.5, 0.554],
  [57, 90.4, 35.4, 0.553],
  [68, 92.6, 35.3, 0.568],
  [81, 97.6, 34, 0.589],
  [92, 103, 32.6, 0.614],
  [101, 105.4, 31.8, 0.626],
  [115, 98.8, 32.3, 0.65],
  [132, 91.2, 33.6, 0.67],
  [149, 84.2, 36.1, 0.698],
  [166, 78.5, 40.5, 0.72],
  [177, 75.5, 43.3, 0.732],
  [183, 74.1, 44.6, 0.743],
  [187, 73.4, 45.1, 0.78],
  [190, 73, 45.8, 0.89],
  [190.6, 72.9, 45.97, 1],
  [201, 71.5, 47.7, 1],
  [219, 69.4, 48.5, 1],
  [232, 68.2, 47.1, 1],
  [244, 66.6, 44.1, 1],
  [255, 65.2, 39.5, 1],
  [264, 63.6, 33.5, 1],
  [270, 61.6, 27.3, 1],
  [274, 58.7, 21.6, 1],
  [277, 56.2, 14.6, 1],
  [278.6, 53.2, 8.1, 1],
  [279.22, 50.05, 1.2, 1],
];
const top = curve(topTable),
  width = curve(topTable, 2),
  bound = curve(topTable, 3);
const rise = (x) => seat(x) - 4.5;
const body = (x, u, s) => {
  const t = u * bound(x),
    v = t * PI * 0.5;
  const lift = sm(85, 107, x) * sm(194, 176, x) * sm(0.65, 1, u);
  const h = rise(x),
    y =
      mix(h, top(x), Math.sin(v) / Math.sin(PI * 0.5 * bound(x))) +
      lift * (3 + 0.54 * Math.cos((x - 122.75) * 0.396));
  const heel = sm(90, 44, x),
    toe = sm(156, 221, x);
  const p = 0.975 - 0.215 * toe - 0.28 * heel;
  const ankle = sm(6, 30, x) * (1 - sm(83, 121, x));
  const foot = width(x) * Math.max(0, Math.cos(v)) ** p;
  const z = foot * (0.922 + 0.13 * sm(0, 0.28, t) - 0.09 * sm(0.27, 0.64, t) * ankle) - lift * 2.6;
  const xx =
    x -
    sm(56, 14, x) * (1 - sm(0.53, 0.9, t)) * 1.56 * sm(9.8, 17, x) +
    1.87 * sm(245, 267, x) * (1 - sm(272, 279, x)) * Math.sin(v * 2);
  return [xx, y, C(x) + z * s];
};
function uv(x, u, s) {
  const height = (top(x) - rise(x)) / Math.sin(PI * 0.5 * bound(x));
  const v = width(x) * (1 - bound(x) * u) * 0.62 + (1 - u * bound(x)) * height * 0.67;
  return [x, s * v];
}
function point(x, t, s, r = 0) {
  const p = body(x, t, s);
  if (!r) return p;
  const nx = sub(body(x + 0.025, t, s), body(x - 0.025, t, s)),
    ny = sub(body(x, t + 0.0001, s), body(x, t - 0.0001, s));
  return emboss(p, unit(cross(nx, ny)), s * r);
}
function atHeight(x, y, s, r = 0) {
  const a = rise(x),
    b = bound(x) * PI * 0.5;
  return point(x, Math.asin(clamp(((y - a) / (top(x) - a)) * Math.sin(b))) / b, s, r);
}
const xs = cleanStations([
  ...topTable.map((x) => x[0]),
  ...seq(44, 10, 279.1).filter((x) => topTable.every((v) => Math.abs(v[0] - x) > 0.75)),
  ...seq(5, 10, 18),
  ...seq(8, 181, 193),
  ...seq(7, 270, 279),
  ...seq(7, 18, 26),
]);
const place = [186, 170.7, 154.8, 139.2, 123.1, 108.5];
function knit(a) {
  const vamp = a.mesh("upper_vamp", "upper.vamp");
  const heel = a.mesh("upper_heel", "upper.heel");
  const side = [a.mesh("upper_lateral", "upper.lateral"), a.mesh("upper_medial", "upper.medial")];
  const knitRows = cleanStations([...seq(16), 0.026, 0.974]);
  const left = xs.findIndex((x) => x === 190.6),
    rear = xs.findIndex((x) => x === 92);
  for (const h of [-1, 1]) {
    for (const [part, range] of [
      [heel, xs.slice(0, rear + 1)],
      [side[h === 1 ? 1 : 0], xs.slice(rear, left + 1)],
      [vamp, xs.slice(left)],
    ]) {
      part.grid(
        range,
        knitRows,
        (x, u) => {
          const p = body(x, u, h),
            tx = sub(body(x + 0.01, u, h), body(x - 0.01, u, h)),
            vy = sub(body(x, Math.min(1, u + 0.0005), h), body(x, Math.max(0, u - 0.0005), h));
          let n = mul(unit(cross(tx, vy)), h);
          if (bound(x) === 1 && u > 0.88) n = unit(lerp(n, [n[0], n[1], 0], sm(0.88, 1, u)));
          if (x === xs[0] || x === xs.at(-1)) n = unit(add(n, [x === xs[0] ? -0.7 : 0.7, 0, 0]));
          const occ =
            0.84 + 0.16 * sm(0.04, 0.16, u) - 0.22 * sm(0.78, 1, u) * sm(18, 26, x) * sm(194, 184, x);
          return { p, n, uv: uv(x, u, h), uv1: [x / 280, 0.5 + h * (u - 0.97) * 0.42], ao: occ };
        },
        h === -1,
      );
    }
  }
  for (const [x, part] of [
    [xs[0], heel],
    [xs.at(-1), vamp],
  ]) {
    part.grid(knitRows, 1, (u, v) => ({ p: body(x, u, 2 * v - 1), uv: [v, u * 9] }), x === xs[0]);
  }
  // Cut the overlay out of the real triangulation of the knit. Sampling the
  // continuous last independently can bury the ribbons inside a coarser
  // underlying triangle, especially around the toe roll and shoulder notches.
  function overlay(part, h, x0, x1, low, high, lift) {
    const ids = new Map();
    const vertex = (x, u) => {
      const p = body(x, u, h);
      const tang = sub(body(x + 0.01, u, h), body(x - 0.01, u, h));
      const crosswise = sub(body(x, Math.min(1, u + 0.0005), h), body(x, Math.max(0, u - 0.0005), h));
      let n = mul(unit(cross(tang, crosswise)), h);
      if (bound(x) === 1 && u > 0.88) n = unit(lerp(n, [n[0], n[1], 0], sm(0.88, 1, u)));
      return [x, u, u - low(x), high(x) - u, ...p, ...n];
    };
    const clip = (verts, axis) => {
      const out = [];
      for (let i = 0; i < verts.length; i++) {
        const a = verts[i],
          b = verts[(i + 1) % verts.length];
        if (a[axis] >= 0) out.push(a);
        if (a[axis] * b[axis] < 0) out.push(lerp(a, b, a[axis] / (a[axis] - b[axis])));
      }
      return out;
    };
    const index = (v) => {
      const key = v[0].toFixed(6) + "/" + v[1].toFixed(6);
      if (ids.has(key)) return ids.get(key);
      const n = unit(v.slice(7, 10));
      const i = part.v(emboss(v.slice(4, 7), n, lift), n, [
        (1000 * (v[0] - x0)) / (x1 - x0),
        (1000 * v[2]) / Math.max(0.001, v[2] + v[3]),
      ]);
      part.norm[i].fixed = true;
      ids.set(key, i);
      return i;
    };
    const rows = xs.filter((x) => x >= x0 && x <= x1).map((x) => knitRows.map((u) => vertex(x, u)));
    for (let i = 1; i < rows.length; i++)
      for (let j = 1; j < knitRows.length; j++) {
        const a = rows[i - 1][j - 1],
          b = rows[i][j - 1],
          c = rows[i][j],
          d = rows[i - 1][j];
        for (const tri of [
          [a, b, c],
          [a, c, d],
        ]) {
          const p = clip(clip(tri, 2), 3);
          if (p.length < 3) continue;
          for (let k = 2; k < p.length; k++) part.tri(index(p[0]), index(p[k - 1]), index(p[k]), h < 0);
        }
      }
  }
  const toe = a.mesh("film_toe", "upper.vamp", "film");
  for (const h of [-1, 1]) {
    const guard = a.mesh(
      h === -1 ? "film_lateral" : "film_medial",
      h === -1 ? "upper.lateral" : "upper.medial",
      "film",
    );
    overlay(
      guard,
      h,
      81,
      190.6,
      (x) =>
        1 -
        (0.275 + 0.039 * sm(95, 175, x) + 0.018 * Math.cos((x - 108) * 0.3927)) *
          sm(81, 99, x) *
          sm(190.6, 185, x),
      () => 1,
      0.14,
    );
    overlay(
      guard,
      h,
      9.8,
      183,
      () => 0.035,
      (x) => 0.035 + (0.07 + 0.134 * sm(102, 44, x)) * sm(183, 122, x),
      0.14,
    );
    overlay(
      toe,
      h,
      190.6,
      279.22,
      () => 0.034,
      (x) => 0.034 + (0.127 + 0.839 * sm(236, 275, x)) * sm(190.6, 207, x),
      0.13,
    );
  }
}
function collar(a, trim) {
  const lining = a.mesh("upper_lining", "upper.collar");
  const left = cleanStations([
    ...seq(35, 17.9, 120),
    ...topTable.filter((q) => q[0] >= 17.9 && q[0] < 120).map((q) => q[0]),
  ]);
  const stations = [
    ...left
      .slice(1)
      .reverse()
      .map((x) => [x, -1]),
    ...left.map((x) => [x, 1]),
  ];
  const path = stations.map(([x, h], i) => {
    const p = body(x, 1, h);
    return [p[0], p[1] + 0.22, p[2] + 0.18 * h];
  });
  const wrap = stations.map(([x, h], i) => {
    const rad = unit(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]));
    const inside = unit([rad[2], 0, -rad[0]]);
    const padding = 2.36 + 1.65 * sm(18, 54, x) * sm(109, 75, x);
    const p = path[i],
      inPt = (d, y) => add(emboss(p, inside, d), [0, y, 0]);
    const rest = [
      x + Math.max(0, 36 - x) * 0.65,
      seat(x) + 4,
      C(x) + W(x) * h * 0.554 * sm(17.9, 22, x) ** 0.45,
    ];
    return [
      inPt(-0.8, -0.65),
      inPt(-0.78, 0.86),
      inPt(0.23, 1.75),
      inPt(padding * 0.5, 2.02),
      inPt(padding + 0.47, 1.4),
      inPt(padding + 1.24, -0.37),
      inPt(padding + 2, -4.3),
      inPt(padding + 1.74, -9.7),
      inPt(padding * 0.78, -15),
      lerp(inPt(padding * 0.54, -17), rest, 0.45),
      rest,
    ];
  });
  lining.grid(
    seq(wrap.length - 1),
    seq(10),
    (_, v, i, j) => ({
      p: wrap[i][j],
      uv: [i * 2.28, v * 59],
      ao: [0.7, 0.84, 1, 1, 0.91, 0.75, 0.64, 0.55, 0.47, 0.38, 0.22][j],
    }),
    true,
  );
  trim.tube(path, [0, 1, 0], 2.04, 2.16, 10, 0.93, 0.9);
  lining.grid(
    seq(31, 19, 192),
    seq(16, -1, 1),
    (x, t) => ({
      p: [x, seat(x) + 5.2 + 4.8 * t * t, C(x) + W(x) * t * 0.759],
      uv: [x, W(x) * t],
      ao: 0.58 + 0.21 * (1 - Math.abs(t)),
    }),
    true,
  );
  for (const h of [-1, 1]) {
    const rimline = seq(35, 98, 190.58).map((x) => point(x, 0.996, h, 0.24));
    a.parts.find((m) => m.name === "cmf_upper_tongue").tube(rimline, [0, 1, 0], 0.52, 0.55, 6, 0.82);
    // Stitched backstay stops inside the collar binding.
    const back = seq(24, 0.033, 0.975).map((t) => point(14.84 + 0.34 * Math.cos(t * PI), t, h, 0.15));
    const heel = a.parts.find((m) => m.name === "cmf_upper_heel");
    heel.tube(back, [-1, 0, 0], 0.49, 0.43, 5, 0.81);
  }
}

const tongueSize = [
  [86.1, 123.9, 11.3],
  [88, 125.35, 18.51],
  [94, 123.55, 20.15],
  [99, 120.96, 20.4],
  [104, 117.8, 20.1],
  [112, 113.34, 19.1],
  [126, 105.36, 18.7],
  [141, 97.6, 18.65],
  [157, 89.42, 18.6],
  [173, 82.2, 18.49],
  [184, 77.43, 17.29],
  [189, 73.29, 14.3],
  [194, 69.4, 9.1],
];
const tongueTop = curve(tongueSize),
  tongueWidth = curve(tongueSize, 2);
function tongueP(x, u, below = 0) {
  const w = tongueWidth(x),
    heelLip = sm(105, 86, x),
    c = u * u;
  return [
    x + 2.4 * c * heelLip,
    tongueTop(x) - (4.4 + 6.42 * sm(96, 110, x) * sm(190, 166, x)) * c - 0.75 * c * c - below,
    C(x) + w * u,
  ];
}
function tongue(a, trim) {
  const tongue = a.mesh("upper_tongue", "upper.tongue");
  const X = cleanStations([...tongueSize.map((p) => p[0]), ...seq(23, 92, 194)]);
  const u = seq(22, -1, 1);
  tongue.grid(
    X,
    u,
    (x, t) => {
      const occ =
        1 - 0.12 * Math.max(...place.map((v) => sm(6, 1, Math.abs(x - v)))) - 0.32 * sm(0.68, 1, Math.abs(t));
      return { p: tongueP(x, t), uv: [x, t * tongueWidth(x)], ao: occ };
    },
    true,
  );
  trim.grid(X, seq(9, -1, 1), (x, t) => ({ p: tongueP(x, t * 0.974, 3.35), uv: [x, t * 24], ao: 0.62 }));
  for (const h of [-1, 1])
    trim.tube(
      X.map((x) => tongueP(x, h, 1.57)),
      [0, 1, 0],
      1.14,
      1.85,
      8,
      0.95,
      0.84,
    );
  trim.tube(
    u.map((t) => tongueP(86.1, t, 0.88)),
    [0, 1, 0],
    2.37,
    3.1,
    9,
    0.95,
    0.95,
  );
  // The textile keeper runs along the throat, over the fourth crossing.
  // Its ends return below the padded tongue, so the lace passes through an
  // actual open loop rather than a flat patch cutting through the ribbon.
  const keeper = [
    120.3, 121.6, 122.4, 123.4, 124.5, 126, 128, 130, 132, 134, 136, 138, 139.7, 141.1, 142.1, 143.2, 144.5,
  ];
  const ribbon = [
    [-0.96, 0.06],
    [-1, 0.25],
    [-0.97, 0.53],
    [-0.9, 0.635],
    [-0.56, 0.704],
    [0, 0.72],
    [0.56, 0.704],
    [0.9, 0.635],
    [0.97, 0.53],
    [1, 0.25],
    [0.96, 0.06],
    [0.64, 0],
    [0, 0],
    [-0.64, 0],
    [-0.96, 0.06],
  ];
  tongue.grid(
    keeper,
    seq(ribbon.length - 1),
    (x, _, i, j) => {
      const [v, thickness] = ribbon[j];
      const f = sm(120.3, 127.4, x) * sm(144.5, 137, x);
      const p = tongueP(x, 0.215 * v);
      p[1] += -1.08 + 5.96 * f + thickness;
      return { p, uv: [x, v * 4], ao: 0.86 + 0.14 * f };
    },
    true,
    "v",
  );
  return trim;
}
function laces(a, tongueTrim) {
  const lace = a.mesh("upper_laces", "upper.laces");
  const eye = (i, h) => point(place[i], 0.856 - 0.002 * sm(128, 184, place[i]), h, 0.93);
  for (const h of [1, -1])
    for (const x of place) {
      const u = 0.856 - 0.002 * sm(128, 184, x);
      const center = point(x, u, h, 0.48);
      const along = unit(sub(point(x + 0.2, u, h), point(x - 0.2, u, h)));
      const trans = unit(sub(point(x, u + 0.004, h), point(x, u - 0.004, h)));
      const near = seq(14, 0, TAU).map((t) =>
        emboss(emboss(center, along, 3.53 * Math.cos(t)), trans, 1.72 * Math.sin(t)),
      );
      tongueTrim.polygon(near, h === -1, 0.52);
      tongueTrim.tube(near, mul(unit(cross(along, trans)), h), 0.36, 0.51, 5, 0.63, 1, false);
    }
  // An unused upper eyelet and closely spaced reinforcement stitches at the
  // throat. No texture decals, all seams follow the actual last tangent.
  for (const h of [-1, 1]) {
    const x = 97.6,
      u = 0.835;
    const ring = seq(14, 0, TAU).map((t) => point(x + 1.67 * Math.cos(t), u + 0.018 * Math.sin(t), h, 0.47));
    tongueTrim.polygon(ring, h < 0, 0.22);
    for (let i = 0; i < 24; i++) {
      const x0 = 99 + 3.57 * i;
      const row = seq(3, x0, x0 + 2.16).map((x) =>
        point(x, 0.686 + 0.013 * Math.cos((x - 108) * 0.3927), h, 0.37),
      );
      const ink = a.parts.find((p) => p.name === (h === -1 ? "cmf_upper_lateral" : "cmf_upper_medial"));
      ink.tube(row, [0, 1, 0], 0.123, 0.11, 4, 0.79);
    }
  }
  const smoothLace = (t) => sm(0, 0.18, Math.min(t, 1 - t)) ** 0.64;
  const span = (i, j, hand, lift) => {
    const first = eye(i, hand),
      last = eye(j, -hand);
    const shape = (f) => {
      const p = lerp(first, last, f);
      const x = p[0],
        r = smoothLace(f);
      const edgeWidth = Math.abs(point(x, 1, hand)[2] - C(x));
      const gap = Math.abs(p[2] - C(x)) / tongueWidth(x);
      const seam = Math.abs(p[2] - C(x)) / Math.max(3.8, edgeWidth);
      const y = tongueTop(x) - (4.05 + 4.65 * sm(95, 109, x) * sm(188, 158, x)) * Math.min(0.98, gap) ** 2;
      const edge = mix(body(place[i], 1, hand)[1], body(place[j], 1, -hand)[1], f);
      const fender = edge + 0.39 - 2 * (1 - Math.min(1, seam));
      const top = mix(y, Math.max(y, fender), sm(0.13, 0.84, seam));
      p[1] = mix(p[1] - 0.77, top + 1.28 + lift * sm(0.435, 0.084, Math.abs(f - 0.5)), r);
      p[0] += (0.21 + (i === j ? 1.22 : 0) + 0.32 * hand + Math.cos(3 * i) * 0.28) * Math.sin(f * PI);
      return p;
    };
    // Dress the ribbon over the eyestay. Two local averaging passes keep
    // the entry points pinned while rounding the bend over the tongue.
    const steps = 25;
    let path = seq(steps).map(shape);
    for (let pass = 0; pass < 2; pass++)
      path = path.map((p, i) =>
        i === 0 || i === steps ? p : lerp(p, lerp(path[i - 1], path[i + 1], 0.5), 0.56),
      );
    lace.tube(
      path,
      (q) => [0.49 * smoothLace(q / steps), 1, 0],
      (q) => 2.41 + 0.38 * smoothLace(q / steps),
      (q) => 0.75 + 0.24 * smoothLace(q / steps),
      8,
      (i, a) => 0.78 + 0.18 * Math.sin(a) * smoothLace(i / steps),
      0.59,
    );
  };
  for (let i = 0; i < place.length - 1; i++) {
    span(i, i + 1, 1, i % 2 ? 2.34 : 0);
    span(i, i + 1, -1, i % 2 ? 0 : 2.34);
  }
  span(0, 0, 1, 0.02);
}
// Letter strokes are patches on the curved quarter. Both sides read in the
// same direction in their respective views. The symbol is drawn from p.30.
function markings(a) {
  const heel = a.mesh("print_heel", "upper.heel", "print");
  const fore = a.mesh("print_forefoot", "upper.vamp", "print");
  for (const h of [-1, 1]) {
    const letter = (s, t, off) => {
      const x = 50.6 + (s - 33) * h * 0.944 - 3.6 * t * h;
      const y = 52.6 + 0.178 * (80 - x) + 24.1 * t;
      return atHeight(x, y, h, off);
    };
    const stroke = (a, b, c, d, u, v, off = 0.51) => {
      heel.grid(
        u,
        v,
        (s, t) => {
          const [x, y] = lerp(lerp(a, b, s), lerp(c, d, s), t);
          return { p: letter(x, y, off), uv: [s * 1000, t * 1000] };
        },
        h < 0,
      );
    };
    // Large black printed word mark. The unsupported area inside each A is open.
    for (const offset of [0, 49]) {
      const quad = (a, b, c, d, i = 3, j = 9, l = 0.47) =>
        stroke(...[a, b, c, d].map(([x, y]) => [x + offset, y]), i, j, l);
      quad([0, 0], [4.65, 0], [5.35, 1], [9.26, 1]);
      quad([12.7, 0], [17.75, 0], [8.94, 1], [12.23, 1]);
      quad([4.54, 0.173], [13.27, 0.173], [4.78, 0.366], [12.91, 0.366], 4, 3, 0.525);
    }
    for (const [s, t] of [
      [18.8, 23.33],
      [30.68, 35.31],
      [40.97, 45.88],
    ])
      stroke([s, 0], [t, 0], [s, 1], [t, 1], 3, 11);
    stroke([30.9, 0], [33.1, 0], [21, 1], [23.3, 1], 3, 10, 0.53);
    stroke([36.28, 0.79], [50.45, 0.79], [36.28, 1], [50.45, 1], 9, 3, 0.556);
    // A tapered swoop cut from two quadratic strokes on the forefoot.
    const q = (a, b, c, f) => lerp(lerp(a, b, f), lerp(b, c, f), f);
    const emblem = (A, B) => {
      fore.grid(22, 3, (u, v) => {
        const [x, y] = lerp(q(...A, u), q(...B, u), v);
        return { p: atHeight(x, y, h, 0.55 + u * 0.035), uv: [u * 1000, v * 1000] };
      });
    };
    emblem(
      [
        [220, 58.4],
        [209, 60.1],
        [191.4, 49.6],
      ],
      [
        [220, 58.4],
        [205, 64.1],
        [190.8, 53.8],
      ],
    );
    emblem(
      [
        [218.6, 58.7],
        [206.1, 62.5],
        [194, 59.4],
      ],
      [
        [218.6, 58.7],
        [209.2, 65.6],
        [194.5, 61.3],
      ],
    );
  }
}
export function buildUpper(a) {
  knit(a);
  const trim = a.mesh("upper_binding", "upper.collar");
  const tongueTrim = tongue(a, trim);
  collar(a, trim);
  laces(a, tongueTrim);
  // The small stitched mark on the tongue and matching sockliner detail.
  const insole = a.parts.find((m) => m.name === "cmf_upper_tongue");
  for (const onTongue of [true, false]) {
    const mark = onTongue ? trim : insole;
    for (const wing of [false, true])
      mark.grid(11, 2, (u, v) => {
        const x = onTongue
          ? 93.35 + 1.83 * Math.sin(u * PI) + u * (wing ? 0.41 : 3.47) + v * u * (wing ? 1.1 : 1.89)
          : 53.8 + 4.7 * Math.sin(u * PI) + u * (wing ? 1.4 : 6.8) + v * u * 2.86;
        const w = (onTongue ? 4.7 : 10.36) * (1 - (wing ? 1.37 : 2) * u);
        const p = onTongue
          ? add(tongueP(x, w / tongueWidth(x)), [0, 0.23, 0])
          : [x, seat(x) + 5.58 + 4.8 * (w / (W(x) * 0.759)) ** 2, C(x) + w];
        return { p, ao: onTongue ? 0.67 : 1, uv: [x, w] };
      });
  }
  markings(a);
}
