// Sky Courier — Ember Isles: shared tuning constants for the flight model,
// the world, and the sortie. Every module reads its numbers from here so the
// feel of the game can be adjusted in one place.

export const WORLD = {
  // The archipelago spans this many metres on each axis, centred on (0, 0).
  span: 9000,
  seaLevel: 0,
  // Ember Field runway: a flat strip on the south shore of the main island.
  runway: {
    x: -350,
    z: 1150,
    headingDeg: 90, // the strip runs east-west; land heading 090 or 270
    length: 620,
    width: 34,
    elevation: 14,
  },
  // The mail beacon stands on Gull Rock, the small island to the north-east.
  beacon: { x: 2350, z: -2100 },
};

export const PLANE = {
  startAltitude: 420, // metres above sea level at sortie start
  cruiseSpeed: 62, // m/s, about 120 knots
  stallSpeed: 27, // m/s, about 52 knots: below this the wing gives up
  maxSpeed: 92, // m/s, about 179 knots: full throttle levels near 80, a dive pushes past this
  maxThrottle: 1,
  throttleRate: 0.55, // throttle travel per second
  pitchRate: 0.85, // radians of pitch command per second
  rollRate: 2.4, // radians of roll command per second
  maxPitch: 0.62,
  maxRoll: 1.15,
  turnFromBank: 0.62, // heading change per second at full bank, scaled by speed
  gravity: 9.81,
  fuelCapacity: 100,
  fuelBurnIdle: 0.22, // units per second at idle throttle
  fuelBurnFull: 1.9, // units per second at full throttle
  hullMax: 100,
};

export const MISSION = {
  ringCount: 6,
  ringRadius: 26, // metres: generous enough to thread, tight enough to matter
  dropRadius: 130, // metres from the beacon for a clean mail drop
  dropMaxAltitude: 420, // metres above the beacon: drop low, drop slow
  landingMaxSink: 3.4, // m/s of descent at touchdown
  landingMaxSpeed: 46, // m/s at touchdown, about 90 knots
  landingMaxMisalignDeg: 16,
};

export const SCORE = {
  ring: 250,
  ringCentred: 120, // bonus for passing near the middle of the ring
  dropBullseye: 600,
  dropGood: 350,
  dropScraped: 120,
  landing: 500,
  landingGentle: 250, // bonus for a feather touchdown
  fuelLeftPerUnit: 4,
  hullLeftPerUnit: 3,
  timeBonusPerSecond: 2, // for finishing under par time
  parTimeSeconds: 420,
};

export const KEYS = {
  pitchUp: ["ArrowDown", "KeyS"],
  pitchDown: ["ArrowUp", "KeyW"],
  rollLeft: ["ArrowLeft", "KeyA"],
  rollRight: ["ArrowRight", "KeyD"],
  throttleUp: ["ShiftLeft", "ShiftRight", "Equal"],
  throttleDown: ["ControlLeft", "ControlRight", "Minus"],
  drop: ["Space"],
  camera: ["KeyC"],
  pause: ["KeyP", "Escape"],
  restart: ["KeyR"],
  mute: ["KeyM"],
};
