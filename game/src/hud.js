// Instruments and screens: the lit cockpit furniture the pilot flies by.
// A compass strip with the target marker, speed and altitude tapes, an
// artificial horizon, throttle/fuel/hull bars, a minimap of the archipelago,
// mission banners and warnings — plus the title and debrief screens.

import { WORLD, PLANE } from "./config.js";
import { terrainHeight, PLACES } from "./terrain.js";
import { headingDeg, speedKnots, altitudeFeet, altitudeAboveGround } from "./physics.js";
import { currentTarget, targetGuidance, RINGS } from "./missions.js";

const INK = "#f4ead2";
const AMBER = "#ffb84d";
const TEAL = "#6fd8c8";
const RED = "#ff6a55";
const PANEL = "rgba(16,24,36,0.72)";
const PANEL_EDGE = "rgba(255,196,110,0.35)";

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
}

function text(ctx, value, x, y, size, colour, align = "left", weight = "600") {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(value, x, y);
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function drawCompass(ctx, plane, sortie, width) {
  const w = Math.min(520, width * 0.46);
  const x = width / 2 - w / 2;
  const y = 14;
  panel(ctx, x, y, w, 44);
  const hdg = headingDeg(plane);
  const pxPerDeg = w / 120;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 4, y + 4, w - 8, 36);
  ctx.clip();
  for (let d = -70; d <= 70; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const px = width / 2 + (deg - hdg + (deg - hdg > 180 ? -360 : deg - hdg < -180 ? 360 : 0)) * pxPerDeg;
    if (px < x + 6 || px > x + w - 6) continue;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? INK : "rgba(244,234,210,0.45)";
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(px, y + 30);
    ctx.lineTo(px, y + (major ? 16 : 22));
    ctx.stroke();
    if (major) {
      const label = deg === 0 ? "N" : deg === 90 ? "E" : deg === 180 ? "S" : deg === 270 ? "W" : String(deg / 10).padStart(2, "0");
      text(ctx, label, px, y + 10, 11, INK, "center", "700");
    }
  }
  // Target marker on the strip.
  const guidance = targetGuidance(sortie, plane);
  let rel = guidance.bearingDeg - hdg;
  if (rel > 180) rel -= 360;
  if (rel < -180) rel += 360;
  const tx = width / 2 + Math.max(-58, Math.min(58, rel)) * pxPerDeg;
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(tx, y + 34);
  ctx.lineTo(tx - 5, y + 42);
  ctx.lineTo(tx + 5, y + 42);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  text(ctx, `HDG ${String(Math.round(hdg)).padStart(3, "0")}°`, width / 2, y + 52, 13, INK, "center", "700");
}

function drawTape(ctx, x, y, h, value, step, label, unit, colour, format, minValue = -Infinity) {
  const w = 76;
  panel(ctx, x, y, w, h);
  const pxPerUnit = h / (step * 6);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 3, y + 3, w - 6, h - 6);
  ctx.clip();
  const base = Math.round(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    if (v < minValue) continue;
    const py = y + h / 2 - (v - value) * pxPerUnit;
    if (py < y + 24 || py > y + h - 22) continue;
    ctx.strokeStyle = "rgba(244,234,210,0.5)";
    ctx.beginPath();
    ctx.moveTo(x + w - 16, py);
    ctx.lineTo(x + w - 6, py);
    ctx.stroke();
    text(ctx, format(v), x + w - 20, py, 10.5, "rgba(244,234,210,0.8)", "right");
  }
  ctx.restore();
  // The reading window.
  ctx.fillStyle = "rgba(8,12,20,0.92)";
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x + 6, y + h / 2 - 15, w - 12, 30, 5);
  ctx.fill();
  ctx.stroke();
  text(ctx, format(Math.round(value)), x + w / 2, y + h / 2 + 1, 17, colour, "center", "800");
  text(ctx, label, x + w / 2, y + 12, 10, INK, "center", "700");
  text(ctx, unit, x + w / 2, y + h - 11, 9.5, "rgba(244,234,210,0.65)", "center");
}

