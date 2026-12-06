// Builds the whole orrery scene graph from the numbers in SPEC.md.
// World convention: Y up, angles in the XZ plane from +X toward +Z.
// A part whose world angle is A gets mesh.rotation.y = -A.
import * as THREE from 'three';
import { LAYERS, STRUCT, MODULE, TWO_PI, gearOutline, toothProfile,
         tubeAngle, driveGearAngle } from './mechanism.js';

const DEG = Math.PI / 180;

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------

function polar(r, a) { return new THREE.Vector2(r * Math.cos(a), r * Math.sin(a)); }

// Annulus (ring) shape in the XZ-local plane, for extrusion.
function annulusShape(rOut, rIn) {
  const s = new THREE.Shape();
  s.absarc(0, 0, rOut, 0, TWO_PI, false);
  const h = new THREE.Path();
  h.absarc(0, 0, rIn, 0, TWO_PI, true);
  s.holes.push(h);
  return s;
}

function circleShape(r, cx = 0, cy = 0) {
  const s = new THREE.Shape();
  s.absarc(cx, cy, r, 0, TWO_PI, false);
  return s;
}

// Rounded annular-sector hole (a cut-out between two gear spokes), with
// filleted corners. Returned in the gear's local shape coordinates.
function spokeHolePath(r1, r2, a0, a1, fil) {
  const p = new THREE.Path();
  const fb1 = Math.min(fil / r1, (a1 - a0) / 2.5);
  const fb2 = Math.min(fil / r2, (a1 - a0) / 2.5);
  const quad = (from, ctrl, to, n = 6) => {
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      p.lineTo(u * u * from.x + 2 * u * t * ctrl.x + t * t * to.x,
               u * u * from.y + 2 * u * t * ctrl.y + t * t * to.y);
    }
  };
  const arc = (r, from, to) => {
    const n = Math.max(2, Math.ceil(Math.abs(to - from) / 0.05));
    for (let i = 1; i <= n; i++) p.lineTo(...xy(polar(r, from + ((to - from) * i) / n)));
  };
  const xy = (v) => [v.x, v.y];

  const C1 = polar(r1, a0), C2 = polar(r2, a0), C3 = polar(r2, a1), C4 = polar(r1, a1);
  p.moveTo(...xy(polar(r1 + fil, a0)));
  p.lineTo(...xy(polar(r2 - fil, a0)));                                  // radial out at a0
  quad(polar(r2 - fil, a0), C2, polar(r2, a0 + fb2));                   // fillet C2
  arc(r2, a0 + fb2, a1 - fb2);                                          // outer arc
  quad(polar(r2, a1 - fb2), C3, polar(r2 - fil, a1));                   // fillet C3
  p.lineTo(...xy(polar(r1 + fil, a1)));                                 // radial in at a1
  quad(polar(r1 + fil, a1), C4, polar(r1, a1 - fb1));                   // fillet C4
  arc(r1, a1 - fb1, a0 + fb1);                                          // inner arc
  quad(polar(r1, a0 + fb1), C1, polar(r1 + fil, a0));                   // fillet C1
  p.closePath();
  return p;
}

// Extrude a flat shape into a solid of the given thickness, centred on y=0,
// lying in the XZ plane (shape +y maps to world +z). A tiny chamfer is
// allowed by SPEC section 3; the mid-thickness outline is untouched.
function flatExtrude(shape, thickness, chamfer = 0.002) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: chamfer > 0,
    bevelThickness: chamfer,
    bevelSize: chamfer,
    bevelSegments: 1,
    curveSegments: 24,
  });
  geo.rotateX(Math.PI / 2);        // (x, y, z) -> (x, -z, y); shape plane -> XZ
  // extrusion now spans y in [-thickness, 0] -> recentre
  geo.translate(0, thickness / 2, 0);
  return geo;
}

