// Terrain for the Ember Isles: a deterministic heightfield built from island
// bumps and layered value noise. The same seed always grows the same
// archipelago, so physics, rendering and the minimap all agree.

import { WORLD } from "./config.js";

// Small deterministic PRNG (mulberry32) so the world is identical every run.
export function makeRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Island bumps: centre, radius and peak height. The main island carries the
// volcano and Ember Field; Gull Rock (north-east) carries the mail beacon.
const ISLANDS = [
  { x: -400, z: 300, radius: 1900, peak: 330 }, // main island, volcano shoulder
  { x: -950, z: -150, radius: 900, peak: 520 }, // the volcano cone itself
  { x: 2350, z: -2100, radius: 640, peak: 120 }, // Gull Rock
  { x: -2600, z: -1900, radius: 820, peak: 190 }, // west isle
  { x: 1500, z: 2300, radius: 980, peak: 150 }, // south-east isle
  { x: -2900, z: 2100, radius: 700, peak: 110 }, // south-west isle
  { x: 3200, z: 600, radius: 620, peak: 90 }, // east skerry
  { x: 300, z: -3300, radius: 760, peak: 130 }, // north isle
];

// Value-noise lattice, precomputed once from the seed.
const LATTICE_SIZE = 128;
const lattice = new Float32Array(LATTICE_SIZE * LATTICE_SIZE);
{
  const rng = makeRng(20261219);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng();
}

function latticeAt(ix, iz) {
  const x = ((ix % LATTICE_SIZE) + LATTICE_SIZE) % LATTICE_SIZE;
  const z = ((iz % LATTICE_SIZE) + LATTICE_SIZE) % LATTICE_SIZE;
  return lattice[z * LATTICE_SIZE + x];
}

function smoothNoise(x, z, scale) {
  const gx = x / scale;
  const gz = z / scale;
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = latticeAt(ix, iz);
  const b = latticeAt(ix + 1, iz);
  const c = latticeAt(ix, iz + 1);
  const d = latticeAt(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

function islandHeight(x, z) {
  let height = -26; // seabed
  for (const isle of ISLANDS) {
    const dx = x - isle.x;
    const dz = z - isle.z;
    const dist = Math.hypot(dx, dz);
    if (dist > isle.radius * 1.6) continue;
    const t = Math.max(0, 1 - dist / isle.radius);
    // A rounded cone with a flattened shore shelf.
    const cone = Math.pow(t, 1.55) * isle.peak;
    height = Math.max(height, cone - 8);
  }
  return height;
}

// Height of the ground (or seabed) at a world position, in metres.
export function terrainHeight(x, z) {
  const base = islandHeight(x, z);
  if (base <= 0) {
    // Gentle undulation under the sea so shallows read as shallows.
    return base + smoothNoise(x, z, 700) * 6 - 3;
  }
  const detail =
    (smoothNoise(x, z, 520) - 0.5) * 46 +
    (smoothNoise(x, z, 170) - 0.5) * 16 +
    (smoothNoise(x, z, 55) - 0.5) * 4;
  let height = base + detail * Math.min(1, base / 90);

  // Flatten the Ember Field strip and its apron so landings are fair.
  const r = WORLD.runway;
  const along = Math.abs(x - r.x);
  const across = Math.abs(z - r.z);
  const padAlong = r.length / 2 + 90;
  const padAcross = r.width / 2 + 55;
  if (along < padAlong && across < padAcross) {
    const edge = Math.max(along / padAlong, across / padAcross);
    const blend = Math.min(1, Math.max(0, (1 - edge) * 3));
    height = height * (1 - blend) + r.elevation * blend;
  }

  // Clear the approach corridors on both runway headings: a gentle ramp of
  // open ground so a 3-degree final approach never flies into the shoulder.
  // The blend is wide and smooth so the corridor reads as a valley, not a trench.
  if (across < 180 && along > r.length / 2 && along < 1600) {
    const ramp = r.elevation + (along - r.length / 2) * 0.03;
    const t = Math.min(1, Math.max(0, (180 - across) / 130));
    const acrossBlend = t * t * (3 - 2 * t);
    const alongFade = Math.min(1, (1600 - along) / 350);
    const blend = Math.min(acrossBlend, alongFade);
    if (height > ramp) height = height * (1 - blend) + ramp * blend;
  }

  // Flatten a small pad around the beacon on Gull Rock.
  const bdx = x - WORLD.beacon.x;
  const bdz = z - WORLD.beacon.z;
  const bDist = Math.hypot(bdx, bdz);
  if (bDist < 150) {
    const beaconGround = islandHeight(WORLD.beacon.x, WORLD.beacon.z) + 6;
    const blend = Math.min(1, (150 - bDist) / 90);
    height = height * (1 - blend) + beaconGround * blend;
  }
  return height;
}

export function beaconGroundHeight() {
  return terrainHeight(WORLD.beacon.x, WORLD.beacon.z);
}

// True when a world point lies on the runway strip itself.
export function onRunway(x, z) {
  const r = WORLD.runway;
  return Math.abs(x - r.x) <= r.length / 2 && Math.abs(z - r.z) <= r.width / 2;
}

// Colour of a terrain cell, by height and steepness. One palette for the
// whole archipelago: deep sea, shallows, sand, grass, scrub, rock, ash.
export function terrainColour(height, slope) {
  if (height < -7) return [16, 62, 96];
  if (height < -1) return [26, 96, 128];
  if (height < 2.5) return [64, 150, 158];
  if (height < 7) return [222, 196, 140];
  if (height < 60) return slope > 0.55 ? [96, 118, 66] : [88, 146, 74];
  if (height < 150) return slope > 0.5 ? [104, 110, 72] : [110, 152, 84];
  if (height < 260) return slope > 0.45 ? [116, 104, 88] : [128, 138, 92];
  if (height < 400) return [122, 106, 92];
  return [88, 78, 76]; // volcanic ash near the cone
}

// Named places, for the minimap and mission text.
export const PLACES = [
  { name: "Ember Field", x: WORLD.runway.x, z: WORLD.runway.z },
  { name: "Gull Rock", x: WORLD.beacon.x, z: WORLD.beacon.z },
  { name: "Mount Cinder", x: -950, z: -150 },
  { name: "West Isle", x: -2600, z: -1900 },
  { name: "South Isle", x: 1500, z: 2300 },
];
