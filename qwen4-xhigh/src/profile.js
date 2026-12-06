// Pure 2D outline maths for the gear teeth and the open brass plate frames.
// No three.js, no DOM: everything here returns plain {x, z} point arrays in the
// world plan convention (angle from +X toward +Z), so the same code can be
// tested head-less and used to build THREE.Shape objects.

import { MODULE, DRIVE_X } from "./mechanism.js";

export const TAU = Math.PI * 2;

/**
 * Tooth profile, exactly as specified (SPEC.md 3).
 * Tooth j is centred at angle TAU*j/N in the gear's own frame.
 */
export function toothProfile(teeth) {
  const pitchStep = TAU / teeth;
  const rPitch = (MODULE * teeth) / 2;
  const rTip = rPitch + 1.0 * MODULE;
  const rRoot = rPitch - 1.25 * MODULE;
  const halfPitch = (0.38 * pitchStep) / 2;
  const halfTip = 0.55 * halfPitch;
  const halfRoot = halfPitch + (halfPitch - halfTip) * 1.25;
  return { teeth, pitchStep, rPitch, rTip, rRoot, halfPitch, halfTip, halfRoot };
}

/** The six polar points of one tooth, in outline order. */
export function toothCorners(p, j = 0) {
  const c = j * p.pitchStep;
  return [
    [p.rRoot, c - p.halfRoot],
    [p.rPitch, c - p.halfPitch],
    [p.rTip, c - p.halfTip],
    [p.rTip, c + p.halfTip],
    [p.rPitch, c + p.halfPitch],
    [p.rRoot, c + p.halfRoot],
  ];
}

/** Closed outline of a gear: teeth plus the root arcs between them. */
export function gearOutline(teeth, rootArcSteps = 3) {
  const p = toothProfile(teeth);
  const pts = [];
  const from = p.halfRoot;
  const to = p.pitchStep - p.halfRoot;
  for (let j = 0; j < teeth; j++) {
    const base = j * p.pitchStep;
    for (const [r, a] of toothCorners(p, j)) pts.push([r * Math.cos(a), r * Math.sin(a)]);
    for (let s = 1; s < rootArcSteps; s++) {
      const a = base + from + ((to - from) * s) / rootArcSteps;
      pts.push([p.rRoot * Math.cos(a), p.rRoot * Math.sin(a)]);
    }
  }
  return pts;
}

/**
 * Chamfer for the top and bottom edges of a gear: it may only remove material,
 * and it is kept small enough never to pinch a tooth tip.
 */
export function gearChamfer(teeth) {
  const p = toothProfile(teeth);
  return Math.min(0.003, 0.22 * p.halfTip);
}

/** Number of cut-out spokes for a gear of this size (4 to 6, none when small). */
export function spokeCount(rPitch) {
  if (rPitch < 0.45) return 0;
  if (rPitch >= 1.0) return 6;
  if (rPitch >= 0.7) return 5;
  return 4;
}

/** Cut-out spoke holes for a gear: annular sectors between hub and rim. */
export function spokeHoles(teeth, boreRadius) {
  const p = toothProfile(teeth);
  const n = spokeCount(p.rPitch);
  if (!n) return [];
  const r1 = p.rRoot - Math.min(0.11, 0.13 * p.rPitch);
  const r0 = Math.max(boreRadius + 0.05, p.rPitch * 0.3);
  if (r1 - r0 < 0.07) return [];
  const span = TAU / n;
  const fill = 0.74; // angular fraction of each hole; the rest is the spoke rib
  const holes = [];
  const fillet = Math.min(0.05, (r1 - r0) * 0.25);
  for (let i = 0; i < n; i++) {
    const c = (i + 0.5) * span;
    holes.push(annularSector(r0, r1, c - (span * fill) / 2, c + (span * fill) / 2, fillet));
  }
  return holes;
}

/** Circle as a closed point loop. */
export function circle(radius, segments = 48, cx = 0, cz = 0) {
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const a = (TAU * i) / segments;
    pts.push([cx + radius * Math.cos(a), cz + radius * Math.sin(a)]);
  }
  return pts;
}

// ---------------------------------------------------------------- polygons --

function sub(a, b) { return [a[0] - b[0], a[1] - b[1]]; }
function len(a) { return Math.hypot(a[0], a[1]); }
function norm(a) { const l = len(a) || 1; return [a[0] / l, a[1] / l]; }

/**
 * Replace every corner of a closed polyline with a circular fillet.
 * Corners too tight for the radius are left sharp.
 */