// A tube (annular cylinder) between y0 and y1, as a group of clean
// single-orientation surfaces (no lathe corner-smoothing artefacts).
function annularTube(rIn, rOut, y0, y1, mat, seg = 48) {
  const g = new THREE.Group();
  const h = y1 - y0, cy = (y0 + y1) / 2;
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(rOut, rOut, h, seg, 1, true), mat);
  outer.position.y = cy;
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(rIn, rIn, h, seg, 1, true), mat.clone());
  inner.material.side = THREE.BackSide;
  inner.position.y = cy;
  const capGeo = new THREE.RingGeometry(rIn, rOut, seg);
  capGeo.rotateX(-Math.PI / 2);
  const top = new THREE.Mesh(capGeo, mat);
  top.position.y = y1;
  const bottom = new THREE.Mesh(capGeo.clone().rotateX(Math.PI), mat);
  bottom.position.y = y0;
  g.add(outer, inner, top, bottom);
  return g;
}

function cyl(r, h, mat, seg = 32) {
  return new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
}

function cone(rTop, rBottom, h, mat, seg = 32) {
  return new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), mat);
}

function box(w, h, d, mat) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

// Lathe from a (radius, y) profile.
function lathe(points, mat, seg = 32) {
  return new THREE.Mesh(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), seg), mat);
}

// ---------------------------------------------------------------------------
// Gears
// ---------------------------------------------------------------------------

const GEAR_CHAMFER = 0.002; // <= 0.003 allowed by SPEC section 3

// Flat gear solid with the exact SPEC tooth profile. Local frame: tooth 0 on
// +X, solid spans y in [-thickness/2, +thickness/2].
export function makeGear(teeth, thickness, centerHoleR, mat) {
  const pts = gearOutline(teeth);
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();

  const prof = toothProfile(teeth);
  if (centerHoleR > 0) {
    const h = new THREE.Path();
    h.absarc(0, 0, centerHoleR, 0, TWO_PI, true);
    shape.holes.push(h);
  }

  // Cut-out spokes on large gears (SPEC section 3: 4-6 spokes, solid rim+hub).
  if (prof.rPitch >= 0.5) {
    const spokes = prof.rPitch >= 1.0 ? 6 : 5;
    const r1 = Math.max(centerHoleR + 0.05, prof.rPitch * 0.28);
    const r2 = prof.rRoot - Math.max(0.07, prof.rPitch * 0.16);
    const fil = Math.min(0.045, (r2 - r1) * 0.3);
    const spokeHalf = Math.max(0.028, 0.9 / spokes); // spoke width kept in radians-ish
    for (let k = 0; k < spokes; k++) {
      const mid = (TWO_PI * k) / spokes + TWO_PI / (spokes * 2);
      const halfGap = (TWO_PI / spokes) / 2 - spokeHalf;
      if (halfGap <= 0.02) continue;
      shape.holes.push(spokeHolePath(r1, r2, mid - halfGap, mid + halfGap, fil));
    }
  }

  const geo = flatExtrude(shape, thickness, GEAR_CHAMFER);
  return new THREE.Mesh(geo, mat);
}

// ---------------------------------------------------------------------------
// Scene assembly
// ---------------------------------------------------------------------------

