// Material library: varied brass finishes, steel, lacquered wood, glass,
// enamelled planets (SPEC section 8).
import * as THREE from 'three';
import * as TX from './textures.js';

export function makeMaterials() {
  const brushed = TX.brushedTexture();
  const turning = TX.turningTexture();

  const m = {};

  // Polished brass — gears, arms, hubs.
  m.brassPolished = new THREE.MeshStandardMaterial({
    color: 0xc9973f, metalness: 1.0, roughness: 0.24,
  });
  // Slightly different brass tone for tubes / collars.
  m.brassTube = new THREE.MeshStandardMaterial({
    color: 0xbf8f3a, metalness: 1.0, roughness: 0.3,
  });
  // Brushed brass — plates.
  m.brassBrushed = new THREE.MeshStandardMaterial({
    color: 0xb8893a, metalness: 1.0, roughness: 0.5, roughnessMap: brushed,
  });
  // Darker, slightly tarnished brass — base trim, structural bits.
  m.brassDark = new THREE.MeshStandardMaterial({
    color: 0x8a6526, metalness: 1.0, roughness: 0.42,
  });
  // Turned brass with concentric marks — hubs, collars, washers.
  m.brassTurned = new THREE.MeshStandardMaterial({
    color: 0xc9973f, metalness: 1.0, roughness: 0.35, roughnessMap: turning,
  });
  // Steel — shafts, arbors, screws, pillars.
  m.steel = new THREE.MeshStandardMaterial({
    color: 0x9aa0a6, metalness: 1.0, roughness: 0.34,
  });
  m.steelDark = new THREE.MeshStandardMaterial({
    color: 0x6d7278, metalness: 1.0, roughness: 0.45,
  });

  // Lacquered dark wood.
  const topTex = TX.woodTopTexture();
  const edgeTex = TX.woodEdgeTexture();
  m.woodTop = new THREE.MeshPhysicalMaterial({
    map: topTex, color: 0xd6bfa2, roughness: 0.6, metalness: 0,
    clearcoat: 0.3, clearcoatRoughness: 0.45,
    specularIntensity: 0.3,
  });
  m.woodEdge = new THREE.MeshPhysicalMaterial({
    map: edgeTex, color: 0xd6bfa2, roughness: 0.55, metalness: 0,
    clearcoat: 0.35, clearcoatRoughness: 0.4,
    specularIntensity: 0.3,
  });
  m.woodKnob = new THREE.MeshPhysicalMaterial({
    color: 0x5a3a1c, roughness: 0.32, metalness: 0,
    clearcoat: 0.6, clearcoatRoughness: 0.3,
  });

  // Physically based glass dome (transmission, refraction, Fresnel).
  // depthWrite must stay off: three.js renders transmissive materials
  // before ordinary transparent ones, so if the dome wrote depth it would
  // cull every transparent surface behind the glass (dimmed parts during
  // click-to-trace, the orbit ribbons, the sun glow).
  // thickness must stay 0: a nonzero thickness offsets the transmission
  // buffer sample, which draws duplicated, shifted ghost copies of the
  // sun and planets on the dome surface. With thickness 0 the glass still
  // transmits and shows Fresnel reflections, but shows the mechanism
  // exactly aligned behind it -- like thin display glass.
  m.glass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: 0.03,
    transmission: 1.0, thickness: 0.0, ior: 1.52,
    specularIntensity: 0.7, envMapIntensity: 0.55,
    side: THREE.DoubleSide, depthWrite: false,
  });

  // Orbit ribbons: very thin, half-transparent brass.
  m.orbitRibbon = new THREE.MeshStandardMaterial({
    color: 0xd2a54e, metalness: 0.9, roughness: 0.35,
    transparent: true, opacity: 0.35, side: THREE.DoubleSide,
    depthWrite: false,
  });

  // Gilded sun.
  m.sun = new THREE.MeshStandardMaterial({
    map: TX.sunTexture(), color: 0xffffff, metalness: 0.85, roughness: 0.35,
    emissive: 0xffa832, emissiveIntensity: 0.55,
    emissiveMap: TX.sunTexture(),
  });

  // Enamelled planets.
  const enamel = (map, extra = {}) => new THREE.MeshPhysicalMaterial({
    map, roughness: 0.55, metalness: 0, clearcoat: 0.55,
    clearcoatRoughness: 0.35, ...extra,
  });
  m.planet = {
    Mercury: enamel(TX.mercuryTexture()),
    Venus: enamel(TX.venusTexture()),
    Earth: enamel(TX.earthTexture()),
    Mars: enamel(TX.marsTexture()),
    Jupiter: enamel(TX.jupiterTexture()),
    Saturn: enamel(TX.saturnTexture()),
  };

  // Engraved brass Saturn ring.
  m.saturnRing = new THREE.MeshStandardMaterial({
    map: TX.saturnRingTexture(), color: 0xffffff,
    metalness: 0.55, roughness: 0.5, side: THREE.DoubleSide,
  });

  // Cartouche.
  m.cartouche = new THREE.MeshStandardMaterial({
    map: TX.cartoucheTexture(), color: 0xffffff,
    metalness: 0.85, roughness: 0.45,
  });

  m.glowMap = TX.glowTexture();

  // Invisible pick helpers.
  m.invisible = new THREE.MeshBasicMaterial({
    visible: false,
  });

  return m;
}