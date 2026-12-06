// Application: renderer, camera, controls, interface, and the render loop.
// The drive angle (src/mechanism.js) is the only animated mechanical value.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { makeMaterials } from './materials.js';
import { buildScene, updateMechanism } from './build.js';
import { LAYERS, STRUCT, readout, TWO_PI } from './mechanism.js';

const $ = (id) => document.getElementById(id);

// ---- Renderer / scene ------------------------------------------------------

const renderer = new THREE.WebGLRenderer({
  canvas: $('orrery-canvas'), antialias: true, powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.24;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0908);

// Generated studio environment so the brass has something to reflect
// (SPEC section 8). No downloaded assets: a dark warm room with a few
// small, dim soft-box panels — bright enough for crisp metal highlights,
// dark enough that the glass dome stays clear.
function makeStudioEnvironment() {
  const env = new THREE.Scene();
  const panel = (w, h, rgb, pos, lookAt) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(...rgb), side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(...pos);
    mesh.lookAt(...(lookAt || [0, 0, 0]));
    env.add(mesh);
  };
  // enclosing room, very dark warm brown
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(24, 14, 24),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.13, 0.10, 0.07), side: THREE.BackSide,
    }));
  env.add(room);
  // warm key soft-box, high right
  panel(5, 3.2, [8.0, 6.4, 4.4], [5, 7.6, 1.5]);
  // cool fill, low left
  panel(4.5, 3.0, [1.2, 1.45, 1.9], [-7, 2.5, -2]);
  // narrow warm rim strip behind
  panel(9, 1.2, [3.2, 2.4, 1.4], [0, 4.5, -8]);
  // faint bounce from below
  panel(10, 10, [0.35, 0.26, 0.18], [0, -3, 0], [0, 10, 0]);
  return env;
}
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(makeStudioEnvironment(), 0.06).texture;
scene.environmentIntensity = 1.0;

// Natural lens, about 40 mm equivalent on full frame.
const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.1, 120);
// Default view shows the whole base and dome (SPEC section 7): fit a
// bounding sphere (the model fits inside radius ~5.0 around the orbit
// target) into the tighter of the vertical and horizontal field of view.
const MODEL_FIT_R = 5.0;
function defaultCameraDistance() {
  const halfV = THREE.MathUtils.degToRad(camera.fov) / 2;
  const halfH = Math.atan(Math.tan(halfV) * camera.aspect);
  return THREE.MathUtils.clamp(MODEL_FIT_R / Math.sin(Math.min(halfV, halfH)), 12, 44);
}
// Classic three-quarter viewing angle from the +X+Z quadrant, polar ~1.31.
const DEFAULT_DIR = new THREE.Vector3(7.6, 4.7 - 1.45, 9.8).normalize();
camera.position.set(0, 1.45, 0).addScaledVector(DEFAULT_DIR, defaultCameraDistance());

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.45, 0);
// Hand edit: the OrbitControls constructor already aimed the camera at
// its default target (0,0,0); re-aim at the real target now, or the first drag makes the view jump.
controls.update();
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.enablePan = false;
controls.enableZoom = false;        // replaced by the smooth zoom below
controls.minDistance = 2.6;         // raised every frame to keep the camera outside the dome
controls.maxDistance = 45;
// Keep the camera from sinking to grazing angles: at very low angles the
// glass dome shows strong horizontal banding artefacts. 1.33 rad still
// leaves the camera well above the base, and the default view (polar
// ~1.31) shows the whole base and dome.
controls.maxPolarAngle = 1.33;
controls.rotateSpeed = 0.55;

// Lights: soft studio key with contact shadows, cool fill, warm sun point.
const key = new THREE.DirectionalLight(0xfff1dd, 2.6);
key.position.set(7, 12, 5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -6.5; key.shadow.camera.right = 6.5;
key.shadow.camera.top = 6.5; key.shadow.camera.bottom = -6.5;
key.shadow.camera.near = 2; key.shadow.camera.far = 32;
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.02;
scene.add(key);
const fill = new THREE.DirectionalLight(0xbfc8d8, 0.7);
fill.position.set(-8, 6, -7);
scene.add(fill);
const sunLight = new THREE.PointLight(0xffb050, 5, 9, 2);
sunLight.position.set(0, STRUCT.orbitY, 0);
scene.add(sunLight);

// ---- Build the orrery -------------------------------------------------------

const mats = makeMaterials();
const api = buildScene(mats);
scene.add(api.root);

// Section cutting plane: vertical plane normal to Z; slides from outside the
// model (no cut) to the central axis (half cut). Applied only to the dome,
// plates and gears -- never to the tubes, crank, input shaft or drive shaft.
const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 4.5);

