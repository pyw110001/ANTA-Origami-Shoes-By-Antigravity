import assert from "node:assert/strict";
import test from "node:test";
import type { Point2, Point3 } from "../src/design.ts";
import { buildSolid, defaultBlock, makeSolidLoad } from "../src/solid.ts";
import { solidPreset } from "../src/solidDesign.ts";
import { signedVolume, type SolidPart } from "../src/solidMesh.ts";
import {
  arePanelsWatertight,
  clipPanel,
  extrudeConvexPanel,
} from "../src/origami/families.ts";
import {
  alignHeelModule,
  analyzeHeelSwap,
  buildHybridHeelAssembly,
  compressHeelModule,
  sweepHeelCandidates,
} from "../src/origami/heelMount.ts";
import {
  AUXETIC_HEX_12_PRESET,
  getOrigamiFamily,
  H1061_PRESET,
  HEEL_SWAP_PRESETS,
  ORIGAMI_FAMILIES,
  ORIGAMI_FAMILY_MAP,
  QUAD_HEEL_PRESET,
  SOLID_FOAM_01_PRESET,
  SQUARE_TWIST_PRESET,
} from "../src/origami/registry.ts";
import {
  checkSeatFit,
  convexHull2D,
  minPanelGap,
  panelsIntersectSAT,
} from "../src/origami/satContact.ts";

function assertWatertightClosedPart(part: SolidPart) {
  const { id, points, faces } = part;
  assert.ok(faces.length >= 4, `${id} must have >= 4 faces`);
  assert.ok(signedVolume(part) > 0, `${id} must have positive volume`);

  const edgeDirs = new Map<string, number[]>();
  for (const face of faces) {
    const [a, b, c] = face.map((i) => points[i]);
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const area2 = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    assert.ok(area2 > 1e-10, `${id} degenerate triangle`);
    for (let i = 0; i < 3; i++) {
      const u = face[i];
      const v = face[(i + 1) % 3];
      const k = u < v ? `${u}:${v}` : `${v}:${u}`;
      const list = edgeDirs.get(k) ?? [];
      list.push(Math.sign(v - u));
      edgeDirs.set(k, list);
    }
  }

  for (const dirs of edgeDirs.values()) {
    assert.equal(dirs.length, 2, `${id} boundary or non-manifold edge`);
    assert.equal(dirs[0] + dirs[1], 0, `${id} inconsistent winding`);
  }
}

test("registry exposes all 5 families and curated GH #4/#5 + ATSSL presets", () => {
  assert.equal(ORIGAMI_FAMILIES.length, 5);
  assert.equal(Object.keys(ORIGAMI_FAMILY_MAP).length, 5);
  assert.ok(HEEL_SWAP_PRESETS.length >= 4);

  assert.equal(H1061_PRESET.family, "classic-waterbomb");
  assert.equal(H1061_PRESET.slotMode, "single-L-H1");
  assert.equal(H1061_PRESET.startDeg, 40);
  assert.equal(H1061_PRESET.reliefMm, 0.85);
  assert.equal(H1061_PRESET.yawDeg, 225);
  assert.equal(H1061_PRESET.dxMm, 2);
  assert.equal(H1061_PRESET.dyMm, 0);
  assert.equal(H1061_PRESET.thicknessMm, 1.0);

  assert.equal(SQUARE_TWIST_PRESET.family, "square-twist-t3");
  assert.equal(QUAD_HEEL_PRESET.family, "quad-waterbomb");
  assert.equal(QUAD_HEEL_PRESET.slotMode, "heel-4");
  assert.equal(AUXETIC_HEX_12_PRESET.family, "auxetic-hex-12");
  assert.equal(SOLID_FOAM_01_PRESET.family, "solid-foam-01");
});

