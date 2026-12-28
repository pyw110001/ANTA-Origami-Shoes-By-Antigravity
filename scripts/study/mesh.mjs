// Deterministic millimetre mesh tools. Geometry is authored in the same +X / +Y
// frame as SUPER A, never in camera space. Winding is explicit for every surface.
export const PI = Math.PI,
  TAU = 2 * PI,
  clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  mix = (a, b, t) => a + (b - a) * t,
  sm = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  add = (a, b) => a.map((v, i) => v + b[i]),
  sub = (a, b) => a.map((v, i) => v - b[i]),
  mul = (a, s) => a.map((x) => x * s),
  unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1)),
  cross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u],
  dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0),
  lerp = (a, b, t) => a.map((v, i) => mix(v, b[i], t)),
  avg = (p) =>
    p
      .reduce(
        (a, b) => add(a, b),
        p[0].map(() => 0),
      )
      .map((x) => x / p.length),
  normal = (a, b, c) => unit(cross(sub(b, a), sub(c, a))),
  seq = (n, a = 0, b = 1) => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n)),
  emboss = (p, n, r) => add(p, mul(n, r)),
  len = (p) => Math.hypot(...p);
// Monotone cubic Hermite interpolation for nonuniform shoe stations. No overshoot
// at a turning point, very useful at the toe spring and collar notch.
export function curve(table, col = 1) {
  const X = table.map((t) => t[0]),
    Y = table.map((t) => t[col]),
    n = table.length;
  const slopes = Y.slice(1).map((y, i) => (y - Y[i]) / (X[i + 1] - X[i]));
  const m = Y.map((_, i) => {
    if (!i || i === n - 1) return slopes[i ? i - 1 : 0];
    const a = slopes[i - 1],
      b = slopes[i];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (x) => {
    if (x <= X[0]) return Y[0];
    if (x >= X[n - 1]) return Y[n - 1];
    let k = 0;
    while (x > X[k + 1]) k++;
    const h = X[k + 1] - X[k],
      t = (x - X[k]) / h;
    return mix(Y[k], Y[k + 1], t * t * (3 - 2 * t)) + t * (1 - t) * h * ((1 - t) * m[k] - t * m[k + 1]);
  };
}
export const cleanStations = (a, eps = 0.001) =>
  [...new Set(a)].sort((u, v) => u - v).filter((x, i, p) => i === 0 || x - p[i - 1] > eps);
export function rim(p, rad = 0.7, segments = 3) {
  const loop = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[(i + p.length - 1) % p.length],
      b = p[i],
      c = p[(i + 1) % p.length];
    const u = sub(a, b),
      v = sub(c, b),
      r = Math.min(Array.isArray(rad) ? rad[i] : rad, len(u) * 0.47, len(v) * 0.47);
    const s = emboss(b, unit(u), r),
      t = emboss(b, unit(v), r);
    for (let j = 0; j <= segments; j++) {
      const q = j / segments;
      loop.push(lerp(lerp(s, b, q), lerp(b, t, q), q));
    }
  }
  return loop;
}
export function orient(poly) {
  const area = poly.reduce((s, [x, y], i) => {
    const n = poly[(i + 1) % poly.length];
    return s + x * n[1] - y * n[0];
  }, 0);
  return area > 0 ? poly : [...poly].reverse();
}
export class Surface {
  constructor(name, region, layer = "base") {
    this.name = name;
    this.region = region;
    this.layer = layer;
    this.pos = [];
    this.norm = [];
    this.uv = [];
    this.uv1 = [];
    this.tint = [];
    this.idx = [];
    this.sections = [];
  }
  get count() {
    return this.idx.length / 3;
  }
  section(id, label, en, fn) {
    const first = this.count;
    fn();
    this.sections.push({ id, name: label, en, feature: id.toLowerCase(), first, count: this.count - first });
  }
  v(p, n = [0, 0, 0], uv = null, ao = 1, uv1 = null) {
    const i = this.pos.length;
    if (p.length !== 3 || !p.every(Number.isFinite))
      throw Error("nonfinite point in " + this.name + ": " + p);
    this.pos.push(p);
    this.norm.push(n);
    this.uv.push(uv ?? [p[0] + 0.25 * p[2], p[1] - 0.25 * p[2]]);
    this.uv1.push(uv1 ?? [p[0] / 280, p[1] / 130]);
    this.tint.push(Array.isArray(ao) ? ao : [ao, ao, ao]);
    return i;
  }
  tri(i, j, k, flip = false) {
    if (flip) [j, k] = [k, j];
    const a = this.pos[i],
      b = this.pos[j],
      c = this.pos[k],
      nn = cross(sub(b, a), sub(c, a));
    if (dot(nn, nn) < 1e-14) return;
    this.idx.push(i, j, k);
    for (const h of [i, j, k])
      if (!this.norm[h].fixed) {
        const un = unit(nn);
        for (let z = 0; z < 3; z++) this.norm[h][z] += un[z];
      }
  }
  quad(i, j, k, l, flip = false) {
    this.tri(i, j, k, flip);
    this.tri(i, k, l, flip);
  }
  polygon(points, flip = false, ao = 1) {
    const n = normal(points[0], points[1], points[2]),
      p = points.map((v) => this.v(v, [0, 0, 0], Math.abs(n[1]) > 0.8 ? [v[0], v[2]] : null, ao));
    for (let i = 2; i < p.length; i++) this.tri(p[0], p[i - 1], p[i], flip);
  }
  // Grid maps local u then v. Adjacent normals at an optional periodic seam are averaged.
  grid(us, vs, fn, flip = false, wrap = null) {
    if (typeof us === "number") us = seq(us);
    if (typeof vs === "number") vs = seq(vs);
    const rows = us.map((u, i) =>
      vs.map((v, j) => {
        const raw = fn(u, v, i, j);
        const { p, n, uv, ao, uv1 } = Array.isArray(raw) ? { p: raw } : raw;
        const k = this.v(p, n ?? [0, 0, 0], uv, ao, uv1);
        if (n) this.norm[k].fixed = true;
        return k;
      }),
    );
    for (let i = 1; i < us.length; i++)
      for (let j = 1; j < vs.length; j++)
        this.quad(rows[i - 1][j - 1], rows[i][j - 1], rows[i][j], rows[i - 1][j], flip);
    const pair = (a, b) => {
      this.norm[a] = this.norm[b] = add(this.norm[a], this.norm[b]);
    };
    if (wrap === "v" || wrap === "uv") for (const row of rows) pair(row[0], row.at(-1));
    if (wrap === "u" || wrap === "uv") rows[0].forEach((k, i) => pair(k, rows.at(-1)[i]));
    return rows;
  }
  cap(row, flip = false, ao = 1) {
    const c = this.v(avg(row.map((i) => this.pos[i])), [0, 0, 0], null, ao);
    const ids = row.map((i) => this.v(this.pos[i], [0, 0, 0], this.uv[i], this.tint[i]));
    for (let i = 0; i < ids.length; i++) this.tri(c, ids[i], ids[(i + 1) % ids.length], flip);
  }
  // Sweep a rounded ribbon along a 3D path. The two radii allow a flat cross section.
  tube(path, up, width, thickness = width, steps = 8, ao = 1, power = 1, caps = true) {
    let arc = 0,
      prev = null;
    const frames = path.map((p, i) => {
      if (i) arc += len(sub(p, path[i - 1]));
      const t = unit(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]));
      let w = unit(cross(t, typeof up === "function" ? up(i) : up));
      if (prev && dot(prev, w) < 0) w = mul(w, -1);
      const h = unit(cross(w, t));
      prev = w;
      return { p, w, h, arc };
    });
    const sp = (x) => Math.sign(x) * Math.abs(x) ** power;
    const rows = this.grid(
      seq(path.length - 1),
      seq(steps, 0, TAU),
      (_, a, i) => {
        const { p, w, h, arc } = frames[i],
          r = typeof width === "number" ? width : width(i),
          s = typeof thickness === "number" ? thickness : thickness(i);
        return {
          p: emboss(emboss(p, w, r * sp(Math.cos(a))), h, s * sp(Math.sin(a))),
          uv: [arc, Math.max(r, s) * a],
          ao: typeof ao === "function" ? ao(i, a) : ao,
        };
      },
      false,
      "v",
    );
    if (caps) {
      this.cap(rows[0].slice(1));
      this.cap(rows.at(-1).slice(1), true);
    }
  }
  // Mesh cleanup. Drop orphan vertices created by a singular patch boundary.
  pack() {
    const pos = [],
      norm = [],
      uv = [],
      uv1 = [],
      color = [],
      indices = [],
      used = new Map(),
      isFold = this.name === "cmf_midsole_folds";
    for (const j of this.idx) {
      if (!isFold && used.has(j)) {
        indices.push(used.get(j));
        continue;
      }
      const i = pos.length / 3;
      used.set(j, i);
      indices.push(i);
      pos.push(...this.pos[j].map((x) => x * 0.001));
      const nn = unit(this.norm[j]);
      if (!len(nn)) throw Error("bad normal " + this.name + " " + j);
      norm.push(...nn);
      uv.push(...this.uv[j].map((x) => x * 0.001));
      uv1.push(...this.uv1[j]);
      color.push(...this.tint[j].map((x) => Math.round(255 * clamp(x))), 255);
    }
    if (!pos.length) throw Error("empty mesh " + this.name);
    return {
      pos: new Float32Array(pos),
      norm: new Float32Array(norm),
      uv: new Float32Array(uv),
      uv1: new Float32Array(uv1),
      color: new Uint8Array(color),
      idx: isFold ? null : new (pos.length / 3 >= 65535 ? Uint32Array : Uint16Array)(indices),
    };
  }
}
export class Assembly {
  parts = [];
  mesh(name, region, layer = "base") {
    const part = new Surface("cmf_" + name, region, layer);
    this.parts.push(part);
    return part;
  }
}
