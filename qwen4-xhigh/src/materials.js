// Materials, procedural textures and the studio environment.
// Nothing is downloaded: every map is drawn on a canvas at start-up, so the
// page works with no network access (SPEC.md 1, 8).
import * as THREE from "../vendor/three/build/three.module.js";

/* ------------------------------------------------------------- canvas maps -- */

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(size, draw, { srgb = false, repeat = 1, aniso = 8 } = {}) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Dark lacquered wood, grain running across the tile. */
function woodGrain(seed = 7) {
  const r = rng(seed);
  return canvas(512, (g, s) => {
    g.fillStyle = "#8b5c33";
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 260; i++) {
      const y = r() * s;
      const w = 0.6 + r() * 3.4;
      const dark = r() < 0.55;
      g.strokeStyle = dark
        ? `rgba(52,30,15,${0.10 + r() * 0.30})`
        : `rgba(206,148,92,${0.05 + r() * 0.18})`;
      g.lineWidth = w;
      g.beginPath();
      let x = -10;
      g.moveTo(x, y);
      while (x < s + 10) {
        x += 24 + r() * 40;
        g.lineTo(x, y + (r() - 0.5) * 5);
      }
      g.stroke();
    }
    // a few knots
    for (let i = 0; i < 5; i++) {
      const x = r() * s;
      const y = r() * s;
      const rad = 4 + r() * 10;
      const grad = g.createRadialGradient(x, y, 0, x, y, rad * 2.4);
      grad.addColorStop(0, "rgba(40,22,10,0.55)");
      grad.addColorStop(1, "rgba(40,22,10,0)");
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, rad * 2.4, 0, Math.PI * 2);
      g.fill();
    }
  }, { srgb: true });
}

/** End grain: growth rings seen face on, for the base edge. */
function woodEndGrain(seed = 21) {
  const r = rng(seed);
  return canvas(512, (g, s) => {
    g.fillStyle = "#7d5230";
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) {
      const x = r() * s;
      g.strokeStyle = r() < 0.5
        ? `rgba(38,22,12,${0.12 + r() * 0.28})`
        : `rgba(198,142,88,${0.05 + r() * 0.16})`;
      g.lineWidth = 0.8 + r() * 3;
      g.beginPath();
      g.moveTo(x, 0);
      let y = 0;
      while (y < s) {
        y += 20 + r() * 30;
        g.lineTo(x + (r() - 0.5) * 6, y);
      }
      g.stroke();
    }
  }, { srgb: true });
}

/** Brushed metal roughness: fine streaks along U. */
function brushed(seed = 3) {
  const r = rng(seed);
  return canvas(512, (g, s) => {
    g.fillStyle = "#8a8a8a";
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) {
      const y = r() * s;
      const v = 110 + Math.floor(r() * 90);
      g.strokeStyle = `rgba(${v},${v},${v},${0.05 + r() * 0.25})`;
      g.lineWidth = 0.5 + r() * 1.6;
      g.beginPath();
      const x0 = r() * s;
      g.moveTo(x0, y);
      g.lineTo(x0 + 20 + r() * 200, y + (r() - 0.5) * 1.2);
      g.stroke();
    }
  });
}

/** Concentric turning marks, for hubs, collars and washers. */
function turned(seed = 11) {
  const r = rng(seed);
  return canvas(256, (g, s) => {
    g.fillStyle = "#808080";
    g.fillRect(0, 0, s, s);
    const cx = s / 2;
    for (let i = 0; i < 220; i++) {
      const rad = (i / 220) * s * 0.72;
      const v = 96 + Math.floor(r() * 80);
      g.strokeStyle = `rgba(${v},${v},${v},0.5)`;
      g.lineWidth = 0.6 + r() * 1.1;
      g.beginPath();
      g.arc(cx, cx, rad, 0, Math.PI * 2);
      g.stroke();
    }
  });
}

/** Faint mottled tarnish, used as a roughness variation on the gears. */
function tarnish(seed = 5) {
  const r = rng(seed);
  return canvas(256, (g, s) => {
    g.fillStyle = "#7d7d7d";
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 700; i++) {
      const x = r() * s;
      const y = r() * s;
      const rad = 3 + r() * 26;
      const v = 90 + Math.floor(r() * 90);
      const grad = g.createRadialGradient(x, y, 0, x, y, rad);
      grad.addColorStop(0, `rgba(${v},${v},${v},0.35)`);
      grad.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, rad, 0, Math.PI * 2);
      g.fill();
    }
  });
}

