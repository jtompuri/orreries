// Bootstrap and the frame loop.
import * as THREE from "../vendor/three/build/three.module.js";
import { PLANETS, DRIVE_RATE, SPEED_DEFAULT } from "./mechanism.js";
import { buildMaterials, buildEnvironment } from "./materials.js";
import { Rig } from "./rig.js";
import { createRenderer, createComposer, OrbitCamera, applyLens, fitRadius, framingPoints } from "./view.js";
import { createUI } from "./ui.js";
import "./panel-toggle.js"; // hand edit
import { initGlassToggle } from "./glass-toggle.js"; // hand edit

const canvas = document.getElementById("orrery-canvas");
const boot = document.getElementById("orrery-boot");
const bootText = document.getElementById("orrery-boot-text");

function fail(message) {
  boot.classList.remove("gone");
  bootText.textContent = message;
}

if (!(window.WebGL2RenderingContext && document.createElement("canvas").getContext("webgl2"))) {
  fail("This page needs WebGL 2, which this browser does not provide.");
} else {
  main();
}

function main() {
  let renderer;
  try {
    renderer = createRenderer(canvas);
  } catch (err) {
    fail("Could not start WebGL: " + err.message);
    return;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04060a);
  scene.fog = null;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.25, 90);

  const M = buildMaterials(renderer);
  const lights = buildEnvironment(renderer, scene);
  const rig = new Rig(M);
  rig.freezeMaterials();
  scene.add(rig.root);

  const state = {
    playing: true,
    direction: 1,
    speed: SPEED_DEFAULT,
    driveAngle: 0,
    traceKey: null,
    crankDragging: false,
    crankSettling: false,
    crankTarget: 0,
  };
  rig.setDriveAngle(0);

  const size = { width: window.innerWidth, height: window.innerHeight };
  let post = null;
  const orbit = new OrbitCamera(canvas, camera);
  const ui = createUI({ canvas, camera, rig, state, orbit });

  function buildPost() {
    try {
      post = createComposer(renderer, scene, camera, size);
      post.setSize(size.width, size.height);
    } catch (err) {
      console.warn("post-processing unavailable, rendering directly:", err.message);
      post = null;
    }
  }
  buildPost();

  const FRAME_PTS = framingPoints();

  function resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    size.width = w;
    size.height = h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    applyLens(camera, camera.aspect);
    // Until the user zooms for themselves, keep the whole base and dome in
    // frame whatever the window shape is (SPEC.md 7).
    if (orbit && !orbit.userZoomed) {
      orbit.radius = orbit.radiusT = fitRadius(camera, orbit, FRAME_PTS);
    }
    if (post) post.setSize(w, h);
  }
  window.addEventListener("resize", resize);
  resize();

  let last = performance.now();
  let lastRender = -1e9;
  let first = true;
  // Play and pause ease in and out (SPEC.md 8). The drive angle is still the
  // only animated mechanical value; the blend just scales how fast it advances.
  let playBlend = state.playing ? 1 : 0;

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    // The crank chase uses the real elapsed time so that it still settles in
    // about the same wall-clock time when the frame rate drops.
    const dtRaw = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;

    const wantPlay = state.playing && !state.crankDragging ? 1 : 0;
    playBlend += (wantPlay - playBlend) * (1 - Math.exp(-dt / 0.16));
    if (wantPlay === 0 && playBlend < 0.002) playBlend = 0;
    if (wantPlay === 1 && playBlend > 0.998) playBlend = 1;

    // A crank has a little weight: the drive angle chases the knob instead of
    // snapping to it, so a fast flick settles over a few frames. The chase also
    // finishes after the knob is let go, so the crank never ends up behind it.
    // It only runs while the knob is being turned or is still catching up: a
    // target left over from an earlier drag must never hold the drive angle
    // still against auto-play, which would freeze the orrery at its start and
    // let the readout run backwards (SPEC.md 6 and 7).
    if (state.crankDragging || state.crankSettling) {
      const k = 1 - Math.exp(-dtRaw / 0.045);
      state.driveAngle += (state.crankTarget - state.driveAngle) * k;
      if (Math.abs(state.crankTarget - state.driveAngle) <= 1e-4) {
        state.driveAngle = state.crankTarget;
        state.crankSettling = false;
      }
      rig.setDriveAngle(state.driveAngle);
    } else if (playBlend > 0) {
      state.driveAngle += state.direction * DRIVE_RATE * state.speed * playBlend * dt;
      rig.setDriveAngle(state.driveAngle);
    }

    rig.updateShimmer(now / 1000);
    orbit.update(dt);
    ui.update();

    // Idle: the mechanism is paused and the camera has settled, so only the
    // sun's surface needs refreshing — a few frames per second, not 60.
    const idle = !state.crankDragging && playBlend === 0 && !orbit.moving && !ui.dragging;
    const interval = idle ? 125 : 0;
    if (first || now - lastRender >= interval) {
      lastRender = now;
      if (post) post.render();
      else renderer.render(scene, camera);
      ui.clearDirty();
      if (first) {
        first = false;
        boot.classList.add("gone");
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  initGlassToggle(scene); // hand edit: glass dome on/off

  // Expose a tiny handle for tests and debugging.
  window.__orrery = {
    THREE, renderer, scene, camera, rig, state, orbit, lights, PLANETS,
    get post() { return post; },
    setDriveAngle(a) { state.driveAngle = a; rig.setDriveAngle(a); },
    setPlaying(v) { state.playing = v; },
    setSpeed(v) { state.speed = v; },
    get frames() { return lastRender; },
  };
}