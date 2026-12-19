// The sortie: three legs that turn a flight into decisions.
//   Leg 1 — Ring Run: thread six glowing rings over the isles.
//   Leg 2 — Mail Drop: carry the post to Gull Rock and drop it low and slow.
//   Leg 3 — Home: land back at Ember Field before the fuel or the hull runs out.
// Fuel and hull are always ticking, so every detour costs something.

import { WORLD, MISSION, SCORE } from "./config.js";
import { beaconGroundHeight } from "./terrain.js";
import { rangeAndBearing } from "./physics.js";

// Ring gates: position and the heading the course wants through them.
export const RINGS = [
  { x: -1500, y: 300, z: 700, headingDeg: 75 },
  { x: -500, y: 380, z: 150, headingDeg: 55 },
  { x: 700, y: 300, z: -500, headingDeg: 40 },
  { x: 1500, y: 260, z: -1250, headingDeg: 35 },
  { x: 2050, y: 240, z: -1750, headingDeg: 45 },
  { x: 2500, y: 300, z: -2500, headingDeg: 130 },
];

export function createSortie() {
  return {
    leg: 1,
    ringIndex: 0,
    ringsFlown: 0,
    ringsCentred: 0,
    dropState: "carried", // carried | falling | delivered | lost
    crate: null,
    dropScore: 0,
    dropDistance: null,
    score: 0,
    elapsed: 0,
    finished: false,
    outcome: "",
    grade: "",
    message: "Leg 1 — Ring Run: fly through the glowing rings.",
    messageUntil: 6,
  };
}

export function currentTarget(sortie) {
  if (sortie.leg === 1) {
    const ring = RINGS[sortie.ringIndex];
    return { x: ring.x, y: ring.y, z: ring.z, label: `Ring ${sortie.ringIndex + 1} of ${RINGS.length}`, kind: "ring" };
  }
  if (sortie.leg === 2) {
    return {
      x: WORLD.beacon.x,
      y: beaconGroundHeight(),
      z: WORLD.beacon.z,
      label: "Gull Rock beacon — drop the mail",
      kind: "beacon",
    };
  }
  return { x: WORLD.runway.x, y: WORLD.runway.elevation, z: WORLD.runway.z, label: "Ember Field — land heading 090 or 270", kind: "runway" };
}

function say(sortie, text, seconds) {
  sortie.message = text;
  sortie.messageUntil = sortie.elapsed + seconds;
}

// Ring pass test: the plane crossed the ring's plane within its radius.
function checkRing(sortie, plane, prev) {
  const ring = RINGS[sortie.ringIndex];
  const rad = (ring.headingDeg * Math.PI) / 180;
  const nx = Math.sin(rad);
  const nz = -Math.cos(rad);
  const sidePrev = (prev.x - ring.x) * nx + (prev.z - ring.z) * nz;
  const sideNow = (plane.x - ring.x) * nx + (plane.z - ring.z) * nz;
  if (sidePrev === 0 || Math.sign(sidePrev) === Math.sign(sideNow)) return;
  // Interpolate the crossing point and measure its distance from the centre.
  const t = sidePrev / (sidePrev - sideNow);
  const cx = prev.x + (plane.x - prev.x) * t;
  const cy = prev.y + (plane.y - prev.y) * t;
  const cz = prev.z + (plane.z - prev.z) * t;
  const dist = Math.hypot(cx - ring.x, cy - ring.y, cz - ring.z);
  if (dist <= MISSION.ringRadius) {
    sortie.ringsFlown += 1;
    sortie.score += SCORE.ring;
    if (dist <= MISSION.ringRadius * 0.42) {
      sortie.ringsCentred += 1;
      sortie.score += SCORE.ringCentred;
      say(sortie, `Ring ${sortie.ringIndex + 1} — dead centre! +${SCORE.ring + SCORE.ringCentred}`, 3);
    } else {
      say(sortie, `Ring ${sortie.ringIndex + 1} threaded. +${SCORE.ring}`, 3);
    }
    sortie.ringIndex += 1;
    if (sortie.ringIndex >= RINGS.length) {
      sortie.leg = 2;
      say(sortie, "Leg 2 — Mail Drop: take the post to the Gull Rock beacon. Drop low with SPACE.", 6);
    }
  } else if (dist <= MISSION.ringRadius * 2.1) {
    plane.hull = Math.max(0, plane.hull - 7);
    say(sortie, "You clipped the ring frame! Hull damaged.", 3.5);
  }
}

