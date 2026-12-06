// Automated tests of the mechanism. No browser needed:  npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  MODULE, TEETH_TOTAL, CENTER_DISTANCE, DRIVE_X, PLANETS, EARTH,
  pitchRadius, meshOffset, tubeAngle, armAngle, planetPosition, readout,
  DRIVE_RATE, speedFromSlider, sliderFromSpeed, SPEED_MIN, SPEED_MAX, SPEED_DEFAULT,
  orbitTurns, STRUCTURE, ORBIT_Y,
} from "../src/mechanism.js";
import { toothProfile, toothCorners, gearOutline, TAU } from "../src/profile.js";

const near = (a, b, eps = 1e-12, msg = "") =>
  assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} != ${b} (eps ${eps})`);

function wrap(v, period) {
  let r = v % period;
  if (r < 0) r += period;
  return r;
}
/** distance from v to the nearest multiple of period */
function phaseError(v, period) {
  const r = wrap(v, period);
  return Math.min(r, period - r);
}

// ------------------------------------------------------- gear table (sect. 3)

test("every gear pair totals 144 teeth and a 1.44 centre distance", () => {
  for (const p of PLANETS) {
    assert.equal(p.driveTeeth + p.tubeTeeth, TEETH_TOTAL, p.name);
    near(pitchRadius(p.driveTeeth) + pitchRadius(p.tubeTeeth), CENTER_DISTANCE, 1e-12, p.name);
    near(CENTER_DISTANCE, 1.44, 1e-12);
    near(Math.abs(DRIVE_X), CENTER_DISTANCE, 1e-12);
  }
});

test("gear table matches SPEC.md numbers exactly", () => {
  const table = PLANETS.map((p) => [p.name, p.driveTeeth, p.tubeTeeth, p.gearY]);
  assert.deepEqual(table, [
    ["Mercury", 132, 12, 0.45],
    ["Venus", 117, 27, 0.59],
    ["Earth", 105, 39, 0.73],
    ["Mars", 84, 60, 0.87],
    ["Jupiter", 26, 118, 1.01],
    ["Saturn", 12, 132, 1.15],
  ]);
  const tubes = PLANETS.map((p) => [p.tubeInner, p.tubeOuter, p.armY, p.orbit, p.radius, p.armOffsetDeg]);
  assert.deepEqual(tubes, [
    [0.04, 0.06, 1.62, 0.75, 0.05, 20],
    [0.07, 0.09, 1.57, 1.1, 0.085, 135],
    [0.1, 0.12, 1.52, 1.5, 0.09, 250],
    [0.13, 0.15, 1.47, 1.9, 0.07, 320],
    [0.16, 0.18, 1.42, 2.5, 0.19, 75],
    [0.19, 0.21, 1.37, 3.15, 0.16, 200],
  ]);
});

test("tooth profile uses the specified polar points", () => {
  const p = toothProfile(24);
  near(p.rPitch, (MODULE * 24) / 2);
  near(p.rTip, p.rPitch + MODULE);
  near(p.rRoot, p.rPitch - 1.25 * MODULE);
  near(p.halfPitch, (0.38 * p.pitchStep) / 2);
  near(p.halfTip, 0.55 * p.halfPitch);
  near(p.halfRoot, p.halfPitch + (p.halfPitch - p.halfTip) * 1.25);
  // tooth 0 is centred on the gear's reference direction
  const c = toothCorners(p, 0).map(([r, a]) => ({ r, a }));
  assert.deepEqual(c.map((q) => q.a), [-p.halfRoot, -p.halfPitch, -p.halfTip, p.halfTip, p.halfPitch, p.halfRoot]);
  // the outline is closed, ordered by increasing angle, and stays between root and tip
  const out = gearOutline(24, 2);
  assert.equal(out.length, 24 * (6 + 1));
  for (const [x, z] of out) {
    const r = Math.hypot(x, z);
    assert.ok(r <= p.rTip + 1e-12 && r >= p.rRoot - 1e-12, `radius ${r}`);
  }
  for (let j = 1; j <= 24; j++) {
    const c2 = toothCorners(p, j);
    near(c2[0][1], j * p.pitchStep - p.halfRoot, 1e-12, "tooth centre spacing");
  }
});

// --------------------------------------------------- tube angles (sect. 2) ---

test("tubeAngle = -(driveTeeth/tubeTeeth)*driveAngle + PI - PI/tubeTeeth", () => {
  for (const p of PLANETS) {
    for (const a of [0, 0.1, -0.7, 1, 3, 12.5, -100, 1e4]) {
      const expected = -(p.driveTeeth / p.tubeTeeth) * a + (Math.PI - Math.PI / p.tubeTeeth);
      near(tubeAngle(p, a), expected, 1e-12, `${p.name} @ ${a}`);
    }
  }
});

test("meshOffset is PI - PI/tubeTeeth", () => {
  for (const p of PLANETS) near(meshOffset(p.tubeTeeth), Math.PI - Math.PI / p.tubeTeeth);
});

test("tube angle does not depend on the arm offset or on anything else", () => {
  const a = 2.345;
  const base = tubeAngle(EARTH, a);
  const copy = { ...EARTH, armOffsetDeg: EARTH.armOffsetDeg + 123.4, name: "other" };
  near(tubeAngle(copy, a), base, 1e-15, "arm offset must not enter the gear phase");
  // calling with other angles must not leave state behind
  tubeAngle(EARTH, 99);
  tubeAngle(EARTH, -99);
  near(tubeAngle(EARTH, a), base, 1e-15, "pure function of driveAngle");
  near(tubeAngle(EARTH, a), base, 1e-15);
});

test("the tube turns backwards relative to the drive shaft", () => {
  for (const p of PLANETS) {
    const d = tubeAngle(p, 0.001) - tubeAngle(p, 0);
    assert.ok(d < 0, `${p.name} should turn opposite to the drive`);
    near(d, -(p.driveTeeth / p.tubeTeeth) * 0.001, 1e-12);
  }
});

// ------------------------------------------- tooth 0 phase and mesh offsets --

test("at the line of centres a tube tooth sits in a drive tooth gap", () => {
  // The line of centres runs along X: the drive shaft sees the central axis at
  // world angle 0, the central axis sees the drive shaft at world angle PI.
  for (const p of PLANETS) {
    const pt = TAU / p.tubeTeeth;
    const pd = TAU / p.driveTeeth;
    // a = PI/driveTeeth puts a tube tooth exactly at PI
    const a = Math.PI / p.driveTeeth;
    near(phaseError(Math.PI - tubeAngle(p, a), pt), 0, 1e-12, `${p.name}: tube tooth at PI`);
    // ... and a drive tooth *gap* exactly at 0 (gaps are half a pitch from teeth)
    near(phaseError(0 - a - pd / 2, pd), 0, 1e-12, `${p.name}: drive gap at 0`);
  }
});

test("mesh phase invariant: tube tooth fraction + drive tooth fraction = 1/2", () => {
  // t = fractional tooth index of the mesh direction seen by the tube gear
  // g = fractional tooth index of the mesh direction seen by the drive gear
  // A constant 1/2 means a tube tooth centre always lies on a drive gap centre.
  for (const p of PLANETS) {
    const pt = TAU / p.tubeTeeth;
    const pd = TAU / p.driveTeeth;
    for (let i = 0; i <= 400; i++) {
      const a = (i / 400) * TAU * 3 - TAU;
      const t = wrap(Math.PI - tubeAngle(p, a), pt) / pt;
      const g = wrap(-a, pd) / pd;
      const sum = wrap(t + g, 1);
      near(Math.min(sum, 1 - sum), 0.5, 1e-9, `${p.name} @ ${a}`);
    }
  }
});

test("gear teeth do not collide over a full tooth pitch (all six pairs)", () => {
  // The whole mesh configuration repeats every drive-tooth pitch, so one pitch
  // of the drive angle covers every relative position of the two tooth sets.
  const segsIntersect = (p1, p2, p3, p4) => {
    const d = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const d1 = d(p3, p4, p1), d2 = d(p3, p4, p2), d3 = d(p1, p2, p3), d4 = d(p1, p2, p4);
    return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
  };
  const place = (outline, angle, cx) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    return outline.map(([x, z]) => [cx + x * c - z * s, x * s + z * c]);
  };
  // only edges near the pitch point can touch; the pitch point sits at the
  // tube gear's pitch radius from the central axis, towards the drive shaft
  const near = (pt, px) => Math.hypot(pt[0] - px, pt[1]) < 0.22;

  for (const p of PLANETS) {
    const px = -pitchRadius(p.tubeTeeth);
    const tube = gearOutline(p.tubeTeeth, 2);
    const drive = gearOutline(p.driveTeeth, 2);
    const steps = 180;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * (TAU / p.driveTeeth);
      const T = place(tube, tubeAngle(p, a), 0);
      const D = place(drive, a, DRIVE_X);
      const tEdge = [];
      for (let k = 0; k < T.length; k++) {
        const u = T[k], v = T[(k + 1) % T.length];
        if (near(u, px) || near(v, px)) tEdge.push([u, v]);
      }
      const dEdge = [];
      for (let k = 0; k < D.length; k++) {
        const u = D[k], v = D[(k + 1) % D.length];
        if (near(u, px) || near(v, px)) dEdge.push([u, v]);
      }
      assert.ok(tEdge.length > 0 && dEdge.length > 0, "mesh edges found");
      for (const [u1, v1] of tEdge) {
        for (const [u2, v2] of dEdge) {
          assert.ok(!segsIntersect(u1, v1, u2, v2),
            `${p.name}: tooth collision at drive angle ${a.toFixed(5)}`);
        }
      }
    }
  }
});

// -------------------------------------------------------- readout (sect. 7) --

test("readout: turns and Earth years for known drive angles", () => {
  const r0 = readout(0);
  near(r0.turns, 0);
  near(r0.earthYears, 0);
  const r1 = readout(2 * Math.PI);
  near(r1.turns, 1);
  near(r1.earthYears, 105 / 39);
  const rh = readout(Math.PI);
  near(rh.turns, 0.5);
  near(rh.earthYears, 0.5 * 105 / 39);
  const rn = readout(-4 * Math.PI);
  near(rn.turns, -2);
  near(rn.earthYears, -2 * 105 / 39);
  // one Earth year of model time is 39/105 of a drive turn
  const year = readout((2 * Math.PI * 39) / 105);
  near(year.earthYears, 1, 1e-12);
  near(year.turns, 39 / 105, 1e-12);
});

test("Mercury's tube turns once per 12/132 drive turns, Earth once per 39/105", () => {
  near(orbitTurns(PLANETS[0]), 12 / 132);
  near(orbitTurns(EARTH), 39 / 105);
  // ... and the ratio of model periods tracks the real periods
  for (const p of PLANETS) {
    const model = orbitTurns(p) / orbitTurns(EARTH);
    const real = p.periodDays / EARTH.periodDays;
    assert.ok(Math.abs(model / real - 1) < 0.04,
      `${p.name}: model ${model.toFixed(4)} vs real ${real.toFixed(4)}`);
  }
});

test("drive rate is 2*PI/88 rad per second at 1x", () => {
  near(DRIVE_RATE, (2 * Math.PI) / 88, 1e-15);
  const orbitSeconds = (p) => (orbitTurns(p) * TAU) / DRIVE_RATE;
  near(orbitSeconds(PLANETS[0]), 8, 1e-9);
  near(orbitSeconds(EARTH), 88 * 39 / 105, 1e-9);
  near(orbitSeconds(PLANETS[5]), 968, 1e-9);
});

test("speed slider is logarithmic 0.25x..32x with 2x default", () => {
  near(speedFromSlider(0), SPEED_MIN);
  near(speedFromSlider(1), SPEED_MAX);
  near(speedFromSlider(sliderFromSpeed(SPEED_DEFAULT)), SPEED_DEFAULT, 1e-12);
  assert.equal(SPEED_DEFAULT, 2);
  let prev = -1;
  for (let i = 0; i <= 100; i++) {
    const s = speedFromSlider(i / 100);
    assert.ok(s > prev);
    prev = s;
  }
});

// ------------------------------------------------------------ arm geometry --

test("planet arms sit at tubeAngle + armOffset at the orbit radius", () => {
  for (const p of PLANETS) {
    const a = 1.234;
    const expected = tubeAngle(p, a) + (p.armOffsetDeg * Math.PI) / 180;
    near(armAngle(p, a), expected, 1e-12, p.name);
    const pos = planetPosition(p, a);
    near(pos.x, p.orbit * Math.cos(expected), 1e-12);
    near(pos.z, p.orbit * Math.sin(expected), 1e-12);
    near(pos.y, ORBIT_Y, 1e-12);
    near(Math.hypot(pos.x, pos.z), p.orbit, 1e-12);
  }
});

test("fixed structure numbers match SPEC.md", () => {
  assert.equal(STRUCTURE.baseRadius, 4.35);
  assert.equal(STRUCTURE.woodRadius, 4.25);
  assert.deepEqual(STRUCTURE.bottomPlate, { y0: 0.375, y1: 0.405, radius: 3, centerBore: 0.24, driveBore: 0.09 });
  assert.deepEqual(STRUCTURE.topPlate, { y0: 1.25, y1: 1.29, radius: 3, centerBore: 0.24, driveBore: 0.09 });
  assert.deepEqual(STRUCTURE.pillar.angles, [30, 90, 150, 210, 270, 330]);
  assert.equal(STRUCTURE.dome.radius, 4.2);
  assert.equal(STRUCTURE.post.y1, 1.77);
  assert.equal(STRUCTURE.crankInputEndX, -3.7);
});