// Give every traceable / clipped mesh its own material, remembering the
// original transparency settings so dimming can be reversed cleanly.
for (const mesh of api.trace) {
  mesh.material = mesh.material.clone();
  const m = mesh.material;
  m.userData.base = {
    transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite,
  };
  if (mesh.userData.clip) {
    m.clippingPlanes = [clipPlane];
    m.clipShadows = true;
  }
}
for (const mesh of api.clips) {
  if (mesh.userData.traceLayer !== undefined) continue; // already handled
  mesh.material = mesh.material.clone();
  mesh.material.clippingPlanes = [clipPlane];
  mesh.material.clipShadows = true;
}

// ---- State -------------------------------------------------------------------

const state = {
  driveAngle: 0,
  playing: true,
  direction: 1,
  blend: 0,             // eased play/pause blend
  speed: STRUCT.speedDefault,
  draggingCrank: false,
  wasPlaying: true,
  selected: -1,
  lastUserAction: -1e9,
};

// ---- Interface ----------------------------------------------------------------

const elPlay = $('orrery-play');
const elReverse = $('orrery-reverse');
const elSpeed = $('orrery-speed');
const elSection = $('orrery-section');
const elReadout = $('orrery-readout');
const elLabel = $('orrery-label');
const elSpeedVal = $('orrery-speed-val');

// Speed slider: logarithmic 0.25x .. 32x (factor 128 across the track).
const sliderToSpeed = (v) => STRUCT.speedMin * Math.pow(STRUCT.speedMax / STRUCT.speedMin, v);
elSpeed.value = String(Math.log(STRUCT.speedDefault / STRUCT.speedMin) /
  Math.log(STRUCT.speedMax / STRUCT.speedMin));
state.speed = sliderToSpeed(Number(elSpeed.value));
const showSpeed = () => { elSpeedVal.textContent = state.speed.toFixed(state.speed < 10 ? 1 : 0) + '\u00d7'; };
showSpeed();
elSpeed.addEventListener('input', () => {
  state.speed = sliderToSpeed(Number(elSpeed.value));
  showSpeed();
  touch();
});

elPlay.addEventListener('click', () => {
  state.playing = !state.playing;
  elPlay.textContent = state.playing ? 'Pause' : 'Play';
  touch();
});
elReverse.addEventListener('click', () => {
  state.direction *= -1;
  elReverse.classList.toggle('active', state.direction < 0);
  touch();
});
elSection.addEventListener('input', () => {
  const v = Number(elSection.value);
  clipPlane.constant = 4.5 * (1 - v);   // 4.5 = outside the model, 0 = half cut
  touch();
});

// ---- Minimisable control panel -----------------------------------------------
// On small screens the panel can hide behind a small tab; the choice is
// remembered between visits (localStorage, with a safe fallback).
const elPanel = $('orrery-panel');
const elMinimize = $('orrery-minimize');
const elPanelTab = $('orrery-panel-tab');
const PANEL_MIN_KEY = 'orrery-panel-minimised';

function setPanelMinimised(min) {
  elPanel.style.display = min ? 'none' : '';
  elPanelTab.style.display = min ? '' : 'none';
  try { localStorage.setItem(PANEL_MIN_KEY, min ? '1' : '0'); } catch (e) { /* storage unavailable */ }
}
elMinimize.addEventListener('click', () => { setPanelMinimised(true); touch(); });
elPanelTab.addEventListener('click', () => { setPanelMinimised(false); touch(); });
try {
  if (localStorage.getItem(PANEL_MIN_KEY) === '1') setPanelMinimised(true);
} catch (e) { /* storage unavailable: start with the panel open */ }

function touch() { state.lastUserAction = performance.now(); }
controls.addEventListener('change', touch);

// ---- Smooth zoom and dome keep-out ------------------------------------------
// SPEC section 7: ~10 % of the camera distance per wheel notch, smooth from
// the very first step, and the camera must never go inside the glass dome.
const DOME_KEEP_OUT = 4.55;         // dome radius 4.20 + a small margin
const _zoomVec = new THREE.Vector3();
let zoomTarget = camera.position.distanceTo(controls.target);

// Smallest orbit radius about the target that keeps |camera| >= DOME_KEEP_OUT,
// given the current orbit direction (zooming only changes the radius).
function minCamDistance() {
  const off = _zoomVec.copy(camera.position).sub(controls.target);
  const d = off.length();
  const dy = d > 1e-6 ? off.y / d : 0;
  const b = controls.target.y * dy;
  const c = DOME_KEEP_OUT * DOME_KEEP_OUT - controls.target.y * controls.target.y;
  const r = -b + Math.sqrt(Math.max(0, b * b + c));
  return Math.max(2.6, r);
}

