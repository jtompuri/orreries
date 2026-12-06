// Procedural canvas textures: wood grain, planet enamels, cartouche, glow,
// brushed / turned metal roughness maps. Everything is generated locally, so
// the page needs no network access and no downloaded assets.
import * as THREE from 'three';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function tex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Small deterministic noise helper.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---- Wood ---------------------------------------------------------------

// Dark lacquered wood, straight grain along U, for the base top.
export function woodTopTexture() {
  const [c, g] = canvas(1024, 1024);
  const rand = rng(77);
  g.fillStyle = '#4a2b12';
  g.fillRect(0, 0, 1024, 1024);
  // long grain streaks
  for (let i = 0; i < 260; i++) {
    const y = rand() * 1024;
    const w = 1 + rand() * 5;
    const l = 34 + rand() * 40;
    g.strokeStyle = `rgba(${l + 30},${l + 12},${l - 6},${0.25 + rand() * 0.4})`;
    g.lineWidth = w;
    g.beginPath();
    let yy = y;
    g.moveTo(-10, yy);
    for (let x = 0; x <= 1024; x += 64) {
      yy = y + Math.sin(x * 0.004 + i) * 6 + (rand() - 0.5) * 5;
      g.lineTo(x, yy);
    }
    g.stroke();
  }
  // a few darker cathedral figures: long, open-ended nested arcs that come
  // to a soft point, like flame-grain in plain-sawn wood. They must never
  // close into rings — closed circles read as fakes, not grain.
  for (let i = 0; i < 6; i++) {
    const cx = rand() * 1024, cy = rand() * 1024;
    const rot = (rand() - 0.5) * 0.4;           // slight tilt off the grain
    const len = 120 + rand() * 160;
    for (let k = 0; k < 5; k++) {
      g.strokeStyle = `rgba(24,12,4,${0.10 + rand() * 0.12})`;
      g.lineWidth = 1.5 + rand() * 2.5;
      g.beginPath();
      const rx = len * (1 - k * 0.15);
      const ry = 12 + k * 10;
      // open arc over the top of a very elongated ellipse, ends left
      // open where the surrounding straight grain takes over
      const a0 = Math.PI * (0.05 + rand() * 0.08);
      const a1 = Math.PI * (0.95 - rand() * 0.08);
      g.ellipse(cx, cy + k * 5, rx, ry, rot, a0, a1);
      g.stroke();
    }
  }
  // two small natural knots: elongated dark eyes, not circles
  for (let i = 0; i < 2; i++) {
    const cx = rand() * 1024, cy = rand() * 1024;
    const rot = (rand() - 0.5) * 0.6;
    for (let k = 4; k >= 0; k--) {
      g.fillStyle = `rgba(26,13,4,${0.10 + (4 - k) * 0.07})`;
      g.beginPath();
      g.ellipse(cx, cy, 10 + k * 11, 4 + k * 3.4, rot, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = 'rgba(18,9,2,0.75)';
    g.beginPath();
    g.ellipse(cx, cy, 7, 2.6, rot, 0, Math.PI * 2);
    g.fill();
  }
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Growth-ring (end grain) banding for the base edge, SPEC section 8.
export function woodEdgeTexture() {
  const [c, g] = canvas(1024, 256);
  const rand = rng(31);
  g.fillStyle = '#3c230e';
  g.fillRect(0, 0, 1024, 256);
  // vertical streaks of varying darkness = edge-on grain
  let x = 0;
  while (x < 1024) {
    const w = 3 + rand() * 14;
    const l = 26 + rand() * 44;
    g.fillStyle = `rgb(${l + 26},${l + 10},${l - 4})`;
    g.globalAlpha = 0.5 + rand() * 0.5;
    g.fillRect(x, 0, w, 256);
    x += w;
  }
  g.globalAlpha = 1;
  // faint ring crossings on the edge
  for (let i = 0; i < 26; i++) {
    const rx = rand() * 1024;
    g.strokeStyle = `rgba(8,4,1,${0.2 + rand() * 0.25})`;
    g.lineWidth = 1 + rand() * 3;
    g.beginPath();
    g.ellipse(rx, 128 + (rand() - 0.5) * 60, 8 + rand() * 26, 130, 0, 0, Math.PI * 2);
    g.stroke();
  }
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
}

// ---- Metals -------------------------------------------------------------

// Brushed streaks, used as a roughness map for the plates.
export function brushedTexture() {
  const [c, g] = canvas(512, 512);
  const rand = rng(9);
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1600; i++) {
    const y = rand() * 512;
    const v = 96 + rand() * 80;
    g.strokeStyle = `rgba(${v},${v},${v},0.35)`;
    g.lineWidth = 0.6 + rand() * 1.2;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(512, y + (rand() - 0.5) * 6);
    g.stroke();
  }
  const t = tex(c, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Concentric turning marks for hubs, collars and washers (roughness map).
export function turningTexture() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#8c8c8c';
  g.fillRect(0, 0, 256, 256);
  for (let r = 2; r < 180; r += 2.4) {
    const v = 110 + ((r * 7919) % 60);
    g.strokeStyle = `rgba(${v},${v},${v},0.8)`;
    g.lineWidth = 1.1;
    g.beginPath();
    g.arc(128, 128, r, 0, Math.PI * 2);
    g.stroke();
  }
  const t = tex(c, false);
  return t;
}

// ---- Planets (painted / enamelled, SPEC section 8) ---------------------

function planetBase(g, w, h, colors) {
  const grad = g.createLinearGradient(0, 0, 0, h);
  colors.forEach(([stop, col]) => grad.addColorStop(stop, col));
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
}

function blotches(g, w, h, rand, n, cols, rmin, rmax, alpha) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = cols[Math.floor(rand() * cols.length)];
    g.globalAlpha = alpha * (0.5 + rand() * 0.5);
    g.beginPath();
    g.ellipse(rand() * w, rand() * h, rmin + rand() * (rmax - rmin),
      (rmin + rand() * (rmax - rmin)) * (0.4 + rand() * 0.6),
      rand() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

export function mercuryTexture() {
  const [c, g] = canvas(256, 128);
  const rand = rng(101);
  planetBase(g, 256, 128, [[0, '#8d8578'], [0.5, '#a39a8c'], [1, '#7b7365']]);
  blotches(g, 256, 128, rand, 90, ['#6b6355', '#b5ac9d', '#5d564a'], 2, 9, 0.5);
  return tex(c);
}

export function venusTexture() {
  const [c, g] = canvas(256, 128);
  const rand = rng(202);
  planetBase(g, 256, 128, [[0, '#d9b98a'], [0.5, '#e8cfa0'], [1, '#cfae7d']]);
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = `rgba(${200 + rand() * 40},${170 + rand() * 40},${110 + rand() * 40},0.35)`;
    g.lineWidth = 3 + rand() * 7;
    g.beginPath();
    let y = rand() * 128;
    g.moveTo(0, y);
    for (let x = 0; x <= 256; x += 32) {
      y += (rand() - 0.5) * 14;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  return tex(c);
}

export function earthTexture() {
  const [c, g] = canvas(256, 128);
  const rand = rng(303);
  planetBase(g, 256, 128, [[0, '#274d73'], [0.5, '#2f5d88'], [1, '#27496e']]);
  // polar caps
  g.fillStyle = 'rgba(235,240,242,0.9)';
  g.fillRect(0, 0, 256, 9); g.fillRect(0, 119, 256, 9);
  // continents
  for (let i = 0; i < 16; i++) {
    g.fillStyle = rand() > 0.3 ? '#5c7a3f' : '#77854a';
    g.globalAlpha = 0.95;
    const cx = rand() * 256, cy = 20 + rand() * 88;
    g.beginPath();
    g.ellipse(cx, cy, 10 + rand() * 26, 6 + rand() * 12, rand() * 3, 0, Math.PI * 2);
    g.fill();
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.ellipse(cx + (rand() - 0.5) * 40, cy + (rand() - 0.5) * 24,
        5 + rand() * 12, 4 + rand() * 8, rand() * 3, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.globalAlpha = 1;
  // cloud wisps
  blotches(g, 256, 128, rand, 24, ['#e8eef2'], 6, 20, 0.22);
  return tex(c);
}

export function marsTexture() {
  const [c, g] = canvas(256, 128);
  const rand = rng(404);
  planetBase(g, 256, 128, [[0, '#a4502a'], [0.5, '#c05f31'], [1, '#93411f']]);
  blotches(g, 256, 128, rand, 60, ['#7c3517', '#d0703c', '#8a3d1c'], 3, 14, 0.55);
  g.fillStyle = 'rgba(240,238,230,0.85)';
  g.fillRect(0, 0, 256, 6); g.fillRect(0, 122, 256, 6);
  return tex(c);
}

export function jupiterTexture() {
  const [c, g] = canvas(256, 128);
  const rand = rng(505);
  const bands = ['#d8c2a0', '#b98a5e', '#e3d4b8', '#a5714a', '#cdb389',
    '#8f5f3d', '#dcc9a6', '#b98a5e', '#e8dcc2', '#a5714a'];
  let y = 0;
  for (let i = 0; i < bands.length; i++) {
    const h = 8 + rand() * 10;
    g.fillStyle = bands[i];
    g.fillRect(0, y, 256, h);
    y += h;
    if (y > 128) break;
  }
  // soft edges between bands
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(${150 + rand() * 80},${110 + rand() * 60},${70 + rand() * 50},0.25)`;
    g.fillRect(0, rand() * 128, 256, 2 + rand() * 3);
  }
  // great red spot
  g.fillStyle = '#b0492f';
  g.beginPath();
  g.ellipse(70, 82, 16, 8, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#c96a4a';
  g.beginPath();
  g.ellipse(70, 82, 10, 5, 0, 0, Math.PI * 2);
  g.fill();
  return tex(c);
}

export function saturnTexture() {
  const [c, g] = canvas(256, 128);
  const rand = rng(606);
  planetBase(g, 256, 128, [[0, '#d9c48f'], [0.5, '#e6d4a4'], [1, '#cfb87f']]);
  for (let i = 0; i < 14; i++) {
    g.fillStyle = `rgba(${190 + rand() * 50},${165 + rand() * 45},${105 + rand() * 45},0.4)`;
    g.fillRect(0, rand() * 128, 256, 3 + rand() * 7);
  }
  return tex(c);
}

// ---- Sun ----------------------------------------------------------------

export function sunTexture() {
  const [c, g] = canvas(256, 128);
  const rand = rng(707);
  planetBase(g, 256, 128, [[0, '#f4c14f'], [0.5, '#e8b23e'], [1, '#f0bd4a']]);
  blotches(g, 256, 128, rand, 120, ['#f7d276', '#d99a2e', '#fbe09a'], 2, 8, 0.4);
  return tex(c);
}

// ---- Saturn ring engraving ----------------------------------------------

export function saturnRingTexture() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#c8a24a';
  g.fillRect(0, 0, 256, 256);
  // concentric engraved grooves
  for (let r = 8; r < 128; r += 3) {
    const v = r % 9 === 0 ? 'rgba(60,40,10,0.75)' : 'rgba(90,60,20,0.4)';
    g.strokeStyle = v;
    g.lineWidth = r % 9 === 0 ? 1.4 : 0.8;
    g.beginPath();
    g.arc(128, 128, r, 0, Math.PI * 2);
    g.stroke();
  }
  // radial engraving
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 24) {
    g.strokeStyle = 'rgba(70,45,15,0.35)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(128 + Math.cos(a) * 40, 128 + Math.sin(a) * 40);
    g.lineTo(128 + Math.cos(a) * 126, 128 + Math.sin(a) * 126);
    g.stroke();
  }
  const t = tex(c);
  return t;
}

// ---- Maker's cartouche ---------------------------------------------------

export function cartoucheTexture() {
  const [c, g] = canvas(512, 256);
  const grad = g.createRadialGradient(256, 128, 30, 256, 128, 240);
  grad.addColorStop(0, '#b98f3e');
  grad.addColorStop(1, '#8a6526');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 256);
  // double border
  g.strokeStyle = 'rgba(50,32,8,0.9)';
  g.lineWidth = 6;
  g.strokeRect(18, 18, 476, 220);
  g.lineWidth = 2;
  g.strokeRect(32, 32, 448, 192);
  g.fillStyle = 'rgba(45,28,6,0.95)';
  g.textAlign = 'center';
  g.font = 'bold 44px Georgia, serif';
  g.fillText('G E O R G I A N   O R R E R Y', 256, 100);
  g.font = 'italic 30px Georgia, serif';
  g.fillText('London · make the Heavens go round', 256, 152);
  g.font = '26px Georgia, serif';
  g.fillText('Anno  MDCCCXCII', 256, 200);
  return tex(c);
}

// ---- Sun glow sprite -----------------------------------------------------

export function glowTexture() {
  const [c, g] = canvas(256, 256);
  const grad = g.createRadialGradient(128, 128, 6, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,226,150,0.85)');
  grad.addColorStop(0.25, 'rgba(255,196,110,0.35)');
  grad.addColorStop(0.6, 'rgba(255,170,80,0.10)');
  grad.addColorStop(1, 'rgba(255,160,70,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return tex(c);
}