export function filletPoly(pts, radius, samples = 4) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const cur = pts[i];
    const next = pts[(i + 1) % n];
    const u1 = norm(sub(prev, cur));
    const u2 = norm(sub(next, cur));
    const cos = Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1]));
    const ang = Math.acos(cos);
    const l1 = len(sub(prev, cur));
    const l2 = len(sub(next, cur));
    // `ang` is the deviation from straight (PI - interior angle)
    const tan = radius * Math.tan(ang / 2);
    if (!(tan > 0) || tan >= Math.min(l1, l2) * 0.98 || ang > Math.PI - 0.02 ||
        tan < 0.01 * Math.min(l1, l2)) {
      out.push(cur);
      continue;
    }
    const t1 = [cur[0] + u1[0] * tan, cur[1] + u1[1] * tan];
    const t2 = [cur[0] + u2[0] * tan, cur[1] + u2[1] * tan];
    // arc centre: along the bisector, offset by radius / cos(ang/2)
    const bis = norm([u1[0] + u2[0], u1[1] + u2[1]]);
    const d = radius / Math.cos(ang / 2);
    const c = [cur[0] + bis[0] * d, cur[1] + bis[1] * d];
    const a1 = Math.atan2(t1[1] - c[1], t1[0] - c[0]);
    let a2 = Math.atan2(t2[1] - c[1], t2[0] - c[0]);
    // sweep the short way, in the direction from t1 to t2
    let da = a2 - a1;
    while (da > Math.PI) da -= TAU;
    while (da < -Math.PI) da += TAU;
    for (let s = 0; s <= samples; s++) {
      const a = a1 + (da * s) / samples;
      out.push([c[0] + radius * Math.cos(a), c[1] + radius * Math.sin(a)]);
    }
  }
  return out;
}

/** Annular sector between r0 and r1, from angle a0 to a1, with filleted corners. */
export function annularSector(r0, r1, a0, a1, fillet = 0.03, arcSteps = 8) {
  const pts = [];
  for (let i = 0; i <= arcSteps; i++) {
    const a = a0 + ((a1 - a0) * i) / arcSteps;
    pts.push([r1 * Math.cos(a), r1 * Math.sin(a)]);
  }
  for (let i = arcSteps; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / arcSteps;
    pts.push([r0 * Math.cos(a), r0 * Math.sin(a)]);
  }
  return fillet > 0 ? filletPoly(pts, fillet) : pts;
}

// ------------------------------------------------------------------- plate --

export const PLATE_SPOKE_ANGLES = [30, 90, 150, 210, 270, 330].map((d) => (d * Math.PI) / 180);
export const PLATE_BAR_ANGLE = Math.PI; // the drive bar runs along -X
export const PLATE_BAR_HALF = 0.05; // width 0.10
export const PLATE_RAIL_HALF = 0.05; // spoke width 0.10

/** A rail: the straight edge of a spoke or of the drive bar. */
function rail(theta, side) {
  return { theta, n: [-Math.sin(theta), Math.cos(theta)], d: side * PLATE_RAIL_HALF };
}

function edgeAtRadius(edge, radius, midAngle) {
  const [nx, nz] = edge.n;
  const s = Math.sqrt(Math.max(0, radius * radius - edge.d * edge.d));
  const tx = -nz;
  const tz = nx;
  const c1 = [edge.d * nx + s * tx, edge.d * nz + s * tz];
  const c2 = [edge.d * nx - s * tx, edge.d * nz - s * tz];
  const near = (p) => {
    let a = Math.atan2(p[1], p[0]) - midAngle;
    while (a > Math.PI) a -= TAU;
    while (a < -Math.PI) a += TAU;
    return Math.abs(a);
  };
  return near(c1) <= near(c2) ? c1 : c2;
}

/** Both points where a rail line cuts a circle of the given radius. */
function railHits(edge, radius, center) {
  const [nx, nz] = edge.n;
  // the rail line n.p = d, seen from the circle's centre
  const d = edge.d - (nx * center[0] + nz * center[1]);
  const s = Math.sqrt(Math.max(0, radius * radius - d * d));
  const tx = -nz;
  const tz = nx;
  return [
    [center[0] + d * nx + s * tx, center[1] + d * nz + s * tz],
    [center[0] + d * nx - s * tx, center[1] + d * nz - s * tz],
  ];
}

/** Arc points from angle a0 to a1 (always the short way), inclusive. */
function arcPts(c, r, a0, a1, steps = 10) {
  let da = a1 - a0;
  while (da > Math.PI) da -= TAU;
  while (da < -Math.PI) da += TAU;
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (da * i) / steps;
    out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
  }
  return out;
}