function drawAttitude(ctx, plane, cx, cy, r) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const pitchPx = plane.pitch * r * 1.5;
  ctx.fillStyle = "#3f7fb8";
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = "#8a5a33";
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r * 1.6, pitchPx);
  ctx.lineTo(r * 1.6, pitchPx);
  ctx.stroke();
  ctx.strokeStyle = "rgba(244,234,210,0.6)";
  ctx.lineWidth = 1;
  for (const d of [-0.35, 0.35]) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.4, pitchPx + d * r * 1.5);
    ctx.lineTo(r * 0.4, pitchPx + d * r * 1.5);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy);
  ctx.lineTo(cx - r * 0.18, cy);
  ctx.lineTo(cx - r * 0.1, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy);
  ctx.lineTo(cx + r * 0.18, cy);
  ctx.lineTo(cx + r * 0.1, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
  ctx.fill();
}

function drawBar(ctx, x, y, w, fraction, label, colour, warnAt) {
  text(ctx, label, x, y + 6, 10.5, INK, "left", "700");
  ctx.fillStyle = "rgba(8,12,20,0.8)";
  ctx.beginPath();
  ctx.roundRect(x + 58, y, w, 12, 4);
  ctx.fill();
  const f = Math.max(0, Math.min(1, fraction));
  ctx.fillStyle = f <= warnAt ? RED : colour;
  ctx.beginPath();
  ctx.roundRect(x + 58, y, Math.max(4, w * f), 12, 4);
  ctx.fill();
}

