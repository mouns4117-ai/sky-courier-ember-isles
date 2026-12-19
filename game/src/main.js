// Sky Courier — Ember Isles: main loop and game states.
// Title -> flying -> debrief, with pause. Physics runs on fixed substeps so
// the flight model feels identical at any frame rate. A ?shot=<name> query
// stages one deterministic screenshot scene instead of starting the game.

import { createPlane, stepPlane } from "./physics.js";
import { createSortie, stepSortie, dropCrate } from "./missions.js";
import { createInput } from "./input.js";
import { createAudio } from "./audio.js";
import { createCamera, updateCamera, renderWorld } from "./render.js";
import { drawHud, drawTitle, drawDebrief, drawPause } from "./hud.js";
import { SHOTS } from "./shots.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusLine = document.getElementById("status");

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
}
window.addEventListener("resize", resize);
resize();

const input = createInput(canvas);
const audio = createAudio();
const camera = createCamera();

let state = "title";
let plane = createPlane();
let sortie = createSortie();
let cameraMode = "chase";
let lastCommand = { pitch: 0, roll: 0, throttleDelta: 0 };
let ringsHeard = 0;
let crateHeard = false;
let endHeard = false;

function announce(text) {
  statusLine.textContent = text;
}

function startSortie() {
  plane = createPlane();
  sortie = createSortie();
  camera.heading = plane.heading;
  camera.pitch = 0;
  camera.roll = 0;
  ringsHeard = 0;
  crateHeard = false;
  endHeard = false;
  state = "flying";
  audio.ensure();
  announce("Sortie started. Leg 1: fly through the glowing rings.");
}

function handleEvents() {
  for (const event of input.drainEvents()) {
    if (event === "mute") {
      const muted = audio.toggleMute();
      announce(muted ? "Sound muted." : "Sound on.");
      continue;
    }
    if (state === "title") {
      if (event === "confirm" || event === "restart") startSortie();
    } else if (state === "flying") {
      if (event === "drop") {
        if (dropCrate(sortie, plane)) {
          audio.dropWhistle();
          announce("Mail away.");
        }
      } else if (event === "camera") {
        cameraMode = cameraMode === "chase" ? "cockpit" : "chase";
        announce(cameraMode === "cockpit" ? "Cockpit view." : "Chase view.");
      } else if (event === "pause") {
        state = "paused";
      } else if (event === "restart") {
        startSortie();
      }
    } else if (state === "paused") {
      if (event === "pause" || event === "confirm") state = "flying";
      else if (event === "restart") startSortie();
    } else if (state === "debrief") {
      if (event === "restart" || event === "confirm") startSortie();
    }
  }
}

function stepGame(dt) {
  const command = input.command(canvas.width, canvas.height);
  lastCommand = command;
  const substeps = Math.max(1, Math.round(dt / (1 / 120)));
  const subDt = dt / substeps;
  for (let i = 0; i < substeps; i++) {
    const prev = { x: plane.x, y: plane.y, z: plane.z };
    stepPlane(plane, command, subDt);
    stepSortie(sortie, plane, prev, subDt);
  }
  if (sortie.ringsFlown > ringsHeard) {
    ringsHeard = sortie.ringsFlown;
    audio.ringChime();
    announce(sortie.message);
  }
  if (sortie.crate && sortie.crate.landed && !crateHeard) {
    crateHeard = true;
    announce(sortie.message);
  }
  if (sortie.finished && !endHeard) {
    endHeard = true;
    audio.thud();
    state = "debrief";
    announce(sortie.outcome);
  }
  audio.update(plane, state === "flying");
}

function render(time) {
  updateCamera(camera, plane, 1 / 60, cameraMode);
  renderWorld(ctx, camera, plane, sortie, time, cameraMode, lastCommand);
  if (state === "title") {
    drawTitle(ctx, time);
  } else {
    drawHud(ctx, plane, sortie, cameraMode, time);
    if (state === "paused") drawPause(ctx);
    if (state === "debrief") drawDebrief(ctx, plane, sortie);
  }
}

// Screenshot staging: ?shot=1-ring-chase and friends. The scene is flown
// with fixed ticks, rendered once the camera settles, then flagged ready.
const shotName = new URLSearchParams(window.location.search).get("shot");
if (shotName && SHOTS[shotName]) {
  const scene = SHOTS[shotName]();
  plane = scene.plane;
  sortie = scene.sortie;
  cameraMode = scene.mode;
  state = scene.debrief ? "debrief" : "flying";
  camera.heading = plane.heading;
  camera.pitch = plane.pitch * 0.82 - 0.05;
  camera.roll = plane.roll * 0.38;
  let frames = 0;
  const stageFrame = () => {
    render(12.5);
    frames += 1;
    if (frames < 4) requestAnimationFrame(stageFrame);
    else window.__shotReady = true;
  };
  requestAnimationFrame(stageFrame);
} else {
  camera.heading = plane.heading;
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    handleEvents();
    if (state === "flying") stepGame(dt);
    else if (state === "title") {
      // A slow cinematic drift behind the title panel.
      plane.heading += dt * 0.05;
      plane.x += Math.sin(plane.heading) * 18 * dt;
      plane.z -= Math.cos(plane.heading) * 18 * dt;
      plane.y = 420 + Math.sin(now / 2400) * 24;
      plane.roll = Math.sin(now / 3000) * 0.14;
    }
    render(now / 1000);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
