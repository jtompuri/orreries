// The rig: builds the whole machine and exposes the one animated input.
//
// setDriveAngle(a) is the only thing that moves the mechanism. Everything else
// (play, reverse, speed, crank dragging) ends up calling it.
import * as THREE from "../vendor/three/build/three.module.js";
import {
  PLANETS, STRUCTURE, tubeAngle, planetPosition, DRIVE_X,
} from "./mechanism.js";
import {
  buildBase, buildPillars, buildPost, buildPlates, buildDome, buildCrankTrain,
} from "./parts/structure.js";
import {
  buildDriveGroup, buildTubeGroup, buildSun, buildOrbits,
} from "./parts/train.js";
import { dimVariant, hiVariant } from "./materials.js";

const SECTION_FAR = 4.6; // plane outside the model: no cut
const SECTION_NEAR = 0.0; // plane on the central axis: half cut

/** Meshes that belong to the frame and are cut together with the plates. */
const FRAME_PART = /^(pillar-\d+|plate-screws|cartouche|dome-seam)$/;

/**
 * A copy of `mat` that `plane` cuts. `cache` is per rig, so two rigs with
 * different section planes never share a copy.
 */
function clippedCopy(cache, mat, plane) {
  let m = cache.get(mat);
  if (!m) {
    m = mat.clone();
    m.clippingPlanes = [plane];
    m.clipShadows = true;
    cache.set(mat, m);
  }
  return m;
}

export class Rig {
  constructor(M) {
    this.M = M;
    this.planets = PLANETS;
    this.root = new THREE.Group();
    this.root.name = "orrery";

    // Section plane: clips z > d. SPEC.md 7 cuts the dome, the plates, the gears
    // and everything attached to the frame — the pillars, their screws, the dome
    // seam and the maker's cartouche — so that nothing is left floating. The
    // tubes, the crank, the input shaft, the drive shaft and the base itself are
    // never cut.
    this.sectionPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), SECTION_FAR);
    this.clipped = [M.brassBrushed, M.brassGear, M.glass];
    for (const m of this.clipped) {
      m.clippingPlanes = [this.sectionPlane];
      m.clipShadows = true;
    }

    this.fixed = new THREE.Group();
    this.fixed.name = "fixed";
    this.fixed.add(buildBase(M));
    this.fixed.add(buildPillars(M));
    this.fixed.add(buildPost(M));
    this.fixed.add(buildPlates(M));
    this.fixed.add(buildDome(M));
    this.fixed.add(buildOrbits(M, this.planets));
    this.root.add(this.fixed);


    // Moving parts.
    this.drive = buildDriveGroup(M, this.planets);
    this.root.add(this.drive);

    this.crank = buildCrankTrain(M);
    this.root.add(this.crank);

    this.tubes = this.planets.map((p) => {
      const g = buildTubeGroup(M, p);
      this.root.add(g);
      return g;
    });

    this.sun = buildSun(M);
    this.root.add(this.sun);

    // The frame also uses materials that moving parts share (the pillars are
    // brassTurned like the tubes, the screws are steelDark like the crank pin),
    // so those meshes get their own clipped copies instead of the shared ones.
    const clipCache = new Map();
    this.root.traverse((o) => {
      if (!o.isMesh || !FRAME_PART.test(o.name)) return;
      o.material = clippedCopy(clipCache, o.material, this.sectionPlane);
    });

    // Trace bookkeeping: every mesh that belongs to a planet, with its material
    // and a semi-transparent stand-in used while another planet is traced.
    this.traceMeshes = [];
    this.root.traverse((o) => {
      if (o.isMesh && o.userData.trace) this.traceMeshes.push(o);
    });
    this.traceKey = null;
    this.dimCache = new Map();
    this.hiCache = new Map();
    this.sunBaseY = this.sun.position.y;
  }

  /** The only mechanism input (SPEC.md 2). */
  setDriveAngle(a) {
    this.driveAngle = a;
    this.drive.rotation.y = -a;
    this.crank.rotation.x = a; // 1:1 bevel pair, matching surface speeds
    for (let i = 0; i < this.tubes.length; i++) {
      this.tubes[i].rotation.y = -tubeAngle(this.planets[i], a);
    }
  }

  /** t = 0 no cut, t = 1 half cut through the central axis. */
  setSection(t) {
    const k = Math.min(1, Math.max(0, t));
    this.sectionPlane.constant = SECTION_FAR + (SECTION_NEAR - SECTION_FAR) * k;
    this.sectionT = k;
  }

  /** Sun shimmer: cosmetic, allowed to use real time (SPEC.md 5). */
  updateShimmer(time) {
    const m = this.M.sun;
    m.emissiveIntensity = 0.34 + 0.05 * Math.sin(time * 1.7) + 0.02 * Math.sin(time * 4.3);
    this.sun.rotation.y = time * 0.06;
    this.sun.rotation.z = Math.sin(time * 0.31) * 0.02;
  }

  planetWorldPosition(key, out = new THREE.Vector3()) {
    const p = this.planets.find((q) => q.key === key);
    const v = planetPosition(p, this.driveAngle ?? 0);
    return out.set(v.x, v.y, v.z);
  }

  /** Highlight one planet's parts, dim the rest (SPEC.md 7). */
  setTrace(key) {
    this.traceKey = key;
    for (const m of this.traceMeshes) {
      if (!key) {
        m.material = m.userData.mat;
        continue;
      }
      if (m.userData.trace === key) {
        let hi = this.hiCache.get(m.userData.mat);
        if (!hi) {
          hi = hiVariant(m.userData.mat);
          this.hiCache.set(m.userData.mat, hi);
        }
        m.material = hi;
      } else {
        let dim = this.dimCache.get(m.userData.mat);
        if (!dim) {
          dim = dimVariant(m.userData.mat, m.userData.mat === this.M.brassRibbon ? 0.18 : 0.32);
          this.dimCache.set(m.userData.mat, dim);
        }
        m.material = dim;
      }
    }
  }

  /** Remember the original material of every traceable mesh. */
  freezeMaterials() {
    this.root.traverse((o) => {
      if (o.isMesh && o.userData.trace) o.userData.mat = o.material;
    });
  }
}