function drawMinimap(ctx, plane, sortie, x, y, size) {
  panel(ctx, x, y, size, size + 20);
  text(ctx, "EMBER ISLES", x + size / 2, y + 11, 10, INK, "center", "700");
  const mapY = y + 20;
  const span = WORLD.span;
  const toMap = (wx, wz) => [x + ((wx + span / 2) / span) * size, mapY + ((wz + span / 2) / span) * size];
  // Island shapes, sampled coarsely once per frame from the heightfield.
  const cells = 34;
  const cellPx = size / cells;
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const wx = -span / 2 + ((i + 0.5) / cells) * span;
      const wz = -span / 2 + ((j + 0.5) / cells) * span;
      const h = terrainHeight(wx, wz);
      if (h <= 0) continue;
      ctx.fillStyle = h > 240 ? "#9a8a76" : h > 60 ? "#7ba95e" : "#c9b183";
      ctx.fillRect(x + i * cellPx, mapY + j * cellPx, cellPx + 0.6, cellPx + 0.6);
    }
  }
  // Runway tick and place dots.
  ctx.strokeStyle = "#e8e2d4";
  ctx.lineWidth = 2;
  const [rx, ry] = toMap(WORLD.runway.x, WORLD.runway.z);
  ctx.beginPath();
  ctx.moveTo(rx - 5, ry);
  ctx.lineTo(rx + 5, ry);
  ctx.stroke();
  for (const place of PLACES) {
    const [px, py] = toMap(place.x, place.z);
    ctx.fillStyle = "rgba(244,234,210,0.75)";
    ctx.beginPath();
    ctx.arc(px, py, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  // Rings still to fly.
  if (sortie.leg === 1) {
    for (let i = sortie.ringIndex; i < RINGS.length; i++) {
      const [px, py] = toMap(RINGS[i].x, RINGS[i].z);
      ctx.strokeStyle = i === sortie.ringIndex ? AMBER : TEAL;
      ctx.lineWidth = i === sortie.ringIndex ? 2 : 1.2;
      ctx.beginPath();
      ctx.arc(px, py, i === sortie.ringIndex ? 4.4 : 3, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // Target and the plane.
  const target = currentTarget(sortie);
  const [tx, ty] = toMap(target.x, target.z);
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(tx, ty, 3.4, 0, Math.PI * 2);
  ctx.fill();
  const [px, py] = toMap(plane.x, plane.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(plane.heading);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(0, -6);
  ctx.lineTo(4, 5);
  ctx.lineTo(0, 2.4);
  ctx.lineTo(-4, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawMissionBanner(ctx, plane, sortie, width) {
  const guidance = targetGuidance(sortie, plane);
  const w = 330;
  panel(ctx, 14, 14, w, 96);
  const legNames = { 1: "LEG 1 · RING RUN", 2: "LEG 2 · MAIL DROP", 3: "LEG 3 · HOME" };
  text(ctx, legNames[sortie.leg], 26, 30, 12, AMBER, "left", "800");
  text(ctx, guidance.label, 26, 50, 13.5, INK, "left", "600");
  const rangeKm = (guidance.range / 1000).toFixed(1);
  text(ctx, `${rangeKm} km · bearing ${String(Math.round(guidance.bearingDeg)).padStart(3, "0")}°`, 26, 69, 12, TEAL, "left", "600");
  text(ctx, `SCORE ${sortie.score}`, 26, 90, 12.5, INK, "left", "700");
  text(ctx, formatTime(sortie.elapsed), 14 + w - 12, 90, 12.5, INK, "right", "700");
  if (sortie.leg === 2 && sortie.dropState === "carried") {
    const agl = Math.round(altitudeAboveGround(plane));
    const ready = guidance.range < 700 && agl < 420;
    text(ctx, ready ? "SPACE — drop the mail!" : `Drop below 420 m AGL (now ${agl} m)`, 26, 124, 12.5, ready ? AMBER : "rgba(244,234,210,0.8)", "left", "700");
  }
  if (sortie.elapsed < sortie.messageUntil) {
    const mw = Math.min(width * 0.62, 640);
    panel(ctx, width / 2 - mw / 2, 126, mw, 34);
    text(ctx, sortie.message, width / 2, 143, 14, INK, "center", "600");
  }
}

function drawWarnings(ctx, plane, width, height, time) {
  const warnings = [];
  if (plane.stalled) warnings.push("STALL — nose down, add power");
  if (plane.overspeed) warnings.push("OVERSPEED — ease off, the airframe is straining");
  if (plane.engineOut) warnings.push("ENGINE OUT — glide for Ember Field");
  else if (plane.fuel < 18) warnings.push("LOW FUEL");
  if (plane.hull < 35 && plane.hull > 0) warnings.push("HULL CRITICAL");
  if (altitudeAboveGround(plane) < 45 && plane.verticalSpeed < -6) warnings.push("SINK RATE — pull up");
  warnings.forEach((warning, i) => {
    const blink = 0.72 + 0.28 * Math.sin(time * 6);
    ctx.fillStyle = `rgba(120,20,10,${0.55 * blink})`;
    const w = 430;
    ctx.beginPath();
    ctx.roundRect(width / 2 - w / 2, height * 0.3 + i * 34, w, 28, 6);
    ctx.fill();
    text(ctx, warning, width / 2, height * 0.3 + i * 34 + 14, 14.5, "#ffd9cf", "center", "800");
  });
}

// Cockpit view: a lit instrument panel across the bottom of the screen.
function drawCockpit(ctx, plane, sortie, width, height) {
  const panelH = height * 0.3;
  const y = height - panelH;
  const dash = ctx.createLinearGradient(0, y, 0, height);
  dash.addColorStop(0, "#2c2620");
  dash.addColorStop(1, "#171310");
  ctx.fillStyle = dash;
  ctx.fillRect(0, y, width, panelH);
  ctx.fillStyle = "rgba(255,196,110,0.5)";
  ctx.fillRect(0, y, width, 2);
  // Windshield struts.
  ctx.fillStyle = "#241e18";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(width * 0.045, 0);
  ctx.lineTo(width * 0.1, y);
  ctx.lineTo(0, y);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(width, 0);
  ctx.lineTo(width * 0.955, 0);
  ctx.lineTo(width * 0.9, y);
  ctx.lineTo(width, y);
  ctx.closePath();
  ctx.fill();

  const cy = y + panelH * 0.52;
  const r = Math.min(panelH * 0.36, 64);
  const cx0 = width / 2;
  drawAttitude(ctx, plane, cx0, cy, r);
  drawDial(ctx, cx0 - r * 2.5, cy, r * 0.92, "AIRSPEED", `${Math.round(speedKnots(plane))}`, "kt", speedKnots(plane) / 240);
  drawDial(ctx, cx0 + r * 2.5, cy, r * 0.92, "ALTITUDE", `${Math.round(altitudeFeet(plane)).toLocaleString("en-US")}`, "ft", (altitudeFeet(plane) % 1000) / 1000);
  drawDial(ctx, cx0 - r * 4.6, cy, r * 0.78, "HEADING", `${String(Math.round(headingDeg(plane))).padStart(3, "0")}°`, "", headingDeg(plane) / 360);
  drawDial(ctx, cx0 + r * 4.6, cy, r * 0.78, "VERT SPEED", `${plane.verticalSpeed >= 0 ? "+" : ""}${Math.round(plane.verticalSpeed * 196.85)}`, "fpm", 0.5 + plane.verticalSpeed / 40);
  text(ctx, `THR ${Math.round(plane.throttle * 100)}%   FUEL ${Math.round(plane.fuel)}   HULL ${Math.round(plane.hull)}`, cx0, height - 16, 13, AMBER, "center", "700");
  text(ctx, "SKY COURIER · EMBER ISLES POSTAL SERVICE", cx0, y + 14, 10.5, "rgba(244,234,210,0.55)", "center", "700");
}

function drawDial(ctx, cx, cy, r, label, value, unit, fraction) {
  ctx.fillStyle = "#10151d";
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.strokeStyle = "rgba(244,234,210,0.5)";
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(a) * r * 0.82, cy - Math.cos(a) * r * 0.82);
    ctx.lineTo(cx + Math.sin(a) * r * 0.92, cy - Math.cos(a) * r * 0.92);
    ctx.stroke();
  }
  const needle = Math.max(0, Math.min(1, fraction)) * Math.PI * 2;
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.sin(needle) * r * 0.78, cy - Math.cos(needle) * r * 0.78);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, value, cx, cy + r * 0.42, Math.max(11, r * 0.3), INK, "center", "800");
  text(ctx, label, cx, cy - r * 0.42, Math.max(8, r * 0.16), "rgba(244,234,210,0.7)", "center", "700");
  if (unit) text(ctx, unit, cx, cy + r * 0.66, Math.max(8, r * 0.15), "rgba(244,234,210,0.55)", "center");
}

// All flight instruments for one frame. The cockpit furniture is drawn
// first so the banners and compass always sit on top of the windshield frame.
export function drawHud(ctx, plane, sortie, mode, time) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  if (mode === "cockpit") drawCockpit(ctx, plane, sortie, width, height);
  drawCompass(ctx, plane, sortie, width);
  drawMissionBanner(ctx, plane, sortie, width);
  const mapSize = Math.min(168, width * 0.16);
  drawMinimap(ctx, plane, sortie, width - mapSize - 14, 14, mapSize);

  if (mode !== "cockpit") {
    const tapeH = Math.min(300, height * 0.44);
    const tapeY = height / 2 - tapeH / 2;
    drawTape(ctx, 14, tapeY, tapeH, speedKnots(plane), 20, "SPEED", "knots", plane.stalled ? RED : TEAL, (v) => String(v));
    drawTape(ctx, width - 90, tapeY, tapeH, altitudeFeet(plane), 200, "ALTITUDE", "feet", AMBER, (v) => v.toLocaleString("en-US"), 0);
    text(ctx, `AGL ${Math.round(altitudeAboveGround(plane) * 3.28084)} ft`, width - 52, tapeY + tapeH + 16, 11, INK, "center", "600");
    drawAttitude(ctx, plane, width / 2, height - 78, 44);
    panel(ctx, 14, height - 118, 300, 104);
    drawBar(ctx, 26, height - 104, 200, plane.throttle, "THROTTLE", AMBER, -1);
    drawBar(ctx, 26, height - 78, 200, plane.fuel / PLANE.fuelCapacity, "FUEL", TEAL, 0.18);
    drawBar(ctx, 26, height - 52, 200, plane.hull / PLANE.hullMax, "HULL", "#9fd06f", 0.3);
    text(ctx, `${plane.verticalSpeed >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(plane.verticalSpeed * 196.85))} fpm`, 26, height - 26, 11.5, INK, "left", "600");
  }

  // Flight-path marker at screen centre.
  const cx = width / 2;
  const cy = height * 0.52;
  ctx.strokeStyle = "rgba(111,216,200,0.85)";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 20, cy);
  ctx.lineTo(cx - 11, cy);
  ctx.moveTo(cx + 11, cy);
  ctx.lineTo(cx + 20, cy);
  ctx.moveTo(cx, cy - 20);
  ctx.lineTo(cx, cy - 11);
  ctx.stroke();

  drawWarnings(ctx, plane, width, height, time);
}

export function drawTitle(ctx, time) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  ctx.fillStyle = "rgba(10,16,28,0.45)";
  ctx.fillRect(0, 0, width, height);
  const pw = Math.min(680, width * 0.8);
  const ph = Math.min(560, height * 0.86);
  const x = width / 2 - pw / 2;
  const y = height / 2 - ph / 2;
  panel(ctx, x, y, pw, ph);
  text(ctx, "SKY COURIER", width / 2, y + 58, 52, INK, "center", "800");
  text(ctx, "— EMBER ISLES POSTAL SERVICE —", width / 2, y + 100, 15, AMBER, "center", "700");
  text(ctx, "One mail plane, one archipelago, three legs home.", width / 2, y + 132, 15, "rgba(244,234,210,0.85)", "center", "500");

  const lines = [
    ["Leg 1 · Ring Run", "Thread six glowing rings over the isles."],
    ["Leg 2 · Mail Drop", "Drop the post at the Gull Rock beacon — low and slow, SPACE."],
    ["Leg 3 · Home", "Land at Ember Field, heading 090 or 270, gentle and slow."],
  ];
  lines.forEach(([head, body], i) => {
    text(ctx, head, x + 44, y + 176 + i * 44, 15, TEAL, "left", "800");
    text(ctx, body, x + 44, y + 198 + i * 44, 13.5, INK, "left", "500");
  });

  text(ctx, "W/S or ↑/↓ pitch · A/D or ←/→ roll · SHIFT/CTRL throttle", width / 2, y + ph - 118, 13.5, INK, "center", "600");
  text(ctx, "Hold the mouse to steer like a yoke · C camera · P pause · M mute", width / 2, y + ph - 94, 13.5, INK, "center", "600");
  text(ctx, "Mind the stall, the overspeed, and the fuel gauge. The sea is patient.", width / 2, y + ph - 70, 13, "rgba(244,234,210,0.75)", "center", "500");
  const pulse = 0.7 + 0.3 * Math.sin(time * 3);
  ctx.fillStyle = `rgba(255,184,77,${pulse})`;
  ctx.beginPath();
  ctx.roundRect(width / 2 - 170, y + ph - 54, 340, 38, 8);
  ctx.fill();
  text(ctx, "PRESS ENTER OR CLICK TO FLY", width / 2, y + ph - 35, 15, "#23180a", "center", "800");
}