renderer.domElement.addEventListener('wheel', (e) => {
  if (state.draggingCrank) return;
  e.preventDefault();
  let dy = e.deltaY;
  if (e.deltaMode === 1) dy *= 32;                    // delta in lines
  else if (e.deltaMode === 2) dy *= window.innerHeight; // delta in pages
  // one mouse notch (|deltaY| = 100) = one 10 % step; trackpad / ctrlKey
  // pinch deltas are small and glide continuously.
  const notches = THREE.MathUtils.clamp(dy / 100, -1.5, 1.5);
  zoomTarget = THREE.MathUtils.clamp(
    zoomTarget * Math.pow(0.9, -notches), controls.minDistance, controls.maxDistance);
  touch();
}, { passive: false });

function gcd(a, b) { while (b) { [a, b] = [b, a % b]; } return a; }

function selectPlanet(i) {
  state.selected = i;
  for (const mesh of api.trace) {
    const m = mesh.material;
    const base = m.userData.base;
    const dim = i >= 0 && mesh.userData.traceLayer !== i;
    m.transparent = dim ? true : base.transparent;
    m.opacity = dim ? 0.24 : base.opacity;
    m.depthWrite = dim ? false : base.depthWrite;
    m.needsUpdate = true;
    if (m.emissive) {
      const hot = i >= 0 && mesh.userData.traceLayer === i;
      m.emissive.setHex(hot ? 0x5a3c10 : 0x000000);
      m.emissiveIntensity = hot ? 0.5 : 1;
    }
  }
  if (i >= 0) {
    const L = LAYERS[i];
    const g = gcd(L.driveTeeth, L.tubeTeeth);
    elLabel.innerHTML =
      `<strong>${L.planet}</strong><br>` +
      `gears ${L.driveTeeth} : ${L.tubeTeeth} &middot; ratio ${L.driveTeeth / g} : ${L.tubeTeeth / g}<br>` +
      `orbital period ${L.periodDays.toLocaleString('en-US')} days`;
    elLabel.style.display = 'block';
  } else {
    elLabel.style.display = 'none';
  }
}

// ---- Picking -------------------------------------------------------------------

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downPos = null;
let crankStartAngle = 0, crankStartDrive = 0;
let crankPrevAngle = 0, crankAccum = 0;
const dragPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 3.70); // x = -3.70
const dragPoint = new THREE.Vector3();

function setPointer(e) {
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
}

function crankPointerAngle(e) {
  setPointer(e);
  raycaster.setFromCamera(pointer, camera);
  if (!raycaster.ray.intersectPlane(dragPlane, dragPoint)) return null;
  return Math.atan2(dragPoint.z, dragPoint.y - 0.30);
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  downPos = [e.clientX, e.clientY];
  setPointer(e);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObject(api.crankPick, false);
  if (hits.length > 0) {
    const a = crankPointerAngle(e);
    if (a !== null) {
      state.draggingCrank = true;
      state.wasPlaying = state.playing;
      state.playing = false;
      elPlay.textContent = 'Play';
      crankStartAngle = a;
      crankPrevAngle = a;
      crankAccum = 0;
      crankStartDrive = state.driveAngle;
      controls.enabled = false;
      renderer.domElement.setPointerCapture(e.pointerId);
    }
  }
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if (!state.draggingCrank) return;
  const a = crankPointerAngle(e);
  if (a !== null) {
    // unwrap the pointer angle against the previous position and accumulate,
    // so the handle never jumps when the drag crosses +/- PI.
    let d = a - crankPrevAngle;
    while (d > Math.PI) d -= TWO_PI;
    while (d < -Math.PI) d += TWO_PI;
    crankPrevAngle += d;
    crankAccum += d;
    // The pointer angle measures exactly the crank's rotation about X
    // (crank rotation.x = -driveAngle), so the handle follows the pointer
    // directly, like a real crank.
    state.driveAngle = crankStartDrive - crankAccum;
    touch();
  }
});

function endPointer(e) {
  if (state.draggingCrank) {
    state.draggingCrank = false;
    controls.enabled = true;
    if (state.wasPlaying) {
      state.playing = true;
      elPlay.textContent = 'Pause';
    }
    return;
  }
  if (!downPos) return;
  const moved = Math.hypot(e.clientX - downPos[0], e.clientY - downPos[1]);
  downPos = null;
  if (moved > 6) return; // it was a drag, not a click
  setPointer(e);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(api.pickTargets, false);
  selectPlanet(hits.length > 0 ? hits[0].object.userData.planetIndex : -1);
  touch();
}
renderer.domElement.addEventListener('pointerup', endPointer);
renderer.domElement.addEventListener('pointercancel', () => {
  if (state.draggingCrank) endPointer({});
  downPos = null;
});

// ---- Resize -------------------------------------------------------------------

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  composer.setSize(window.innerWidth, window.innerHeight);
  touch();
});

// ---- Label follow ----------------------------------------------------------------

