import { BufferGeometry, Vector3 } from "three";

// Dimensions are metres in the verified SUPER A shared upper. Leave the
// original geometry, seams, UV sets and draw ranges intact for old archives.
const counts: Record<string, number> = {
  cmf_upper_laces: 2780,
  cmf_upper_binding: 616,
  cmf_upper_tongue_binding: 232,
  cmf_upper_tongue: 2184,
  cmf_upper_lining: 2025,
};
export function hasRevision(name: string) {
  return Object.hasOwn(counts, name);
}

export function tailorUpper(name: string, original: BufferGeometry) {
  if (!hasRevision(name)) return original;
  const g = original.clone(),
    p = g.getAttribute("position"),
    n = g.getAttribute("normal");
  if (counts[name] !== p.count || !n || !g.index) throw Error("鞋面精修与原件网格不符");
  const center = new Vector3(),
    point = new Vector3(),
    normal = new Vector3();
  if (name === "cmf_upper_lining") {
    // The short lining return below the front eyelets leaves a slit at a
    // grazing angle. Continue the inner lip under the quarter on both sides.
    for (let i = 0; i < p.count; i++) {
      point.fromBufferAttribute(p, i);
      const lip = (point.y - 0.078 + 0.31 * (point.x - 0.11)) / 0.004;
      const w = Math.max(0, Math.min(1, (point.x - 0.156) / 0.011, (0.19 - point.x) / 0.005, lip));
      p.setXYZ(i, point.x + 0.0018 * w, point.y - 0.00064 * w, point.z);
    }
  } else if (name === "cmf_upper_tongue") {
    // Soft crown above the lace bed. Fade to zero at the sewn edge.
    for (let i = 0; i < p.count; i++) {
      point.fromBufferAttribute(p, i);
      const crown = Math.max(0, 1 - Math.abs(point.z + 0.003) / 0.024);
      const pad = Math.max(0, Math.min(1, (point.y - 0.101) / 0.012)) * crown;
      normal.fromBufferAttribute(n, i);
      point.addScaledVector(normal, pad * 0.00054);
      // Tuck the free sides of the tongue under the eye stays, so the
      // original single-sided outer panels can still use back-face culling.
      const base = 0.08 - Math.max(0, point.x - 0.11) * 0.3;
      const bed = Math.max(0, Math.min(1, (point.x - 0.099) / 0.007, (0.182 - point.x) / 0.016));
      const tuck = Math.max(0, Math.min(1, (base + 0.0045 - point.y) / 0.0045));
      const allowance = Math.min(0.0045, 0.0011 + (point.x - 0.1) * 0.093);
      point.z += Math.sign(point.z + 0.003) * bed * tuck * allowance;
      p.setXYZ(i, point.x, point.y, point.z);
    }
  } else {
    // Ten diagonal straps, 17 elliptical sections of 10 points. Retain all
    // twelve eyelets and the two embedded ends of every strap.
    const strap = name === "cmf_upper_laces",
      ring = strap ? 10 : 8;
    for (let start = 0; start < (strap ? 1700 : p.count); start += ring) {
      center.set(0, 0, 0);
      for (let j = 0; j < ring; j++) center.add(point.fromBufferAttribute(p, start + j));
      center.divideScalar(ring);
      const station = (start / ring) % 17,
        over = Math.floor(start / 170) % 2 === 1;
      const weight = Math.sin((Math.PI * Math.max(0, Math.min(14, station - 1))) / 14) ** 2;
      for (let j = 0; j < ring; j++) {
        const i = start + j;
        point.fromBufferAttribute(p, i).sub(center);
        if (strap) {
          // Press the section against the tongue and lift the crossing run.
          // Preserve the sloped surface of the tongue across the strap width.
          const eye = Math.max(0, 1 - Math.max(0, Math.min(station, 16 - station) - 1) / 4);
          point.x *= (1 - 0.1 * weight) * (1 - 0.68 * eye);
          point.y =
            point.y * (1 - 0.23 * weight) -
            point.x * 0.37 * weight +
            (over ? (start >= 1530 ? 0.00316 : 0.00235) : 0.00028) * weight;
          point.x += (station < 8 ? 1 : -1) * 0.00116 * eye;
          // Keep both runs just above the padded tongue as they turn into
          // each eye. The first pair meets its steepest section.
          const approach = Math.min(station, 16 - station);
          point.y += [0, 0.00073, 0.00102, 0.00059, 0.00038, 0.00023, 0.00008][approach] ?? 0;
          if (start < 340) {
            if (station >= 2 && station <= 6) point.y += (0.0013 * (7 - station)) / 5;
            if (over) point.y += 0.00043 * weight;
          }
        } else {
          point.multiplyScalar(name === "cmf_upper_binding" ? 1.22 : 1.24);
        }
        point.add(center);
        p.setXYZ(i, point.x, point.y, point.z);
      }
    }
  }
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}
