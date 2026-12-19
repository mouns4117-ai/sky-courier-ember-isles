// Screenshot staging: deterministic scenes for the entry's screenshots.
// Each scene places the plane and sortie at a scripted moment of the route,
// then flies a few fixed ticks under a scripted command so the frame is a
// real render of the game's own code, exactly as a player would see it.

import { createPlane, stepPlane } from "./physics.js";
import { createSortie, stepSortie } from "./missions.js";
import { WORLD } from "./config.js";

function flyTicks(plane, sortie, ticks, commandFor) {
  const dt = 1 / 60;
  for (let i = 0; i < ticks; i++) {
    const prev = { x: plane.x, y: plane.y, z: plane.z };
    stepPlane(plane, commandFor(i), dt);
    stepSortie(sortie, plane, prev, dt);
  }
}

// Scene 1 (cover): banking toward ring 3 over the main island's green coast,
// volcano smoking beyond, full HUD lit.
function sceneRingChase() {
  const plane = createPlane();
  // 240 m short of ring 2 over the main island's green shoulder, lined up
  // on its heading with a touch of bank.
  plane.x = -697;
  plane.y = 392;
  plane.z = 288;
  plane.heading = 0.96;
  plane.pitch = 0.02;
  plane.roll = 0.24;
  plane.speed = 66;
  plane.throttle = 0.68;
  const sortie = createSortie();
  sortie.ringIndex = 1;
  sortie.ringsFlown = 1;
  sortie.ringsCentred = 1;
  sortie.score = 370;
  sortie.elapsed = 54;
  sortie.message = "Ring 1 — dead centre! +370";
  sortie.messageUntil = 999;
  flyTicks(plane, sortie, 26, () => ({ pitch: 0.12, roll: 0.3, throttleDelta: 0 }));
  return { plane, sortie, mode: "chase" };
}

// Scene 2: final approach to Ember Field — the strip, its lights and the
// apron hut ahead, sink rate and speed on the tapes.
function sceneLanding() {
  const plane = createPlane();
  plane.x = WORLD.runway.x - 540;
  plane.y = 72;
  plane.z = WORLD.runway.z + 14;
  plane.heading = Math.PI / 2;
  plane.pitch = -0.06;
  plane.roll = 0.03;
  plane.speed = 41;
  plane.throttle = 0.34;
  plane.fuel = 46;
  plane.hull = 88;
  const sortie = createSortie();
  sortie.leg = 3;
  sortie.ringsFlown = 6;
  sortie.ringsCentred = 3;
  sortie.dropState = "delivered";
  sortie.dropDistance = 41;
  sortie.score = 2740;
  sortie.elapsed = 352;
  sortie.message = "Leg 3 — Home: land at Ember Field, heading 090 or 270, gentle and slow.";
  sortie.messageUntil = 999;
  flyTicks(plane, sortie, 30, () => ({ pitch: -0.05, roll: 0.02, throttleDelta: 0 }));
  return { plane, sortie, mode: "chase" };
}

// Scene 3: cockpit view over Gull Rock — lit dials, the beacon pillar and
// target circle ahead, mail ready to drop.
function sceneCockpit() {
  const plane = createPlane();
  plane.x = 1970;
  plane.y = 218;
  plane.z = -1755;
  plane.heading = 0.82;
  plane.pitch = -0.07;
  plane.roll = -0.12;
  plane.speed = 52;
  plane.throttle = 0.5;
  plane.fuel = 63;
  plane.hull = 94;
  const sortie = createSortie();
  sortie.leg = 2;
  sortie.ringsFlown = 6;
  sortie.ringsCentred = 2;
  sortie.score = 1980;
  sortie.elapsed = 238;
  sortie.message = "Leg 2 — Mail Drop: take the post to the Gull Rock beacon. Drop low with SPACE.";
  sortie.messageUntil = 999;
  flyTicks(plane, sortie, 22, () => ({ pitch: -0.04, roll: -0.1, throttleDelta: 0 }));
  return { plane, sortie, mode: "cockpit" };
}

// Scene 4: the debrief after a feather landing — the sortie's whole story.
function sceneDebrief() {
  const plane = createPlane();
  // Rolled to a stop near the west threshold, nose east down the strip.
  plane.x = WORLD.runway.x - 220;
  plane.y = WORLD.runway.elevation + 1.2;
  plane.z = WORLD.runway.z;
  plane.heading = Math.PI / 2;
  plane.speed = 12;
  plane.throttle = 0;
  plane.fuel = 38;
  plane.hull = 91;
  plane.landed = true;
  plane.touchdownSink = 1.1;
  plane.touchdownSpeed = 34;
  const sortie = createSortie();
  sortie.leg = 3;
  sortie.ringsFlown = 6;
  sortie.ringsCentred = 3;
  sortie.dropState = "delivered";
  sortie.dropDistance = 41;
  sortie.score = 3340;
  sortie.elapsed = 371;
  sortie.finished = true;
  sortie.outcome = "A feather landing. The keeper applauds from the apron.";
  sortie.grade = "S — Postmaster of the Ember Isles";
  return { plane, sortie, mode: "chase", debrief: true };
}

export const SHOTS = {
  "1-ring-chase": sceneRingChase,
  "2-landing": sceneLanding,
  "3-cockpit": sceneCockpit,
  "4-debrief": sceneDebrief,
};