test("analytical rigid families maintain < 1e-6 mm edge-length error and exact GH #4 topology across full fold sweep", () => {
  // 1. Classic Waterbomb: 7 verts, 6 faces, 6 radial creases (2M / 4V)
  const classic = getOrigamiFamily("classic-waterbomb");
  for (let q = 35; q <= 106.1; q += 11.85) {
    const state = classic.evaluate(q);
    assert.equal(state.vertices.length, 7);
    assert.equal(state.faces.length, 6);
    assert.equal(state.edges.filter((e) => e.kind === "M").length, 2);
    assert.equal(state.edges.filter((e) => e.kind === "V").length, 4);
    assert.ok(state.maxEdgeError < 1e-6, `classic-waterbomb edge error ${state.maxEdgeError} at q=${q}`);
  }

  // 2. Square Twist Type 3: 16 verts, 9 quad faces, 12 interior creases
  const twist = getOrigamiFamily("square-twist-t3");
  for (let q = 60; q >= 0; q -= 10) {
    const state = twist.evaluate(q);
    assert.equal(state.vertices.length, 16);
    assert.equal(state.faces.length, 9);
    const interior = state.edges.filter((e) => e.kind !== "B");
    assert.equal(interior.length, 12);
    assert.ok(state.maxEdgeError < 1e-6, `square-twist-t3 edge error ${state.maxEdgeError} at q=${q}`);
  }

  // 3. Quadruple Waterbomb: 20 verts, 24 triangular faces, 43 edges
  const quad = getOrigamiFamily("quad-waterbomb");
  for (let q = 70; q >= 0; q -= 10) {
    const state = quad.evaluate(q);
    assert.equal(state.vertices.length, 20);
    assert.equal(state.faces.length, 24);
    assert.equal(state.edges.length, 43);
    assert.ok(state.maxEdgeError < 1e-5, `quad-waterbomb edge error ${state.maxEdgeError} at q=${q}`);
  }

  // 4. Auxetic Re-entrant Hex (ATSSL Block 12): rigid strut lengths across full sweep
  const auxetic = getOrigamiFamily("auxetic-hex-12");
  for (let q = 20; q <= 46; q += 5.2) {
    const state = auxetic.evaluate(q);
    assert.ok(state.maxEdgeError < 1e-6, `auxetic-hex-12 edge error ${state.maxEdgeError} at q=${q}`);
  }

  // Verify every rigid family satisfies strict < 0.01 mm QA gate across 10-step sweeps
  for (const family of ORIGAMI_FAMILIES) {
    const [q0, q1] = family.qRangeDeg;
    for (let s = 0; s <= 10; s++) {
      const q = q0 + ((q1 - q0) * s) / 10;
      const state = family.evaluate(q);
      assert.ok(state.maxEdgeError < 0.01, `${family.id} edge error ${state.maxEdgeError} at q=${q}`);
    }
  }
});

test("thick-panel Sutherland-Hodgman relief clipping and extrusion yield watertight positive-volume prisms", () => {
  // Direct clipPanel check on a 10x10 square relieved by 1 mm on all 4 edges -> 8x8 square
  const sq: Point3[] = [
    [0, 0, 0],
    [10, 0, 0],
    [10, 10, 0],
    [0, 10, 0],
  ];
  const clipped = clipPanel(sq, [0, 1, 2, 3], 1.0);
  assert.equal(clipped.length, 4);
  const prism = extrudeConvexPanel(0, clipped, 1.0, "test-prism");
  assertWatertightClosedPart(prism.part);
  // Expected volume = 8 * 8 * 1 = 64 mm³
  assert.ok(Math.abs(signedVolume(prism.part) - 64) < 1e-6);

  // Every family builds watertight panels with valid triangle counts and positive volume
  for (const family of ORIGAMI_FAMILIES) {
    const qMid = family.qRangeDeg[0] + (family.qRangeDeg[1] - family.qRangeDeg[0]) * 0.2;
    const state = family.evaluate(qMid);
    const panels = family.buildPanels(state, {
      reliefMm: family.defaultParams.reliefMm,
      thicknessMm: family.defaultParams.thicknessMm,
    });
    assert.ok(panels.length > 0, `${family.id} must build at least one panel`);
    assert.ok(arePanelsWatertight(panels), `${family.id} panels must be watertight`);
    for (const panel of panels) {
      assertWatertightClosedPart(panel.part);
      assert.equal(panel.part.faces.length, 4 * panel.polygon.length - 4);
    }
  }
});

