// Aurora Canyon renderer — chase camera, pseudo-3D, plain 2D canvas.
//
// The sky (stars, aurora curtains, moon) is drawn in screen space and
// swings with heading. Everything grounded is projected from world
// metres relative to the aircraft: canyon walls, peaks, pines, the
// frozen river, the lake and its ice strip, then the gates, then the
// NORDLYS-7 herself in the foreground.

import { canyonHalf, riverX, wallHeight } from './world.js';

/**
 * Build the per-frame camera. `project` maps a world point to screen
 * pixels, or returns null when the point is behind the near plane.
 */
export function makeCamera(state, W, H) {
  const focal = H * 0.92;
  const horizon = H * 0.455 + state.pitch * H * 0.55;
  const sinH = Math.sin(state.heading);
  const cosH = Math.cos(state.heading);

  return {
    W,
    H,
    focal,
    horizon,
    project(wx, wy, wz) {
      const dx = wx - state.x;
      const dz = wz - state.z;
      const fwd = dx * sinH + dz * cosH;
      if (fwd < 6) return null;
      const right = dx * cosH - dz * sinH;
      return {
        x: W / 2 + (right / fwd) * focal,
        y: horizon - ((wy - state.y) / fwd) * focal,
        fwd,
        scale: focal / fwd,
      };
    },
  };
}

function fillPoly(ctx, points, fill) {
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokePath(ctx, points, style, width) {
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.stroke();
}

function disc(ctx, x, y, r, fill) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 6.29);
  ctx.fillStyle = fill;
  ctx.fill();
}

// ---------------------------------------------------------------- sky ---

export function drawSky(ctx, cam, state, world, t) {
  const { W, H } = cam;
  const gradient = ctx.createLinearGradient(0, 0, 0, cam.horizon + 60);
  gradient.addColorStop(0, '#02081c');
  gradient.addColorStop(0.45, '#071a3a');
  gradient.addColorStop(0.8, '#0d2c52');
  gradient.addColorStop(1, '#17506e');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);

  drawStars(ctx, cam, state, world, t);
  drawAurora(ctx, cam, state, t);
  drawMoon(ctx, cam, state);
}

function drawStars(ctx, cam, state, world, t) {
  for (const star of world.stars) {
    const rel = Math.atan2(
      Math.sin(star.az - state.heading),
      Math.cos(star.az - state.heading),
    );
    if (Math.abs(rel) > 1.15) continue;
    const x = cam.W / 2 + rel * cam.focal;
    const y = cam.horizon - Math.tan(star.el) * cam.focal * 0.72;
    if (y < -4 || y > cam.horizon) continue;
    const twinkle = 0.65 + 0.35 * Math.sin(t * 2.2 + star.tw);
    ctx.globalAlpha = star.mag * twinkle;
    ctx.fillStyle = '#eaf4ff';
    const size = star.mag > 0.88 ? 1.9 : 1.15;
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
  }
  ctx.globalAlpha = 1;
}

function drawAurora(ctx, cam, state, t) {
  const { W } = cam;
  const drift = -state.heading * cam.focal * 0.55;
  const curtains = [
    { base: 0.10, amp: 46, rgb: '61,255,176', alpha: 0.34, speed: 0.16, drop: 150 },
    { base: 0.17, amp: 62, rgb: '45,220,255', alpha: 0.22, speed: 0.11, drop: 190 },
    { base: 0.05, amp: 34, rgb: '176,102,255', alpha: 0.16, speed: 0.21, drop: 110 },
  ];

  for (const curtain of curtains) {
    const topEdge = [];
    const bottomEdge = [];
    for (let x = -40; x <= W + 40; x += 26) {
      const u = (x - drift) / W;
      const wave =
        Math.sin(u * 5.1 + t * curtain.speed * 6) * curtain.amp +
        Math.sin(u * 11.7 - t * curtain.speed * 9) * curtain.amp * 0.34;
      const y = cam.horizon * curtain.base * 2.1 + wave + 30;
      topEdge.push({ x, y });
      bottomEdge.push({
        x,
        y: y + curtain.drop * (0.75 + 0.25 * Math.sin(u * 7 + t * curtain.speed * 4)),
      });
    }

    const fade = ctx.createLinearGradient(0, topEdge[0].y, 0, bottomEdge[0].y);
    fade.addColorStop(0, `rgba(${curtain.rgb},0)`);
    fade.addColorStop(0.25, `rgba(${curtain.rgb},${curtain.alpha})`);
    fade.addColorStop(1, `rgba(${curtain.rgb},0)`);
    fillPoly(ctx, [...topEdge, ...[...bottomEdge].reverse()], fade);

    // The bright hem where the curtain folds.
    const hem = bottomEdge.map((p) => ({ x: p.x, y: p.y - curtain.drop * 0.55 }));
    strokePath(ctx, hem, `rgba(${curtain.rgb},${curtain.alpha * 0.9})`, 2);
  }
}

