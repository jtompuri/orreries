// The moving mechanism (SPEC.md 3 and 5): the drive shaft with its six gears,
// the six nested tubes with their gears, collars, arms, hubs, risers and
// planets, the sun, and the orbit ribbons.
//
// Every group in here is rotated by the rig from the drive angle alone.
import * as THREE from "../../vendor/three/build/three.module.js";
import {
  GEAR_THICKNESS, DRIVE_X, PRESS_FIT, ORBIT_Y, SUN, STRUCTURE, MODULE,
} from "../mechanism.js";
import { TAU, gearOutline, gearChamfer, spokeHoles } from "../profile.js";
import {
  pointsToShape, pointsToPath, extrudeShapeY, circlePts, annulus, cylinderY,
  lathe, sphere, placed, merge, mesh,
} from "./geom.js";
import { buildDriveBevel } from "./structure.js";

const P = STRUCTURE;

/** A spur gear: the specified tooth outline, a bore, and cut-out spokes. */
export function gearGeometry(teeth, boreRadius) {
  const shape = pointsToShape(gearOutline(teeth));
  const seg = Math.max(24, Math.min(128, teeth * 2));
  shape.holes.push(pointsToPath(circlePts(boreRadius, seg)));
  for (const h of spokeHoles(teeth, boreRadius)) shape.holes.push(pointsToPath(h));
  return extrudeShapeY(shape, GEAR_THICKNESS, gearChamfer(teeth));
}

/** Thin washer between gear layers (SPEC.md 8 hardware). */
function washer(rIn, rOut, y) {
  const g = annulus(rIn, rOut, 0.012, 32);
  g.translate(0, y, 0);
  return g;
}

/**
 * The drive shaft and everything keyed to it: six drive gears, the bevel gear,
 * washers. The group sits on the drive shaft axis, so rotation.y spins it.
 */
export function buildDriveGroup(M, planets) {
  const g = new THREE.Group();
  g.name = "drive-group";
  g.position.set(DRIVE_X, 0, 0);

  const shaft = lathe([
    [0.0, P.driveShaft.y0], [0.07, P.driveShaft.y0], [0.07, P.driveShaft.y1],
    [0.0, P.driveShaft.y1],
  ], 32);
  g.add(mesh(shaft, M.steel, "drive-shaft"));

  const bore = P.driveShaft.radius - PRESS_FIT;
  // One mesh per gear so a traced planet can highlight its own drive gear.
  for (const p of planets) {
    const geo = gearGeometry(p.driveTeeth, bore);
    geo.translate(0, p.gearY, 0);
    const gm = mesh(geo, M.brassGear, `drive-gear-${p.key}`);
    gm.userData.trace = p.key;
    g.add(gm);

    const ws = merge([
      washer(0.072, 0.115, p.gearY + GEAR_THICKNESS / 2 + 0.008),
      washer(0.072, 0.115, p.gearY - GEAR_THICKNESS / 2 - 0.008),
    ]);
    const wm = mesh(ws, M.brassTurned, `drive-washers-${p.key}`);
    wm.userData.trace = p.key;
    g.add(wm);
  }

  g.add(mesh(buildDriveBevel(M), M.brassGear, "bevel-drive"));
  g.userData.trace = null;
  return g;
}

