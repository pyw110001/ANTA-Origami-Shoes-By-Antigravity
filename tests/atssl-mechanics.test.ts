import assert from "node:assert/strict";
import test from "node:test";
import { solidPreset } from "../src/solidDesign.ts";
import {
  estimateEffectiveCavityRatio,
  evaluateDfm,
  MIDSOLE_MATERIALS,
} from "../src/mechanics/constitutive.ts";
import {
  gaitPhaseFromProgress,
  solveAtsslMechanics,
} from "../src/mechanics/atsslSolver.ts";
import {
  LAB_BENCHMARKS,
  RUNNER_PROFILES,
} from "../src/mechanics/benchmarks.ts";

test("increasing rib thickness or fold stiffness monotonically increases DS I and DS II", () => {
  const ribValues = [2.6, 3.2, 4.0, 4.8];
  const fixedLimit = { safe: 4.8, at: 5.0, contact: { kind: "window" as const, ids: ["L-H1"], point: [40, -30, 15] as const } };

  const ribResults = ribValues.map((rib) => {
    const design = solidPreset("staggered");
    design.regions.heel.rib = rib;
    design.regions.midfoot.rib = rib;
    design.regions.forefoot.rib = rib;
    return solveAtsslMechanics({
      design,
      materialId: "nitrogen-80",
      loadKind: "heel",
      limit: fixedLimit,
    });
  });

  for (let i = 1; i < ribResults.length; i++) {
    assert.ok(
      ribResults[i].ds1 > ribResults[i - 1].ds1,
      `DS I should monotonically increase with rib (${ribValues[i - 1]} -> ${ribValues[i]}): ${ribResults[i - 1].ds1} vs ${ribResults[i].ds1}`,
    );
    assert.ok(
      ribResults[i].ds2 > ribResults[i - 1].ds2,
      `DS II should monotonically increase with rib (${ribValues[i - 1]} -> ${ribValues[i]}): ${ribResults[i - 1].ds2} vs ${ribResults[i].ds2}`,
    );
  }

  const stiffnessValues = [0.6, 1.0, 1.5, 2.2];
  const baseDesign = solidPreset("staggered");
  const foldResults = stiffnessValues.map((creaseStiffness) =>
    solveAtsslMechanics({
      design: baseDesign,
      materialId: "nitrogen-80",
      loadKind: "heel",
      limit: fixedLimit,
      creaseStiffness,
    }),
  );

  for (let i = 1; i < foldResults.length; i++) {
    assert.ok(
      foldResults[i].ds1 > foldResults[i - 1].ds1,
      `DS I should monotonically increase with fold stiffness (${stiffnessValues[i - 1]} -> ${stiffnessValues[i]})`,
    );
    assert.ok(
      foldResults[i].ds2 > foldResults[i - 1].ds2,
      `DS II should monotonically increase with fold stiffness (${stiffnessValues[i - 1]} -> ${stiffnessValues[i]})`,
    );
  }
});

test("auxetic-hex-12 yields negative Poisson ratio while solid-foam-01 yields positive nu and lowest M-L sway", () => {
  const design = solidPreset("staggered");

  const auxetic = solveAtsslMechanics({
    design,
    materialId: "nitrogen-80",
    family: "auxetic-hex-12",
  });
  const waterbomb = solveAtsslMechanics({
    design,
    materialId: "nitrogen-80",
    family: "waterbomb-block",
  });
  const piercedWaterbomb = solveAtsslMechanics({
    design,
    materialId: "nitrogen-80",
    family: "waterbomb-block",
    throughOpening: true,
  });
  const solid = solveAtsslMechanics({
    design,
    materialId: "nitrogen-80",
    family: "solid-foam-01",
  });

  assert.ok(auxetic.effectiveNu < 0, `auxetic-hex-12 effectiveNu must be < 0, got ${auxetic.effectiveNu}`);
  assert.equal(auxetic.auxeticActive, true);

  assert.ok(piercedWaterbomb.effectiveNu < 0, "through-opening should activate negative Poisson ratio");
  assert.equal(piercedWaterbomb.auxeticActive, true);

  assert.ok(solid.effectiveNu > 0, `solid-foam-01 effectiveNu must be > 0, got ${solid.effectiveNu}`);
  assert.equal(solid.auxeticActive, false);

  assert.ok(
    solid.mlStabilityN < waterbomb.mlStabilityN && solid.mlStabilityN < auxetic.mlStabilityN,
    `solid-foam-01 should have lowest M-L sway (highest stability): solid=${solid.mlStabilityN}, wb=${waterbomb.mlStabilityN}, aux=${auxetic.mlStabilityN}`,
  );
});

