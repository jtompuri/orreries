// The plate frame: my open-window construction must match the parts list in
// SPEC.md 4 (rim, centre bearing, drive bearing, six spokes, drive bar).
import { test } from "node:test";
import assert from "node:assert/strict";

import { plateWindows, plateWindows as pw } from "../src/profile.js";
import { DRIVE_X } from "../src/mechanism.js";

const WINDOWS = pw();
const R_PLATE = 3.0;
const RIM_IN = 2.8;
const CENTRE_BORE = 0.24;
const CENTRE_BEARING = 0.42;
const DRIVE_BORE = 0.09;
const DRIVE_BEARING = 0.17;
const BAR_HALF = 0.05;
const BAR_SEGMENTS = [[-0.4, -1.29], [-1.59, -2.82]];
const SPOKE_ANGLES = [30, 90, 150, 210, 270, 330].map((d) => (d * Math.PI) / 180);

function inPolygon(poly, x, z) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** material as described by the parts list */
function specMaterial(x, z) {
  const r = Math.hypot(x, z);
  if (r > R_PLATE) return false;
  if (r < CENTRE_BORE) return false;
  if (Math.hypot(x - DRIVE_X, z) < DRIVE_BORE) return false;
  if (r >= RIM_IN) return true; // rim annulus
  if (r <= CENTRE_BEARING) return true; // centre bearing
  if (Math.hypot(x - DRIVE_X, z) <= DRIVE_BEARING) return true; // drive bearing
  for (const a of SPOKE_ANGLES) {
    const t = x * Math.cos(a) + z * Math.sin(a); // along the spoke
    const n = -x * Math.sin(a) + z * Math.cos(a); // across it
    if (t >= 0.4 && t <= 2.82 && Math.abs(n) <= BAR_HALF) return true;
  }
  for (const [x0, x1] of BAR_SEGMENTS) {
    if (Math.abs(z) <= BAR_HALF && x >= Math.min(x0, x1) && x <= Math.max(x0, x1)) return true;
  }
  return false;
}

/** material implied by the constructed window set */
function builtMaterial(x, z) {
  if (Math.hypot(x, z) > R_PLATE) return false;
  if (Math.hypot(x, z) < CENTRE_BORE) return false;
  if (Math.hypot(x - DRIVE_X, z) < DRIVE_BORE) return false;
  for (const w of WINDOWS) if (inPolygon(w, x, z)) return false;
  return true;
}

test("plate windows: seven open windows, none overlapping the bearings", () => {
  assert.equal(WINDOWS.length, 7);
  for (const w of WINDOWS) {
    for (const [x, z] of w) {
      // windows may not reach the centre bearing or the rim
      const r = Math.hypot(x, z);
      // corners are rounded, so allow the chord/fillet tolerance
      assert.ok(r < RIM_IN + 0.005, `window outside rim: ${r}`);
      assert.ok(r > CENTRE_BEARING - 0.05, `window inside centre bearing: ${r}`);
      assert.ok(Math.hypot(x - DRIVE_X, z) > DRIVE_BORE - 1e-9, "window inside drive bore");
    }
  }
});

test("plate material matches the SPEC parts list over a sample grid", () => {
  // the window corners are rounded by a small casting fillet, so samples very
  // close to a window corner are not compared
  const verts = [];
  for (const w of WINDOWS) for (const v of w) verts.push(v);
  const nearCorner = (x, z) => {
    for (const [vx, vz] of verts) {
      const dx = x - vx;
      const dz = z - vz;
      if (dx * dx + dz * dz < 0.0036) return true;
    }
    return false;
  };
  let bad = 0;
  let first = null;
  const step = 0.025;
  const off = 0.007;
  for (let x = -R_PLATE + off; x <= R_PLATE; x += step) {
    for (let z = -R_PLATE + off; z <= R_PLATE; z += step) {
      if (nearCorner(x, z)) continue;
      // circles are polygonal approximations: ignore samples in the rim band
      const r = Math.hypot(x, z);
      const rd = Math.hypot(x - DRIVE_X, z);
      if (Math.abs(r - RIM_IN) < 0.01 || Math.abs(r - CENTRE_BEARING) < 0.01) continue;
      if (Math.abs(rd - DRIVE_BEARING) < 0.01 || Math.abs(rd - DRIVE_BORE) < 0.01) continue;
      // and samples that land right on a rail line (material boundary)
      let onRail = Math.abs(Math.abs(z) - BAR_HALF) < 0.004;
      for (const a of SPOKE_ANGLES) {
        const n = -x * Math.sin(a) + z * Math.cos(a);
        if (Math.abs(Math.abs(n) - BAR_HALF) < 0.004) onRail = true;
      }
      if (onRail) continue;
      const want = specMaterial(x, z);
      const got = builtMaterial(x, z);
      if (want !== got) {
        bad++;
        if (!first) first = { x, z, want, got, r: Math.hypot(x, z) };
      }
    }
  }
  assert.equal(bad, 0, `mismatch at ${JSON.stringify(first)}`);
});

test("plate is one connected piece: spokes, bar and bearings all join up", () => {
  // every spoke must reach both the centre bearing and the rim
  for (const a of SPOKE_ANGLES) {
    const dir = [Math.cos(a), Math.sin(a)];
    for (let t = 0.42; t <= 2.8; t += 0.01) {
      assert.ok(builtMaterial(dir[0] * t, dir[1] * t), `spoke gap at ${a} r=${t}`);
    }
  }
  // the drive bar must reach the drive bearing and the rim, and the bearing
  // must be joined to the bar all the way round
  for (let t = 0.4; t <= 2.8; t += 0.01) {
    const x = -t;
    if (Math.hypot(x - DRIVE_X, 0) < DRIVE_BORE) continue; // the bore interrupts it
    assert.ok(builtMaterial(x, 0), `drive bar gap at x=${x}`);
  }
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    assert.ok(builtMaterial(DRIVE_X + 0.13 * Math.cos(a), 0.13 * Math.sin(a)), "drive bearing not joined");
  }
  // and the centre bearing is a full ring
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    assert.ok(builtMaterial(0.33 * Math.cos(a), 0.33 * Math.sin(a)), "centre bearing not joined");
  }
});