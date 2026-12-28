// Deterministic hemispherical visibility, baked once at build time.  The
// client only uses the existing vertex-colour multiply.  We deliberately
// exclude transparent film, decals and the floor from the occluder set.
import { unit, cross, clamp, sm } from "./mesh.mjs";

export function bake(parts) {
  const pages = parts.filter((p) => p.layer === "base");
  const raw = [],
    idx = [];
  for (const p of pages) {
    const start = raw.length / 3;
    for (const pt of p.pos) raw.push(pt[0] - 140, pt[1] - 64, pt[2]);
    for (const i of p.idx) idx.push(i + start);
  }
  const xyz = new Float32Array(raw),
    faces = new Uint32Array(idx),
    n = xyz.length / 3;
  const N = 1056,
    half = N * 0.5,
    scale = N / 334,
    samples = 96;
  const a = new Float32Array(n),
    b = new Float32Array(n),
    d = new Float32Array(n),
    sense = new Float32Array(n),
    z = new Float32Array(N * N);
  for (let k = 0; k < samples; k++) {
    const y = (2 * (k + 0.5)) / samples - 1,
      r = Math.sqrt(1 - y * y),
      phi = k * Math.PI * (3 - Math.sqrt(5));
    const dir = [r * Math.cos(phi), y, r * Math.sin(phi)];
    const u = unit(cross([0, 1, 0], dir)),
      v = cross(dir, u);
    for (let i = 0, j = 0; i < n; i++, j += 3) {
      const x = xyz[j],
        y = xyz[j + 1],
        zz = xyz[j + 2];
      a[i] = half + (x * u[0] + y * u[1] + zz * u[2]) * scale;
      b[i] = half + (x * v[0] + y * v[1] + zz * v[2]) * scale;
      d[i] = x * dir[0] + y * dir[1] + zz * dir[2];
    }
    z.fill(-1e6);
    for (let j = 0; j < faces.length; j += 3) {
      const ia = faces[j],
        ib = faces[j + 1],
        ic = faces[j + 2];
      const x = a[ia],
        x1 = a[ib],
        x2 = a[ic],
        y = b[ia],
        y1 = b[ib],
        y2 = b[ic];
      const u1 = x1 - x,
        v1 = y1 - y,
        u2 = x2 - x,
        v2 = y2 - y,
        det = u1 * v2 - v1 * u2;
      if (Math.abs(det) < 1e-7) continue;
      const minX = Math.ceil(Math.min(x, x1, x2)),
        maxX = Math.floor(Math.max(x, x1, x2));
      const minY = Math.ceil(Math.min(y, y1, y2)),
        maxY = Math.floor(Math.max(y, y1, y2));
      const du = v2 / det,
        dv = -v1 / det,
        base = d[ia],
        p = d[ib] - base,
        q = d[ic] - base;
      for (let l = minY; l <= maxY; l++) {
        let f = (minX - x) * du - ((l - y) * u2) / det,
          g = (minX - x) * dv + ((l - y) * u1) / det;
        for (let m = minX; m <= maxX; m++, f += du, g += dv) {
          if (f < -0.0001 || g < -0.0001 || f + g > 1.0001) continue;
          const at = m + l * N,
            depth = base + p * f + q * g;
          if (depth > z[at]) z[at] = depth;
        }
      }
    }
    // Integrate double-sided accessibility. This avoids a winding dependency
    // on thin folded edges and a sharp light seam at shared part boundaries.
    for (let i = 0; i < n; i++) {
      const delta = z[Math.round(a[i]) + N * Math.round(b[i])] - d[i];
      sense[i] += 1 - sm(0.37, 1.26, delta);
    }
  }
  const ao = new Float64Array(n);
  for (let i = 0; i < n; i++) ao[i] = clamp((sense[i] / samples) * 2.05);
  // Smooth noise across connected regions, keeping deliberately split edges.
  for (let pass = 0; pass < 2; pass++) {
    const sum = new Float64Array(n),
      count = new Uint32Array(n);
    for (let j = 0; j < idx.length; j += 3) {
      const x = idx[j],
        y = idx[j + 1],
        z = idx[j + 2];
      sum[x] += ao[y] + ao[z];
      sum[y] += ao[x] + ao[z];
      sum[z] += ao[x] + ao[y];
      count[x] += 2;
      count[y] += 2;
      count[z] += 2;
    }
    for (let j = 0; j < n; j++) if (count[j]) ao[j] = 0.59 * ao[j] + (0.41 * sum[j]) / count[j];
  }
  let start = 0;
  for (const p of pages) {
    const isFoam = p.region.startsWith("midsole."),
      isTrim = ["upper.laces", "upper.collar"].includes(p.region);
    const scale = isFoam ? 0.86 : isTrim ? 0.43 : 0.62;
    for (let i = 0; i < p.pos.length; i++) {
      const strength = 1 - scale * (1 - ao[start + i] ** 1.52);
      p.tint[i] = p.tint[i].map((x) => x * strength);
    }
    start += p.pos.length;
  }
}
