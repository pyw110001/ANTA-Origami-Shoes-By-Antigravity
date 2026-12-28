import { buildTread } from "./tread.mjs";
import { orient, avg, rim, seq, sm, clamp, mix, lerp, normal, add, mul, emboss } from "./mesh.mjs";
import { C, W, roof, floor, side, buildRails } from "./last.mjs";
import {
  waterbombBays,
  waterbombStations,
  miuraBands,
  yoshimuraBands,
  miuraNode,
  yoshimuraNode,
  moldFan,
  paper,
  bridge,
} from "../../src/study/folds.ts";

// Molded apertures. A chamber connects two different outlines on each side to a
// smaller, full-width throat. No opaque sheet or painted dark patch inside the hole.
const depth = (x, t, h, s = 0.9) => C(x) + h * W(x) * s;
const flank = (x, t, hand, s = 0.9, off = 0) => [
  x,
  mix(floor(x), roof(x), t),
  depth(x, t, hand, s) + off * hand,
];
function opening(skin, wall, loop, inside, fn, depthFn, wallOcclusion = 0.38, steps = null) {
  const n = loop.length;
  if (n !== inside.length) throw Error("different rim lengths");
  const out = [],
    throat = [];
  for (const hand of [1, -1]) {
    const a = loop.map((p, j) => fn(p, hand, j)),
      b = inside.map((p, j) => depthFn(p, hand, j));
    // Polished outer chamfer, long shadow ramp, then rolled entry edge.
    const offsets = steps ?? [
      [0, 1, 0.91],
      [0.07, 1, 1],
      [0.15, 0.965, 0.97],
      [0.9, 0.23, 0.76],
      [0.975, 0.12, 0.79],
      [1, 0, 0.67],
    ];
    skin.grid(
      seq(n),
      seq(offsets.length - 1),
      (_, __, i, k) => {
        const j = i % n,
          [t, d, v] = offsets[k],
          p = lerp(a[j], b[j], t);
        p[2] = mix(b[j][2], a[j][2], d);
        return { p, uv: [p[0], p[1] + p[2] * 0.08], ao: v };
      },
      hand < 0,
      "u",
    );
    out.push(a);
    throat.push(b);
  }
  wall.grid(
    seq(n),
    [0, 0.085, 0.37, 0.63, 0.915, 1],
    (_, f, i) => {
      const j = i % n,
        p = lerp(throat[0][j], throat[1][j], f);
      return { p, uv: [j * 3, p[2]], ao: mix(wallOcclusion, 0.68, (2 * f - 1) ** 4) };
    },
    false,
    "u",
  );
  skin.grid(
    seq(n),
    1,
    (_, f, i) => {
      const p = lerp(out[0][i % n], out[1][i % n], f);
      return { p, uv: [p[0] + p[1], p[2]], ao: 0.62 };
    },
    true,
    "u",
  );
}
// Solid panel between two pairs of rails. One sweep per segment, with a deep
// inset toward the center line. Only the external faces show after assembly.
function block(mesh, x0, x1, dep = 0.75, start = 0, end = 1, n = 6) {
  const pts = seq(n, x0, x1);
  const l = [
    [-1, 0],
    [1, 0],
    [1, 1],
    [-1, 1],
    [-1, 0],
  ];
  const rows = mesh.grid(
    pts,
    seq(4),
    (x, v, i, j) => {
      const [h, t] = l[j],
        [a, b] = typeof dep === "function" ? dep(x) : [dep, dep];
      return { p: flank(x, mix(start, end, t), h, mix(a, b, t)), ao: 0.72 };
    },
    false,
    "v",
  );
  mesh.cap(rows[0].slice(1));
  mesh.cap(rows.at(-1).slice(1), true);
}
// A low-radius edge around a shaped facet. Vertex positions are shared in the
// interior of the fan but the face normals break across its relief lines.
function pad(mesh, xyz, hand = 1, crown = 0.25, edge = 0.12, shade = 1) {
  const mid = avg(xyz),
    p = xyz.map((v) => [...v]);
  if (normal(...p)[2] * hand < 0) p.reverse();
  const loops = [
    [-0.012, -0.83, 0.72],
    [0.018, -0.21, 0.9],
    [edge, 0, 1],
    [1, crown, 0.97],
  ];
  const n = p.length;
  mesh.grid(
    seq(n),
    seq(loops.length - 1),
    (_, __, i, j) => {
      const [u, l, v] = loops[j];
      const q = lerp(p[i % n], mid, u);
      q[2] += hand * l;
      return { p: q, ao: shade * v };
    },
    hand < 0,
    "u",
  );
}
function waterBody(skin, wall, fold, wide) {
  const nodes = waterbombStations;
  const fan = moldFan(),
    fNet = paper("waterbomb");
  const tall = wide ? 1.12 : 1;
  // The top & bottom halves of each hourglass spread into two neighbouring
  // nodes. At the heel the rear node becomes the long fin on pp.25/28/29.
  for (const bay of waterbombBays) {
    const a = nodes[bay.from],
      b = nodes[bay.to],
      center = bay.x;
    const left = bay.start ?? a.x,
      right = b.x,
      span = bay.span;
    const cy = mix(floor(center), roof(center), 0.48);
    const h = bay.clear * (bay.id === "H1" ? tall : 1);
    const throat = rim(
      orient([
        [center - span / 2, cy - h / 2],
        [center + span / 2, cy - h / 2],
        [center + span / 2, cy + h / 2],
        [center - span / 2, cy + h / 2],
      ]),
      [1.55, 1.5, 1.85, 1.85],
      4,
    );
    // Round the mouth where the taper meets the top and bottom carrier.
    const ext = rim(
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      0.055,
      4,
    );
    // Follow the heel spring along the two long sides. A single chord
    // across the full 64 mm bay leaves an unintended slit below the fin.
    const follow = (ring) =>
      ring.flatMap((p, i) => {
        if (bay.id !== "H1" || !(i === 4 || i === 14)) return [p];
        return seq(8)
          .slice(0, -1)
          .map((t) => lerp(p, ring[i + 1], t));
      });
    opening(
      skin,
      wall,
      follow(ext),
      follow(throat),
      ([u, t], s) => {
        const x = mix(left, right, u);
        return flank(x, mix(-0.031, 1.03, t), s, 0.76 + 0.144 * Math.abs(t * 2 - 1));
      },
      ([x, y], s) => [x, y, side(x, s, 0.66)],
      0.19,
      [
        [0, 1, 0.76],
        [0.035, 1.027, 0.98],
        [0.135, 1.04, 1],
        [0.61, 0.75, 0.87],
        [0.871, 0.4, 0.61],
        [0.956, 0.18, 0.49],
        [1, 0, 0.22],
      ],
    );
  }
  block(skin, 0.3, 6, 0.87, -0.03, 1.05);
  block(skin, 67.4, 73, 0.8, -0.03, 1.025);
  block(skin, 137.7, 145, 0.78, -0.025, 1.01);
  block(skin, 244, 279.85, 0.78, -0.04, 1.03, 16);
  // A folded fan is seated at every boundary. Three folded through bays in
  // the forefoot therefore have *four* exterior junctions, not three decals.
  for (const [i, st] of nodes.entries())
    fold.section(st.id, st.label, st.en, () => {
      for (const hand of [1, -1]) {
        // Lateral split die. A recessed return between the outer collar and the
        // two hinge lines makes both halves readable, even under a frontal key.
        const x0 = st.x;
        const k = clamp((roof(x0) - floor(x0)) / 23, 0.56, 1);
        const project = ([u, t, d], relief = 0, span = 0.943) => {
          const x = i ? x0 + st.r * u : clamp(x0 + st.r * u, 0.72, 38);
          const p = flank(x, t, hand, span, relief * k);
          if (!i) p[1] += 2.22 * sm(18, 2, x) * (t - 0.5);
          return p;
        };
        const profile = fan.map(([u, t, d], j) => [
          u,
          0.5 + (t - 0.5) * (i === 0 ? 0.94 : 1.033),
          d / fNet.height,
        ]);
        // Start from the six connected sectors of the folded template. Each
        // half runs from one horizontal hinge to the other, including both shoulders.
        for (const ids of [
          [2, 1, 6, 5],
          [5, 4, 3, 2],
        ]) {
          const s = ids[0] === 2 ? 1 : -1;
          const shape = ids.map((id) => profile[id]);
          const center = [0, 0.5 + 0.178 * s, profile[0][2]];
          const levels = [
            [-0.015, -1.1, 0.45, 0.67],
            [0, -0.64, 0.63, 0.89],
            [0.025, 0.015, 0.89, 0.953],
            [0.108, 0.82, 0.98, 0.966],
            [0.22, 1.04, 1, 0.975],
            [0.33, 0.82, 0.98, 0.966],
            [0.481, 0.07, 0.91, 0.953],
            [0.81, -0.44, 0.85, 0.947],
            [1, -0.59, 0.83, 0.939],
          ];
          const boundary = [];
          for (let e = 0; e < 4; e++) {
            const a = shape[e],
              b = shape[(e + 1) % 4];
            for (const t of e === 3
              ? i
                ? [0, 0.27, 0.5, 0.73]
                : [0, 0.15, 0.35, 0.53, 0.7, 0.84]
              : e === 1
                ? [0]
                : i
                  ? [0, 0.51]
                  : [0, 0.24, 0.5, 0.74]) {
              const p = lerp(a, b, t);
              if (e === 3) {
                p[1] = 0.5;
                p[2] = profile[0][2];
              }
              boundary.push(p);
            }
          }
          fold.grid(
            seq(boundary.length),
            seq(levels.length - 1),
            (_, v, j, l) => {
              const [shrink, h, ao, span] = levels[l],
                a = boundary[j % boundary.length],
                q = lerp(a, center, shrink);
              const lip = sm(0.27, 0.024, Math.abs(a[1] - 0.5)) * (1 - 0.4 * Math.abs(a[0]));
              // Project the two lips onto their shared crease with a soft radius.
              const crest = lip * (1.78 + 2.52 * a[2]) * (1.0 - shrink);
              if (l === 0 && a[1] === 0.5) q[1] = 0.5;
              return { p: project(q, h + crest + 0.27 * q[2], span), ao: ao * (1 - 0.062 * lip) };
            },
            hand < 0,
            "u",
          );
        }
      }
    });
}
function bridgePart(mesh, window) {
  const x = bridge.center;
  const base = [
    [x - 26, 6.5],
    [x - 21.7, 5.3],
    [x - 13.7, 10.2],
    [x - 7.5, 11.35],
    [x, 10.9],
    [x + 7.5, 11.35],
    [x + 13.7, 10.2],
    [x + 22, 5.9],
    [x + 26, 7.4],
    [x + 6.2, 36.2],
    [x + 3.7, 38.3],
    [x - 3.7, 38.3],
    [x - 6.2, 36.2],
  ];
  const inside = [
    [x - 9.5, 17.6],
    [x - 7, 17.6],
    [x - 5, 17.6],
    [x - 2, 17.6],
    [x, 17.6],
    [x + 2, 17.6],
    [x + 5, 17.6],
    [x + 7, 17.6],
    [x + 9.5, 17.6],
    [x + 2.25, 28.5],
    [x + 0.7, 30.6],
    [x - 0.7, 30.6],
    [x - 2.25, 28.5],
  ];
  const a = rim(base, [1.6, 1.7, 1.45, 2.4, 2.1, 2.4, 1.45, 1.7, 1.6, 1.4, 1.3, 1.3, 1.4], 2),
    b = rim(inside, 0.78, 2);
  opening(
    mesh,
    window,
    a,
    b,
    ([x, y], s) => [x, y, side(x, s, 0.885) + s * (1.3 - 0.001 * (x - 105) ** 2)],
    ([x, y], s) => [x, y, side(x, s, 0.74)],
    0.45,
    [
      [0, 1, 0.84],
      [0.045, 1.12, 0.98],
      [0.107, 1.22, 1],
      [0.255, 1.28, 0.98],
      [0.53, 1.24, 0.97],
      [0.68, 1.18, 0.94],
      [0.78, 1.015, 0.86],
      [0.87, 0.78, 0.84],
      [0.935, 0.49, 0.88],
      [1, 0, 0.7],
    ],
  );
}

