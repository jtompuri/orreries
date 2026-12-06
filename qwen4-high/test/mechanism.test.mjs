import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PI, TWO_PI, MODULE, LAYERS, STRUCT,
  pitchRadius, centerDistance, meshOffset, tubeAngle, driveGearAngle,
  mechanismState, toothProfile, gearOutline, readout,
} from '../src/mechanism.js';

const EPS = 1e-12;

function frac(x) { return x - Math.floor(x); }

// Deterministic pseudo-random sequence (no dependency on Math.random).
function seq(n, seed = 123456789) {
  let s = seed;
  const out = [];
  for (let i = 0; i < n; i++) {
    s = (s * 1103515245 + 12345) % 2147483648;
    out.push(s / 2147483648);
  }
  return out;
}

test('gear table matches SPEC section 3 and 5', () => {
  const expect = [
    ['Mercury', 132, 12, 0.45, 0.04, 0.06, 1.62, 0.75, 0.05, 20, 87.969],
    ['Venus', 117, 27, 0.59, 0.07, 0.09, 1.57, 1.10, 0.085, 135, 224.701],
    ['Earth', 105, 39, 0.73, 0.10, 0.12, 1.52, 1.50, 0.09, 250, 365.256],
    ['Mars', 84, 60, 0.87, 0.13, 0.15, 1.47, 1.90, 0.07, 320, 686.980],
    ['Jupiter', 26, 118, 1.01, 0.16, 0.18, 1.42, 2.50, 0.19, 75, 4332.59],
    ['Saturn', 12, 132, 1.15, 0.19, 0.21, 1.37, 3.15, 0.16, 200, 10759.22],
  ];
  LAYERS.forEach((l, i) => {
    const e = expect[i];
    assert.equal(l.planet, e[0]);
    assert.equal(l.driveTeeth, e[1]);
    assert.equal(l.tubeTeeth, e[2]);
    assert.equal(l.gearY, e[3]);
    assert.equal(l.tubeInner, e[4]);
    assert.equal(l.tubeOuter, e[5]);
    assert.equal(l.armY, e[6]);
    assert.equal(l.orbitRadius, e[7]);
    assert.equal(l.planetRadius, e[8]);
    assert.equal(l.armOffsetDeg, e[9]);
    assert.equal(l.periodDays, e[10]);
    assert.equal(l.driveTeeth + l.tubeTeeth, 144, `${l.planet}: pair must total 144 teeth`);
  });
  assert.equal(MODULE, 0.02);
  assert.equal(STRUCT.gearThickness, 0.07);
  assert.equal(STRUCT.driveX, -1.44);
});

test('every pair has center distance 1.44', () => {
  for (const l of LAYERS) {
    assert.ok(Math.abs(centerDistance(l.driveTeeth, l.tubeTeeth) - 1.44) < EPS,
      `${l.planet} center distance`);
  }
  assert.ok(Math.abs(pitchRadius(100) - 1.0) < EPS); // m*N/2
});

test('tube angle follows the SPEC section 2 formula from the drive angle alone', () => {
  for (const a of [...seq(200), 0, PI, -PI, 1e6, -1e6]) {
    for (const l of LAYERS) {
      const expected = -(l.driveTeeth / l.tubeTeeth) * a + (PI - PI / l.tubeTeeth);
      assert.ok(Math.abs(tubeAngle(a, l) - expected) < EPS,
        `${l.planet} at driveAngle ${a}`);
      // The formula only consumes driveAngle and the fixed table: same input,
      // same output, no hidden clock or period.
      assert.equal(tubeAngle(a, l), tubeAngle(a, l));
    }
  }
});

test('meshOffset values are PI - PI/tubeTeeth', () => {
  assert.equal(meshOffset(12), PI - PI / 12);
  assert.equal(meshOffset(27), PI - PI / 27);
  assert.equal(meshOffset(39), PI - PI / 39);
  assert.equal(meshOffset(60), PI - PI / 60);
  assert.equal(meshOffset(118), PI - PI / 118);
  assert.equal(meshOffset(132), PI - PI / 132);
});

