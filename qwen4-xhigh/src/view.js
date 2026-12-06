// Renderer, camera, orbit/zoom controls and the post-processing chain.
import * as THREE from "../vendor/three/build/three.module.js";
import { EffectComposer } from "../vendor/three/postprocessing/EffectComposer.js";
import { RenderPass } from "../vendor/three/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "../vendor/three/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "../vendor/three/postprocessing/OutputPass.js";
import { GTAOPass } from "../vendor/three/postprocessing/GTAOPass.js";
import { STRUCTURE } from "./mechanism.js";

const DEG = Math.PI / 180;
export const ELEVATION_MIN = 7 * DEG;
export const ELEVATION_MAX = 82 * DEG;
export const RADIUS_MIN = 5.4;
export const RADIUS_MAX = 24;
/** Distance that frames the whole base and dome with the default lens. */
export const DEFAULT_RADIUS = 13.4;

/**
 * SPEC.md 8 asks for a natural lens of about 35 to 50 mm equivalent. A
 * PerspectiveCamera's fov is vertical, so on a wide window the horizontal
 * field opens up and the lens gets wider than the spec allows. The horizontal
 * field is therefore pinned here to a 36 mm full-frame sensor with a 42 mm
 * lens, and the vertical fov is derived from the window aspect.
 */
export const LENS_FOCAL_MM = 40;
export const SENSOR_WIDTH_MM = 36;
const MAX_VERTICAL_FOV = 52; // degrees: a very tall window must not fisheye

/** Set the camera's vertical fov for a 42 mm equivalent at this aspect. */
export function applyLens(camera, aspect) {
  const halfH = Math.atan2(SENSOR_WIDTH_MM / 2, LENS_FOCAL_MM);
  const halfV = Math.min(
    Math.atan(Math.tan(halfH) / Math.max(aspect, 0.6)),
    (MAX_VERTICAL_FOV / 2) * DEG,
  );
  camera.fov = (2 * halfV) / DEG;
  camera.updateProjectionMatrix();
  return camera.fov;
}

/**
 * Points on the silhouette of the whole machine: the base rim top and bottom
 * and the dome apex. Used to pick a default distance that shows all of it.
 */
export function framingPoints(out = []) {
  out.length = 0;
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    out.push(new THREE.Vector3(4.35 * c, 0, 4.35 * s));
    out.push(new THREE.Vector3(4.35 * c, -0.35, 4.35 * s));
  }
  out.push(new THREE.Vector3(0, STRUCTURE.dome.radius, 0));
  return out;
}

/**
 * Distance at which every silhouette point lands inside |NDC| <= fill.
 * Iterative because perspective makes the near side of the base project
 * further out than the far side.
 */
export function fitRadius(camera, orbit, points, fill = 0.88) {
  const m = new THREE.Matrix4();
  const q = new THREE.Vector3();
  const worstAt = (d) => {
    orbit.radius = orbit.radiusT = d;
    orbit.apply(1);
    camera.updateMatrixWorld(true);
    m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    let worst = 0;
    for (const p of points) {
      q.copy(p).applyMatrix4(m);
      worst = Math.max(worst, Math.abs(q.x), Math.abs(q.y));
    }
    return worst;
  };
  const clamp = (v) => Math.min(RADIUS_MAX, Math.max(RADIUS_MIN, v));
  let d = clamp(orbit.radius);
  for (let i = 0; i < 18; i++) {
    const worst = worstAt(d);
    const next = clamp(d * (worst / fill));
    if (Math.abs(next - d) < 0.005) {
      d = next;
      break;
    }
    d = next;
  }
  return d;
}

/** Focal length this camera corresponds to, in mm equivalent. */
export function lensFocalMM(camera, aspect) {
  const halfV = Math.tan((camera.fov * DEG) / 2);
  const halfH = halfV * aspect;
  const diag = Math.hypot(SENSOR_WIDTH_MM, 24);
  return diag / 2 / Math.hypot(halfH, halfV);
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: false, alpha: false, powerPreference: "high-performance",
    stencil: false, depth: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.localClippingEnabled = true;
  return renderer;
}

/**
 * Orbit camera. Dragging right turns the orrery to the right (SPEC.md 7);
 * the wheel changes the distance by ~10 % per notch and trackpad pinch (which
 * macOS delivers as ctrlKey wheel events) at a comparable smooth rate.
 */