/** Painted enamel sphere: bands, blotches and a hint of cloud. */
function enamel(kind, seed = 31) {
  const r = rng(seed);
  return canvas(512, (g, s) => {
    const bands = {
      mercury: ["#8d8378", "#6f665c", "#a89d90", "#5c534a"],
      venus: ["#e8d3a8", "#d9b877", "#f2e4c4", "#c99f5f"],
      earth: ["#1d4f82", "#2f6fa8", "#3f7fb8", "#16406b"],
      mars: ["#b4552f", "#8f3f22", "#d0764a", "#7a3419"],
      jupiter: ["#d9b98c", "#b98d5f", "#efe0c4", "#a5714a"],
      saturn: ["#e6d3a3", "#cdb27c", "#f3e7c6", "#b99a63"],
    }[kind] || ["#cccccc", "#999999", "#eeeeee", "#777777"];
    g.fillStyle = bands[0];
    g.fillRect(0, 0, s, s);
    // latitude bands
    const nBands = kind === "jupiter" || kind === "saturn" ? 16 : 7;
    for (let i = 0; i < nBands; i++) {
      const y = (i / nBands) * s;
      const h = s / nBands;
      g.fillStyle = bands[1 + (i % (bands.length - 1))];
      g.globalAlpha = 0.35 + r() * 0.4;
      g.beginPath();
      g.moveTo(0, y);
      let x = 0;
      while (x < s) {
        x += 16 + r() * 40;
        g.lineTo(x, y + (r() - 0.5) * h * 0.5);
      }
      g.lineTo(s, y + h);
      g.lineTo(0, y + h);
      g.closePath();
      g.fill();
    }
    g.globalAlpha = 1;
    if (kind === "earth") {
      // painted continents and cloud
      for (let i = 0; i < 26; i++) {
        const x = r() * s;
        const y = s * 0.18 + r() * s * 0.64;
        g.fillStyle = r() < 0.72 ? "#4a7a3c" : "#6b8f45";
        g.globalAlpha = 0.85;
        g.beginPath();
        const pts = 7 + Math.floor(r() * 5);
        for (let k = 0; k <= pts; k++) {
          const a = (k / pts) * Math.PI * 2;
          const rad = 12 + r() * 34;
          const px = x + Math.cos(a) * rad * (1 + r() * 0.8);
          const py = y + Math.sin(a) * rad * 0.6;
          if (k === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
        g.fill();
      }
      g.globalAlpha = 0.5;
      for (let i = 0; i < 40; i++) {
        const x = r() * s;
        const y = r() * s;
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.ellipse(x, y, 10 + r() * 40, 4 + r() * 10, r() * 3, 0, Math.PI * 2);
        g.fill();
      }
    } else if (kind === "mars") {
      for (let i = 0; i < 40; i++) {
        g.fillStyle = `rgba(60,26,14,${0.1 + r() * 0.3})`;
        g.beginPath();
        g.ellipse(r() * s, r() * s, 8 + r() * 40, 5 + r() * 16, r() * 3, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = "rgba(240,236,230,0.75)";
      g.beginPath();
      g.ellipse(s * 0.5, s * 0.04, s * 0.3, s * 0.05, 0, 0, Math.PI * 2);
      g.fill();
    } else if (kind === "mercury") {
      for (let i = 0; i < 120; i++) {
        const x = r() * s;
        const y = r() * s;
        const rad = 2 + r() * 12;
        g.strokeStyle = `rgba(40,34,30,${0.15 + r() * 0.3})`;
        g.lineWidth = 1 + r() * 2;
        g.beginPath();
        g.arc(x, y, rad, 0, Math.PI * 2);
        g.stroke();
      }
    } else if (kind === "jupiter") {
      g.fillStyle = "rgba(176,72,44,0.85)";
      g.beginPath();
      g.ellipse(s * 0.66, s * 0.62, 42, 22, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "rgba(214,120,80,0.6)";
      g.beginPath();
      g.ellipse(s * 0.66, s * 0.62, 26, 13, 0, 0, Math.PI * 2);
      g.fill();
    } else {
      for (let i = 0; i < 60; i++) {
        g.fillStyle = `rgba(255,255,255,${0.04 + r() * 0.1})`;
        g.beginPath();
        g.ellipse(r() * s, r() * s, 20 + r() * 60, 3 + r() * 8, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalAlpha = 1;
  }, { srgb: true });
}

/** Gilded sun surface: soft granulation, used as colour and emissive map. */
function sunSurface(seed = 17) {
  const r = rng(seed);
  return canvas(512, (g, s) => {
    g.fillStyle = "#c8901f";
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) {
      const x = r() * s;
      const y = r() * s;
      const rad = 3 + r() * 22;
      const bright = r() < 0.5;
      const grad = g.createRadialGradient(x, y, 0, x, y, rad);
      grad.addColorStop(0, bright ? "rgba(255,226,150,0.30)" : "rgba(120,72,10,0.26)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, rad, 0, Math.PI * 2);
      g.fill();
    }
  }, { srgb: true });
}

/** Engraved maker's cartouche: dark lettering on brass, as a bump + colour map. */
function cartouche() {
  return canvas(512, (g, s) => {
    g.fillStyle = "#b08d3f";
    g.fillRect(0, 0, s, s);
    g.strokeStyle = "rgba(60,42,12,0.85)";
    g.lineWidth = 6;
    g.strokeRect(26, 96, s - 52, s - 192);
    g.lineWidth = 2;
    g.strokeRect(40, 110, s - 80, s - 220);
    g.fillStyle = "rgba(48,33,8,0.9)";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "600 54px Georgia, 'DejaVu Serif', serif";
    g.fillText("ORRERY", s / 2, s * 0.42);
    g.font = "400 30px Georgia, 'DejaVu Serif', serif";
    g.fillText("No. 144", s / 2, s * 0.58);
    g.font = "400 22px Georgia, 'DejaVu Serif', serif";
    g.fillText("LONDON", s / 2, s * 0.70);
  }, { srgb: true });
}

/* ------------------------------------------------------------- materials -- */

/**
 * True when the browser handed us a software rasteriser (headless Chromium,
 * SwiftShader, llvmpipe). Those cannot afford the extra full-scene pass that
 * `transmission` costs, so the dome falls back to a reflective shell.
 */
export function isSoftwareRenderer(renderer) {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
    return /swiftshader|llvmpipe|softpipe|software|microsoft basic/i.test(name);
  } catch {
    return false;
  }
}

export function buildMaterials(renderer) {
  const wood = woodGrain();
  const woodEnd = woodEndGrain();
  const brush = brushed();
  const turn = turned();
  const tar = tarnish();
  const sunMap = sunSurface();
  const cartoucheMap = cartouche();

  const brassBase = { color: 0xd8b263, metalness: 1.0, roughness: 0.18 };
  const M = {};

  M.brassPolished = new THREE.MeshStandardMaterial({
    ...brassBase, roughness: 0.13, roughnessMap: tar, envMapIntensity: 1.15,
  });
  M.brassGear = new THREE.MeshStandardMaterial({
    ...brassBase, color: 0xdcb96d, roughness: 0.16, roughnessMap: tar, envMapIntensity: 1.2,
  });
  M.brassBrushed = new THREE.MeshStandardMaterial({
    ...brassBase, color: 0xc9a559, roughness: 0.34, roughnessMap: brush, envMapIntensity: 0.95,
  });
  M.brassDark = new THREE.MeshStandardMaterial({
    ...brassBase, color: 0xa8843f, roughness: 0.42, roughnessMap: tar, envMapIntensity: 0.8,
  });
  M.brassTurned = new THREE.MeshStandardMaterial({
    ...brassBase, color: 0xd0aa5c, roughness: 0.26, roughnessMap: turn, envMapIntensity: 1.0,
  });
  M.brassRibbon = new THREE.MeshStandardMaterial({
    color: 0xe0c07a, metalness: 1.0, roughness: 0.25,
    transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false,
  });
  M.steel = new THREE.MeshStandardMaterial({
    color: 0x9aa0a6, metalness: 1.0, roughness: 0.28, roughnessMap: brush, envMapIntensity: 1.0,
  });
  M.steelDark = new THREE.MeshStandardMaterial({
    color: 0x6d7378, metalness: 1.0, roughness: 0.4, envMapIntensity: 0.8,
  });
  M.wood = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: wood, roughness: 0.36, metalness: 0.0, envMapIntensity: 0.8,
  });
  M.woodEdge = new THREE.MeshStandardMaterial({
    color: 0xf0e2d4, map: woodEnd, roughness: 0.42, metalness: 0.0, envMapIntensity: 0.6,
  });
  M.woodDark = new THREE.MeshStandardMaterial({
    color: 0x6b5647, map: wood, roughness: 0.5, metalness: 0.0, envMapIntensity: 0.4,
  });
  M.sun = new THREE.MeshStandardMaterial({
    color: 0xd8a343, map: sunMap, metalness: 1.0, roughness: 0.3,
    emissive: 0xff9d2e, emissiveMap: sunMap, emissiveIntensity: 0.34, envMapIntensity: 1.1,
  });
  M.cartouche = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: cartoucheMap, metalness: 1.0, roughness: 0.35,
    bumpMap: cartoucheMap, bumpScale: 0.6, envMapIntensity: 0.9,
  });
  // Glass dome: a reflective shell, not a refractive one. A real transmissive
  // material lenses the mechanism into a hot caustic at this scale, and it costs
  // a second full scene render per frame. Additive blending keeps the shell
  // invisible except for its reflections and Fresnel rim.
  // SPEC.md 8 asks for a physically based dome: transmission, refraction and
  // Fresnel reflections that strengthen towards the edge. MeshPhysicalMaterial
  // gives all three, but `transmission` renders the scene a second time, which
  // software rasterisers cannot afford — there the dome is a reflective shell.
  // `?dome=physical` / `?dome=shell` forces one of the two, which is how the
  // physically based dome is checked on a machine without a GPU.
  const forced = new URLSearchParams(location.search).get("dome");
  const software = forced ? forced === "shell" : renderer ? isSoftwareRenderer(renderer) : false;
  // DoubleSide, not FrontSide: from inside the dome the camera only ever meets
  // back faces, so a front-side shell vanishes completely and the machine looks
  // like it has no dome at all. Drawing both faces keeps the glass faintly
  // visible from within as well as from outside.
  M.glass = software
    ? new THREE.MeshPhysicalMaterial({
        color: 0x000000, metalness: 0, roughness: 0.05,
        transparent: true, opacity: 1.0, blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.6,
        clearcoat: 1.0, clearcoatRoughness: 0.05, specularIntensity: 1.0, ior: 1.5,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xffffff, metalness: 0, roughness: 0.03,
        transmission: 1.0, thickness: 0.06, ior: 1.5,
        transparent: true, opacity: 1.0,
        side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.0,
        specularIntensity: 1.0, clearcoat: 0.0,
      });
  M.planet = {};
  for (const kind of ["mercury", "venus", "earth", "mars", "jupiter", "saturn"]) {
    M.planet[kind] = new THREE.MeshStandardMaterial({
      map: enamel(kind), roughness: 0.55, metalness: 0.0, envMapIntensity: 0.7,
    });
  }
  M.ring = new THREE.MeshStandardMaterial({
    color: 0xd8bb78, metalness: 1.0, roughness: 0.3, side: THREE.DoubleSide,
    roughnessMap: turn, envMapIntensity: 1.0,
  });

  /** Semi-transparent stand-ins used while tracing one planet (SPEC.md 7). */
  M.dimmed = new Map();
  return M;
}

/** Dim variant of a material: same maps, lower opacity, all faces kept. */
export function dimVariant(mat, opacity = 0.22) {
  const d = mat.clone();
  d.transparent = true;
  d.opacity = opacity;
  d.depthWrite = true;
  d.side = THREE.FrontSide;
  return d;
}

/**
 * Traced-part variant: same material, lifted with a warm emissive so the
 * planet's own arm, tube, tube gear and drive gear read as "selected" while
 * everything else steps back.
 */
export function hiVariant(mat) {
  const h = mat.clone();
  h.emissive = new THREE.Color(0xffc46a);
  h.emissiveIntensity = 0.4;
  h.envMapIntensity = (mat.envMapIntensity ?? 1) * 1.25;
  return h;
}

/**
 * A small dark studio: a graded backdrop with three soft boxes. Built as an
 * equirectangular canvas so the reflections in the brass and the glass are
 * under our control (a bright room makes everything look washed out).
 */
function softBox(ctx, cx, cy, rx, ry, color, plateau = 0.6) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  const c = new THREE.Color(color);
  const rgb = `${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0}`;
  g.addColorStop(0, `rgba(${rgb},1)`);
  g.addColorStop(plateau, `rgba(${rgb},0.92)`);
  g.addColorStop(0.86, `rgba(${rgb},0.35)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(-1.2, -1.2, 2.4, 2.4);
  ctx.restore();
}

function studioEquirect() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext("2d");
  const w = 1024;
  const h = 512;
  {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, "#2a3040");
    g.addColorStop(0.34, "#39414f");
    g.addColorStop(0.5, "#4a5364");
    g.addColorStop(0.53, "#22262e");
    g.addColorStop(1.0, "#0a0c10");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Key soft box, cool fill, warm rim strip, and a low bounce card.
    softBox(ctx, w * 0.19, h * 0.19, w * 0.20, h * 0.20, 0xfff4e2, 0.95);
    softBox(ctx, w * 0.71, h * 0.27, w * 0.14, h * 0.14, 0xcfe0ff, 0.8);
    softBox(ctx, w * 0.45, h * 0.06, w * 0.30, h * 0.08, 0xffe6c0, 0.9);
    softBox(ctx, w * 0.93, h * 0.44, w * 0.13, h * 0.07, 0xa8bcd8, 0.7);
    softBox(ctx, w * 0.05, h * 0.40, w * 0.10, h * 0.10, 0xffd9a8, 0.6);
    softBox(ctx, w * 0.55, h * 0.36, w * 0.10, h * 0.06, 0xfff0d8, 0.55);
    // A dim band around the horizon gives the brass something to reflect.
    const band = ctx.createLinearGradient(0, h * 0.36, 0, h * 0.56);
    band.addColorStop(0, "rgba(150,168,196,0)");
    band.addColorStop(0.5, "rgba(150,168,196,0.30)");
    band.addColorStop(1, "rgba(150,168,196,0)");
    ctx.fillStyle = band;
    ctx.fillRect(0, h * 0.36, w, h * 0.2);
    // Warm bounce from the wooden base below, so the gear train is not a hole.
    const bounce = ctx.createLinearGradient(0, h * 0.55, 0, h * 0.85);
    bounce.addColorStop(0, "rgba(126,92,54,0.55)");
    bounce.addColorStop(1, "rgba(40,28,16,0.0)");
    ctx.fillStyle = bounce;
    ctx.fillRect(0, h * 0.55, w, h * 0.3);
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, h * 0.85, w, h * 0.15);
  }
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function buildEnvironment(renderer, scene) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const src = studioEquirect();
  const env = pmrem.fromEquirectangular(src).texture;
  scene.environment = env;
  scene.environmentIntensity = 1.6;
  src.dispose();
  pmrem.dispose();

  const key = new THREE.DirectionalLight(0xfff3e0, 2.4);
  key.position.set(6.5, 9.5, 5.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 2;
  key.shadow.camera.far = 26;
  const s = 6.2;
  key.shadow.camera.left = -s;
  key.shadow.camera.right = s;
  key.shadow.camera.top = s;
  key.shadow.camera.bottom = -s;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.012;
  key.shadow.radius = 2.2;
  // Half-strength shadows: the plates really do shade the gear train, but a
  // fully black train hides the machine the whole piece is about.
  key.shadow.intensity = 0.45;
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xcfe0ff, 0.8);
  fill.position.set(-7, 4, -6);
  scene.add(fill);

  // Bounce off the wooden base: without it the gear train reads as a hole.
  const hemi = new THREE.HemisphereLight(0x51607a, 0x3a2614, 0.65);
  scene.add(hemi);

  // Low rake from the front. The top plate shadows the whole gear train from
  // above, so this is the light that actually shows the machine off.
  const rake = new THREE.DirectionalLight(0xffe2b8, 1.5);
  rake.position.set(-3.5, 1.9, 8.5);
  scene.add(rake);

  const rim = new THREE.DirectionalLight(0xffd9a0, 0.5);
  rim.position.set(-2, 2.5, -8);
  scene.add(rim);

  const sunGlow = new THREE.PointLight(0xffb455, 0.7, 6, 2);
  sunGlow.position.set(0, 2.15, 0);
  scene.add(sunGlow);

  return { key, fill, rim, hemi, rake, sunGlow, env };
}