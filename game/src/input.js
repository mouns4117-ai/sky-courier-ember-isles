// Pilot input: keyboard and mouse. The keyboard flies the plane directly;
// the mouse, while held down, steers toward the pointer like a yoke. One-shot
// actions (drop, camera, pause) are queued as events for the main loop.

import { KEYS } from "./config.js";

export function createInput(canvas) {
  const held = new Set();
  const events = [];
  const mouse = { down: false, x: 0, y: 0 };

  function onKeyDown(event) {
    if (event.repeat) {
      held.add(event.code);
      return;
    }
    held.add(event.code);
    if (KEYS.drop.includes(event.code)) events.push("drop");
    if (KEYS.camera.includes(event.code)) events.push("camera");
    if (KEYS.pause.includes(event.code)) events.push("pause");
    if (KEYS.restart.includes(event.code)) events.push("restart");
    if (KEYS.mute.includes(event.code)) events.push("mute");
    if (event.code === "Enter" || event.code === "Space") events.push("confirm");
    if (event.code.startsWith("Arrow") || event.code === "Space") event.preventDefault();
  }

  function onKeyUp(event) {
    held.delete(event.code);
  }

  function onMouseDown(event) {
    mouse.down = true;
    mouse.x = event.clientX;
    mouse.y = event.clientY;
    events.push("confirm");
  }

  function onMouseMove(event) {
    mouse.x = event.clientX;
    mouse.y = event.clientY;
  }

  function onMouseUp() {
    mouse.down = false;
  }

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  canvas.addEventListener("mousedown", onMouseDown);
  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseup", onMouseUp);

  function anyHeld(codes) {
    return codes.some((code) => held.has(code));
  }

  // The pilot's current command, each axis in -1..1.
  function command(width, height) {
    let pitch = 0;
    let roll = 0;
    let throttleDelta = 0;
    if (anyHeld(KEYS.pitchUp)) pitch += 1;
    if (anyHeld(KEYS.pitchDown)) pitch -= 1;
    if (anyHeld(KEYS.rollLeft)) roll -= 1;
    if (anyHeld(KEYS.rollRight)) roll += 1;
    if (anyHeld(KEYS.throttleUp)) throttleDelta += 1;
    if (anyHeld(KEYS.throttleDown)) throttleDelta -= 1;

    if (mouse.down && pitch === 0 && roll === 0) {
      // Yoke steering: pointer offset from centre becomes pitch and roll.
      const dx = (mouse.x / width - 0.5) * 2;
      const dy = (mouse.y / height - 0.5) * 2;
      roll = Math.max(-1, Math.min(1, dx * 1.6));
      pitch = Math.max(-1, Math.min(1, -dy * 1.4));
    }
    return { pitch, roll, throttleDelta };
  }

  function drainEvents() {
    const drained = events.slice();
    events.length = 0;
    return drained;
  }

  return { command, drainEvents };
}
