// Flight model for the Sky Courier mail plane. A forgiving arcade model with
// honest edges: the wing stalls, the airframe overspeeds, fuel runs out, and
// the ground is unforgiving. Pure logic, no DOM, so it can be playtested
// headlessly.

import { PLANE, MISSION } from "./config.js";
import { terrainHeight, onRunway } from "./terrain.js";

export function createPlane() {
  return {
    x: -2400,
    y: PLANE.startAltitude,
    z: 1500,
    heading: Math.PI / 2.6, // radians, 0 = north (-z), clockwise
    pitch: 0, // radians, positive = nose up
    roll: 0, // radians, positive = banked right
    speed: PLANE.cruiseSpeed,
    verticalSpeed: 0,
    throttle: 0.62,
    fuel: PLANE.fuelCapacity,
    hull: PLANE.hullMax,
    stalled: false,
    overspeed: false,
    engineOut: false,
    landed: false,
    crashed: false,
    crashReason: "",
    touchdownSink: 0,
    touchdownSpeed: 0,
  };
}

export function headingDeg(plane) {
  const deg = (plane.heading * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function speedKnots(plane) {
  return plane.speed * 1.94384;
}

export function altitudeFeet(plane) {
  return plane.y * 3.28084;
}

export function altitudeAboveGround(plane) {
  return plane.y - Math.max(0, terrainHeight(plane.x, plane.z));
}

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

// Advance the plane by dt seconds under the pilot's current command.
// command: { pitch: -1..1, roll: -1..1, throttleDelta: -1..1 }
export function stepPlane(plane, command, dt) {
  if (plane.crashed || plane.landed) return plane;

  // --- Controls answer, but the airframe has inertia. ---
  const pitchTarget = command.pitch * PLANE.maxPitch;
  const rollTarget = command.roll * PLANE.maxRoll;
  plane.pitch += clamp(pitchTarget - plane.pitch, -PLANE.pitchRate * dt, PLANE.pitchRate * dt);
  plane.roll += clamp(rollTarget - plane.roll, -PLANE.rollRate * dt, PLANE.rollRate * dt);
  plane.throttle = clamp(plane.throttle + command.throttleDelta * PLANE.throttleRate * dt, 0, PLANE.maxThrottle);

  // --- Engine and fuel. ---
  if (plane.fuel > 0) {
    const burn = PLANE.fuelBurnIdle + (PLANE.fuelBurnFull - PLANE.fuelBurnIdle) * plane.throttle;
    plane.fuel = Math.max(0, plane.fuel - burn * dt);
    plane.engineOut = plane.fuel <= 0;
  } else {
    plane.engineOut = true;
  }
  const thrust = plane.engineOut ? 0 : plane.throttle;

  // --- Speed: thrust pushes, drag and gravity pull. Cruise (62 m/s) sits
  // near 60% throttle; full throttle levels near 82 m/s, and only a dive
  // reaches the overspeed edge. ---
  const drag = 0.0022 * plane.speed * plane.speed + 0.4;
  const gravityAlongPath = -Math.sin(plane.pitch) * PLANE.gravity;
  const accel = thrust * 15 - drag * 1.05 + gravityAlongPath * 1.35;
  plane.speed = clamp(plane.speed + accel * dt, 8, 150);

  // --- Stall and overspeed: the two edges of the envelope. ---
  plane.stalled = plane.speed < PLANE.stallSpeed;
  plane.overspeed = plane.speed > PLANE.maxSpeed;
  let effectivePitch = plane.pitch;
  if (plane.stalled) {
    // The nose drops and the plane mushes downward until speed returns.
    effectivePitch = Math.min(effectivePitch, -0.34);
    plane.hull = Math.max(0, plane.hull - 0.6 * dt);
  }
  if (plane.overspeed) {
    plane.hull = Math.max(0, plane.hull - 3.2 * dt);
  }

  // --- Turn: banked lift turns the plane; slower means tighter. ---
  const turnAuthority = clamp(plane.speed / PLANE.cruiseSpeed, 0.45, 1.5);
  plane.heading += Math.sin(plane.roll) * PLANE.turnFromBank * turnAuthority * dt;

  // --- Vertical motion: pitch climbs, but only lift holds the plane up.
  // Lift is fully developed by about 1.55x stall speed, so an approach at
  // 74 knots flies with a gentle sink, and ground effect cushions the flare.
  const liftFactor = clamp((plane.speed - PLANE.stallSpeed * 0.85) / (PLANE.stallSpeed * 0.7), 0, 1);
  const climbFromPitch = Math.sin(effectivePitch) * plane.speed * 0.62;
  let sinkFromLiftLoss = (1 - liftFactor) * 13;
  const aglNow = plane.y - Math.max(0, terrainHeight(plane.x, plane.z));
  if (aglNow < 14) sinkFromLiftLoss *= 0.55 + 0.45 * (aglNow / 14);
  plane.verticalSpeed = climbFromPitch - sinkFromLiftLoss;

  // --- Move through the world. ---
  const groundSpeed = plane.speed * Math.cos(effectivePitch);
  plane.x += Math.sin(plane.heading) * groundSpeed * dt;
  plane.z -= Math.cos(plane.heading) * groundSpeed * dt;
  plane.y += plane.verticalSpeed * dt;

  // Keep the sortie inside the archipelago: a soft wall of headwind.
  const limit = 4300;
  plane.x = clamp(plane.x, -limit, limit);
  plane.z = clamp(plane.z, -limit, limit);
  plane.y = Math.min(plane.y, 1400);

  // --- Ground contact: landing, bounce, or crash. ---
  const ground = Math.max(0, terrainHeight(plane.x, plane.z));
  if (plane.y <= ground + 1.2) {
    plane.touchdownSink = -plane.verticalSpeed;
    plane.touchdownSpeed = plane.speed;
    const misalign = runwayMisalignmentDeg(plane);
    const gentle =
      plane.touchdownSink <= MISSION.landingMaxSink &&
      plane.speed <= MISSION.landingMaxSpeed &&
      Math.abs(plane.roll) < 0.24;
    if (onRunway(plane.x, plane.z) && gentle && misalign <= MISSION.landingMaxMisalignDeg) {
      plane.y = ground + 1.2;
      plane.landed = true;
      plane.verticalSpeed = 0;
    } else if (onRunway(plane.x, plane.z) && plane.touchdownSink <= 6.5 && plane.speed <= 62) {
      // A rough arrival on the strip: bounce, take damage, fly on.
      plane.y = ground + 3.5;
      plane.verticalSpeed = 2.2;
      plane.hull = Math.max(0, plane.hull - 16);
      plane.pitch = Math.max(plane.pitch, 0.06);
    } else {
      plane.y = ground + 1.2;
      plane.crashed = true;
      plane.crashReason = crashReasonFor(plane, ground);
      plane.hull = 0;
    }
  }

  if (plane.hull <= 0 && !plane.crashed && !plane.landed) {
    plane.crashed = true;
    plane.crashReason = "The airframe gave up under the strain.";
  }
  return plane;
}

export function runwayMisalignmentDeg(plane) {
  const hdg = headingDeg(plane);
  const diff90 = Math.abs(((hdg - 90 + 540) % 360) - 180);
  const diff270 = Math.abs(((hdg - 270 + 540) % 360) - 180);
  return Math.min(diff90, diff270);
}

function crashReasonFor(plane, ground) {
  if (ground <= 0.5) return "You ditched into the sea. The mail is soggy, the pilot is fine.";
  if (plane.touchdownSink > 8) return "You flew into the ground. Gravity filed the paperwork.";
  if (onRunway(plane.x, plane.z)) return "Too fast and too steep for the strip. Ember Field keeps the wreck as a warning.";
  return "You clipped the island. The Ember Isles are lovely from a respectful distance.";
}

// Distance from the plane to a world point, and the bearing to it.
export function rangeAndBearing(plane, tx, tz) {
  const dx = tx - plane.x;
  const dz = tz - plane.z;
  const range = Math.hypot(dx, dz);
  let bearing = Math.atan2(dx, -dz);
  if (bearing < 0) bearing += Math.PI * 2;
  return { range, bearingDeg: (bearing * 180) / Math.PI };
}