/**
 * One open window of the plate frame: between two rails, radii r0..r1.
 * `bulgeA` / `bulgeB` replace a straight rail edge by the arc of a circle
 * (the drive bearing boss) so the plate keeps one connected piece of material.
 */
function plateWindow(railA, railB, r0, r1, midAngle, opts = {}) {
  const fillet = opts.fillet ?? 0.025;
  const arcSteps = opts.arcSteps ?? 10;
  const a0 = edgeAtRadius(railA, r0, midAngle);
  const b0 = edgeAtRadius(railB, r0, midAngle);
  const a1 = edgeAtRadius(railA, r1, midAngle);
  const b1 = edgeAtRadius(railB, r1, midAngle);
  const ang = (p) => Math.atan2(p[1], p[0]);
  const pts = [];
  let aa = ang(a0);
  let ab = ang(b0);
  if (ab < aa) ab += TAU; // inner arc: counter-clockwise from A to B
  pts.push(...arcPts([0, 0], r0, aa, ab, arcSteps));
  pts.push(...railEdge(railB, b0, b1, opts.bulgeB));
  let be = ang(b1);
  let ae = ang(a1);
  if (ae > be) ae -= TAU; // outer arc: back from B to A
  pts.push(...arcPts([0, 0], r1, be, ae, arcSteps).slice(1));
  pts.push(...railEdge(railA, a1, a0, opts.bulgeA));
  return filletPoly(pts, fillet);
}

/** The edge along a rail, optionally bulged into the void by a boss circle. */
function railEdge(edge, from, to, bulge) {
  if (!bulge) return [to];
  const [p1, p2] = railHits(edge, bulge.radius, bulge.center);
  // keep the pair whose midpoint order matches the edge direction
  const mid = [bulge.center[0] + bulge.radius * bulge.dir[0], bulge.center[1] + bulge.radius * bulge.dir[1]];
  const c = bulge.center;
  const ang = (p) => Math.atan2(p[1] - c[1], p[0] - c[0]);
  let s = p1;
  let e = p2;
  const am = ang(mid);
  const a1 = ang(p1);
  let a2 = ang(p2);
  let da = a2 - a1;
  while (da > Math.PI) da -= TAU;
  while (da < -Math.PI) da += TAU;
  const midAngleOnArc = a1 + da / 2;
  let d = am - midAngleOnArc;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  if (Math.abs(d) > 0.2) [s, e] = [p2, p1]; // the other sweep passes through mid
  const as = ang(s);
  const ae = ang(e);
  const out = arcPts(c, bulge.radius, as, ae, 12);
  if (dist(s, from) > dist(e, from)) out.reverse(); // start near `from`
  out.push(to);
  return out;
}

function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

export const DRIVE_BEARING = { center: [DRIVE_X, 0], radius: 0.17 };

/**
 * The open windows of a plate frame (SPEC.md 4). Material = the whole disc
 * minus these windows minus the two bores, so rim, bearings, spokes and the
 * drive bar are one connected piece of brass with no stacked faces.
 *
 * Each window lies between an "upper" rail of one spoke (material on its -n
 * side) and a "lower" rail of the next. Consecutive rails of the same spoke
 * bound the spoke itself, not a window, so those pairs are skipped.
 */
export function plateWindows(plate = {}) {
  const r0 = plate.centerBoreOuter ?? 0.42;
  const r1 = plate.rimInner ?? 2.8;
  const D = (d) => (d * Math.PI) / 180;
  const order = [
    [D(30), +1], [D(90), -1], [D(90), +1], [D(150), -1], [D(150), +1],
    [D(180), -1], [D(180), +1], [D(210), -1], [D(210), +1], [D(270), -1],
    [D(270), +1], [D(330), -1], [D(330), +1], [D(390), -1],
  ];
  const up = { center: DRIVE_BEARING.center, radius: DRIVE_BEARING.radius, dir: [0, 1] };
  const down = { center: DRIVE_BEARING.center, radius: DRIVE_BEARING.radius, dir: [0, -1] };
  const bulges = { 4: { bulgeB: up }, 6: { bulgeA: down } };
  const windows = [];
  for (let i = 0; i < order.length - 1; i++) {
    const [ta, sa] = order[i];
    const [tb, sb] = order[i + 1];
    if (ta === tb) continue; // the two rails of one spoke: material, not a window
    const A = rail(ta, sa);
    const B = rail(tb, sb);
    windows.push(plateWindow(A, B, r0, r1, (ta + tb) / 2, bulges[i] || {}));
  }
  return windows;
}
