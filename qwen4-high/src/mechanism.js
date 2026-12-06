// Pure mechanism math. No three.js, no DOM: importable by tests under plain node.
//
// World convention (SPEC section 2): Y is up; angles are measured in the XZ
// plane from +X toward +Z; a part "at angle A" has been rotated about the
// vertical axis so its reference direction points at angle A.
//
// The drive angle is the ONLY animated mechanical value. Every other angle
// is a pure function of it.

export const PI = Math.PI;
export const TWO_PI = 2 * PI;

// Gear module (SPEC section 3).
export const MODULE = 0.02;

// Gear table (SPEC section 3) plus tube/arm/planet dimensions (SPEC section 5).
// driveTeeth + tubeTeeth = 144 for every pair, so every center distance is 1.44.
export const LAYERS = [
  {
    planet: 'Mercury', driveTeeth: 132, tubeTeeth: 12, gearY: 0.45,
    tubeInner: 0.04, tubeOuter: 0.06, armY: 1.62, orbitRadius: 0.75,
    planetRadius: 0.05, armOffsetDeg: 20, periodDays: 87.969,
  },
  {
    planet: 'Venus', driveTeeth: 117, tubeTeeth: 27, gearY: 0.59,
    tubeInner: 0.07, tubeOuter: 0.09, armY: 1.57, orbitRadius: 1.10,
    planetRadius: 0.085, armOffsetDeg: 135, periodDays: 224.701,
  },
  {
    planet: 'Earth', driveTeeth: 105, tubeTeeth: 39, gearY: 0.73,
    tubeInner: 0.10, tubeOuter: 0.12, armY: 1.52, orbitRadius: 1.50,
    planetRadius: 0.09, armOffsetDeg: 250, periodDays: 365.256,
  },
  {
    planet: 'Mars', driveTeeth: 84, tubeTeeth: 60, gearY: 0.87,
    tubeInner: 0.13, tubeOuter: 0.15, armY: 1.47, orbitRadius: 1.90,
    planetRadius: 0.07, armOffsetDeg: 320, periodDays: 686.980,
  },
  {
    planet: 'Jupiter', driveTeeth: 26, tubeTeeth: 118, gearY: 1.01,
    tubeInner: 0.16, tubeOuter: 0.18, armY: 1.42, orbitRadius: 2.50,
    planetRadius: 0.19, armOffsetDeg: 75, periodDays: 4332.59,
  },
  {
    planet: 'Saturn', driveTeeth: 12, tubeTeeth: 132, gearY: 1.15,
    tubeInner: 0.19, tubeOuter: 0.21, armY: 1.37, orbitRadius: 3.15,
    planetRadius: 0.16, armOffsetDeg: 200, periodDays: 10759.22,
  },
];

// Fixed structure (SPEC section 4) used by the app; kept here so every
// mechanical number lives in one place.
export const STRUCT = {
  driveX: -1.44,          // drive shaft position (center distance)
  gearThickness: 0.07,
  orbitY: 2.15,
  sunRadius: 0.38,
  driveRate: TWO_PI / 88, // drive angle rad/s at 1x speed
  speedMin: 0.25,
  speedMax: 32,
  speedDefault: 2,
};

// ---- Gears --------------------------------------------------------------

// Pitch radius for a gear with `teeth` teeth (SPEC section 3).
export function pitchRadius(teeth) {
  return (MODULE * teeth) / 2;
}

// Every pair totals 144 teeth => center distance 1.44.
export function centerDistance(driveTeeth, tubeTeeth) {
  return pitchRadius(driveTeeth) + pitchRadius(tubeTeeth);
}

// Mesh offset for a tube gear (SPEC section 2).
export function meshOffset(tubeTeeth) {
  return PI - PI / tubeTeeth;
}

// THE rule (SPEC section 2): tube angle from the drive angle alone.
export function tubeAngle(driveAngle, layer) {
  return (
    -(layer.driveTeeth / layer.tubeTeeth) * driveAngle +
    meshOffset(layer.tubeTeeth)
  );
}

// Drive-shaft gear angle: tooth 0 points at world angle `driveAngle` itself.
export function driveGearAngle(driveAngle) {
  return driveAngle;
}

// The complete mechanical state for a given drive angle. Every returned
// angle is a pure function of `driveAngle`; nothing else is read.
export function mechanismState(driveAngle) {
  const layers = LAYERS.map((layer) => ({
    planet: layer.planet,
    driveAngle,                                   // drive gears turn with the shaft
    tubeAngle: tubeAngle(driveAngle, layer),
    armAngle: tubeAngle(driveAngle, layer) + (layer.armOffsetDeg * PI) / 180,
  }));
  const turns = driveAngle / TWO_PI;
  return {
    driveAngle,
    layers,
    turns,
    earthYears: (turns * 105) / 39,
  };
}

// ---- Tooth profile (SPEC section 3) -------------------------------------

// The polar outline of one tooth, centered on angle 0 in the gear's own
// frame, expressed as (radius, angle) pairs. Angle 0 is the tooth center,
// so tooth 0 lies on the gear's reference direction.
export function toothProfile(teeth) {
  const m = MODULE;
  const pitchStep = TWO_PI / teeth;
  const rPitch = (m * teeth) / 2;
  const rTip = rPitch + 1.0 * m;
  const rRoot = rPitch - 1.25 * m;
  const halfPitch = (0.38 * pitchStep) / 2;
  const halfTip = 0.55 * halfPitch;
  const halfRoot = halfPitch + (halfPitch - halfTip) * 1.25;
  return {
    pitchStep, rPitch, rTip, rRoot, halfPitch, halfTip, halfRoot,
    points: [
      [rRoot, -halfRoot],
      [rPitch, -halfPitch],
      [rTip, -halfTip],
      [rTip, +halfTip],
      [rPitch, +halfPitch],
      [rRoot, +halfRoot],
    ],
  };
}

// Full outline of a gear: polar points for every tooth (tooth j centered at
// 2*PI*j/N), returned as [x, z]-style [x, y] pairs ready for a THREE.Shape
// in the gear's own plane (gear local +X = tooth 0 direction, +Y maps to
// world +Z after the mesh is laid flat... callers handle the rotation).
export function gearOutline(teeth) {
  const { pitchStep, points } = toothProfile(teeth);
  const out = [];
  for (let j = 0; j < teeth; j++) {
    const base = pitchStep * j;
    for (const [r, a] of points) {
      out.push([r * Math.cos(base + a), r * Math.sin(base + a)]);
    }
  }
  return out;
}

// Readout (SPEC section 7).
export function readout(driveAngle) {
  const turns = driveAngle / TWO_PI;
  return { turns, earthYears: (turns * 105) / 39 };
}