function drawMoon(ctx, cam, state) {
  const rel = Math.atan2(Math.sin(0.62 - state.heading), Math.cos(0.62 - state.heading));
  if (Math.abs(rel) > 1.2) return;
  const x = cam.W / 2 + rel * cam.focal;
  const y = cam.horizon - cam.H * 0.34;

  const glow = ctx.createRadialGradient(x, y, 8, x, y, 95);
  glow.addColorStop(0, 'rgba(220,238,255,0.5)');
  glow.addColorStop(1, 'rgba(220,238,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - 95, y - 95, 190, 190);

  disc(ctx, x, y, 27, '#eef6ff');
  disc(ctx, x - 9, y - 6, 5, '#cfdef2');
  disc(ctx, x + 8, y + 9, 3.6, '#cfdef2');
  disc(ctx, x + 12, y - 12, 2.6, '#cfdef2');
}

// ------------------------------------------------------------- ground ---

export function drawGround(ctx, cam, state, world, t) {
  const { W, H } = cam;
  const snow = ctx.createLinearGradient(0, cam.horizon, 0, H);
  snow.addColorStop(0, '#274b6e');
  snow.addColorStop(0.35, '#16324f');
  snow.addColorStop(1, '#0a1e33');
  ctx.fillStyle = snow;
  ctx.fillRect(0, Math.max(0, cam.horizon), W, H);

  drawSnowBands(ctx, cam, state);
  drawRiver(ctx, cam, state);
  drawLake(ctx, cam, state, world, t);
  drawWalls(ctx, cam, state);
  drawPeaks(ctx, cam, state, world);
  drawPines(ctx, cam, state, world);
  drawCabins(ctx, cam, state, world, t);
}

function drawSnowBands(ctx, cam, state) {
  // Contour lines sweeping past under the aircraft sell the speed.
  ctx.lineWidth = 1;
  const firstZ = Math.floor((state.z - 200) / 240) * 240;
  for (let i = 0; i < 26; i++) {
    const z = firstZ + i * 240;
    const left = cam.project(state.x - 2600, 0, z);
    const right = cam.project(state.x + 2600, 0, z);
    if (!left || !right) continue;
    ctx.strokeStyle = `rgba(170,215,255,${Math.max(0, 0.13 - left.fwd / 30000)})`;
    ctx.beginPath();
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(right.x, right.y);
    ctx.stroke();
  }
}

/** A flat ribbon following a centre line, drawn far-to-near. */
function groundRibbon(ctx, cam, centreAt, halfWidth, zFrom, zTo, step, fill) {
  const segments = [];
  for (let z = zFrom; z <= zTo; z += step) {
    const cx = centreAt(z);
    const left = cam.project(cx - halfWidth, 0, z);
    const right = cam.project(cx + halfWidth, 0, z);
    if (left && right) segments.push([left, right]);
  }
  for (let i = segments.length - 2; i >= 0; i--) {
    fillPoly(
      ctx,
      [segments[i][0], segments[i][1], segments[i + 1][1], segments[i + 1][0]],
      fill,
    );
  }
}

function drawRiver(ctx, cam, state) {
  const zFrom = Math.max(-300, state.z - 250);
  const zTo = Math.min(8800, state.z + 5200);
  groundRibbon(ctx, cam, riverX, 58, zFrom, zTo, 150, 'rgba(120,200,240,0.30)');
  groundRibbon(ctx, cam, riverX, 34, zFrom, zTo, 150, 'rgba(190,235,255,0.34)');
}

function drawLake(ctx, cam, state, world, t) {
  const { lake, strip } = world;
  if (state.z > lake.z1 + 600) return;

  const sheet = [
    cam.project(-lake.halfWidth, 0, lake.z0),
    cam.project(lake.halfWidth, 0, lake.z0),
    cam.project(lake.halfWidth, 0, lake.z1),
    cam.project(-lake.halfWidth, 0, lake.z1),
  ];
  if (sheet.every(Boolean)) {
    fillPoly(ctx, sheet, 'rgba(168,220,248,0.55)');
    // Pale cracks wandering across the ice.
    for (let i = 0; i < 7; i++) {
      const z = lake.z0 + 180 + i * 240;
      const a = cam.project(-lake.halfWidth * 0.8 + (i % 3) * 160, 0, z);
      const b = cam.project(lake.halfWidth * 0.55 - (i % 2) * 220, 0, z + 130);
      if (a && b) strokePath(ctx, [a, b], 'rgba(240,252,255,0.35)', 1.2);
    }
  }

  drawStrip(ctx, cam, strip);
  drawStripLights(ctx, cam, state, strip, t);
}

function drawStrip(ctx, cam, strip) {
  const corners = [
    cam.project(-strip.halfWidth, 1, strip.z0),
    cam.project(strip.halfWidth, 1, strip.z0),
    cam.project(strip.halfWidth, 1, strip.z1),
    cam.project(-strip.halfWidth, 1, strip.z1),
  ];
  if (!corners.every(Boolean)) return;

  fillPoly(ctx, corners, '#1d3d5c'); // ploughed dark lane on the ice
  const edgeWidth = Math.max(1, corners[0].scale * 1.4);
  strokePath(ctx, [corners[0], corners[3]], 'rgba(220,245,255,0.85)', edgeWidth);
  strokePath(ctx, [corners[1], corners[2]], 'rgba(220,245,255,0.85)', edgeWidth);

  // Threshold bars.
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const a = cam.project(i * 11, 1, strip.z0 + 14);
    const b = cam.project(i * 11, 1, strip.z0 + 74);
    if (a && b) strokePath(ctx, [a, b], '#f4fbff', Math.max(1, a.scale * 4));
  }
  // Amber centreline dashes.
  for (let z = strip.z0 + 130; z < strip.z1 - 60; z += 120) {
    const a = cam.project(0, 1, z);
    const b = cam.project(0, 1, z + 55);
    if (a && b) {
      strokePath(ctx, [a, b], 'rgba(255,214,120,0.9)', Math.max(1, a.scale * 2.2));
    }
  }
}