export class OrbitCamera {
  constructor(dom, camera, target = new THREE.Vector3(0, 1.45, 0)) {
    this.dom = dom;
    this.camera = camera;
    this.target = target.clone();
    this.az = 34 * DEG;
    this.el = 21 * DEG;
    this.radius = DEFAULT_RADIUS;
    this.azT = this.az;
    this.elT = this.el;
    this.radiusT = this.radius;
    this.dragging = false;
    this.enabled = true;
    this.userZoomed = false;
    this.lastX = 0;
    this.lastY = 0;
    this.moved = 0;
    this.onDragStart = null;
    this.onDragEnd = null;
    this.onChange = null;

    this._down = (e) => {
      if (!this.enabled || e.button !== 0) return;
      this.dragging = true;
      this.moved = 0;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      dom.setPointerCapture?.(e.pointerId);
      this.onDragStart?.(e);
    };
    this._move = (e) => {
      if (!this.dragging || !this.enabled) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.moved += Math.abs(dx) + Math.abs(dy);
      this.azT += dx * 0.0062;
      this.elT = Math.min(ELEVATION_MAX, Math.max(ELEVATION_MIN, this.elT + dy * 0.0045));
      this.onChange?.();
    };
    this._up = (e) => {
      if (!this.dragging) return;
      this.dragging = false;
      dom.releasePointerCapture?.(e.pointerId);
      this.onDragEnd?.(e);
    };
    this._wheel = (e) => {
      e.preventDefault();
      const d = Math.max(-120, Math.min(120, e.deltaY));
      if (e.ctrlKey) {
        // Trackpad pinch: smaller deltas, so a comparable but smoother rate.
        this.radiusT *= Math.exp(d * 0.0045);
      } else {
        const notches = e.deltaMode === 1 ? d / 3 : d / 100;
        this.radiusT *= Math.pow(1.1, Math.max(-3, Math.min(3, notches)));
      }
      this.radiusT = Math.min(RADIUS_MAX, Math.max(RADIUS_MIN, this.radiusT));
      this.userZoomed = true;
      this.onChange?.();
    };

    dom.addEventListener("pointerdown", this._down);
    dom.addEventListener("pointermove", this._move);
    dom.addEventListener("pointerup", this._up);
    dom.addEventListener("pointercancel", this._up);
    dom.addEventListener("wheel", this._wheel, { passive: false });
    this.apply(1);
  }

  /** Frame the whole base and dome (SPEC.md 7). */
  reset() {
    this.azT = 34 * DEG;
    this.elT = 21 * DEG;
    this.radiusT = 13.4;
    this.onChange?.();
  }

  apply(blend) {
    this.az += (this.azT - this.az) * blend;
    this.el += (this.elT - this.el) * blend;
    this.radius += (this.radiusT - this.radius) * blend;
    const ce = Math.cos(this.el);
    this.camera.position.set(
      this.target.x + this.radius * ce * Math.cos(this.az),
      this.target.y + this.radius * Math.sin(this.el),
      this.target.z + this.radius * ce * Math.sin(this.az),
    );
    this.camera.lookAt(this.target);
  }

  update(dt) {
    const blend = 1 - Math.exp(-dt * 11);
    const before = this.az + this.el + this.radius;
    this.apply(blend);
    const after = this.az + this.el + this.radius;
    if (Math.abs(after - before) > 1e-6) this.onChange?.();
  }

  get moving() {
    return Math.abs(this.azT - this.az) > 1e-4
      || Math.abs(this.elT - this.el) > 1e-4
      || Math.abs(this.radiusT - this.radius) > 1e-3;
  }

  dispose() {
    this.dom.removeEventListener("pointerdown", this._down);
    this.dom.removeEventListener("pointermove", this._move);
    this.dom.removeEventListener("pointerup", this._up);
    this.dom.removeEventListener("pointercancel", this._up);
    this.dom.removeEventListener("wheel", this._wheel);
  }
}

export function createComposer(renderer, scene, camera, size, { ao = true, bloom = true } = {}) {
  const dpr = renderer.getPixelRatio();
  const w = Math.max(1, Math.floor(size.width * dpr));
  const h = Math.max(1, Math.floor(size.height * dpr));
  const target = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    samples: 4,
    colorSpace: THREE.LinearSRGBColorSpace,
  });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(dpr);
  composer.addPass(new RenderPass(scene, camera));

  let gtao = null;
  if (ao) {
    gtao = new GTAOPass(scene, camera, w, h);
    gtao.output = GTAOPass.OUTPUT.Default;
    gtao.blendIntensity = 0.85;
    gtao.updateGtaoMaterial({
      radius: 0.28, distanceExponent: 1.6, thickness: 0.35, scale: 1.1,
      samples: 16, distanceFallOff: 1.0, screenSpaceRadius: false,
    });
    gtao.updatePdMaterial({ lumaPhi: 8, depthPhi: 2, normalPhi: 3, radius: 4, radiusExponent: 1, rings: 2, samples: 8 });
    composer.addPass(gtao);
  }

  let bloomPass = null;
  if (bloom) {
    bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.16, 0.7, 1.05);
    composer.addPass(bloomPass);
  }
  composer.addPass(new OutputPass());

  return {
    composer,
    gtao,
    bloomPass,
    setSize(width, height) {
      const d = renderer.getPixelRatio();
      composer.setPixelRatio(d);
      composer.setSize(width, height);
      const pw = Math.max(1, Math.floor(width * d));
      const ph = Math.max(1, Math.floor(height * d));
      if (gtao) gtao.setSize(pw, ph);
      if (bloomPass) bloomPass.setSize(pw, ph);
    },
    render() { composer.render(); },
    dispose() { composer.dispose?.(); },
  };
}