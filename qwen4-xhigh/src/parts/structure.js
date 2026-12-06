// The fixed structure (SPEC.md 4): base, pillars, central post, the two open
// brass plates, the glass dome, and the crank train (bevel gears, input shaft,
// crank arm, knob). Nothing here is animated except the crank train, which is
// built by buildCrankTrain() and returned for the rig to rotate.
import * as THREE from "../../vendor/three/build/three.module.js";
import { STRUCTURE, DRIVE_X, MODULE } from "../mechanism.js";
import {
  TAU, circle, plateWindows, PLATE_SPOKE_ANGLES, PLATE_BAR_ANGLE, gearOutline,
} from "../profile.js";
import {
  pointsToShape, pointsToPath, extrudeShapeY, circlePts, cylinderY, lathe,
  sphere, placed, merge, mesh, uvPlanar,
} from "./geom.js";

const P = STRUCTURE;

/* --------------------------------------------------------------- base ---- */

export function buildBase(M) {
  const g = new THREE.Group();
  g.name = "base";

  // Lacquered wood body: a turned disc with rounded edges (SPEC.md 4).
  // Every profile below is walked counter-clockwise in (r, y) — bottom edge out
  //wards, up the outside, top edge back in — which is the winding LatheGeometry
  // turns into outward-facing normals. Walked the other way the whole base is
  // inside out: its top face is culled, so the wood reads as a floor 0.35 below
  // the trim and the pillar feet look like they float over it.
  const wood = lathe([
    [0.0, -0.35],
    [4.10, -0.35],
    [4.21, -0.345],
    [4.25, -0.30],
    [4.25, -0.05],
    [4.18, -0.012],
    [4.05, 0.0],
    [0.0, 0.0],
  ], 128);
  uvPlanar(wood, 0.35);
  g.add(mesh(wood, M.wood, "base-wood"));

  // Brass trim ring around the edge: 4.25 -> 4.35.
  const trim = lathe([
    [4.25, 0.0],
    [4.25, -0.05],
    [4.27, -0.07],
    [4.27, -0.28],
    [4.25, -0.30],
    [4.25, -0.35],
    [4.33, -0.35],
    [4.35, -0.33],
    [4.35, -0.02],
    [4.33, 0.0],
    [4.25, 0.0],
  ], 128);
  g.add(mesh(trim, M.brassTurned, "base-trim"));

  // A felt pad under the base keeps the bottom from reading as a floating disc.
  const pad = lathe([[0.0, -0.362], [4.05, -0.362], [4.05, -0.35], [0.0, -0.35]], 96);
  g.add(mesh(pad, M.woodDark, "base-pad"));

  return g;
}

/* ------------------------------------------------------------- pillars -- */

/** Turned pillar: every bulge stays inside radius 0.04 (SPEC.md 4). */
function pillarProfile() {
  return [
    [0.0, 0.0],
    [0.04, 0.0],
    [0.04, 0.02],
    [0.034, 0.035],
    [0.026, 0.06],
    [0.024, 0.12],
    [0.028, 0.2],
    [0.024, 0.5],
    [0.024, 0.9],
    [0.028, 1.02],
    [0.024, 1.1],
    [0.026, 1.16],
    [0.036, 1.19],
    [0.04, 1.21],
    [0.04, 1.25],
    [0.0, 1.25],
  ];
}

export function buildPillars(M) {
  const g = new THREE.Group();
  g.name = "pillars";
  const geo = lathe(pillarProfile(), 24);
  for (const deg of P.pillar.angles) {
    const a = (deg * Math.PI) / 180;
    const m = mesh(geo, M.brassTurned, `pillar-${deg}`);
    m.position.set(P.pillar.distance * Math.cos(a), 0, P.pillar.distance * Math.sin(a));
    g.add(m);
  }
  return g;
}

export function buildPost(M) {
  const geo = lathe([
    [0.0, 0.0], [0.03, 0.0], [0.03, 1.70], [0.036, 1.72], [0.036, 1.75],
    [0.03, 1.77], [0.0, 1.77],
  ], 24);
  const m = mesh(geo, M.brassTurned, "central-post");
  return m;
}

/* --------------------------------------------------------------- plates -- */