test("contact lock-up beyond limit.at produces measurable slope jump (DS II > DS I)", () => {
  const design = solidPreset("staggered");
  const earlyLockLimit = {
    safe: 3.15,
    at: 3.2,
    contact: { kind: "window" as const, ids: ["L-H1"], point: [38.9, -31.0, 16.0] as const },
  };
  const res = solveAtsslMechanics({
    design,
    materialId: "nitrogen-80",
    loadKind: "heel",
    limit: earlyLockLimit,
  });

  assert.equal(res.lockupTravelMm, 3.2);
  assert.ok(
    res.ds2 > res.ds1 * 1.8,
    `Expected strong Stage-2 stiffening jump (DS II > 1.8 * DS I): DS I=${res.ds1}, DS II=${res.ds2}`,
  );

  // Measure secant slope before vs after lockupTravelMm directly on the hysteresis curve
  const before = res.curve.filter((pt) => pt.travelMm <= res.lockupTravelMm + 1e-6);
  const after = res.curve.filter((pt) => pt.travelMm >= res.lockupTravelMm - 1e-6);
  assert.ok(before.length >= 2 && after.length >= 2);

  const preSlope =
    (before[before.length - 1].loadN - before[0].loadN) /
    Math.max(1e-6, before[before.length - 1].travelMm - before[0].travelMm);
  const postSlope =
    (after[after.length - 1].loadN - after[0].loadN) /
    Math.max(1e-6, after[after.length - 1].travelMm - after[0].travelMm);

  assert.ok(
    postSlope > preSlope * 1.6,
    `Post-lockup slope (${postSlope.toFixed(1)} N/mm) should jump above pre-lockup slope (${preSlope.toFixed(1)} N/mm)`,
  );

  // Unloading curve must stay <= loading curve with positive hysteresis loop
  for (const pt of res.curve) {
    assert.ok(pt.unloadN <= pt.loadN + 1e-6, "unloadN must never exceed loadN");
  }
});

test("fdm-tpu85a triggers shell-wall stiffening warning & high density alert; cnc-eva applies 0.86 skin compensation", () => {
  const design = solidPreset("staggered");
  const cavity = estimateEffectiveCavityRatio(design);

  // FDM 85A TPU checks
  assert.equal(MIDSOLE_MATERIALS["fdm-tpu85a"].skinFactor, 1.38);
  const fdmDfm = evaluateDfm(design, "fdm-tpu85a", cavity);
  assert.ok(
    fdmDfm.materialWarning && fdmDfm.materialWarning.includes("壳壁过硬"),
    "FDM TPU must trigger shell-wall stiffening warning",
  );
  assert.ok(
    fdmDfm.effectiveDensity.valueGcm3 > 1.0 &&
      (fdmDfm.effectiveDensity.status === "warn" || fdmDfm.effectiveDensity.status === "fail"),
    `FDM TPU must trigger high density alert (> 1.0 g/cm³), got ${fdmDfm.effectiveDensity.valueGcm3} (${fdmDfm.effectiveDensity.status})`,
  );

  // Solid FDM block exceeds 1.2 g/cm³ -> fail
  const solidFdmDfm = evaluateDfm(design, "fdm-tpu85a", 0.02);
  assert.equal(solidFdmDfm.effectiveDensity.status, "fail");

  // CNC EVA skin compensation checks
  assert.equal(MIDSOLE_MATERIALS["cnc-eva"].skinFactor, 0.86);
  const cncRes = solveAtsslMechanics({ design, materialId: "cnc-eva" });
  const n80Res = solveAtsslMechanics({ design, materialId: "nitrogen-80" });
  assert.ok(
    cncRes.dfm.materialWarning && cncRes.dfm.materialWarning.includes("0.86"),
    "CNC EVA must surface 0.86 skin compensation notice",
  );
  // CNC EVA effective modulus (2.2 * 0.86 = 1.892 MPa) is softer than N80 (2.4 * 1.0 = 2.4 MPa)
  assert.ok(
    cncRes.ds1 < n80Res.ds1 && cncRes.ds2 < n80Res.ds2,
    `CNC EVA (with 0.86 skin factor) should be softer than N80: CNC(${cncRes.ds1}/${cncRes.ds2}) vs N80(${n80Res.ds1}/${n80Res.ds2})`,
  );

  // Foam retention warning when hollowing > 58% (Tongji Slide 4)
  const overHollowDfm = evaluateDfm(design, "nitrogen-80", 0.64);
  assert.equal(overHollowDfm.foamRetention.status, "warn");
});