test("3D SAT collision, exact minPanelGap, and 2D convex hull seat-fit detect separation and overlap accurately", () => {
  const polyA: Point3[] = [
    [0, 0, 0],
    [10, 0, 0],
    [10, 10, 0],
    [0, 10, 0],
  ];
  const polyBDisjoint: Point3[] = [
    [12, 0, 0],
    [22, 0, 0],
    [22, 10, 0],
    [12, 10, 0],
  ];
  const polyBOverlap: Point3[] = [
    [9.5, 0, 0],
    [19.5, 0, 0],
    [19.5, 10, 0],
    [9.5, 10, 0],
  ];

  const pA = extrudeConvexPanel(0, polyA, 1.0, "A");
  const pB1 = extrudeConvexPanel(1, polyBDisjoint, 1.0, "B1");
  const pB2 = extrudeConvexPanel(2, polyBOverlap, 1.0, "B2");

  assert.equal(panelsIntersectSAT(pA, pB1), false);
  assert.equal(panelsIntersectSAT(pA, pB2), true);

  const gapRes = minPanelGap([pA, pB1]);
  assert.ok(Math.abs(gapRes.gap - 2.0) < 1e-6, `expected exact 2.0 mm gap, got ${gapRes.gap}`);
  assert.ok(gapRes.segment !== null);
  assert.deepEqual(gapRes.pair, [0, 1]);

  const overlapGap = minPanelGap([pA, pB2]);
  assert.equal(overlapGap.gap, 0);

  // 2D convex hull & seat fit
  const pts: Point2[] = [
    [0, 0],
    [10, 0],
    [5, 5],
    [10, 10],
    [0, 10],
    [2, 3],
  ];
  assert.equal(convexHull2D(pts).length, 4);

  const bigSeat: Point2[] = [
    [-5, -5],
    [30, -5],
    [30, 20],
    [-5, 20],
  ];
  const smallSeat: Point2[] = [
    [1, 1],
    [9, 1],
    [9, 9],
    [1, 9],
  ];
  const spineHit: Point2[] = [
    [4, 4],
    [8, 4],
    [8, 8],
    [4, 8],
  ];
  assert.equal(checkSeatFit([pA], bigSeat).fitsSeat, true);
  assert.equal(checkSeatFit([pA], smallSeat).fitsSeat, false);
  assert.equal(checkSeatFit([pA], bigSeat, spineHit).spineClear, false);
});

test("auxetic-hex-12 achieves true negative Poisson's ratio (nuEff < -0.10) vs solid-foam-01 positive (nuEff > 0)", () => {
  const model = buildSolid(solidPreset("staggered"));
  const load = makeSolidLoad(model, "heel", defaultBlock(model));

  const auxResult = analyzeHeelSwap(model, AUXETIC_HEX_12_PRESET, load, 4.0);
  const foamResult = analyzeHeelSwap(model, SOLID_FOAM_01_PRESET, load, 4.0);

  assert.ok(
    auxResult.auxetic.nuEff < -0.1,
    `auxetic-hex-12 expected nuEff < -0.10, got ${auxResult.auxetic.nuEff}`,
  );
  assert.ok(
    auxResult.auxetic.dxPct < 0,
    `auxetic-hex-12 expected inward contraction dxPct < 0, got ${auxResult.auxetic.dxPct}`,
  );
  assert.ok(
    foamResult.auxetic.nuEff > 0.1,
    `solid-foam-01 expected positive nuEff > 0.10, got ${foamResult.auxetic.nuEff}`,
  );
  assert.ok(
    Math.abs(foamResult.auxetic.nuEff - 0.18) < 0.03,
    `solid-foam-01 expected nuEff ≈ +0.18, got ${foamResult.auxetic.nuEff}`,
  );
  assert.equal(auxResult.watertight, true);
  assert.equal(foamResult.watertight, true);
});