export function drawDebrief(ctx, plane, sortie) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  ctx.fillStyle = "rgba(10,16,28,0.36)";
  ctx.fillRect(0, 0, width, height);
  const pw = Math.min(620, width * 0.82);
  const ph = Math.min(520, height * 0.84);
  const x = width / 2 - pw / 2;
  const y = height / 2 - ph / 2;
  panel(ctx, x, y, pw, ph);
  const landed = plane.landed;
  text(ctx, landed ? "SORTIE COMPLETE" : "SORTIE OVER", width / 2, y + 48, 30, landed ? TEAL : RED, "center", "800");
  text(ctx, sortie.outcome, width / 2, y + 86, 14.5, INK, "center", "500");

  const rows = [
    ["Rings threaded", `${sortie.ringsFlown} of ${RINGS.length} (${sortie.ringsCentred} dead centre)`],
    ["Mail drop", sortie.dropState === "delivered" ? `Delivered, ${sortie.dropDistance} m from the beacon` : sortie.dropState === "lost" ? "Lost at sea" : "Never dropped"],
    ["Landing", landed ? `Touchdown at ${Math.round(plane.touchdownSink * 196.85)} fpm, ${Math.round(plane.touchdownSpeed * 1.94384)} kt` : "—"],
    ["Time", formatTime(sortie.elapsed)],
    ["Fuel left", `${Math.round(plane.fuel)} units`],
    ["Hull left", `${Math.round(plane.hull)}%`],
  ];
  rows.forEach(([label, value], i) => {
    text(ctx, label, x + 48, y + 136 + i * 36, 14, "rgba(244,234,210,0.7)", "left", "600");
    text(ctx, value, x + pw - 48, y + 136 + i * 36, 14, INK, "right", "700");
  });

  text(ctx, "SCORE", width / 2, y + ph - 128, 13, AMBER, "center", "800");
  text(ctx, String(sortie.score), width / 2, y + ph - 98, 40, INK, "center", "800");
  text(ctx, sortie.grade, width / 2, y + ph - 62, 15, TEAL, "center", "700");
  text(ctx, "Press R or ENTER to fly the route again", width / 2, y + ph - 30, 13, "rgba(244,234,210,0.75)", "center", "600");
}

export function drawPause(ctx) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  ctx.fillStyle = "rgba(10,16,28,0.55)";
  ctx.fillRect(0, 0, width, height);
  text(ctx, "PAUSED", width / 2, height / 2 - 20, 36, INK, "center", "800");
  text(ctx, "P to resume · R to restart the sortie", width / 2, height / 2 + 22, 15, "rgba(244,234,210,0.85)", "center", "600");
}