// Release the mail crate. It falls with the plane's momentum and a parachute.
export function dropCrate(sortie, plane) {
  if (sortie.leg !== 2 || sortie.dropState !== "carried") return false;
  sortie.dropState = "falling";
  sortie.crate = {
    x: plane.x,
    y: plane.y - 2,
    z: plane.z,
    vx: Math.sin(plane.heading) * plane.speed * 0.55,
    vz: -Math.cos(plane.heading) * plane.speed * 0.55,
    vy: plane.verticalSpeed * 0.4,
    landed: false,
  };
  say(sortie, "Mail away! Watch it down…", 3);
  return true;
}

function stepCrate(sortie, dt) {
  const crate = sortie.crate;
  if (!crate || crate.landed) return;
  crate.vy = Math.max(crate.vy - 9.81 * dt, -7.5); // parachute descent cap
  crate.vx *= 1 - 0.55 * dt;
  crate.vz *= 1 - 0.55 * dt;
  crate.x += crate.vx * dt;
  crate.z += crate.vz * dt;
  crate.y += crate.vy * dt;
  const ground = beaconGroundHeight();
  const distToBeacon = Math.hypot(crate.x - WORLD.beacon.x, crate.z - WORLD.beacon.z);
  const localGround = distToBeacon < 400 ? ground : 0;
  if (crate.y <= localGround + 0.6) {
    crate.y = localGround + 0.6;
    crate.landed = true;
    sortie.dropDistance = Math.round(distToBeacon);
    if (localGround > 0 && distToBeacon <= MISSION.dropRadius) {
      sortie.dropScore = SCORE.dropBullseye;
      sortie.dropState = "delivered";
      say(sortie, `Bullseye! The mail landed ${sortie.dropDistance} m from the beacon. +${SCORE.dropBullseye}`, 5);
    } else if (localGround > 0 && distToBeacon <= MISSION.dropRadius * 2.4) {
      sortie.dropScore = SCORE.dropGood;
      sortie.dropState = "delivered";
      say(sortie, `Delivered, ${sortie.dropDistance} m out. The keeper has a walk ahead. +${SCORE.dropGood}`, 5);
    } else if (localGround > 0) {
      sortie.dropScore = SCORE.dropScraped;
      sortie.dropState = "delivered";
      say(sortie, `The mail is on the island, ${sortie.dropDistance} m from the beacon. +${SCORE.dropScraped}`, 5);
    } else {
      sortie.dropScore = 0;
      sortie.dropState = "lost";
      say(sortie, "The mail went into the sea. The gulls are reading it now.", 5);
    }
    sortie.score += sortie.dropScore;
    sortie.leg = 3;
    say(sortie, "Leg 3 — Home: land at Ember Field, heading 090 or 270, gentle and slow.", 6);
  }
}

// Advance mission logic. prev is the plane state before this physics step.
export function stepSortie(sortie, plane, prev, dt) {
  if (sortie.finished) return sortie;
  sortie.elapsed += dt;

  if (sortie.leg === 1) checkRing(sortie, plane, prev);
  if (sortie.leg === 2) stepCrate(sortie, dt);

  if (plane.landed) {
    finishSortie(sortie, plane, true);
  } else if (plane.crashed) {
    finishSortie(sortie, plane, false);
  }
  return sortie;
}

function finishSortie(sortie, plane, landedSafely) {
  sortie.finished = true;
  if (landedSafely) {
    sortie.score += SCORE.landing;
    if (plane.touchdownSink <= 1.4) sortie.score += SCORE.landingGentle;
    sortie.score += Math.round(plane.fuel) * SCORE.fuelLeftPerUnit;
    sortie.score += Math.round(plane.hull) * SCORE.hullLeftPerUnit;
    const underPar = Math.max(0, SCORE.parTimeSeconds - sortie.elapsed);
    sortie.score += Math.round(underPar) * SCORE.timeBonusPerSecond;
    sortie.outcome =
      plane.touchdownSink <= 1.4
        ? "A feather landing. The keeper applauds from the apron."
        : "Down safely at Ember Field. The mail run is complete.";
  } else {
    sortie.outcome = plane.crashReason;
  }
  sortie.grade = gradeFor(sortie, landedSafely);
}

function gradeFor(sortie, landedSafely) {
  if (!landedSafely) return sortie.ringsFlown >= 3 ? "D — brave, brief" : "F — the sea keeps the post";
  if (sortie.score >= 3200) return "S — Postmaster of the Ember Isles";
  if (sortie.score >= 2600) return "A — first-class courier";
  if (sortie.score >= 2000) return "B — reliable post";
  if (sortie.score >= 1400) return "C — delivered, mostly";
  return "D — the mail arrived; the plane needs work";
}

export function targetGuidance(sortie, plane) {
  const target = currentTarget(sortie);
  const { range, bearingDeg } = rangeAndBearing(plane, target.x, target.z);
  return { ...target, range, bearingDeg };
}