/** One planet's tube assembly, in the tube's own frame. */
export function buildTubeGroup(M, planet) {
  const g = new THREE.Group();
  g.name = `tube-${planet.key}`;
  const off = (planet.armOffsetDeg * Math.PI) / 180;

  // Tube gear, pressed onto the tube (bore a hair inside the tube wall).
  const bore = planet.tubeOuter - PRESS_FIT;
  const gear = gearGeometry(planet.tubeTeeth, bore);
  gear.translate(0, planet.gearY, 0);
  const gearMesh = mesh(gear, M.brassGear, `tube-gear-${planet.key}`);
  g.add(gearMesh);

  // The tube itself: from the gear centre up to the arm.
  const tube = annulus(planet.tubeInner, planet.tubeOuter, planet.armY - planet.gearY, 40);
  tube.translate(0, (planet.gearY + planet.armY) / 2, 0);
  const tubeMesh = mesh(tube, M.brassTurned, `tube-${planet.key}`);
  g.add(tubeMesh);

  // Collar just above the gear, plus the washer that locates it.
  const collar = annulus(
    planet.tubeOuter - PRESS_FIT, planet.tubeOuter + 0.016, 0.016, 32,
  );
  collar.translate(0, planet.gearY + GEAR_THICKNESS / 2 + 0.02, 0);
  const collarWasher = washer(planet.tubeOuter - PRESS_FIT, planet.tubeOuter + 0.02,
    planet.gearY - GEAR_THICKNESS / 2 - 0.008);
  g.add(mesh(merge([collar, collarWasher]), M.brassTurned, `collar-${planet.key}`));

  // Arm: hub to orbit radius, with its fixed offset baked into the geometry so
  // it is never added to the gear tooth phase (SPEC.md 2).
  const r0 = planet.tubeOuter - 0.012;
  const arm = new THREE.BoxGeometry(planet.orbit - r0, 0.025, 0.05);
  arm.translate(r0 + (planet.orbit - r0) / 2, planet.armY, 0);
  arm.rotateY(-off);
  const hub = cylinderY(planet.tubeOuter + 0.02, planet.armY - 0.0125, planet.armY + 0.0125, 32);
  const screwA = off;
  const setScrew = cylinderY(0.006, planet.armY + 0.0125, planet.armY + 0.0175, 10);
  setScrew.translate(
    (planet.tubeOuter + 0.011) * Math.cos(screwA), 0,
    (planet.tubeOuter + 0.011) * Math.sin(screwA),
  );
  g.add(mesh(merge([arm, hub, setScrew]), M.brassPolished, `arm-${planet.key}`));

  // Riser from the arm tip up into the orbital plane, and the planet on top.
  const px = planet.orbit * Math.cos(off);
  const pz = planet.orbit * Math.sin(off);
  const riser = cylinderY(0.012, planet.armY - 0.01, ORBIT_Y, 12);
  riser.translate(px, 0, pz);
  g.add(mesh(riser, M.brassPolished, `riser-${planet.key}`));

  const planetMesh = mesh(
    sphere(planet.radius, px, ORBIT_Y, pz, 48, 32),
    M.planet[planet.key], `planet-${planet.key}`,
  );
  g.add(planetMesh);

  if (planet.key === "saturn") {
    const ring = new THREE.RingGeometry(0.21, 0.3, 96, 1);
    ring.rotateX(Math.PI / 2); // lie in the XZ plane
    ring.rotateZ((20 * Math.PI) / 180); // tilted 20 degrees
    ring.translate(px, ORBIT_Y, pz);
    const ringMesh = mesh(ring, M.ring, "ring-saturn");
    ringMesh.castShadow = false;
    g.add(ringMesh);
  }

  for (const m of g.children) m.userData.trace = planet.key;
  g.userData.planet = planet;
  return g;
}

/** The sun on the fixed central post. It does not orbit (SPEC.md 5). */
export function buildSun(M) {
  const m = mesh(sphere(SUN.radius, SUN.x, SUN.y, SUN.z, 64, 40), M.sun, "sun");
  m.castShadow = false;
  return m;
}

/** Very thin half-transparent brass ribbons at the orbital plane. */
export function buildOrbits(M, planets) {
  const g = new THREE.Group();
  g.name = "orbits";
  for (const p of planets) {
    const ring = new THREE.RingGeometry(p.orbit - 0.006, p.orbit + 0.006, 180, 1);
    ring.rotateX(-Math.PI / 2);
    ring.translate(0, ORBIT_Y, 0);
    const m = new THREE.Mesh(ring, M.brassRibbon);
    m.name = `orbit-${p.key}`;
    m.userData.trace = p.key; // the traced planet keeps its own path bright
    m.renderOrder = 5;
    g.add(m);
  }
  return g;
}

export { MODULE };