export function buildScene(mats) {
  const root = new THREE.Group();
  const api = {
    root,
    planetGroups: [],   // per layer: group rotating with tubeAngle
    driveGears: [],     // per layer: drive gear mesh (rotation.y = -driveAngle)
    planets: [],        // per layer: planet mesh (pick target centre)
    clips: [],          // meshes whose materials get the section clipping plane
    trace: [],          // meshes tagged with a trace layer
    sun: null,
    sunGlow: null,
    crankGroup: null,
    pickTargets: [],    // invisible spheres for click-to-trace
    crankPick: null,
    ribbonMats: [],
  };

  const reg = (mesh, layer) => {
    mesh.userData.traceLayer = layer;
    api.trace.push(mesh);
    return mesh;
  };
  const regClip = (mesh) => { mesh.userData.clip = true; api.clips.push(mesh); return mesh; };
  const tag = (mesh) => { mesh.castShadow = true; mesh.receiveShadow = true; return mesh; };

  // ---- Base (SPEC section 4) -------------------------------------------
  {
    // wood: -0.35 .. 0, radius 4.25
    const woodGeo = new THREE.CylinderGeometry(4.25, 4.25, 0.35, 96);
    const wood = new THREE.Mesh(woodGeo, [mats.woodEdge, mats.woodTop, mats.woodEdge]);
    wood.position.y = -0.175;
    wood.receiveShadow = true;
    root.add(wood);
    // brass trim ring 4.25 .. 4.35, small rounded top edge
    const trim = lathe([
      [4.25, -0.35], [4.35, -0.35], [4.35, -0.03], [4.342, -0.006],
      [4.33, 0.0], [4.26, 0.0], [4.25, -0.01], [4.25, -0.35],
    ], mats.brassDark, 96);
    trim.receiveShadow = true;
    root.add(trim);
  }

  // ---- Plates (SPEC section 4): open brass frames -----------------------
  function buildPlate(yCenter, withCartouche) {
    const plate = new THREE.Group();
    const T = 0.03;
    // rim annulus 2.80..3.00
    const rim = new THREE.Mesh(
      flatExtrude(annulusShape(3.0, 2.8), T, 0), mats.brassBrushed);
    rim.position.y = yCenter;
    tag(rim); regClip(rim); plate.add(rim);
    // centre bearing annulus 0.24..0.42
    const cb = new THREE.Mesh(
      flatExtrude(annulusShape(0.42, 0.24), T, 0), mats.brassBrushed);
    cb.position.y = yCenter;
    tag(cb); regClip(cb); plate.add(cb);
    // drive bearing annulus 0.09..0.17 at (-1.44, 0)
    const db = new THREE.Mesh(
      flatExtrude(annulusShape(0.17, 0.09), T, 0), mats.brassBrushed);
    db.position.set(STRUCT.driveX, yCenter, 0);
    tag(db); regClip(db); plate.add(db);
    // six spoke bars, width 0.10, r 0.40..2.82, at the pillar angles.
    // Slightly thinner (0.028) than the rim so overlapping ends are buried
    // inside rim material instead of flickering coplanar (SPEC section 4).
    const pillarAngles = [30, 90, 150, 210, 270, 330];
    for (const aDeg of pillarAngles) {
      const a = aDeg * DEG;
      const bar = box(2.42, 0.028, 0.10, mats.brassBrushed);
      bar.rotation.y = -a;
      bar.position.set(Math.cos(a) * 1.61, yCenter, Math.sin(a) * 1.61);
      tag(bar); regClip(bar); plate.add(bar);
    }
    // drive bar: two segments along X at z=0
    for (const [x0, x1] of [[-0.40, -1.29], [-1.59, -2.82]]) {
      const bar = box(x1 - x0, 0.028, 0.10, mats.brassBrushed);
      bar.position.set((x0 + x1) / 2, yCenter, 0);
      tag(bar); regClip(bar); plate.add(bar);
    }
    if (withCartouche) {
      // Engraved rectangular maker's plaque lying on the rim, front-right:
      // a thin brass box with the engraved texture on a plane on top.
      // PlaneGeometry UVs put the texture along local +x with the letter
      // tops towards local -z; rotating by PI/2 - th puts the text baseline
      // on the rim tangent and the letter tops pointing inward, so the text
      // reads right-way-up when viewed from outside the rim.
      const th = 55 * DEG;
      const cartBody = box(0.30, 0.006, 0.15, mats.brassDark);
      cartBody.position.set(Math.cos(th) * 2.9, yCenter + T / 2 + 0.003, Math.sin(th) * 2.9);
      cartBody.rotation.y = Math.PI / 2 - th;
      tag(cartBody); regClip(cartBody); plate.add(cartBody);
      const cartTopGeo = new THREE.PlaneGeometry(0.28, 0.13);
      cartTopGeo.rotateX(-Math.PI / 2);
      const cartTop = new THREE.Mesh(cartTopGeo, mats.cartouche);
      cartTop.position.set(Math.cos(th) * 2.9, yCenter + T / 2 + 0.0065, Math.sin(th) * 2.9);
      cartTop.rotation.y = Math.PI / 2 - th;
      tag(cartTop); regClip(cartTop); plate.add(cartTop);
    }
    root.add(plate);
    return plate;
  }
  buildPlate(0.39, false);   // bottom plate 0.375..0.405
  buildPlate(1.27, true);    // top plate 1.25..1.29

  // ---- Pillars, finials, screws, nuts ------------------------------------
  {
    const pillarAngles = [30, 90, 150, 210, 270, 330];
    const finial = () => lathe([
      [0.030, 0.0], [0.030, 0.008], [0.013, 0.016], [0.026, 0.045],
      [0.020, 0.07], [0.007, 0.085], [0.014, 0.098], [0.006, 0.112], [0.0, 0.118],
    ], mats.brassDark, 24);
    for (const aDeg of pillarAngles) {
      const a = aDeg * DEG;
      const x = Math.cos(a) * 2.92, z = Math.sin(a) * 2.92;
      const pillar = cyl(0.04, 1.25, mats.steel, 24);
      pillar.position.set(x, 0.625, z);
      tag(pillar); regClip(pillar); root.add(pillar);
      // turned finial above the top plate
      const f = finial();
      f.position.set(x, 1.29, z);
      tag(f); regClip(f); root.add(f);
      // plate-to-pillar fasteners: hex nuts on the pillar's own axis, one
      // clamping each plate up against its pillar. (Screw heads sitting
      // beside the pillar fasten nothing, so there are none.)
      for (const y of [0.360, 1.235]) {
        const nut = new THREE.Mesh(
          new THREE.CylinderGeometry(0.062, 0.062, 0.03, 6), mats.steelDark);
        nut.position.set(x, y, z);
        tag(nut); regClip(nut); root.add(nut);
      }
    }
  }

  // ---- Fixed central post -------------------------------------------------
  {
    const post = cyl(0.03, 1.77, mats.steel, 24);
    post.position.y = 0.885;
    tag(post); root.add(post);
  }

  // ---- Drive shaft, bevel gears, input shaft, crank (SPEC section 6) -----
  {
    const shaft = cyl(0.07, 0.97, mats.steel, 32);
    shaft.position.set(STRUCT.driveX, 0.785, 0); // 0.30 .. 1.27
    tag(shaft); root.add(shaft);
    api.driveShaft = shaft;

    // washers / spacers between gear layers on the drive shaft
    for (const y of [0.409, 0.52, 0.66, 0.80, 0.94, 1.08]) {
      const w = cyl(0.088, y < 0.5 ? 0.008 : 0.012, mats.brassTurned, 24);
      w.position.set(STRUCT.driveX, y, 0);
      tag(w); regClip(w); root.add(w);
    }

    // bevel gear pair, 1:1, bevel radius 0.06, at Y 0.30
    const bevelV = cone(0.016, 0.058, 0.034, mats.brassDark, 24);
    bevelV.position.set(STRUCT.driveX, 0.293, 0); // wide end up at the shaft
    tag(bevelV); root.add(bevelV);
    const bevelH = cone(0.058, 0.016, 0.034, mats.brassDark, 24);
    bevelH.rotation.z = Math.PI / 2; // axis along X, wide end away from drive
    bevelH.position.set(STRUCT.driveX - 0.043, 0.30, 0);
    tag(bevelH); root.add(bevelH);
    api.bevels = [bevelV, bevelH];

    // horizontal input shaft: drive shaft to x = -3.70, along X at Y 0.30
    const input = cyl(0.024, 2.26, mats.steel, 24);
    input.rotation.z = Math.PI / 2;
    input.position.set(-2.57, 0.30, 0);
    tag(input); root.add(input);
    api.inputShaft = input;

    // small support pedestal for the outer end of the input shaft
    const ped = cyl(0.022, 0.27, mats.brassDark, 16);
    ped.position.set(-3.30, 0.135, 0);
    tag(ped); root.add(ped);
    const cap = cyl(0.034, 0.02, mats.brassDark, 16);
    cap.position.set(-3.30, 0.283, 0);
    tag(cap); root.add(cap);

    // crank: rotates about the X axis by the drive angle
    const crank = new THREE.Group();
    crank.position.set(-3.70, 0.30, 0);
    const hubDisc = cyl(0.036, 0.03, mats.brassDark, 24);
    hubDisc.rotation.z = Math.PI / 2;
    crank.add(hubDisc);
    const arm = box(0.02, 0.26, 0.042, mats.brassDark);
    arm.position.set(0, 0.11, 0);
    tag(arm); crank.add(arm);
    // turned wooden knob on the crank pin, axis parallel to the shaft
    const knob = lathe([
      [0.008, 0.0], [0.020, 0.006], [0.028, 0.026], [0.019, 0.052],
      [0.027, 0.066], [0.024, 0.080], [0.010, 0.090], [0.0, 0.093],
    ], mats.woodKnob, 24);
    knob.rotation.z = Math.PI / 2; // lathe axis -> -X, so it extends outward
    knob.position.set(-0.015, 0.24, 0);
    tag(knob); crank.add(knob);
    const pin = cyl(0.008, 0.05, mats.steel, 12);
    pin.rotation.z = Math.PI / 2;
    pin.position.set(0.0, 0.24, 0);
    crank.add(pin);
    root.add(crank);
    api.crankGroup = crank;

    // invisible drag handle covering the crank sweep
    const pick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.33, 0.33, 0.22, 16), mats.invisible);
    pick.rotation.z = Math.PI / 2;
    pick.position.set(-3.70, 0.30, 0);
    pick.userData.isCrank = true;
    root.add(pick);
    api.crankPick = pick;
  }

  // ---- Six gear pairs + nested tubes, arms, planets (SPEC sections 3,5) --
  for (let i = 0; i < LAYERS.length; i++) {
    const L = LAYERS[i];
    const layerRoot = new THREE.Group();
    root.add(layerRoot);

    // drive gear on the drive shaft (turns with the drive angle)
    const driveGear = makeGear(L.driveTeeth, STRUCT.gearThickness, 0.069, mats.brassPolished);
    driveGear.position.set(STRUCT.driveX, L.gearY, 0);
    tag(driveGear); reg(driveGear, i); regClip(driveGear);
    layerRoot.add(driveGear);
    api.driveGears.push(driveGear);

    // everything rigidly attached to the tube gear turns with tubeAngle:
    // tube, tube gear, collar, hub, arm, riser, planet.
    const g = new THREE.Group();
    layerRoot.add(g);
    api.planetGroups.push(g);

    const tube = annularTube(L.tubeInner, L.tubeOuter, L.gearY, L.armY, mats.brassTube, 48);
    tube.traverse((o) => { if (o.isMesh) { tag(o); reg(o, i); } });
    g.add(tube);

    // tube gear: central hole just inside the tube so the surfaces interleave
    const tubeGear = makeGear(L.tubeTeeth, STRUCT.gearThickness, L.tubeOuter - 0.001, mats.brassPolished);
    tubeGear.position.y = L.gearY;
    tag(tubeGear); reg(tubeGear, i); regClip(tubeGear);
    g.add(tubeGear);

    // collar under the hub, with turning marks
    const collar = cyl(L.tubeOuter + 0.012, 0.022, mats.brassTurned, 32);
    collar.position.y = L.armY - 0.0235;
    tag(collar); reg(collar, i); g.add(collar);

    // arm hub: radius tubeOuter + 0.02, height 0.025, at the arm Y
    const hub = cyl(L.tubeOuter + 0.02, 0.025, mats.brassTurned, 32);
    hub.position.y = L.armY;
    tag(hub); reg(hub, i); g.add(hub);

    // set screw on the arm hub
    const armA = L.armOffsetDeg * DEG;
    const setScrew = cyl(0.008, 0.02, mats.steelDark, 10);
    setScrew.rotation.z = Math.PI / 2;
    const ssGroup = new THREE.Group();
    ssGroup.rotation.y = -armA;
    setScrew.position.set(L.tubeOuter + 0.02 + 0.008, L.armY, 0);
    ssGroup.add(setScrew);
    reg(setScrew, i);
    g.add(ssGroup);

    // arm: flat brass bar from hub to orbit radius, thickness 0.025,
    // width 0.05, pointing at world angle tubeAngle + armOffset.
    const hubR = L.tubeOuter + 0.02;
    const armLen = L.orbitRadius - hubR;
    const arm = box(armLen, 0.025, 0.05, mats.brassPolished);
    const armHolder = new THREE.Group();
    armHolder.rotation.y = -armA;
    arm.position.set(hubR + armLen / 2, L.armY, 0);
    tag(arm); reg(arm, i);
    armHolder.add(arm);
    g.add(armHolder);

    // riser: vertical rod from the arm tip up to Y = 2.15
    const riserLen = STRUCT.orbitY - L.armY;
    const riser = cyl(0.012, riserLen, mats.brassPolished, 16);
    riser.position.set(Math.cos(armA) * L.orbitRadius, L.armY + riserLen / 2, Math.sin(armA) * L.orbitRadius);
    tag(riser); reg(riser, i); g.add(riser);

    // planet: painted enamel sphere centred on top of the riser
    const planet = new THREE.Mesh(
      new THREE.SphereGeometry(L.planetRadius, 48, 32), mats.planet[L.planet]);
    planet.position.set(Math.cos(armA) * L.orbitRadius, STRUCT.orbitY, Math.sin(armA) * L.orbitRadius);
    tag(planet); reg(planet, i); g.add(planet);
    api.planets.push(planet);

    // Saturn's engraved brass ring: inner 0.21, outer 0.30, tilted 20 deg
    if (L.planet === 'Saturn') {
      const ringGeo = new THREE.RingGeometry(0.21, 0.30, 96);
      const ring = new THREE.Mesh(ringGeo, mats.saturnRing);
      ring.rotation.x = -Math.PI / 2 + 20 * DEG;
      ring.position.copy(planet.position);
      tag(ring); reg(ring, i); g.add(ring);
    }

    // orbit ribbon at Y = 2.15
    const ribbonGeo = new THREE.RingGeometry(L.orbitRadius - 0.006, L.orbitRadius + 0.006, 180);
    ribbonGeo.rotateX(-Math.PI / 2);
    const ribbonMat = mats.orbitRibbon.clone();
    const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbon.position.y = STRUCT.orbitY;
    ribbon.renderOrder = 2;
    root.add(ribbon);
    reg(ribbon, i);
    api.ribbonMats.push(ribbonMat);

    // invisible pick sphere for click-to-trace
    const pick = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(L.planetRadius * 2.2, 0.11), 12, 8), mats.invisible);
    pick.position.copy(planet.position);
    pick.userData.planetIndex = i;
    g.add(pick);
    api.pickTargets.push(pick);
  }

  // ---- Sun on the fixed central post --------------------------------------
  {
    const sun = new THREE.Mesh(new THREE.SphereGeometry(STRUCT.sunRadius, 64, 48), mats.sun);
    sun.position.set(0, STRUCT.orbitY, 0);
    tag(sun);
    root.add(sun);
    api.sun = sun;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: mats.glowMap, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0.9,
    }));
    glow.scale.setScalar(2.3);
    glow.position.copy(sun.position);
    root.add(glow);
    api.sunGlow = glow;
  }

  // ---- Glass dome -----------------------------------------------------------
  {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(4.20, 96, 48, 0, TWO_PI, 0, Math.PI / 2), mats.glass);
    dome.renderOrder = 10;
    root.add(dome);
    regClip(dome);
    api.dome = dome;
    // visible seam where the dome meets the base
    const seam = new THREE.Mesh(new THREE.TorusGeometry(4.20, 0.022, 12, 128), mats.brassDark);
    seam.rotation.x = Math.PI / 2;
    seam.position.y = 0.012;
    tag(seam); root.add(seam);
  }

  return api;
}

// ---------------------------------------------------------------------------
// Per-frame update: the drive angle is the only input (SPEC section 2).
// ---------------------------------------------------------------------------

export function updateMechanism(api, driveAngle) {
  for (let i = 0; i < LAYERS.length; i++) {
    const ta = tubeAngle(driveAngle, LAYERS[i]);
    api.planetGroups[i].rotation.y = -ta;
    api.driveGears[i].rotation.y = -driveGearAngle(driveAngle);
  }
  api.crankGroup.rotation.x = -driveAngle;
  api.inputShaft.rotation.x = -driveAngle;
  api.bevels[0].rotation.y = -driveAngle; // vertical bevel on the drive axis
  api.bevels[1].rotation.x = -driveAngle; // horizontal bevel on the input axis
}