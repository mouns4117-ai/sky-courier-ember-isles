// World rendering: a software 3D view of the Ember Isles on a 2D canvas.
// The camera chases the mail plane; terrain is a heightfield mesh projected
// with a painter's algorithm, lit by a low golden-hour sun and softened by
// distance haze. The runway, rings, beacon and clouds are drawn in the same
// projected space so everything agrees.

import { WORLD } from "./config.js";
import { terrainHeight, terrainColour, makeRng } from "./terrain.js";
import { RINGS } from "./missions.js";

const SUN_AZIMUTH = -0.9; // radians; the sun sits low in the west
const SUN_ELEVATION = 0.32;
const HORIZON = [246, 196, 140];
const SKY_TOP = [38, 74, 130];
const SKY_MID = [110, 152, 196];

export function createCamera() {
  return { heading: 0, pitch: 0, roll: 0, x: 0, y: 0, z: 0 };
}

// Smoothly trail the plane: the camera leans into turns but never fights.
export function updateCamera(camera, plane, dt, mode) {
  const follow = 1 - Math.exp(-dt * 3.2);
  let dh = plane.heading - camera.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  camera.heading += dh * follow;
  camera.pitch += (plane.pitch * 0.82 - 0.05 - camera.pitch) * follow;
  camera.roll += (plane.roll * 0.38 - camera.roll) * follow;

  const back = mode === "cockpit" ? 0.6 : 17;
  const up = mode === "cockpit" ? 1.7 : 3.4;
  const fx = Math.sin(camera.heading) * Math.cos(camera.pitch);
  const fz = -Math.cos(camera.heading) * Math.cos(camera.pitch);
  const fy = Math.sin(camera.pitch);
  camera.x = plane.x - fx * back;
  camera.z = plane.z - fz * back;
  camera.y = plane.y - fy * back + up;
  return camera;
}

function cameraBasis(camera) {
  const ch = Math.cos(camera.heading);
  const sh = Math.sin(camera.heading);
  const cp = Math.cos(camera.pitch);
  const sp = Math.sin(camera.pitch);
  // Forward, right and up in world space (before roll).
  const fwd = [sh * cp, sp, -ch * cp];
  let right = [ch, 0, sh];
  let up = [
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0],
  ];
  // Apply camera roll around the forward axis.
  const cr = Math.cos(camera.roll);
  const sr = Math.sin(camera.roll);
  const rolledRight = [
    right[0] * cr + up[0] * sr,
    right[1] * cr + up[1] * sr,
    right[2] * cr + up[2] * sr,
  ];
  const rolledUp = [
    up[0] * cr - right[0] * sr,
    up[1] * cr - right[1] * sr,
    up[2] * cr - right[2] * sr,
  ];
  right = rolledRight;
  up = rolledUp;
  return { fwd, right, up };
}

function makeProjector(camera, width, height) {
  const { fwd, right, up } = cameraBasis(camera);
  const focal = height * 0.95;
  const cx = width / 2;
  const cy = height * 0.52;
  return function project(x, y, z) {
    const dx = x - camera.x;
    const dy = y - camera.y;
    const dz = z - camera.z;
    const depth = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
    if (depth < 2.5) return null;
    const sx = cx + ((dx * right[0] + dy * right[1] + dz * right[2]) / depth) * focal;
    const sy = cy - ((dx * up[0] + dy * up[1] + dz * up[2]) / depth) * focal;
    return { x: sx, y: sy, depth };
  };
}

