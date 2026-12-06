// Interface wiring (SPEC.md 7): play, reverse, speed, section, readout,
// click-to-trace with a label that follows the planet, and crank dragging.
import * as THREE from "../vendor/three/build/three.module.js";
import {
  SPEED_MIN, SPEED_MAX, DRIVE_RATE, readout, sliderFromSpeed, speedFromSlider,
} from "./mechanism.js";
import { STRUCTURE } from "./mechanism.js";

const $ = (id) => document.getElementById(id);

function fmtPeriod(days) {
  if (days < 1000) return `${days.toFixed(2)} days`;
  return `${days.toLocaleString("en-US", { maximumFractionDigits: 0 })} days (${(days / 365.256).toFixed(2)} yr)`;
}

export function createUI({ canvas, camera, rig, state, orbit }) {
  const playBtn = $("orrery-play");
  const revBtn = $("orrery-reverse");
  const speedIn = $("orrery-speed");
  const speedOut = $("orrery-speed-out");
  const sectionIn = $("orrery-section");
  const sectionOut = $("orrery-section-out");
  const turnsEl = $("orrery-turns");
  const yearsEl = $("orrery-years");
  const labelEl = $("orrery-label");

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pivot = new THREE.Vector3(STRUCTURE.crankInputEndX, STRUCTURE.crankInputY, 0);
  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();

  // Pickable geometry: the six planets, and the crank knob plus its arm.
  const planetMeshes = [];
  const crankMeshes = [];
  rig.root.traverse((o) => {
    if (!o.isMesh) return;
    if (/^planet-/.test(o.name)) planetMeshes.push(o);
    if (/crank-(knob|pin)|input-shaft/.test(o.name)) crankMeshes.push(o);
  });

  let labelPlanet = null;
  let drag = null;
  let dirty = true;
  const down = { x: 0, y: 0, moved: 0 };

  function setNdc(e) {
    const r = canvas.getBoundingClientRect();
    ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  }

  function hit(list) {
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(list, false);
    return hits.length ? hits[0] : null;
  }

  function project(v) {
    tmp.copy(v).project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: (tmp.x * 0.5 + 0.5) * r.width, y: (-tmp.y * 0.5 + 0.5) * r.height, z: tmp.z };
  }

  /* ------------------------------------------------------------- controls */

  function syncPlay() {
    playBtn.textContent = state.playing ? "Pause" : "Play";
    playBtn.setAttribute("aria-pressed", String(state.playing));
    revBtn.setAttribute("aria-pressed", String(state.direction < 0));
    revBtn.textContent = state.direction < 0 ? "Forward" : "Reverse";
    dirty = true;
  }

  playBtn.addEventListener("click", () => {
    state.playing = !state.playing;
    syncPlay();
  });
  revBtn.addEventListener("click", () => {
    state.direction *= -1;
    syncPlay();
  });

  speedIn.value = String(sliderFromSpeed(state.speed));
  function syncSpeed() {
    state.speed = speedFromSlider(Number(speedIn.value));
    speedOut.textContent = `${state.speed < 10 ? state.speed.toFixed(2) : state.speed.toFixed(1)}×`;
    dirty = true;
  }
  speedIn.addEventListener("input", syncSpeed);
  syncSpeed();

  function syncSection() {
    const t = Number(sectionIn.value);
    rig.setSection(t);
    sectionOut.textContent = t <= 0.001 ? "off" : `${Math.round(t * 100)}%`;
    dirty = true;
  }
  sectionIn.addEventListener("input", syncSection);
  syncSection();
  syncPlay();

  /* --------------------------------------------------------- crank drag */

  function screenAngleAround(p, q) {
    return Math.atan2(-(q.y - p.y), q.x - p.x);
  }

  function crankKnob() {
    return rig.crank.children.find((c) => c.name === "crank-knob");
  }

  /**
   * The knob's geometry is baked into its vertices, so the object origin sits on
   * the crank axis and tells us nothing. Use the bounding-box centre instead.
   */
  function knobWorld(out) {
    const knob = crankKnob();
    if (!knob.geometry.boundingBox) knob.geometry.computeBoundingBox();
    knob.geometry.boundingBox.getCenter(out);
    return knob.localToWorld(out);
  }

  function beginCrankDrag(e) {
    const knob = crankKnob();
    const p0 = project(pivot);
    const saved = rig.crank.rotation.x;
    knobWorld(tmp2);
    const k0 = project(tmp2);
    // Which way does the screen angle run for a positive crank angle?
    rig.crank.rotation.x = saved + 0.05;
    rig.crank.updateMatrixWorld(true);
    knobWorld(tmp2);
    const k1 = project(tmp2);
    rig.crank.rotation.x = saved;
    rig.crank.updateMatrixWorld(true);
    const s = Math.sign(screenAngleAround(p0, k1) - screenAngleAround(p0, k0)) || 1;
    const r = canvas.getBoundingClientRect();
    drag = {
      kind: "crank",
      pointerId: e.pointerId,
      angle: screenAngleAround(p0, { x: e.clientX - r.left, y: e.clientY - r.top }),
      sweep: 0,
      s,
      base: state.driveAngle,
      wasPlaying: state.playing,
      x: e.clientX,
      y: e.clientY,
    };
    state.playing = false;
    state.crankDragging = true;
    state.crankTarget = state.driveAngle;
    if (orbit) orbit.enabled = false;
    syncPlay();
    canvas.classList.add("dragging");
  }

  function moveCrankDrag(e) {
    // Track the pointer, not the knob: the knob only moves once the drive angle
    // changes, so measuring its own angle would be circular and would never move.
    const p0 = project(pivot);
    const r = canvas.getBoundingClientRect();
    const a = screenAngleAround(p0, { x: e.clientX - r.left, y: e.clientY - r.top });
    // Accumulate the sweep instead of differencing two raw atan2 readings: once
    // the pointer crosses the +/-pi seam the difference flips by a whole turn,
    // which would snap the crank back to where the drag began.
    let da = a - drag.angle;
    if (da > Math.PI) da -= 2 * Math.PI;
    else if (da < -Math.PI) da += 2 * Math.PI;
    drag.angle = a;
    drag.sweep += da;
    state.crankTarget = drag.base + drag.sweep * drag.s;
    dirty = true;
  }

  function endCrankDrag() {
    state.crankDragging = false;
    state.crankSettling = true; // let the drive angle catch up with the knob
    state.playing = drag && drag.wasPlaying;
    drag = null;
    syncPlay();
    canvas.classList.remove("dragging");
  }

  /* -------------------------------------------------------------- picking */

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    setNdc(e);
    down.x = e.clientX;
    down.y = e.clientY;
    down.moved = 0;
    if (hit(crankMeshes)) beginCrankDrag(e);
  }, { capture: true });

  canvas.addEventListener("pointermove", (e) => {
    setNdc(e);
    if (drag && drag.kind === "crank") {
      moveCrankDrag(e);
      return;
    }
    const over = hit(crankMeshes) ? "crank" : "";
    if (canvas.dataset.hover !== over) {
      canvas.dataset.hover = over;
      canvas.classList.toggle("crank", over === "crank");
    }
  });

  const endPointer = (e) => {
    if (drag && drag.kind === "crank") {
      endCrankDrag();
      if (orbit) orbit.enabled = true;
      return;
    }
    if (!e || e.type !== "pointerup") return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
    setNdc(e);
    const h = hit(planetMeshes);
    const key = h ? h.object.userData.trace : null;
    if (key !== state.traceKey) {
      state.traceKey = key;
      rig.setTrace(key);
      labelPlanet = key ? rig.planets.find((p) => p.key === key) : null;
      if (labelPlanet) {
        const ratio = labelPlanet.driveTeeth / labelPlanet.tubeTeeth;
        labelEl.innerHTML =
          `<div class="nm">${labelPlanet.name}</div>`
          + `<div class="ln"><span>Gear pair</span><b>${labelPlanet.driveTeeth} : ${labelPlanet.tubeTeeth}</b></div>`
          + `<div class="ln"><span>Ratio</span><b>${ratio.toFixed(2)} : 1</b></div>`
          + `<div class="ln"><span>Orbit</span><b>${fmtPeriod(labelPlanet.periodDays)}</b></div>`;
        labelEl.hidden = false;
      } else {
        labelEl.hidden = true;
      }
      dirty = true;
    }
  };
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);

  /* -------------------------------------------------------------- update */

  function update() {
    const r = readout(state.driveAngle);
    turnsEl.textContent = r.turns.toFixed(3);
    yearsEl.textContent = r.earthYears.toFixed(3);

    if (labelPlanet && !labelEl.hidden) {
      rig.planetWorldPosition(labelPlanet.key, tmp);
      const p = project(tmp);
      if (p.z > 1) {
        labelEl.style.opacity = "0";
      } else {
        labelEl.style.opacity = "1";
        labelEl.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -140%)`;
      }
    }
  }

  return {
    update,
    get dirty() { return dirty; },
    clearDirty() { dirty = false; },
    get dragging() { return !!drag; },
  };
}

export { SPEED_MIN, SPEED_MAX, DRIVE_RATE };