function drawStripLights(ctx, cam, state, strip, t) {
  // Edge lights down both sides of the lane.
  for (let z = strip.z0; z <= strip.z1; z += 95) {
    for (const side of [-1, 1]) {
      const p = cam.project(side * (strip.halfWidth + 7), 2, z);
      if (p) disc(ctx, p.x, p.y, Math.max(1.2, p.scale * 2.4), '#ffd678');
    }
  }
  // Sequenced flashers racing toward the threshold.
  for (let i = 0; i < 8; i++) {
    const p = cam.project(0, 2, strip.z0 - 90 - i * 85);
    if (!p) continue;
    const lit = Math.floor(t * 2.4 - i) % 8 === 0;
    disc(
      ctx,
      p.x,
      p.y,
      Math.max(1.4, p.scale * (lit ? 5 : 2.6)),
      lit ? '#ffffff' : 'rgba(160,230,255,0.75)',
    );
  }
  // PAPI-style glide lights: red when sinking too fast for the slot.
  for (let i = 0; i < 4; i++) {
    const p = cam.project(-strip.halfWidth - 26 - i * 13, 3, strip.z0 + 210);
    if (!p) continue;
    const red = state.vy < -4.2 + i * 0.9;
    disc(ctx, p.x, p.y, Math.max(1.6, p.scale * 3.4), red ? '#ff5a4e' : '#ffffff');
  }
}