test("H1061_PRESET seats to <= 2e-5 mm inside default SolidModel and achieves safe compression with finite contactSlipMm & gapSegment", () => {
  const model = buildSolid(solidPreset("staggered"));

  for (const kind of ["uniform", "heel", "forefoot"] as const) {
    const load = makeSolidLoad(model, kind, defaultBlock(model));
    const aligned = alignHeelModule(model, H1061_PRESET, load);
    assert.ok(
      aligned.seatErrorMm <= 2e-5,
      `H1061 rest seatErrorMm (${aligned.seatErrorMm}) exceeded 2e-5 mm for ${kind}`,
    );
    assert.deepEqual(aligned.replacedBlockIds, ["L-H1"]);

    const compressed = compressHeelModule(model, aligned, load, 2.0);
    assert.ok(
      compressed.seatErrorMm <= 2e-5,
      `H1061 compressed seatErrorMm (${compressed.seatErrorMm}) exceeded 2e-5 mm for ${kind}`,
    );
    assert.ok(Number.isFinite(compressed.contactSlipMm) && compressed.contactSlipMm >= 0);

    const res = analyzeHeelSwap(model, H1061_PRESET, load, 4.0);
    assert.ok(res.seatErrorMm <= 2e-5, `H1061 analyzeHeelSwap seatErrorMm ${res.seatErrorMm} > 2e-5`);
    assert.ok(res.limitTravelMm >= 2.0, `H1061 expected safe stroke >= 2.0 mm under ${kind}, got ${res.limitTravelMm}`);
    assert.ok(Number.isFinite(res.contactSlipMm) && res.contactSlipMm >= 0);
    assert.ok(res.gapSegment !== null, `H1061 must produce valid 3D gapSegment under ${kind}`);
    assert.ok(res.minGapMm > 0, `H1061 minGapMm must be > 0 at safe limit under ${kind}`);
    assert.ok(res.maxEdgeErrorMm < 0.01, `H1061 maxEdgeErrorMm ${res.maxEdgeErrorMm} >= 0.01`);
    assert.equal(res.watertight, true, `H1061 panels must be watertight under ${kind}`);
    assert.equal(res.panels.length, 6);

    if (kind === "uniform" || kind === "heel") {
      assert.ok(
        res.contactSlipMm > 0,
        `H1061 should exhibit positive tangential slip under ${kind}, got ${res.contactSlipMm}`,
      );
    }
  }
});

test("sweepHeelCandidates ranks feasible H1061 neighborhood candidates and hybrid assembly replaces L-H1 cleanly", () => {
  const model = buildSolid(solidPreset("staggered"));
  const load = makeSolidLoad(model, "heel", defaultBlock(model));

  const ranked = sweepHeelCandidates(model, {
    baseConfig: H1061_PRESET,
    load,
    startDegs: [38, 40, 42],
    reliefMms: [0.75, 0.85],
    yawDegs: [220, 225, 230],
    horizonMm: 4.0,
    pruneBelowMm: 2.0,
    topK: 5,
  });

  assert.ok(ranked.length >= 1, "sweepHeelCandidates must find feasible candidates near H1061");
  assert.ok(ranked[0].limitTravelMm >= 2.0);
  for (let i = 1; i < ranked.length; i++) {
    assert.ok(ranked[i - 1].score >= ranked[i].score, "candidates must be sorted descending by score");
  }

  // Verify buildHybridHeelAssembly swaps L-H1 cleanly
  const res = analyzeHeelSwap(model, H1061_PRESET, load, 4.0);
  const fakeBase: SolidPart[] = [
    { id: "L-H1", role: "block", points: [], faces: [] },
    { id: "L-H2", role: "block", points: [], faces: [] },
    { id: "UPPER_CARRIER", role: "upper", points: [], faces: [] },
  ];
  const hybrid = buildHybridHeelAssembly(model, fakeBase, res);
  assert.equal(hybrid.some((p) => p.id === "L-H1"), false);
  assert.equal(hybrid.some((p) => p.id === "L-H2"), true);
  assert.equal(hybrid.length, 2 + res.panels.length);
});
