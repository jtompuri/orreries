// Geometry helpers shared by the rig. three.js only, no DOM.
import * as THREE from "../../vendor/three/build/three.module.js";
import { mergeGeometries } from "../../vendor/three/utils/BufferGeometryUtils.js";
import { TAU } from "../profile.js";

export function pointsToShape(pts, hx = 0, hz = 0) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0] - hx, pts[0][1] - hz);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0] - hx, pts[i][1] - hz);
  s.closePath();
  return s;
}

export function pointsToPath(pts, hx = 0, hz = 0) {
  const p = new THREE.Path();
  p.moveTo(pts[0][0] - hx, pts[0][1] - hz);
  for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0] - hx, pts[i][1] - hz);
  p.closePath();
  return p;
}

/**
 * Extrude a 2D shape (in the world XZ plan convention) into a solid centred on
 * y = 0 with exactly `thickness` of material. `chamfer` only removes material
 * from the top and bottom edges: the outline through the middle of the
 * thickness stays exactly as given (SPEC.md 3).
 */
export function extrudeShapeY(shape, thickness, chamfer = 0) {
  const c = chamfer > 0 ? chamfer : 0;
  const depth = thickness - 2 * c;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(depth, 1e-4),
    bevelEnabled: c > 0,
    bevelThickness: c,
    bevelSize: c,
    bevelOffset: -c,
    bevelSegments: 1,
    steps: 1,
    curveSegments: 1,
  });
  geo.rotateX(Math.PI / 2); // shape (x,y) -> world (x,z); extrusion -> -y
  geo.translate(0, depth / 2, 0);
  return geo;
}

/** Annulus (flat ring) solid, centred on y = 0. */
export function annulus(rIn, rOut, thickness, segments = 64) {
  const s = pointsToShape(circlePts(rOut, segments));
  s.holes.push(pointsToPath(circlePts(rIn, segments)));
  return extrudeShapeY(s, thickness, 0);
}

export function circlePts(r, segments = 64, cx = 0, cz = 0) {
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const a = (TAU * i) / segments;
    pts.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]);
  }
  return pts;
}

/** Cylinder solid between two heights. */
export function cylinderY(r, y0, y1, segments = 32, rTop = r) {
  const g = new THREE.CylinderGeometry(rTop, r, Math.abs(y1 - y0), segments, 1, false);
  const lo = Math.min(y0, y1);
  g.translate(0, lo + Math.abs(y1 - y0) / 2, 0);
  return g;
}

/** Box between x0..x1, z -w/2..w/2, y yc +- t/2. */
export function barX(x0, x1, w, t, yc = 0) {
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0), t, w);
  g.translate((x0 + x1) / 2, yc, 0);
  return g;
}

/** Lathe from a profile of [radius, y] pairs. */
export function lathe(profile, segments = 64) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-6), y));
  const g = new THREE.LatheGeometry(pts, segments);
  g.computeVertexNormals();
  weldLatheSeam(g, pts.length, segments);
  return g;
}

/**
 * LatheGeometry duplicates its first and last phi column, so the two copies of
 * the seam meridian end up with normals averaged over opposite halves of the
 * surface. On a turned part that reads as a hard vertical seam where the metal
 * meets itself (most obvious on the base trim). Averaging the two columns
 * removes it; LatheGeometry's own analytic normals are seamless but are built
 * for an open profile and are wrong where the profile closes on itself.
 */
function weldLatheSeam(g, points, segments) {
  const n = g.attributes.normal;
  for (let j = 0; j < points; j++) {
    const a = j; // i = 0
    const b = segments * points + j; // i = segments
    const x = n.getX(a) + n.getX(b);
    const y = n.getY(a) + n.getY(b);
    const z = n.getZ(a) + n.getZ(b);
    const len = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / len, y / len, z / len);
    n.setXYZ(b, x / len, y / len, z / len);
  }
  n.needsUpdate = true;
}

/** Sphere centred at (x,y,z). */
export function sphere(r, x = 0, y = 0, z = 0, wSeg = 48, hSeg = 32) {
  const g = new THREE.SphereGeometry(r, wSeg, hSeg);
  g.translate(x, y, z);
  return g;
}

/** Recompute UVs as planar (x,z) * scale - good for flat brass parts. */
export function uvPlanar(geo, scale = 1, offset = 0) {
  const p = geo.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = p.getX(i) * scale + offset;
    uv[i * 2 + 1] = p.getZ(i) * scale + offset;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Matrix that puts a geometry at a position with a rotation about an axis. */
export function placed(geo, position, rotation = null) {
  const m = new THREE.Matrix4();
  if (rotation) {
    const q = new THREE.Quaternion().setFromEuler(rotation);
    m.compose(position, q, new THREE.Vector3(1, 1, 1));
  } else {
    m.makeTranslation(position.x, position.y, position.z);
  }
  return geo.clone().applyMatrix4(m);
}

/**
 * Merge a list of geometries. ExtrudeGeometry is non-indexed while the
 * primitives are indexed, so everything is normalised to non-indexed with the
 * same attribute set before merging.
 */
export function merge(list) {
  const g = list.filter(Boolean);
  if (g.length === 1) return g[0];
  const all = new Set();
  for (const x of g) for (const k of Object.keys(x.attributes)) all.add(k);
  const keep = [...all].filter((k) => g.every((x) => x.attributes[k]));
  const out = g.map((x) => {
    const y = x.index ? x.toNonIndexed() : x;
    for (const k of Object.keys(y.attributes)) {
      if (!keep.includes(k)) y.deleteAttribute(k);
    }
    return y;
  });
  const m = mergeGeometries(out, false);
  if (!m) throw new Error("mergeGeometries failed: incompatible attributes");
  return m;
}

export function mesh(geo, material, name = "") {
  const m = new THREE.Mesh(geo, material);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}