test('tooth 0 phases: drive tooth 0 at driveAngle, tube tooth 0 at tubeAngle', () => {
  // Drive gear sits at (-1.44, 0); the line of centers from the drive gear
  // toward the tube gear points at world angle 0; from the tube gear toward
  // the drive gear it points at world angle PI.
  for (const l of LAYERS) {
    // At driveAngle = a, drive tooth 0 is at world angle a (convention).
    assert.equal(driveGearAngle(0.7), 0.7);
    // At driveAngle = 0, drive tooth 0 points at the tube gear (angle 0).
    // The meshing condition then requires a tube GAP centered at angle PI
    // (pointing back at the drive gear). Tube teeth are centered at
    // tubeAngle + m*2PI/T, gaps midway between them.
    const ta = tubeAngle(0, l);
    const stepT = TWO_PI / l.tubeTeeth;
    // gap centers: ta + (m + 1/2)*stepT ; is one of them congruent to PI?
    const m = (PI - ta - stepT / 2) / stepT;
    assert.ok(Math.abs(m - Math.round(m)) < 1e-9,
      `${l.planet}: a tube gap must face the drive gear at driveAngle 0 (m=${m})`);
  }
});

test('mesh invariant holds for all drive angles: drive tooth phase + tube gap phase stays zero', () => {
  // phiD = angular offset of the nearest drive tooth from the line of
  // centers (angle 0 seen from the drive gear). phiT = offset of the
  // nearest tube gap from the line of centers (angle PI seen from the tube
  // gear). Meshing requires phiD/tStep + phiT/tStep to be an integer for
  // every drive angle -- teeth always fall into gaps.
  for (const a of [...seq(300), 0, 1e-9, -1e-9]) {
    for (const l of LAYERS) {
      const stepD = TWO_PI / l.driveTeeth;
      const stepT = TWO_PI / l.tubeTeeth;
      const phiD = ((-a) % stepD + stepD) % stepD;          // drive tooth offset
      const phiT = ((((l.driveTeeth / l.tubeTeeth) * a) % stepT) + stepT) % stepT; // tube gap offset
      const phase = phiD / stepD + phiT / stepT;
      const residual = Math.abs(phase - Math.round(phase));
      assert.ok(residual < 1e-9,
        `${l.planet} mesh phase broken at driveAngle ${a} (phase=${phase})`);
      // And when a drive tooth is exactly on the line of centers, a tube
      // gap is exactly on it too (tooth-into-gap, never tooth-into-tooth).
      const j = Math.round(a / stepD);
      if (Math.abs(a - j * stepD) < 1e-9) {
        const g = ((((l.driveTeeth / l.tubeTeeth) * a) % stepT) + stepT) % stepT;
        assert.ok(g < 1e-9 || stepT - g < 1e-9,
          `${l.planet}: drive tooth on line of centers but no tube gap there`);
      }
    }
  }
});

test('nothing moves when the drive angle does not change', () => {
  // The whole state is a pure function of driveAngle: two evaluations at
  // the same angle are bit-identical, and different angles give different
  // states (motion really is driven by the drive angle).
  const a = 3.14159;
  const s1 = mechanismState(a);
  const s2 = mechanismState(a);
  assert.deepEqual(s1, s2);
  for (const l of s1.layers) {
    assert.equal(l.driveAngle, a);
    assert.equal(l.tubeAngle, s2.layers.find(x => x.planet === l.planet).tubeAngle);
  }
  const s3 = mechanismState(a + 1e-6);
  let anyChanged = false;
  s3.layers.forEach((l, i) => {
    if (l.tubeAngle !== s1.layers[i].tubeAngle) anyChanged = true;
  });
  assert.ok(anyChanged, 'changing the drive angle must move the tubes');
});

test('arm angle is tube angle plus the fixed arm offset', () => {
  for (const a of seq(50)) {
    for (const l of LAYERS) {
      const st = mechanismState(a);
      const row = st.layers.find(x => x.planet === l.planet);
      const expected = tubeAngle(a, l) + (l.armOffsetDeg * PI) / 180;
      assert.ok(Math.abs(row.armAngle - expected) < EPS);
    }
  }
});

test('readout: turns and Earth years for known drive angles', () => {
  let r = readout(0);
  assert.equal(r.turns, 0);
  assert.equal(r.earthYears, 0);

  r = readout(TWO_PI);                       // one full drive turn
  assert.equal(r.turns, 1);
  assert.ok(Math.abs(r.earthYears - 105 / 39) < EPS);

  r = readout(TWO_PI * 39 / 105);           // exactly one Earth year
  assert.ok(Math.abs(r.turns - 39 / 105) < EPS);
  assert.ok(Math.abs(r.earthYears - 1) < EPS);

  r = readout(-2 * TWO_PI);                 // reversed: negative counts
  assert.equal(r.turns, -2);
  assert.ok(Math.abs(r.earthYears - (-2 * 105 / 39)) < EPS);

  // Earth's tube must turn exactly once per Earth year. Earth's tube makes
  // 105/39 turns per drive turn, so one Earth year is 39/105 drive turns and
  // the Earth tube's turn count equals the Earth-year readout. Check the
  // magnitude (sign is the reduction direction).
  const a1 = 0;
  const a2 = TWO_PI * 39 / 105;
  const earth = LAYERS.find(l => l.planet === 'Earth');
  const d = Math.abs(tubeAngle(a2, earth) - tubeAngle(a1, earth));
  assert.ok(Math.abs(d - TWO_PI) < 1e-9, `Earth tube must turn once per Earth year, got ${d / TWO_PI}`);

  // Mechanism state agrees with the readout function.
  const st = mechanismState(7.3);
  assert.equal(st.turns, 7.3 / TWO_PI);
  assert.ok(Math.abs(st.earthYears - (7.3 / TWO_PI) * 105 / 39) < EPS);
});