test("blockStress shifts peak load from heel (L-H1) -> midfoot (L-M1) -> forefoot (L-F2/3) across gaitProgress 0.15 -> 0.50 -> 0.85", () => {
  const design = solidPreset("staggered");

  const heel = solveAtsslMechanics({ design, gaitProgress: 0.15 });
  const mid = solveAtsslMechanics({ design, gaitProgress: 0.5 });
  const toe = solveAtsslMechanics({ design, gaitProgress: 0.85 });

  assert.equal(gaitPhaseFromProgress(0.15), "heel-strike");
  assert.equal(gaitPhaseFromProgress(0.5), "midstance");
  assert.equal(gaitPhaseFromProgress(0.85), "toe-off");

  const peakId = (stress: Record<string, number>) =>
    Object.entries(stress).reduce((best, entry) => (entry[1] > best[1] ? entry : best))[0];

  assert.equal(peakId(heel.blockStress), "L-H1", `Expected heel peak at L-H1, got ${peakId(heel.blockStress)}`);
  assert.equal(peakId(mid.blockStress), "L-M1", `Expected midstance peak at L-M1, got ${peakId(mid.blockStress)}`);

  const toePeak = peakId(toe.blockStress);
  assert.ok(
    ["L-F2", "L-F3", "M-F2", "M-F3"].includes(toePeak),
    `Expected forefoot peak at L-F2/3 or M-F2/3, got ${toePeak}`,
  );

  // Also verify directional propulsion response to crease angle & yaw (ATSSL Law 3)
  const straight = solveAtsslMechanics({ design: solidPreset("staggered"), loadKind: "forefoot" });
  const angled = solveAtsslMechanics({ design: solidPreset("angled-forefoot"), loadKind: "forefoot" });
  assert.ok(
    angled.apPropulsionN > straight.apPropulsionN,
    `Angled forefoot yaw (+12°) should increase A-P propulsion: ${angled.apPropulsionN} vs ${straight.apPropulsionN}`,
  );
});

test("speed-tagged lab benchmarks and runner profiles match verified 8 km/h & 10 km/h seminar data", () => {
  const byId = Object.fromEntries(LAB_BENCHMARKS.map((b) => [b.id, b]));

  assert.equal(byId["ningbo-h1"].speedTag, "8 km/h");
  assert.equal(byId["ningbo-h1"].metrics.loadingRateBws, 46.69);
  assert.equal(byId["ningbo-hp4"].metrics.reboundMms, 23.13);
  assert.equal(byId["ningbo-zp2"].metrics.mtpRomDeg, 16.09);

  assert.equal(byId["atssl-h1"].speedTag, "10 km/h");
  assert.equal(byId["atssl-h1"].metrics.energyReturnPct, 82.2);
  assert.equal(byId["atssl-h1"].metrics.eversionRomDeg, 13.1);
  assert.equal(byId["atssl-hp7"].metrics.energyReturnPct, 78.6);
  assert.equal(byId["atssl-on-cloudrunner3"].metrics.energyReturnPct, 62.8);
  assert.equal(byId["atssl-asics-kayano33"].metrics.eversionRomDeg, 9.7);

  assert.deepEqual(Object.keys(RUNNER_PROFILES).sort(), [
    "commuter",
    "high-bmi",
    "intermediate",
    "lateral-wear",
    "novice",
  ]);
});

test("hysteresis curve loadN and unloadN remain finite across all origami families including classic-waterbomb", () => {
  const families = [
    "waterbomb-block",
    "classic-waterbomb",
    "square-twist-t3",
    "quad-waterbomb",
    "auxetic-hex-12",
    "solid-foam-01",
  ] as const;
  const presets = ["staggered", "thin-forefoot", "thick-heel", "angled-forefoot", "wide-open"] as const;

  for (const preset of presets) {
    const design = solidPreset(preset);
    for (const family of families) {
      const result = solveAtsslMechanics({
        design,
        materialId: "nitrogen-80",
        loadKind: "heel",
        family,
      });
      assert.ok(result.curve.length >= 20, `${preset}/${family} curve must have >= 20 points`);
      assert.ok(
        result.curve.every((p) => Number.isFinite(p.loadN) && Number.isFinite(p.unloadN)),
        `${preset}/${family} produced non-finite loadN or unloadN in hysteresis curve`,
      );
      assert.ok(
        result.curve.every((p) => p.unloadN >= 0 && p.unloadN <= p.loadN + 1e-6),
        `${preset}/${family} unloadN out of [0, loadN] bounds`,
      );
    }
  }
});
