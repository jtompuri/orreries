// Pure mechanism data and kinematics. No three.js, no DOM, no clock.
//
// The drive angle is the only animated mechanical value. Every other angle in
// the machine is a function of it. Nothing in this file may read time.
//
// World convention (SPEC.md section 2): Y is up, angles are measured in the XZ
// plane from +X toward +Z, so a part "at angle A" has rotation.y = -A.

/** Gear module (SPEC.md 3). */
export const MODULE = 0.02;
/** Every pair totals 144 teeth, so every centre distance is 1.44. */
export const TEETH_TOTAL = 144;
export const CENTER_DISTANCE = (MODULE * TEETH_TOTAL) / 2; // 1.44
/** Central axis at (0,0); the drive shaft stands at (-1.44, 0). */
export const DRIVE_X = -CENTER_DISTANCE;
export const GEAR_THICKNESS = 0.07;

/** Fixed structure (SPEC.md 4) and the orbital plane (SPEC.md 5). */
export const STRUCTURE = {
  baseTop: 0.0,
  baseBottom: -0.35,
  baseRadius: 4.35,
  woodRadius: 4.25,
  bevelY: 0.3,
  bevelRadius: 0.06,
  bottomPlate: { y0: 0.375, y1: 0.405, radius: 3.0, centerBore: 0.24, driveBore: 0.09 },
  topPlate: { y0: 1.25, y1: 1.29, radius: 3.0, centerBore: 0.24, driveBore: 0.09 },
  pillar: { radius: 0.04, distance: 2.92, y0: 0.0, y1: 1.25, angles: [30, 90, 150, 210, 270, 330] },
  post: { radius: 0.03, y0: 0.0, y1: 1.77 },
  driveShaft: { radius: 0.07, y0: 0.3, y1: 1.27 },
  dome: { radius: 4.2, centerY: 0.0 },
  crankInputY: 0.3,
  crankInputEndX: -3.7,
  crankLength: 0.24,
};

/** Orbital plane, sun. */
export const ORBIT_Y = 2.15;
export const SUN = { x: 0, y: 2.15, z: 0, radius: 0.38 };

/** The gear table (SPEC.md 3) merged with the tube/arm/planet table (SPEC.md 5). */
export const PLANETS = [
  {
    key: "mercury", name: "Mercury", driveTeeth: 132, tubeTeeth: 12, gearY: 0.45,
    tubeInner: 0.04, tubeOuter: 0.06, armY: 1.62, orbit: 0.75, radius: 0.05,
    armOffsetDeg: 20, periodDays: 87.969,
  },
  {
    key: "venus", name: "Venus", driveTeeth: 117, tubeTeeth: 27, gearY: 0.59,
    tubeInner: 0.07, tubeOuter: 0.09, armY: 1.57, orbit: 1.1, radius: 0.085,
    armOffsetDeg: 135, periodDays: 224.701,
  },
  {
    key: "earth", name: "Earth", driveTeeth: 105, tubeTeeth: 39, gearY: 0.73,
    tubeInner: 0.1, tubeOuter: 0.12, armY: 1.52, orbit: 1.5, radius: 0.09,
    armOffsetDeg: 250, periodDays: 365.256,
  },
  {
    key: "mars", name: "Mars", driveTeeth: 84, tubeTeeth: 60, gearY: 0.87,
    tubeInner: 0.13, tubeOuter: 0.15, armY: 1.47, orbit: 1.9, radius: 0.07,
    armOffsetDeg: 320, periodDays: 686.98,
  },
  {
    key: "jupiter", name: "Jupiter", driveTeeth: 26, tubeTeeth: 118, gearY: 1.01,
    tubeInner: 0.16, tubeOuter: 0.18, armY: 1.42, orbit: 2.5, radius: 0.19,
    armOffsetDeg: 75, periodDays: 4332.59,
  },
  {
    key: "saturn", name: "Saturn", driveTeeth: 12, tubeTeeth: 132, gearY: 1.15,
    tubeInner: 0.19, tubeOuter: 0.21, armY: 1.37, orbit: 3.15, radius: 0.16,
    armOffsetDeg: 200, periodDays: 10759.22,
  },
];

export const EARTH = PLANETS[2];

/** Pitch radius of a gear with `teeth` teeth: m * teeth / 2. */
export function pitchRadius(teeth) {
  return (MODULE * teeth) / 2;
}

/** The phase each tube gear carries so its teeth mesh with the drive gear. */
export function meshOffset(tubeTeeth) {
  return Math.PI - Math.PI / tubeTeeth;
}

/**
 * The one rule (SPEC.md 2): the tube angle follows from the drive angle alone.
 *   tubeAngle  = -(driveTeeth / tubeTeeth) * driveAngle + meshOffset
 *   meshOffset = PI - PI / tubeTeeth
 * The arm offset is a fixed part of the arm and is *not* part of this.
 */
export function tubeAngle(planet, driveAngle) {
  return -(planet.driveTeeth / planet.tubeTeeth) * driveAngle + meshOffset(planet.tubeTeeth);
}

/** World angle of a planet's arm: tube angle plus the fixed arm offset. */
export function armAngle(planet, driveAngle) {
  return tubeAngle(planet, driveAngle) + planet.armOffsetDeg * (Math.PI / 180);
}

/** Position of a planet's centre in the orbital plane. */
export function planetPosition(planet, driveAngle, out = { x: 0, y: 0, z: 0 }) {
  const a = armAngle(planet, driveAngle);
  out.x = planet.orbit * Math.cos(a);
  out.y = ORBIT_Y;
  out.z = planet.orbit * Math.sin(a);
  return out;
}

/** Drive-shaft turns and equivalent elapsed Earth years (SPEC.md 7). */
export function readout(driveAngle) {
  const turns = driveAngle / (2 * Math.PI);
  return { turns, earthYears: (turns * EARTH.driveTeeth) / EARTH.tubeTeeth };
}

/** At 1x the drive angle advances 2*PI/88 rad per second. */
export const DRIVE_RATE = (2 * Math.PI) / 88;

/** Speed slider is logarithmic from 0.25x to 32x. */
export const SPEED_MIN = 0.25;
export const SPEED_MAX = 32;
export const SPEED_DEFAULT = 2;
const SPEED_RATIO = SPEED_MAX / SPEED_MIN; // 128

/** Slider position t in [0,1] -> speed multiplier. */
export function speedFromSlider(t) {
  return SPEED_MIN * Math.pow(SPEED_RATIO, Math.min(1, Math.max(0, t)));
}
/** Speed multiplier -> slider position t in [0,1]. */
export function sliderFromSpeed(speed) {
  return Math.log(speed / SPEED_MIN) / Math.log(SPEED_RATIO);
}

/** Drive turns for one complete orbit of a planet (tube turns per drive turn). */
export function orbitTurns(planet) {
  return planet.tubeTeeth / planet.driveTeeth;
}

/** Tube gear bore: a hair inside the tube wall so the press fit has no coincident faces. */
export const PRESS_FIT = 0.001;