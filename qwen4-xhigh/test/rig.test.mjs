// The rig itself, built headlessly with stub materials, checked against the
// rules in SPEC.md 2 and 9: the drive angle is the only mechanism input, and
// nothing moves when it does not change.
import test from "node:test";
import assert from "node:assert/strict";
import { Rig } from "../src/rig.js";
import { PLANETS, tubeAngle, armAngle, planetPosition, DRIVE_X, ORBIT_Y } from "../src/mechanism.js";

// Materials are irrelevant here beyond the two things the rig does with them:
// it stores them on meshes and clones a few to give the cut frame parts their
// own clipping planes, so the stubs need a clone().
const stubMaterials = () =>
  new Proxy({}, {
    get: (t, k) => (t[k] ??= {
      name: String(k),
      clone: () => ({ name: `${String(k)}-clipped` }),
    }),
  });

function build() {
  const rig = new Rig(stubMaterials());
  return rig;
}

/** Every rotation and position under an Object3D, as a flat snapshot. */
function snapshot(obj) {
  const out = [];
  obj.traverse((o) => {
    out.push([o.uuid, o.rotation.x, o.rotation.y, o.rotation.z, o.position.x, o.position.y, o.position.z]);
  });
  return out;
}

function sameSnapshot(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    for (let j = 1; j < 7; j++) {
      if (Math.abs(a[i][j] - b[i][j]) > 1e-12) return false;
    }
  }
  return true;
}

test("the rig builds and setDriveAngle is its only mechanism input", () => {
  const rig = build();
  let meshes = 0;
  rig.root.traverse((o) => { if (o.isMesh) meshes++; });
  assert.ok(meshes > 60, `expected a full scene graph, got ${meshes} meshes`);
  assert.equal(rig.tubes.length, 6);
  assert.equal(typeof rig.setDriveAngle, "function");
});

test("setting the same drive angle twice moves nothing at all", () => {
  const rig = build();
  const angles = [0, 0.37, 1.9, -2.6, 12.5, 100.25];
  for (const a of angles) {
    rig.setDriveAngle(a);
    const first = snapshot(rig.root);
    rig.setDriveAngle(a);
    assert.ok(sameSnapshot(first, snapshot(rig.root)), `re-setting ${a} changed the scene`);
    // And a second visit to the same angle restores the earlier state exactly.
    rig.setDriveAngle(a + 0.5);
    rig.setDriveAngle(a);
    assert.ok(sameSnapshot(first, snapshot(rig.root)), `returning to ${a} did not restore it`);
  }
});

test("the drive shaft, crank and six tubes follow the formula", () => {
  const rig = build();
  for (const a of [0, 0.11, 1.0, 2.5, 7.25, -3.4]) {
    rig.setDriveAngle(a);
    assert.ok(Math.abs(rig.drive.rotation.y - (-a)) < 1e-12, "drive shaft");
    assert.ok(Math.abs(rig.crank.rotation.x - a) < 1e-12, "crank is 1:1 with the drive");
    PLANETS.forEach((p, i) => {
      const expected = -tubeAngle(p, a);
      assert.ok(
        Math.abs(rig.tubes[i].rotation.y - expected) < 1e-12,
        `${p.key} tube at drive ${a}`,
      );
    });
  }
});

test("the fixed structure never moves with the drive angle", () => {
  const rig = build();
  rig.setDriveAngle(0);
  const before = snapshot(rig.fixed);
  for (const a of [0.4, 2.0, 9.0, -5.0]) {
    rig.setDriveAngle(a);
    assert.ok(sameSnapshot(before, snapshot(rig.fixed)), `fixed structure moved at ${a}`);
  }
});

test("planet positions come from the tube angle and the fixed arm offset", () => {
  const rig = build();
  for (const a of [0, 0.7, 3.3, 11.0]) {
    rig.setDriveAngle(a);
    PLANETS.forEach((p, i) => {
      const expected = armAngle(p, a);
      const v = planetPosition(p, a);
      const measured = Math.atan2(v.z, v.x);
      // atan2 wraps; compare the difference modulo tau.
      let d = (measured - expected) % (2 * Math.PI);
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      assert.ok(Math.abs(d) < 1e-12, `${p.key} arm angle at ${a}`);
      assert.ok(Math.abs(Math.hypot(v.x, v.z) - p.orbit) < 1e-12, `${p.key} orbit radius`);
      assert.ok(Math.abs(v.y - ORBIT_Y) < 1e-12, `${p.key} planet height`);
      // The tube group really is where the tube formula says it is.
      assert.ok(
        Math.abs(rig.tubes[i].rotation.y + tubeAngle(p, a)) < 1e-12,
        `${p.key} tube group rotation at ${a}`,
      );
    });
  }
});

test("the drive shaft sits on the drive bearing axis", () => {
  const rig = build();
  const found = [];
  rig.root.traverse((o) => {
    if (o.isMesh && /drive-shaft/.test(o.name)) found.push(o);
  });
  assert.ok(found.length > 0, "no drive shaft mesh");
  for (const m of found) {
    // Geometry is baked, so check the world bounding box centre instead.
    m.geometry.computeBoundingBox();
    const c = m.geometry.boundingBox.getCenter(m.position.clone());
    m.localToWorld(c);
    assert.ok(Math.abs(c.x - DRIVE_X) < 1e-9, `drive shaft x ${c.x}`);
    assert.ok(Math.abs(c.z) < 1e-9, `drive shaft z ${c.z}`);
  }
});