/**
 * One connected piece of brass per plate: the disc minus the open windows,
 * minus the centre and drive bores, minus the holes the pillars stand in (the
 * pillars stand at distance 2.92, inside the 3.00 rim, so the plates have to be
 * pierced for them). Each hole is cut just wide enough for the pillar that runs
 * through it, so the brass closes onto the pillar instead of leaving a daylight
 * gap around it; the walls are never exactly coincident (SPEC.md 4).
 *
 * @param pillarHole radius of the six pillar holes, a hair over the pillar's
 *   radius where it meets this plate
 */
function plateGeometry(p, pillarHole) {
  const shape = pointsToShape(circlePts(p.radius, 192));
  shape.holes.push(pointsToPath(circlePts(p.centerBore, 64)));
  shape.holes.push(pointsToPath(circlePts(p.driveBore, 32, DRIVE_X, 0)));
  for (const w of plateWindows()) shape.holes.push(pointsToPath(w));
  for (const deg of P.pillar.angles) {
    const a = (deg * Math.PI) / 180;
    shape.holes.push(pointsToPath(
      circlePts(pillarHole, 20, P.pillar.distance * Math.cos(a), P.pillar.distance * Math.sin(a)),
    ));
  }
  const thickness = p.y1 - p.y0;
  const geo = extrudeShapeY(shape, thickness, 0.0018);
  geo.translate(0, (p.y0 + p.y1) / 2, 0);
  uvPlanar(geo, 0.9);
  return geo;
}

export function buildPlates(M) {
  const g = new THREE.Group();
  g.name = "plates";
  // The pillar is at radius 0.0257 where it crosses the bottom plate and 0.04
  // where it tops out against the top plate (pillarProfile above). The holes are
  // cut a hair over those radii: close enough that no daylight shows through the
  // joint at any zoom, but never exactly coincident with the pillar (SPEC.md 4).
  const bottom = mesh(
    plateGeometry(P.bottomPlate, 0.028), M.brassBrushed, "plate-bottom",
  );
  const top = mesh(
    plateGeometry(P.topPlate, 0.0412), M.brassBrushed, "plate-top",
  );
  g.add(bottom, top);

  // Screws where the plates meet the pillars (SPEC.md 8 hardware). Only the
  // bottom plate gets them, and that is the one plate the pillar actually
  // passes through: at the top plate the pillar tops out flat against its
  // underside, so there is no shank to clamp. A head up there would also land
  // inside the maker's cartouche, which occupies the same spot of the rim at
  // 150 degrees — two surfaces at the same height, which SPEC.md 4 rules out.
  const screw = lathe([
    [0.0, 0.0], [0.026, 0.0], [0.028, 0.004], [0.028, 0.009],
    [0.02, 0.012], [0.0, 0.012],
  ], 16);
  const slot = new THREE.BoxGeometry(0.05, 0.004, 0.008);
  const screws = [];
  for (const deg of P.pillar.angles) {
    const a = (deg * Math.PI) / 180;
    const x = P.pillar.distance * Math.cos(a);
    const z = P.pillar.distance * Math.sin(a);
    screws.push(placed(screw, new THREE.Vector3(x, P.bottomPlate.y1, z)));
    screws.push(placed(slot, new THREE.Vector3(x, P.bottomPlate.y1 + 0.011, z)));
  }
  g.add(mesh(merge(screws), M.steelDark, "plate-screws"));

  // Maker's cartouche, engraved into the top plate rim.
  const cart = new THREE.BoxGeometry(0.42, 0.006, 0.16);
  const cartMesh = mesh(cart, M.cartouche, "cartouche");
  const ca = (150 * Math.PI) / 180;
  cartMesh.position.set(2.9 * Math.cos(ca), P.topPlate.y1 + 0.003, 2.9 * Math.sin(ca));
  cartMesh.rotation.y = -ca + Math.PI / 2;
  g.add(cartMesh);

  return g;
}

/* ----------------------------------------------------------------- dome -- */

export function buildDome(M) {
  const g = new THREE.Group();
  g.name = "dome";
  const geo = new THREE.SphereGeometry(P.dome.radius, 96, 48, 0, TAU, 0, Math.PI / 2);
  const dome = new THREE.Mesh(geo, M.glass);
  dome.name = "dome-glass";
  dome.renderOrder = 10;
  g.add(dome);

  // The seam where the glass meets the base.
  const seam = lathe([
    [4.17, 0.0], [4.30, 0.0], [4.30, 0.02], [4.275, 0.045], [4.245, 0.055],
    [4.215, 0.05], [4.195, 0.03], [4.19, 0.0],
  ], 128);
  g.add(mesh(seam, M.brassTurned, "dome-seam"));
  return g;
}