function mixColour(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function rgb(c, alpha) {
  return alpha === undefined ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}

function drawSky(ctx, camera, width, height, project) {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, rgb(SKY_TOP));
  gradient.addColorStop(0.45, rgb(SKY_MID));
  gradient.addColorStop(0.72, rgb(HORIZON));
  gradient.addColorStop(1, rgb([214, 158, 110]));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  // The sun: a warm disc with a soft halo, placed by its world direction.
  const sunDir = [
    Math.sin(SUN_AZIMUTH) * Math.cos(SUN_ELEVATION),
    Math.sin(SUN_ELEVATION),
    -Math.cos(SUN_AZIMUTH) * Math.cos(SUN_ELEVATION),
  ];
  const sunPoint = project(
    camera.x + sunDir[0] * 8000,
    camera.y + sunDir[1] * 8000,
    camera.z + sunDir[2] * 8000,
  );
  if (sunPoint) {
    const halo = ctx.createRadialGradient(sunPoint.x, sunPoint.y, 4, sunPoint.x, sunPoint.y, height * 0.42);
    halo.addColorStop(0, "rgba(255,236,190,0.85)");
    halo.addColorStop(0.18, "rgba(255,205,130,0.38)");
    halo.addColorStop(1, "rgba(255,205,130,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#fff3d0";
    ctx.beginPath();
    ctx.arc(sunPoint.x, sunPoint.y, Math.max(10, height * 0.035), 0, Math.PI * 2);
    ctx.fill();
  }
}

const CELL = 58; // metres per terrain cell
const GRID = 46; // cells across the mesh

function drawTerrain(ctx, camera, project, time) {
  const originX = Math.round(camera.x / CELL) * CELL;
  const originZ = Math.round(camera.z / CELL) * CELL;
  const half = Math.floor(GRID / 2);
  const sunDir = [
    Math.sin(SUN_AZIMUTH) * Math.cos(SUN_ELEVATION),
    Math.sin(SUN_ELEVATION),
    -Math.cos(SUN_AZIMUTH) * Math.cos(SUN_ELEVATION),
  ];

  // Sample the heightfield once per frame on a snapped grid.
  const heights = [];
  for (let j = 0; j <= GRID; j++) {
    const row = [];
    for (let i = 0; i <= GRID; i++) {
      const x = originX + (i - half) * CELL;
      const z = originZ + (j - half) * CELL;
      row.push(terrainHeight(x, z));
    }
    heights.push(row);
  }

  const quads = [];
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const x0 = originX + (i - half) * CELL;
      const z0 = originZ + (j - half) * CELL;
      const h00 = heights[j][i];
      const h10 = heights[j][i + 1];
      const h01 = heights[j + 1][i];
      const h11 = heights[j + 1][i + 1];
      const midH = (h00 + h10 + h01 + h11) / 4;
      const corners = [
        project(x0, Math.max(h00, 0), z0),
        project(x0 + CELL, Math.max(h10, 0), z0),
        project(x0 + CELL, Math.max(h11, 0), z0 + CELL),
        project(x0, Math.max(h01, 0), z0 + CELL),
      ];
      if (corners.some((c) => c === null)) continue;
      const depth = (corners[0].depth + corners[2].depth) / 2;
      if (depth > 5200) continue;
      quads.push({ corners, depth, midH, h00, h10, h01, h11, x0, z0 });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);

  for (const q of quads) {
    // Face normal from the height gradient, for sun shading.
    const dhdx = (q.h10 - q.h00 + (q.h11 - q.h01)) / (2 * CELL);
    const dhdz = (q.h01 - q.h00 + (q.h11 - q.h10)) / (2 * CELL);
    const invLen = 1 / Math.hypot(dhdx, 1, dhdz);
    const nx = -dhdx * invLen;
    const ny = invLen;
    const nz = -dhdz * invLen;
    const lit = Math.max(0, nx * sunDir[0] + ny * sunDir[1] + nz * sunDir[2]);
    const slope = Math.hypot(dhdx, dhdz);
    let colour = terrainColour(q.midH, slope);
    let shade;
    if (q.midH < 0) {
      // Sea: flat-lit water with a faint per-cell glint, hashed from the
      // cell so it shimmers without banding or patchwork facets.
      const hash = Math.abs(Math.sin(q.x0 * 12.9898 + q.z0 * 78.233) * 43758.5453) % 1;
      const glint = hash * 0.045 + 0.015 * Math.sin(time * 1.3 + hash * 20);
      colour = mixColour(colour, [96, 178, 196], Math.max(0, glint));
      shade = 0.66 + sunDir[1] * 0.5;
    } else {
      shade = 0.66 + lit * 0.5;
    }
    colour = [
      Math.min(255, colour[0] * shade),
      Math.min(255, colour[1] * shade),
      Math.min(255, colour[2] * shade),
    ];
    const haze = Math.min(0.82, Math.max(0, (q.depth - 700) / 4200));
    colour = mixColour(colour, HORIZON, haze);
    ctx.fillStyle = rgb(colour);
    ctx.strokeStyle = rgb(colour);
    ctx.lineWidth = 1;
    // Expand each quad a hair from its centroid so neighbours overlap and
    // no hairline seams show between cells.
    const cxq = (q.corners[0].x + q.corners[1].x + q.corners[2].x + q.corners[3].x) / 4;
    const cyq = (q.corners[0].y + q.corners[1].y + q.corners[2].y + q.corners[3].y) / 4;
    ctx.beginPath();
    q.corners.forEach((c, i) => {
      const ex = cxq + (c.x - cxq) * 1.035;
      const ey = cyq + (c.y - cyq) * 1.035;
      if (i === 0) ctx.moveTo(ex, ey);
      else ctx.lineTo(ex, ey);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function drawRunway(ctx, project, time) {
  const r = WORLD.runway;
  const y = r.elevation + 0.5;
  const hx = r.length / 2;
  const hz = r.width / 2;
  const corners = [
    project(r.x - hx, y, r.z - hz),
    project(r.x + hx, y, r.z - hz),
    project(r.x + hx, y, r.z + hz),
    project(r.x - hx, y, r.z + hz),
  ];
  if (corners.some((c) => c === null)) return;
  ctx.fillStyle = "#33373d";
  ctx.beginPath();
  corners.forEach((c, i) => (i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y)));
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(240,240,230,0.85)";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Centreline dashes and threshold bars.
  ctx.strokeStyle = "rgba(245,245,235,0.9)";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let d = -hx + 30; d < hx - 30; d += 46) {
    const a = project(r.x + d, y + 0.15, r.z);
    const b = project(r.x + d + 24, y + 0.15, r.z);
    if (a && b) {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
  }
  ctx.stroke();
  ctx.fillStyle = "rgba(245,245,235,0.9)";
  for (const endX of [r.x - hx + 12, r.x + hx - 12]) {
    for (let s = -2; s <= 2; s++) {
      const p = project(endX, y + 0.15, r.z + s * 6);
      if (p) ctx.fillRect(p.x - 1.6, p.y - 1.6, 3.2, 3.2);
    }
  }

  // Edge lights, blinking gently so the strip reads from the air.
  const blink = 0.55 + 0.45 * Math.sin(time * 2.4);
  for (let d = -hx; d <= hx; d += 62) {
    for (const side of [-hz - 2, hz + 2]) {
      const p = project(r.x + d, y + 1, r.z + side);
      if (!p) continue;
      const size = Math.max(1.2, 260 / p.depth);
      ctx.fillStyle = `rgba(255,214,120,${blink})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // The little apron hut and windsock beside the strip.
  const hut = project(r.x - 120, y + 6, r.z + hz + 26);
  const hutBase = project(r.x - 120, y, r.z + hz + 26);
  if (hut && hutBase) {
    const w = Math.max(3, 900 / hut.depth);
    ctx.fillStyle = "#7a4a32";
    ctx.fillRect(hut.x - w, hut.y, w * 2, hutBase.y - hut.y);
    ctx.fillStyle = "#a83c2a";
    ctx.beginPath();
    ctx.moveTo(hut.x - w * 1.3, hut.y);
    ctx.lineTo(hut.x, hut.y - w * 0.8);
    ctx.lineTo(hut.x + w * 1.3, hut.y);
    ctx.closePath();
    ctx.fill();
  }
}

function drawRing(ctx, project, ring, state, time) {
  const rad = (ring.headingDeg * Math.PI) / 180;
  const rightX = Math.cos(rad);
  const rightZ = Math.sin(rad);
  const points = [];
  const SEGMENTS = 28;
  for (let i = 0; i <= SEGMENTS; i++) {
    const a = (i / SEGMENTS) * Math.PI * 2;
    const px = ring.x + rightX * Math.cos(a) * 26;
    const pz = ring.z + rightZ * Math.cos(a) * 26;
    const py = ring.y + Math.sin(a) * 26;
    const p = project(px, py, pz);
    if (!p) return;
    points.push(p);
  }
  const pulse = state === "next" ? 0.75 + 0.25 * Math.sin(time * 4) : 1;
  const depth = points[0].depth;
  const glowWidth = Math.max(2, 900 / depth);
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  if (state === "next") {
    ctx.strokeStyle = `rgba(255,176,66,${0.35 * pulse})`;
    ctx.lineWidth = glowWidth * 3.2;
    ctx.stroke();
    ctx.strokeStyle = `rgba(255,196,92,${0.95 * pulse})`;
    ctx.lineWidth = glowWidth;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,190,90,0.10)";
    ctx.fill();
  } else {
    ctx.strokeStyle = "rgba(110,220,205,0.55)";
    ctx.lineWidth = Math.max(1.2, glowWidth * 0.7);
    ctx.stroke();
  }
}

function drawBeacon(ctx, project, time, active) {
  const b = WORLD.beacon;
  const groundY = terrainHeight(b.x, b.z);
  const base = project(b.x, groundY, b.z);
  const top = project(b.x, groundY + 260, b.z);
  if (!base || !top) return;
  const width = Math.max(3, 2800 / base.depth);
  const gradient = ctx.createLinearGradient(0, top.y, 0, base.y);
  gradient.addColorStop(0, "rgba(255,120,90,0)");
  gradient.addColorStop(1, active ? "rgba(255,120,90,0.62)" : "rgba(255,120,90,0.3)");
  ctx.fillStyle = gradient;
  ctx.fillRect(base.x - width / 2, top.y, width, base.y - top.y);

  // Target circle on the ground, pulsing while the drop is live.
  const pulse = active ? 1 + 0.06 * Math.sin(time * 3) : 1;
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const p = project(b.x + Math.cos(a) * 60 * pulse, groundY + 1, b.z + Math.sin(a) * 60 * pulse);
    if (!p) return;
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.strokeStyle = active ? "rgba(255,140,90,0.95)" : "rgba(255,140,90,0.45)";
  ctx.lineWidth = Math.max(1.4, 500 / base.depth);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,140,90,0.12)";
  ctx.fill();

  // The keeper's hut and a striped beacon post.
  const postTop = project(b.x, groundY + 22, b.z);
  if (postTop) {
    ctx.strokeStyle = "#e8e2d4";
    ctx.lineWidth = Math.max(1.5, 300 / base.depth);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(postTop.x, postTop.y);
    ctx.stroke();
    ctx.fillStyle = "#d84a30";
    ctx.beginPath();
    ctx.arc(postTop.x, postTop.y, Math.max(1.6, 260 / base.depth), 0, Math.PI * 2);
    ctx.fill();
  }
}

// Deterministic tree scatter: pines on the green slopes, sampled once from
// the heightfield so every frame and every run grows the same forest.
const TREES = [];
{
  const rng = makeRng(4242);
  let guard = 0;
  while (TREES.length < 520 && guard < 6000) {
    guard += 1;
    const x = (rng() - 0.5) * 8200;
    const z = (rng() - 0.5) * 8200;
    const h = terrainHeight(x, z);
    if (h < 9 || h > 165) continue;
    const slope = Math.abs(terrainHeight(x + 24, z) - h) + Math.abs(terrainHeight(x, z + 24) - h);
    if (slope > 14) continue;
    TREES.push({ x, z, h, size: 7 + rng() * 6, lean: (rng() - 0.5) * 0.16 });
  }
}

function drawTrees(ctx, project) {
  const drawn = [];
  for (const tree of TREES) {
    const p = project(tree.x, tree.h, tree.z);
    if (!p || p.depth > 2600) continue;
    drawn.push({ p, tree });
  }
  drawn.sort((a, b) => b.p.depth - a.p.depth);
  for (const { p, tree } of drawn) {
    const s = (tree.size * 300) / p.depth;
    if (s < 1.4) continue;
    const haze = Math.min(0.75, Math.max(0, (p.depth - 700) / 4200));
    const trunk = mixColour([94, 64, 40], HORIZON, haze);
    const crown = mixColour([44, 96, 52], HORIZON, haze);
    const crownLight = mixColour([70, 128, 64], HORIZON, haze);
    ctx.strokeStyle = rgb(trunk);
    ctx.lineWidth = Math.max(1, s * 0.14);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + tree.lean * s, p.y - s * 0.5);
    ctx.stroke();
    const topX = p.x + tree.lean * s * 1.6;
    const topY = p.y - s * 1.9;
    ctx.fillStyle = rgb(crown);
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.lineTo(p.x + s * 0.62, p.y - s * 0.42);
    ctx.lineTo(p.x - s * 0.62, p.y - s * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgb(crownLight);
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.lineTo(p.x + s * 0.4, p.y - s * 0.42);
    ctx.lineTo(p.x, p.y - s * 0.42);
    ctx.closePath();
    ctx.fill();
  }
}

// Deterministic cloud field and volcano smoke, fixed in the world.
const CLOUDS = [];
{
  const rng = makeRng(777);
  for (let i = 0; i < 42; i++) {
    CLOUDS.push({
      x: (rng() - 0.5) * 8000,
      y: 520 + rng() * 380,
      z: (rng() - 0.5) * 8000,
      scale: 60 + rng() * 130,
      puffs: 3 + Math.floor(rng() * 3),
      seed: rng() * 100,
    });
  }
}

function drawClouds(ctx, project, time) {
  const drawn = [];
  for (const cloud of CLOUDS) {
    const drift = ((time * 2.2 + cloud.seed * 10) % 400) - 200;
    const p = project(cloud.x + drift, cloud.y, cloud.z);
    if (p) drawn.push({ p, cloud });
  }
  drawn.sort((a, b) => b.p.depth - a.p.depth);
  for (const { p, cloud } of drawn) {
    const size = (cloud.scale * 340) / p.depth;
    if (size < 4) continue;
    const rng = makeRng(Math.floor(cloud.seed * 1000));
    for (let i = 0; i < cloud.puffs; i++) {
      const ox = (rng() - 0.5) * size * 1.7;
      const oy = (rng() - 0.5) * size * 0.4;
      const r = size * (0.42 + rng() * 0.3);
      const g = ctx.createRadialGradient(p.x + ox, p.y + oy, 1, p.x + ox, p.y + oy, r);
      g.addColorStop(0, "rgba(255,250,240,0.5)");
      g.addColorStop(1, "rgba(255,250,240,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x + ox, p.y + oy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawVolcanoSmoke(ctx, project, time) {
  const coneX = -950;
  const coneZ = -150;
  const coneY = terrainHeight(coneX, coneZ);
  for (let i = 0; i < 16; i++) {
    const t = ((time * 0.05 + i / 16) % 1 + 1) % 1;
    const y = coneY + 20 + t * 340;
    const x = coneX + t * 190 + Math.sin(t * 9 + i) * 14;
    const z = coneZ + t * 60;
    const p = project(x, y, z);
    if (!p) continue;
    const r = (14 + t * 60) * (340 / p.depth);
    if (r < 2) continue;
    const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, r);
    g.addColorStop(0, `rgba(120,112,108,${0.34 * (1 - t)})`);
    g.addColorStop(1, "rgba(120,112,108,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCrate(ctx, project, crate) {
  if (!crate) return;
  const p = project(crate.x, crate.y, crate.z);
  if (!p) return;
  const s = Math.max(2, 420 / p.depth);
  // Parachute canopy.
  if (!crate.landed) {
    ctx.fillStyle = "#e8b13c";
    ctx.beginPath();
    ctx.arc(p.x, p.y - s * 1.5, s * 1.15, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(60,50,40,0.7)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p.x - s * 1.1, p.y - s * 1.5);
    ctx.lineTo(p.x, p.y);
    ctx.moveTo(p.x + s * 1.1, p.y - s * 1.5);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  ctx.fillStyle = "#8a5a2e";
  ctx.fillRect(p.x - s * 0.55, p.y - s * 0.4, s * 1.1, s * 0.8);
  ctx.strokeStyle = "#5e3d1e";
  ctx.strokeRect(p.x - s * 0.55, p.y - s * 0.4, s * 1.1, s * 0.8);
}

// The mail plane itself, drawn in screen space at its projected position:
// a high-wing courier with a spinning prop, banking with the pilot's roll.
export function drawPlane(ctx, project, plane, time, command) {
  const p = project(plane.x, plane.y, plane.z);
  if (!p) return;
  const scale = Math.min(2.6, Math.max(0.9, 1500 / p.depth)) * (ctx.canvas.height / 720);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(-plane.roll * 0.82);
  ctx.scale(scale, scale);
  const bob = Math.sin(time * 7) * 0.6;
  ctx.translate(0, bob);

  // Wingtip vapour when pulling hard in a turn.
  if (Math.abs(plane.roll) > 0.55 && plane.speed > 60) {
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 2;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 58, 2);
      ctx.quadraticCurveTo(side * 66, 12, side * 60, 26);
      ctx.stroke();
    }
  }

  // Tailplane and fin.
  ctx.fillStyle = "#b3402e";
  ctx.beginPath();
  ctx.moveTo(-22, 16);
  ctx.lineTo(22, 16);
  ctx.lineTo(16, 24);
  ctx.lineTo(-16, 24);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#93331f";
  ctx.beginPath();
  ctx.moveTo(-3, 10);
  ctx.lineTo(3, 10);
  ctx.lineTo(2, 26);
  ctx.lineTo(-2, 26);
  ctx.closePath();
  ctx.fill();

  // Main wing with ailerons that answer the roll command.
  const aileron = (command ? command.roll : 0) * 5;
  ctx.fillStyle = "#c94f36";
  ctx.beginPath();
  ctx.moveTo(-62, -2);
  ctx.lineTo(-8, -8);
  ctx.lineTo(8, -8);
  ctx.lineTo(62, -2);
  ctx.lineTo(58, 5 + aileron * 0.4);
  ctx.lineTo(-58, 5 - aileron * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#e8b13c";
  ctx.fillRect(-62, -2, 9, 6);
  ctx.fillRect(53, -2, 9, 6);

  // Fuselage, seen from behind and above.
  const body = ctx.createLinearGradient(0, -26, 0, 26);
  body.addColorStop(0, "#e0583f");
  body.addColorStop(1, "#a83a26");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.quadraticCurveTo(9, -18, 8, 2);
  ctx.quadraticCurveTo(7, 18, 3, 26);
  ctx.lineTo(-3, 26);
  ctx.quadraticCurveTo(-7, 18, -8, 2);
  ctx.quadraticCurveTo(-9, -18, 0, -30);
  ctx.closePath();
  ctx.fill();

  // Canopy glint and the mail satchel behind it.
  ctx.fillStyle = "#bfe3f2";
  ctx.beginPath();
  ctx.ellipse(0, -12, 5.5, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath();
  ctx.ellipse(-1.8, -15, 2, 4, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7a4a26";
  ctx.fillRect(-5, 1, 10, 7);

  // Propeller disc, blurred by speed.
  const propAlpha = plane.engineOut ? 0.12 : 0.3;
  ctx.fillStyle = `rgba(230,230,230,${propAlpha})`;
  ctx.beginPath();
  ctx.ellipse(0, -31, 17, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#3a3f46";
  ctx.beginPath();
  ctx.arc(0, -31, 2.6, 0, Math.PI * 2);
  ctx.fill();

  // Fixed gear legs.
  ctx.strokeStyle = "#2e3238";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-6, 8);
  ctx.lineTo(-11, 20);
  ctx.moveTo(6, 8);
  ctx.lineTo(11, 20);
  ctx.stroke();
  ctx.fillStyle = "#1d2026";
  ctx.beginPath();
  ctx.arc(-11, 21, 3, 0, Math.PI * 2);
  ctx.arc(11, 21, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

// Render the whole world for one frame.
export function renderWorld(ctx, camera, plane, sortie, time, mode, command) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  const project = makeProjector(camera, width, height);
  drawSky(ctx, camera, width, height, project);
  drawTerrain(ctx, camera, project, time);
  drawTrees(ctx, project);
  drawRunway(ctx, project, time);
  drawBeacon(ctx, project, time, sortie.leg === 2 && sortie.dropState === "carried");
  if (sortie.leg === 1) {
    for (let i = sortie.ringIndex; i < RINGS.length; i++) {
      drawRing(ctx, project, RINGS[i], i === sortie.ringIndex ? "next" : "later", time);
    }
  }
  drawVolcanoSmoke(ctx, project, time);
  drawCrate(ctx, project, sortie.crate);
  drawClouds(ctx, project, time);
  if (mode !== "cockpit") drawPlane(ctx, project, plane, time, command);
  return project;
}