function drawWalls(ctx, cam, state) {
  for (const side of [-1, 1]) {
    const slices = [];
    for (let z = state.z - 200; z < state.z + 5600; z += 280) {
      const half = canyonHalf(z);
      const base = cam.project(side * half, 0, z);
      const crest = cam.project(side * (half + 190), wallHeight(z), z);
      if (base && crest) slices.push({ base, crest, z });
    }
    for (let i = slices.length - 2; i >= 0; i--) {
      const near = slices[i];
      const far = slices[i + 1];
      const shade = 0.5 + 0.5 * Math.sin(near.z / 640 + side);
      const rock =
        side < 0
          ? `rgb(${18 + shade * 16},${42 + shade * 22},${74 + shade * 30})`
          : `rgb(${14 + shade * 14},${36 + shade * 20},${66 + shade * 28})`;
      fillPoly(ctx, [near.base, near.crest, far.crest, far.base], rock);
      // Snow lip tracing the crest line.
      strokePath(
        ctx,
        [near.crest, far.crest],
        'rgba(225,242,255,0.5)',
        Math.max(1, near.crest.scale * 3),
      );
    }
  }
}

function drawPeaks(ctx, cam, state, world) {
  const visible = world.peaks
    .map((peak) => ({ peak, foot: cam.project(peak.x, 0, peak.z) }))
    .filter((v) => v.foot && v.foot.fwd < 9000)
    .sort((a, b) => b.foot.fwd - a.foot.fwd);

  for (const { peak, foot } of visible) {
    const apex = cam.project(peak.x, peak.h, peak.z);
    if (!apex) continue;
    const halfSpan = (peak.w / 2) * foot.scale;
    if (foot.x + halfSpan < -60 || foot.x - halfSpan > cam.W + 60) continue;

    const base = 26 + peak.shade * 26;
    const shoulder = { x: foot.x + halfSpan * 0.16, y: foot.y };
    fillPoly(
      ctx,
      [{ x: foot.x - halfSpan, y: foot.y }, apex, shoulder],
      `rgb(${base * 0.55},${base + 26},${base + 58})`,
    );
    fillPoly(
      ctx,
      [apex, { x: foot.x + halfSpan, y: foot.y }, shoulder],
      `rgb(${base * 0.38},${base * 0.72 + 14},${base + 40})`,
    );
    // Snow cap hugging the summit.
    const capY = apex.y + (foot.y - apex.y) * 0.34;
    const capHalf = halfSpan * 0.34;
    fillPoly(
      ctx,
      [apex, { x: apex.x + capHalf * 0.55, y: capY }, { x: apex.x - capHalf * 0.8, y: capY + 4 }],
      'rgba(232,246,255,0.92)',
    );
  }
}

function drawPines(ctx, cam, state, world) {
  const visible = [];
  for (const pine of world.pines) {
    const dz = pine.z - state.z;
    if (dz < -60 || dz > 3400) continue;
    const foot = cam.project(pine.x, 0, pine.z);
    if (foot) visible.push({ pine, foot });
  }
  visible.sort((a, b) => b.foot.fwd - a.foot.fwd);

  for (const { pine, foot } of visible) {
    const height = pine.h * foot.scale;
    if (height < 2.2) continue;
    const halfWidth = height * 0.34;
    const tipX = foot.x + pine.lean * height;
    const foliage = foot.fwd > 1600 ? 'rgba(16,52,58,0.85)' : '#0d2f33';
    fillPoly(
      ctx,
      [
        { x: foot.x - halfWidth, y: foot.y },
        { x: tipX, y: foot.y - height },
        { x: foot.x + halfWidth, y: foot.y },
      ],
      foliage,
    );
    if (height > 15) {
      fillPoly(
        ctx,
        [
          { x: tipX - halfWidth * 0.34, y: foot.y - height * 0.72 },
          { x: tipX, y: foot.y - height },
          { x: tipX + halfWidth * 0.34, y: foot.y - height * 0.72 },
        ],
        'rgba(225,243,255,0.75)',
      );
    }
  }
}