/* ----------------------------------------------------------- crank train -- */

/**
 * A straight-tooth bevel gear: a gear outline scaled to the given tip radius,
 * extruded and then tapered so the teeth run along a cone. `ratio` is the tip
 * radius at the far end divided by the tip radius at the near end.
 */
export function bevelGear(teeth, rTip, ratio, width) {
  const k = rTip / ((MODULE * teeth) / 2 + MODULE);
  const outline = gearOutline(teeth).map(([x, z]) => [x * k, z * k]);
  const shape = pointsToShape(outline);
  const geo = extrudeShapeY(shape, width, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = (y + width / 2) / width;
    const s = 1 + (ratio - 1) * t;
    pos.setX(i, pos.getX(i) * s);
    pos.setZ(i, pos.getZ(i) * s);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

const BEVEL_TEETH = 20;
const BEVEL_RATIO = 1 / 3; // 45 degree pitch cone, small end a third of the large

/** Orient a Y-axis solid onto the X axis, keeping the sign of its extent. */
function alongX(geo) {
  return geo.rotateZ(-Math.PI / 2);
}

/**
 * The half of the bevel pair that sits on the drive shaft. Built in the drive
 * group's local frame (the drive shaft axis is the local Y axis at the origin).
 * Both pitch cones share their apex, at the intersection of the two axes.
 */
export function buildDriveBevel(M) {
  const y = P.crankInputY;
  const gear = bevelGear(BEVEL_TEETH, P.bevelRadius, BEVEL_RATIO, 0.04);
  gear.translate(0, y - 0.04, 0); // large end down at y = 0.24, apex at y = 0.30
  const hub = cylinderY(0.03, y - 0.024, y + 0.014, 20);
  return merge([gear, hub]);
}

/**
 * The input shaft, its bevel gear, the crank arm and the knob. The group's
 * local X axis *is* the input shaft axis, so the rig spins it with rotation.x.
 */
export function buildCrankTrain(M) {
  const endX = P.crankInputEndX;
  const armLen = P.crankLength;

  // Input shaft: from the drive shaft out to the crank, along -X.
  const shaft = alongX(cylinderY(0.03, endX, DRIVE_X, 24));
  const hub = alongX(cylinderY(0.026, DRIVE_X - 0.026, DRIVE_X + 0.016, 20));

  // Input bevel: axis along X, cone opening towards -X, apex at x = -1.44.
  const inputBevel = bevelGear(BEVEL_TEETH, P.bevelRadius, BEVEL_RATIO, 0.04);
  alongX(inputBevel);
  inputBevel.translate(DRIVE_X - 0.04, 0, 0); // spans x -1.50 .. -1.46

  // Crank arm: a bar from the shaft axis out to radius 0.24 in the YZ plane.
  const armBar = new THREE.BoxGeometry(0.016, 0.03, armLen);
  armBar.translate(0, 0, -armLen / 2);
  const armBoss = alongX(cylinderY(0.036, -0.013, 0.013, 20));
  const armGeo = merge([armBar, armBoss]);
  armGeo.translate(endX, 0, 0);

  // Turned wooden knob on a steel pin at the outer end of the crank arm.
  const knob = lathe([
    [0.0, 0.0], [0.016, 0.0], [0.021, 0.007], [0.036, 0.015], [0.041, 0.028],
    [0.034, 0.044], [0.019, 0.052], [0.014, 0.058], [0.0, 0.058],
  ], 24);
  alongX(knob); // lathe axis Y -> X, growing towards +X
  knob.translate(endX - 0.058, 0, -armLen); // knob sits outboard of the arm
  const pin = alongX(cylinderY(0.007, endX - 0.062, endX + 0.004, 12));
  pin.translate(0, 0, -armLen);

  const g = new THREE.Group();
  g.name = "crank-train";
  g.position.set(0, P.crankInputY, 0);
  g.add(mesh(merge([shaft, hub, armGeo]), M.steel, "input-shaft"));
  g.add(mesh(inputBevel, M.brassGear, "bevel-input"));
  g.add(mesh(knob, M.wood, "crank-knob"));
  g.add(mesh(pin, M.steelDark, "crank-pin"));
  return g;
}