// The same four-panel repeat used in the paper viewer. Each interval spans
// the width of the shoe. Cut out the alternating web on the median row.
function miuraBody(skin, wall, fold) {
  const spec = paper("miura");
  let part = 1;
  for (const [index, { start, end, columns: n }] of miuraBands.entries()) {
    function node(i, j, s) {
      const [u, t, z] = miuraNode(i, j, n);
      const x = mix(start, end, u);
      return flank(x, mix(-0.043, 1.045, t), s, 0.798, (z - 0.28 * spec.height) * sm(0.05, 11, W(x)));
    }
    for (let i = 0; i < n; i += 2) {
      const id = "M0" + part++,
        isHeel = !index;
      const label = (isHeel ? "后掌" : "前掌") + ["后段", "中段", "前段"][isHeel ? i : i / 2] + "折带";
      fold.section(id, label, (isHeel ? "Heel" : "Forefoot") + " pleat " + (i / 2 + 1), () => {
        // Each folded plane shares its long edge with the next strip.
        for (let k = i; k < i + 2; k++) {
          // The valley of every second pleat is relieved through the core.
          const cut = k % 2 === 0;
          for (let j = 0; j < 2; j++) {
            const plane = (h) => [node(k, j, h), node(k + 1, j, h), node(k + 1, j + 1, h), node(k, j + 1, h)];
            if (cut) {
              const ext = rim(
                [
                  [0, 0],
                  [1, 0],
                  [1, 1],
                  [0, 1],
                ],
                0.065,
                2,
              );
              const uv = rim(
                [
                  [0.235, 0.215],
                  [0.785, 0.215],
                  [0.785, 0.79],
                  [0.235, 0.79],
                ],
                0.12,
                2,
              );
              const evalPoint = ([u, v], s, off) => {
                const [a, b, c, d] = plane(s);
                const p = lerp(lerp(a, b, u), lerp(d, c, u), v);
                if (off) p[2] = side(p[0], s, 0.64);
                return p;
              };
              opening(
                fold,
                wall,
                ext,
                uv,
                (t, h) => evalPoint(t, h, false),
                (t, h) => evalPoint(t, h, true),
                0.38,
                [
                  [0, 1, 0.89],
                  [0.13, 1.081, 1],
                  [0.34, 1.04, 1],
                  [0.71, 0.78, 0.89],
                  [0.91, 0.33, 0.78],
                  [1, 0, 0.65],
                ],
              );
            } else
              for (const hand of [-1, 1]) {
                const p = plane(hand),
                  center = avg(p);
                const inset = p.map((q) => lerp(q, center, 0.098));
                const border = p.map((q) => [q[0], q[1], side(q[0], hand, 0.64)]);
                fold.grid(
                  seq(4),
                  1,
                  (_, v, t) => ({ p: lerp(p[t % 4], border[t % 4], v), ao: 0.86 - v * 0.24 }),
                  hand < 0,
                  "u",
                );
                pad(fold, p, hand, 0.36, 0.078);
                pad(
                  fold,
                  inset.map((q) => emboss(q, [0, 0, hand], 0.31)),
                  hand,
                  0.1,
                  0.085,
                );
                if (hand === 1) {
                  const [a, b, c, d] = p;
                  const face = [a, b, c, d].map((x) => [x[0], x[1], side(x[0], 1, 0.649)]);
                  const other = face.map((x) => [x[0], x[1], side(x[0], -1, 0.649)]);
                  skin.polygon(face);
                  skin.polygon(other, true);
                  for (let m = 0; m < 4; m++)
                    skin.polygon([face[m], other[m], other[(m + 1) % 4], face[(m + 1) % 4]], false, 0.7);
                }
              }
          }
        }
      });
    }
  }
  block(skin, 0.28, 10, 0.8, -0.071, 1.056);
  block(skin, 246, 279.85, 0.786, -0.044, 1.05, 11);
}
function yoshimuraBody(skin, wall, fold) {
  // Three staggered rows. The top/bottom rows have one more vertex than the
  // middle. The span is graded by the last, but triangle adjacency is preserved.
  let part = 1;
  for (const [index, { start, end, columns: n }] of yoshimuraBands.entries()) {
    const isHeel = index === 0;
    const node = (i, j, h) => {
      const [u, t, z] = yoshimuraNode(i, j, n);
      const x = mix(start, end, u);
      return flank(x, mix(-0.046, 1.042, t), h, 0.88, z * 0.98);
    };
    for (let i = 0; i < n; i++) {
      const id = "Y0" + part++;
      fold.section(
        id,
        (isHeel ? "后掌" : "前掌") + "菱面 " + (i + 1),
        (isHeel ? "Heel" : "Forefoot") + " diamond " + (i + 1),
        () => {
          // The two triangles beside a shared ridge are solid and the interstitial
          // triangles are lightened; never present the openings as a paper fold.
          for (const row of [0, 2]) {
            const tri = (h) => [node(i, row, h), node(i + 1, row, h), node(i, 1, h)];
            if (i % 2 === (row === 0 ? 0 : 1)) {
              const ext = rim(
                [
                  [0, 0],
                  [1, 0],
                  [0.5, 1],
                ],
                0.075,
                2,
              );
              const inn = rim(
                [
                  [0.245, 0.18],
                  [0.755, 0.18],
                  [0.5, 0.67],
                ],
                0.086,
                2,
              );
              const at = ([u, v], h, inside) => {
                const [a, b, c] = tri(h);
                const p = add(add(mul(a, 1 - u - 0.5 * v), mul(b, u - 0.5 * v)), mul(c, v));
                if (inside) p[2] = side(p[0], h, 0.68);
                return p;
              };
              const sign = row ? -1 : 1;
              opening(
                fold,
                wall,
                ext,
                inn,
                (v, h) => at(v, h * sign, false),
                (v, h) => at(v, h * sign, true),
                0.33,
              );
            } else {
              for (const h of [1, -1]) {
                const p = tri(h);
                pad(fold, p, h, -0.85, 0.125, 0.95);
                const d = p.map((q) => [q[0], q[1], side(q[0], h, 0.623)]);
                fold.grid(
                  seq(3),
                  1,
                  (_, v, j) => ({ p: lerp(p[j % 3], d[j % 3], v), ao: 0.78 }),
                  h * (1 - row) < 0,
                  "u",
                );
                skin.polygon(d, h * (1 - row) < 0, 0.65);
              }
              for (let k = 0; k < 3; k++) {
                const left = tri(1).map((p) => [p[0], p[1], side(p[0], 1, 0.624)]);
                const right = left.map((p) => [p[0], p[1], side(p[0], -1, 0.624)]);
                const z = (k + 1) % 3;
                skin.polygon([left[k], right[k], right[z], left[z]], row === 2, 0.51);
              }
            }
          }
          // Pair the complementary triangular panels along the horizontal return crease.
          if (i < n - 1)
            for (const h of [1, -1]) {
              const a = node(i, 1, h),
                b = node(i + 1, 1, h),
                c = node(i + 1, 0, h),
                d = node(i + 1, 2, h);
              const ridge = [a, c, b, d];
              const mid = avg([a, b]);
              mid[2] -= h * 3.3;
              for (let k = 0; k < 4; k++) pad(fold, [ridge[k], ridge[(k + 1) % 4], mid], h, 0.65, 0.1);
              const lower = ridge.map((q) => [q[0], q[1], side(q[0], h, 0.58)]);
              fold.grid(
                seq(4),
                1,
                (_, v, t) => ({ p: lerp(ridge[t % 4], lower[t % 4], v), ao: 0.79 }),
                h < 0,
                "u",
              );
              skin.polygon(lower, h < 0, 0.59);
              if (h > 0)
                for (let k = 0; k < 4; k++) {
                  const j = (k + 1) % 4,
                    u = lower[k],
                    v = lower[j];
                  skin.polygon(
                    [u, [u[0], u[1], side(u[0], -1, 0.58)], [v[0], v[1], side(v[0], -1, 0.58)], v],
                    false,
                    0.5,
                  );
                }
            }
        },
      );
    }
  }
  block(skin, 0.27, 9, 0.8, -0.05, 1.04);
  block(skin, 247, 279.85, 0.786, -0.046, 1.09, 13);
}
// Connect the end cells to the shank, leaving two inverted shoulder cutouts.
function sideShanks(skin, key) {
  for (const h of [-1, 1]) {
    const y = (x, p) => flank(x, p, h, 0.846);
    const edge = (pts, t = 0.4) => {
      const back = pts.map((p) => [p[0], p[1], side(p[0], h, 0.3)]);
      skin.grid(
        seq(pts.length),
        1,
        (_, v, j) => ({ p: lerp(pts[j % pts.length], back[j % pts.length], v), ao: 0.86 - 0.38 * v }),
        h < 0,
        "u",
      );
      pad(skin, pts, h, t, 0.19);
      skin.polygon(back, h > 0, 0.65);
      // Join the medial and lateral returns through the centre of the shank.
      // Without this web the shoulder aperture exposes the rear of the slope.
      if (h > 0)
        skin.grid(
          seq(back.length),
          [0, 0.5, 1],
          (_, u, j) => {
            const [x, y] = back[j % back.length];
            return { p: [x, y, side(x, 1, 0.3 - 0.6 * u)], ao: 0.32 + 0.14 * Math.abs(2 * u - 1) };
          },
          false,
          "u",
        );
    };
    // Graded wedge transitions at both bridge feet.
    // Keep the transition outside both triangular openings nearest the bridge.
    const diamond = key === "yoshimura";
    edge(
      [
        y(diamond ? 74.6 : 67, -0.012),
        y(81, -0.02),
        y(89.8, 0.458),
        y(75, 0.838),
        y(diamond ? 74.3 : 68, 1.02),
      ],
      0.6,
    );
    edge([y(120, 0.43), y(129, -0.05), y(diamond ? 135.7 : 142, 0.0), y(137.5, 1.02), y(134, 0.84)], 0.58);
    // Toe and heel terminations follow the spring.
    for (const p of [
      [
        [70, 0.801],
        [98, 0.808],
        [102, 1.047],
        [66, 1.03],
      ],
      [
        [112, 0.815],
        [139, 0.795],
        [143, 1.036],
        [110, 1.05],
      ],
    ]) {
      edge(
        p.map(([x, t]) => y(x, t)),
        0.3,
      );
    }
    const tip = key === "waterbomb" ? 245 : 247;
    // From the last junction a split chevron tapers into the toe wrap.
    for (const half of [0, 1]) {
      const web = [
        [0, 0.823],
        [0.08, 0.924],
        [0.22, 0.938],
        [0.67, 0.906],
        [0.79, 0.887],
        [0.9, 0.945],
        [0.955, 0.94],
        [1, 0.858],
      ];
      skin.grid(
        seq(14, tip, 277.82),
        seq(web.length - 1),
        (x, v, i, j) => {
          const [u, width] = web[j],
            f = (x - tip) / (278 - tip);
          const t = half ? 1 - 0.5 * u : 0.5 * u;
          const y = flank(x, mix(-0.071, 1.051, t), h, width - 0.064 * sm(0.63, 1, f));
          return { p: y, ao: [0.65, 0.89, 0.98, 0.86, 0.74, 0.94, 0.98, 0.81][j] };
        },
        h * (half ? -1 : 1) < 0,
      );
    }
    if (key !== "waterbomb") edge([y(0.44, 0), y(8, -0.01), y(16, 0.51), y(8, 1.02), y(0.44, 0.87)], 0.81);
  }
  block(skin, key === "yoshimura" ? 74.4 : 72, 78, 0.51, -0.033, 0.48);
  block(skin, 131, key === "yoshimura" ? 135.7 : 137, 0.56, -0.01, 0.45);
}
export function buildSole(assembly, key, wide) {
  const lower = buildRails(assembly);
  const skin = assembly.mesh("midsole_forefoot", "midsole.forefoot");
  const folds = assembly.mesh("midsole_folds", "midsole.folds");
  const windows = assembly.mesh("midsole_window", "midsole.window");
  const bridgeMesh = assembly.mesh("midsole_bridge", "midsole.bridge");
  bridgePart(bridgeMesh, windows);
  if (key === "waterbomb") waterBody(skin, windows, folds, wide);
  else if (key === "miura") miuraBody(skin, windows, folds);
  else yoshimuraBody(skin, windows, folds);
  sideShanks(skin, key);
  buildTread(assembly, lower);
  return folds.sections;
}