function drawCabins(ctx, cam, state, world, t) {
  for (const cabin of world.cabins) {
    const p = cam.project(cabin.x, 7, cabin.z);
    if (!p || p.fwd > 3200) continue;
    const w = Math.max(2, 15 * p.scale);
    const h = Math.max(1.6, 9 * p.scale);
    ctx.fillStyle = '#12263d';
    ctx.fillRect(p.x - w / 2, p.y - h / 2, w, h);
    // One warm window, gently flickering.
    const flicker = 0.75 + 0.2 * Math.sin(t * 3 + cabin.z);
    ctx.fillStyle = `rgba(255,${180 + Math.floor(cabin.warm * 40)},90,${flicker})`;
    ctx.fillRect(
      p.x - w * 0.18,
      p.y - h * 0.2,
      Math.max(1.2, w * 0.3),
      Math.max(1, h * 0.36),
    );
  }
}

// -------------------------------------------------------------- gates ---

export function drawGates(ctx, cam, state, world, t) {
  const ordered = world.gates
    .map((gate, index) => ({ gate, index, centre: cam.project(gate.x, gate.y, gate.z) }))
    .filter((v) => v.centre)
    .sort((a, b) => b.centre.fwd - a.centre.fwd);

  for (const { gate, index, centre } of ordered) {
    const cleared = index < state.gate;
    const active = index === state.gate;
    const radius = gate.r * centre.scale;
    if (radius < 2) continue;
    const pulse = active ? 1 + 0.05 * Math.sin(t * 5) : 1;

    if (active) drawGatePillar(ctx, cam, gate, centre, radius);
    drawGateRing(ctx, gate, centre, radius * pulse, cleared, active);
    if (active && radius > 14) drawGateRimLights(ctx, centre, radius * pulse, t);
    if ((active || radius > 46) && !cleared) {
      ctx.font = `700 ${Math.max(11, Math.min(21, radius * 0.24))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = active ? '#d8ffef' : 'rgba(210,240,255,0.8)';
      ctx.fillText(`${index + 1}`, centre.x, centre.y - radius - 8);
    }
  }
}

function drawGatePillar(ctx, cam, gate, centre, radius) {
  // A column of light so the next gate reads from far down the canyon.
  const top = cam.project(gate.x, gate.y + 340, gate.z);
  const bottom = cam.project(gate.x, 0, gate.z);
  if (!top || !bottom) return;
  const gradient = ctx.createLinearGradient(0, top.y, 0, bottom.y);
  gradient.addColorStop(0, 'rgba(61,255,176,0)');
  gradient.addColorStop(0.5, 'rgba(61,255,176,0.20)');
  gradient.addColorStop(1, 'rgba(61,255,176,0.02)');
  ctx.fillStyle = gradient;
  ctx.fillRect(centre.x - radius * 0.16, top.y, radius * 0.32, bottom.y - top.y);
}

function drawGateRing(ctx, gate, centre, radius, cleared, active) {
  const outer = cleared
    ? 'rgba(120,170,200,0.35)'
    : active
      ? '#3dffb0'
      : gate.phase === 'aurora'
        ? 'rgba(176,102,255,0.75)'
        : 'rgba(69,216,255,0.7)';
  ctx.beginPath();
  ctx.ellipse(centre.x, centre.y, radius, radius * 0.92, 0, 0, 6.29);
  ctx.strokeStyle = outer;
  ctx.lineWidth = Math.max(1.4, radius * 0.055);
  ctx.stroke();

  const inner = cleared
    ? 'rgba(120,170,200,0.18)'
    : active
      ? 'rgba(220,255,240,0.9)'
      : 'rgba(220,245,255,0.35)';
  ctx.beginPath();
  ctx.ellipse(centre.x, centre.y, radius * 0.86, radius * 0.79, 0, 0, 6.29);
  ctx.strokeStyle = inner;
  ctx.lineWidth = Math.max(1, radius * 0.02);
  ctx.stroke();
}

function drawGateRimLights(ctx, centre, radius, t) {
  for (let k = 0; k < 12; k++) {
    const angle = (k / 12) * 6.283 + t * 1.6;
    disc(
      ctx,
      centre.x + Math.cos(angle) * radius,
      centre.y + Math.sin(angle) * radius * 0.92,
      Math.max(1.4, radius * 0.035),
      k % 2 ? '#eafff5' : '#3dffb0',
    );
  }
}

// ----------------------------------------------------------- aircraft ---

// NORDLYS-7 from behind and above: twin engines, ski gear, teal and
// glacier-white livery with a violet cheatline, blinking nav lights.
export function drawAircraft(ctx, cam, state, t) {
  const { W, H } = cam;
  ctx.save();
  ctx.translate(W / 2 + state.bank * 26, H * 0.665 - state.pitch * 90);
  ctx.rotate(state.bank * 0.82);
  const unit = Math.min(W, H) / 760;
  ctx.scale(unit, unit);

  // Aurora sheen pooling under the wings.
  const sheen = ctx.createRadialGradient(0, 30, 10, 0, 30, 260);
  sheen.addColorStop(0, 'rgba(61,255,176,0.13)');
  sheen.addColorStop(1, 'rgba(61,255,176,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(-270, -90, 540, 260);

  const flapDrop = state.flaps ? 9 : 0;
  const skiDrop = state.gear ? 26 : 8;

  drawWing(ctx, flapDrop);
  for (const side of [-1, 1]) drawNacelle(ctx, state, side, skiDrop);
  drawFuselage(ctx);
  drawTail(ctx, t);
  drawNavLights(ctx, state, t);

  ctx.restore();
}

function drawWing(ctx, flapDrop) {
  fillPoly(
    ctx,
    [
      { x: -252, y: -6 },
      { x: -238, y: 14 + flapDrop },
      { x: 238, y: 14 + flapDrop },
      { x: 252, y: -6 },
      { x: 90, y: -22 },
      { x: -90, y: -22 },
    ],
    '#e8f3f7',
  );
  fillPoly(
    ctx,
    [
      { x: -252, y: -6 },
      { x: -238, y: 14 + flapDrop },
      { x: -120, y: 10 },
      { x: -128, y: -14 },
    ],
    '#0e7d86',
  );
  fillPoly(
    ctx,
    [
      { x: 252, y: -6 },
      { x: 238, y: 14 + flapDrop },
      { x: 120, y: 10 },
      { x: 128, y: -14 },
    ],
    '#0e7d86',
  );
  ctx.fillStyle = '#7c4dff';
  ctx.fillRect(-238, 6 + flapDrop * 0.6, 476, 4);
}

function drawNacelle(ctx, state, side, skiDrop) {
  const nx = side * 118;
  fillPoly(
    ctx,
    [
      { x: nx - 17, y: -34 },
      { x: nx + 17, y: -34 },
      { x: nx + 14, y: 26 },
      { x: nx - 14, y: 26 },
    ],
    '#0b5d68',
  );
  // Prop blur disc, brighter with throttle.
  ctx.beginPath();
  ctx.ellipse(nx, -38, 46, 13, 0, 0, 6.29);
  ctx.fillStyle = `rgba(210,235,245,${state.throttle > 0.03 ? 0.2 : 0.05})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(230,248,255,0.35)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Exhaust glow.
  disc(ctx, nx + side * 15, 18, 4.5, `rgba(255,150,70,${0.25 + state.throttle * 0.6})`);

  // Ski struts and the ski itself, dropped when the gear is down.
  ctx.strokeStyle = '#28455c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(nx - 8, 22);
  ctx.lineTo(nx - 12, 34 + skiDrop);
  ctx.moveTo(nx + 8, 22);
  ctx.lineTo(nx + 12, 34 + skiDrop);
  ctx.stroke();
  fillPoly(
    ctx,
    [
      { x: nx - 26, y: 40 + skiDrop },
      { x: nx + 30, y: 40 + skiDrop },
      { x: nx + 38, y: 33 + skiDrop },
      { x: nx - 18, y: 33 + skiDrop },
    ],
    '#123a52',
  );
  ctx.fillStyle = '#3dffb0';
  ctx.fillRect(nx - 24, 38 + skiDrop, 56, 2.4);
}

function drawFuselage(ctx) {
  fillPoly(
    ctx,
    [
      { x: -30, y: -58 },
      { x: 30, y: -58 },
      { x: 38, y: 34 },
      { x: 16, y: 74 },
      { x: -16, y: 74 },
      { x: -38, y: 34 },
    ],
    '#f2f8fa',
  );
  fillPoly(
    ctx,
    [
      { x: -30, y: -58 },
      { x: 0, y: -58 },
      { x: 0, y: 74 },
      { x: -16, y: 74 },
      { x: -38, y: 34 },
    ],
    '#d7e8ee',
  );
  ctx.fillStyle = '#0e7d86';
  ctx.fillRect(-37, 18, 74, 9);
  ctx.fillStyle = '#7c4dff';
  ctx.fillRect(-37, 27, 74, 3.4);

  // Glass canopy with a pale reflection on the port side.
  fillPoly(
    ctx,
    [
      { x: -21, y: -56 },
      { x: 21, y: -56 },
      { x: 25, y: -18 },
      { x: -25, y: -18 },
    ],
    '#10344f',
  );
  fillPoly(
    ctx,
    [
      { x: -21, y: -56 },
      { x: -4, y: -56 },
      { x: -6, y: -18 },
      { x: -25, y: -18 },
    ],
    'rgba(140,230,255,0.55)',
  );

  ctx.fillStyle = '#0b3b4a';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NORDLYS-7', 0, 13);
}

function drawTail(ctx, t) {
  fillPoly(
    ctx,
    [
      { x: -92, y: 66 },
      { x: 92, y: 66 },
      { x: 78, y: 84 },
      { x: -78, y: 84 },
    ],
    '#0e7d86',
  );
  fillPoly(
    ctx,
    [
      { x: -7, y: 30 },
      { x: 7, y: 30 },
      { x: 10, y: 82 },
      { x: -10, y: 82 },
    ],
    '#0b5d68',
  );
  // Aurora flash painted on the fin.
  ctx.beginPath();
  ctx.moveTo(-6, 58);
  ctx.quadraticCurveTo(0, 38, 7, 52);
  ctx.quadraticCurveTo(2, 62, -6, 58);
  ctx.fillStyle = '#3dffb0';
  ctx.fill();
  void t;
}

function drawNavLights(ctx, state, t) {
  disc(ctx, -252, 2, 5, '#ff4d4d'); // port red
  disc(ctx, 252, 2, 5, '#2eff8a'); // starboard green
  if ((t * 1.4) % 1 < 0.12) {
    disc(ctx, 0, 86, 6, '#ffffff');
    const halo = ctx.createRadialGradient(0, 86, 2, 0, 86, 42);
    halo.addColorStop(0, 'rgba(255,255,255,0.55)');
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(-42, 44, 84, 84);
  }
  // Landing-light cone reaching ahead when the skis are down.
  if (state.gear) {
    const cone = ctx.createLinearGradient(0, -50, 0, -230);
    cone.addColorStop(0, 'rgba(255,244,200,0.20)');
    cone.addColorStop(1, 'rgba(255,244,200,0)');
    fillPoly(
      ctx,
      [
        { x: -14, y: -52 },
        { x: 14, y: -52 },
        { x: 90, y: -230 },
        { x: -90, y: -230 },
      ],
      cone,
    );
  }
}

// --------------------------------------------------------------- snow ---

export function drawSnow(ctx, cam, state, t) {
  // Wind-blown streaks; more and longer as speed builds.
  ctx.strokeStyle = 'rgba(230,246,255,0.35)';
  ctx.lineWidth = 1.3;
  const count = Math.floor(state.speed * 0.55);
  for (let i = 0; i < count; i++) {
    const seed = i * 197.3;
    const x =
      ((seed + t * (140 + state.speed * 3.2) * (0.6 + (i % 5) * 0.14)) % (cam.W + 120)) - 60;
    const y = (seed * 1.7 + t * 90) % cam.H;
    const len = 6 + state.speed * 0.16;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - len, y + len * 0.32);
    ctx.stroke();
  }
}