const labelPos = new THREE.Vector3();
function updateLabel() {
  if (state.selected < 0) return;
  api.planets[state.selected].getWorldPosition(labelPos);
  labelPos.project(camera);
  if (labelPos.z > 1) { elLabel.style.display = 'none'; return; }
  elLabel.style.display = 'block';
  const x = (labelPos.x * 0.5 + 0.5) * window.innerWidth;
  const y = (-labelPos.y * 0.5 + 0.5) * window.innerHeight;
  elLabel.style.left = Math.round(x + 18) + 'px';
  elLabel.style.top = Math.round(y - 18) + 'px';
}

// ---- Post-processing: ground-truth ambient occlusion ------------------------

const composer = new EffectComposer(renderer);
composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
composer.addPass(new RenderPass(scene, camera));
const gtao = new GTAOPass(scene, camera, window.innerWidth, window.innerHeight);
gtao.output = GTAOPass.OUTPUT.Default;
gtao.updateGtaoMaterial({
  radius: 0.14,
  distanceExposure: 0.35,
  thickness: 0.6,
  scale: 1.0,
  samples: 16,
  distanceFallOff: 1.0,
  screenSpaceRadius: false,
});
gtao.blendIntensity = 0.9;
// GTAOPass renders its normal/depth pre-pass with an override material that
// ignores per-mesh clipping planes, so clipped plates/gears/dome would cast
// phantom ambient occlusion onto the base. Share the section plane with the
// override material so the AO pre-pass cuts exactly like the colour pass.
gtao.normalMaterial.clippingPlanes = [clipPlane];
// The sun glow is an additive sprite; in the AO pre-pass the override
// material drops sprite billboarding, so its quad would occlude as a
// phantom vertical plane. Exclude it from the pre-pass entirely.
{
  const renderOverride = gtao._renderOverride.bind(gtao);
  gtao._renderOverride = (...args) => {
    api.sunGlow.visible = false;
    try { renderOverride(...args); } finally { api.sunGlow.visible = true; }
  };
}
composer.addPass(gtao);
composer.addPass(new OutputPass());

// ---- Render loop --------------------------------------------------------------------

let prev = performance.now();
let lastRender = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - prev) / 1000);
  prev = now;

  // Ease play/pause in and out; the crank is dragged with a little weight.
  const target = state.playing && !state.draggingCrank ? 1 : 0;
  state.blend += (target - state.blend) * Math.min(1, dt * 3.2);
  if (Math.abs(target - state.blend) < 0.002) state.blend = target;

  if (!state.draggingCrank && state.blend > 0) {
    state.driveAngle += STRUCT.driveRate * state.speed * state.direction * state.blend * dt;
  }

  // Smooth zoom: glide the camera distance towards zoomTarget (about 10 %
  // per wheel notch), and keep the camera outside the glass dome.
  const minD = minCamDistance();
  controls.minDistance = minD;
  if (zoomTarget < minD) zoomTarget = minD;
  const off = _zoomVec.copy(camera.position).sub(controls.target);
  const camDist = off.length();
  if (Math.abs(zoomTarget - camDist) > 0.002) {
    const nd = camDist + (zoomTarget - camDist) * Math.min(1, dt * 9);
    camera.position.copy(controls.target).addScaledVector(off.multiplyScalar(1 / camDist), nd);
    touch(); // keep rendering at full rate while gliding
  }

  // Render only what is needed: full rate while moving or interacting,
  // a few frames per second when idle (the sun surface still shimmers).
  const interacting = controls.enabled &&
    (now - state.lastUserAction < 500 || state.blend > 0 || state.draggingCrank);
  const idleDue = now - lastRender > 240;
  if (!interacting && !idleDue) return;

  updateMechanism(api, state.driveAngle);

  // Cosmetic sun shimmer (real time; does not drive any mechanism value).
  const t = now / 1000;
  api.sun.rotation.y += dt * 0.05;
  api.sun.material.emissiveIntensity =
    0.55 + 0.07 * Math.sin(t * 2.3) + 0.045 * Math.sin(t * 5.7 + 1.3);
  api.sunGlow.material.opacity = 0.85 + 0.08 * Math.sin(t * 2.3 + 0.6);

  const r = readout(state.driveAngle);
  // Hand edit: two rows instead of one long line, so the panel can be narrower
  elReadout.innerHTML =
    `<span>drive shaft</span><strong>${r.turns.toFixed(3)}</strong><span>turns</span>` +
    `<span>elapsed</span><strong>${r.earthYears.toFixed(3)}</strong><span>Earth years</span>`;

  composer.render();
  updateLabel();
  lastRender = now;
}
requestAnimationFrame(frame);
// Debug handle (used by automated screenshots; harmless in normal use).
window.orrery = {
  api, camera, controls, state, scene, selectPlanet, clipPlane, renderer, gtao, composer,
  setZoom: (v) => { zoomTarget = v; },
};