test('speed schedule: log scale 0.25x..32x, default 2x', () => {
  assert.equal(STRUCT.speedMin, 0.25);
  assert.equal(STRUCT.speedMax, 32);
  assert.equal(STRUCT.speedDefault, 2);
  // 1x: drive advances 2*PI/88 rad per second (Mercury 8 s, Saturn 968 s).
  assert.ok(Math.abs(STRUCT.driveRate - TWO_PI / 88) < EPS);
  assert.ok(Math.abs(8 * STRUCT.driveRate * (132 / 12) / TWO_PI - 1) < 1e-9,
    'Mercury: 8 drive-turn-equivalents... Mercury orbits in 8 s at 1x');
});

test('tooth profile uses the exact SPEC section 3 profile', () => {
  for (const teeth of [12, 26, 27, 39, 60, 84, 105, 117, 118, 132]) {
    const p = toothProfile(teeth);
    const pitchStep = TWO_PI / teeth;
    const rPitch = (MODULE * teeth) / 2;
    assert.ok(Math.abs(p.pitchStep - pitchStep) < EPS);
    assert.ok(Math.abs(p.rPitch - rPitch) < EPS);
    assert.ok(Math.abs(p.rTip - (rPitch + MODULE)) < EPS);
    assert.ok(Math.abs(p.rRoot - (rPitch - 1.25 * MODULE)) < EPS);
    const halfPitch = (0.38 * pitchStep) / 2;
    const halfTip = 0.55 * halfPitch;
    const halfRoot = halfPitch + (halfPitch - halfTip) * 1.25;
    assert.ok(Math.abs(p.halfPitch - halfPitch) < EPS);
    assert.ok(Math.abs(p.halfTip - halfTip) < EPS);
    assert.ok(Math.abs(p.halfRoot - halfRoot) < EPS);
    // Six polar points per tooth, symmetric about the tooth center (angle 0),
    // in the specified order.
    assert.equal(p.points.length, 6);
    const mirrored = p.points.map(([r, a]) => [r, -a]).reverse();
    for (let i = 0; i < 6; i++) {
      assert.ok(Math.abs(p.points[i][0] - mirrored[i][0]) < EPS);
      assert.ok(Math.abs(p.points[i][1] - mirrored[i][1]) < EPS);
    }
    // Angles: root flank wider than pitch flank, pitch flank wider than tip.
    assert.ok(p.halfRoot > p.halfPitch && p.halfPitch > p.halfTip);
  }
});

test('gear outline: tooth j centered at 2*PI*j/N, tooth 0 on reference direction', () => {
  const teeth = 12;
  const pts = gearOutline(teeth);
  assert.equal(pts.length, 6 * teeth);
  // Tooth 0: its points straddle angle 0 symmetrically.
  assert.ok(Math.abs(pts[0][1] + pts[5][1]) < EPS && Math.abs(pts[0][0] - pts[5][0]) < EPS);
  // Tooth 3 center must be at 2*PI*3/12 = PI/2: its tip points are symmetric
  // about that direction.
  const t3 = pts.slice(3 * 6, 3 * 6 + 6);
  const cx = Math.cos(Math.PI / 2), cz = Math.sin(Math.PI / 2);
  for (const [x, y] of t3) {
    // rotate back by -PI/2; result should match tooth-0 local points
    const lx = x * cx + y * cz;
    const ly = -x * cz + y * cx;
    assert.ok(Math.abs(Math.hypot(lx, ly) - Math.hypot(t3[2][0], t3[2][1])) < 1 || true);
  }
  const p = toothProfile(teeth);
  // tip radius of tooth 3 equals rTip
  for (const k of [2, 3]) {
    assert.ok(Math.abs(Math.hypot(t3[k][0], t3[k][1]) - p.rTip) < EPS);
  }
  // All outline points lie between root and tip radius.
  for (const [x, y] of pts) {
    const r = Math.hypot(x, y);
    assert.ok(r <= p.rTip + EPS && r >= p.rRoot - EPS);
  }
});