// Aurora Canyon HUD — cyan/violet glass, deliberately not a six-pack.
//
// Mission card top-left, circular radar top-right, compass ribbon
// top-centre with a target bug, speed/altitude tapes down the right
// edge, a throttle arc with fuel and hull bars bottom-left, and
// configuration lamps bottom-right. A reticle and target diamond sit
// over the scene; warnings and score pops flash centre-screen.

const COLOURS = {
  cyan: '#45d8ff',
  mint: '#3dffb0',
  violet: '#b066ff',
  amber: '#ffd678',
  red: '#ff5a4e',
  ink: 'rgba(6,24,44,0.62)',
  line: 'rgba(120,220,255,0.45)',
  soft: 'rgba(190,230,255,0.85)',
};

function glassPanel(ctx, x, y, w, h, radius = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = COLOURS.ink;
  ctx.fill();
  ctx.strokeStyle = COLOURS.line;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function text(ctx, str, x, y, size = 11, colour = COLOURS.soft, align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}

function disc(ctx, x, y, r, fill) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 6.29);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function drawHud(ctx, cam, state, world, t) {
  compassRibbon(ctx, cam, state);
  missionCard(ctx, state);
  radarScope(ctx, cam, state, world, t);
  instrumentTapes(ctx, cam, state);
  throttleCluster(ctx, cam, state);
  configLamps(ctx, cam, state);
  if (state.mode === 'fly' || state.mode === 'pause') {
    reticleAndTarget(ctx, cam, state, world, t);
  }
  warningStack(ctx, cam, state, t);
  if (state.pop && t - state.popAt < 1.5) scorePop(ctx, cam, state, t);
}

// ------------------------------------------------------------ compass ---

const COMPASS_NAMES = {
  0: 'N', 30: '03', 60: '06', 90: 'E', 120: '12', 150: '15',
  180: 'S', 210: '21', 240: '24', 270: 'W', 300: '30', 330: '33',
};

function compassRibbon(ctx, cam, state) {
  const width = 380;
  const x = cam.W / 2 - width / 2;
  const y = 14;
  glassPanel(ctx, x, y, width, 40, 10);

  const headingDeg = ((state.heading * 180) / Math.PI % 360 + 360) % 360;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 4, width - 8, 32, 8);
  ctx.clip();

  for (let offset = -60; offset <= 60; offset += 5) {
    const mark = Math.round((headingDeg + offset) / 5) * 5;
    const px = cam.W / 2 + (mark - headingDeg) * 3.1;
    const normalised = ((mark % 360) + 360) % 360;
    if (normalised % 30 === 0) {
      text(
        ctx, COMPASS_NAMES[normalised], px, y + 27, 15,
        normalised === 0 ? COLOURS.mint : '#e8f6ff', 'center', 800,
      );
    } else if (normalised % 10 === 0) {
      ctx.fillStyle = 'rgba(190,230,255,0.8)';
      ctx.fillRect(px - 1, y + 22, 2, 9);
    }
  }

  // Mint bug pointing at the current target's bearing.
  if (state.targetBearing !== null) {
    let rel = ((state.targetBearing - headingDeg + 540) % 360) - 180;
    rel = Math.max(-58, Math.min(58, rel));
    const px = cam.W / 2 + rel * 3.1;
    ctx.beginPath();
    ctx.moveTo(px, y + 38);
    ctx.lineTo(px - 6, y + 48);
    ctx.lineTo(px + 6, y + 48);
    ctx.closePath();
    ctx.fillStyle = COLOURS.mint;
    ctx.fill();
  }
  ctx.restore();

  // Fixed lubber marker and digital heading under the ribbon.
  ctx.beginPath();
  ctx.moveTo(cam.W / 2, y + 2);
  ctx.lineTo(cam.W / 2 - 7, y - 6);
  ctx.lineTo(cam.W / 2 + 7, y - 6);
  ctx.closePath();
  ctx.fillStyle = COLOURS.amber;
  ctx.fill();
  text(
    ctx, `${String(Math.round(headingDeg)).padStart(3, '0')}°`,
    cam.W / 2, y + 58, 13, '#e8f6ff', 'center', 800,
  );
}

// ------------------------------------------------------------ mission ---

function missionCard(ctx, state) {
  const x = 16;
  const y = 14;
  const w = 252;
  glassPanel(ctx, x, y, w, 118, 14);

  const phaseTitle =
    state.phase === 'slalom'
      ? 'CANYON SLALOM'
      : state.phase === 'aurora'
        ? 'AURORA CLIMB'
        : 'ICE STRIP LANDING';
  text(ctx, 'MISSION', x + 16, y + 24, 10, COLOURS.cyan, 'left', 800);
  text(ctx, phaseTitle, x + 16, y + 47, 19, '#f2fbff', 'left', 850);
  if (state.combo > 1) {
    text(ctx, `COMBO ×${state.combo}`, x + w - 16, y + 24, 11, COLOURS.mint, 'right', 850);
  }

  // Ten gate pips: cyan for the slalom, violet for the climb.
  for (let i = 0; i < 10; i++) {
    const px = x + 20 + i * 22;
    const py = y + 68;
    if (i < state.gate) {
      disc(ctx, px, py, 7.5, i < 6 ? COLOURS.cyan : COLOURS.violet);
    } else if (i === state.gate) {
      ctx.beginPath();
      ctx.arc(px, py, 7.5, 0, 6.29);
      ctx.strokeStyle = COLOURS.mint;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      disc(ctx, px, py, 2.6, COLOURS.mint);
    } else {
      ctx.beginPath();
      ctx.arc(px, py, 7.5, 0, 6.29);
      ctx.strokeStyle = 'rgba(160,210,240,0.45)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  const mins = Math.floor(state.time / 60);
  const secs = Math.floor(state.time % 60);
  text(ctx, `SCORE ${state.score.toLocaleString('en-US')}`, x + 16, y + 100, 15, COLOURS.amber, 'left', 850);
  text(ctx, `${mins}:${String(secs).padStart(2, '0')}`, x + w - 16, y + 100, 15, '#e8f6ff', 'right', 800);
}

// -------------------------------------------------------------- radar ---

function radarScope(ctx, cam, state, world, t) {
  const cx = cam.W - 92;
  const cy = 92;
  const r = 76;

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, 6.29);
  ctx.fillStyle = COLOURS.ink;
  ctx.fill();
  ctx.strokeStyle = COLOURS.line;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  for (const ring of [r * 0.36, r * 0.68]) {
    ctx.beginPath();
    ctx.arc(cx, cy, ring, 0, 6.29);
    ctx.strokeStyle = 'rgba(120,220,255,0.22)';
    ctx.stroke();
  }

  // Rotating sweep with a fading wedge behind it.
  const sweep = (t * 0.9) % 6.283;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r - 3, sweep - 0.7, sweep);
  ctx.closePath();
  ctx.fillStyle = 'rgba(61,255,176,0.10)';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(sweep) * (r - 3), cy + Math.sin(sweep) * (r - 3));
  ctx.strokeStyle = 'rgba(61,255,176,0.55)';
  ctx.stroke();

  // Heading-up plot: forward is up the scope.
  const range = 2600;
  const sinH = Math.sin(state.heading);
  const cosH = Math.cos(state.heading);
  const plot = (wx, wz) => {
    const dx = wx - state.x;
    const dz = wz - state.z;
    const fwd = dx * sinH + dz * cosH;
    const right = dx * cosH - dz * sinH;
    const px = cx + (right / range) * r;
    const py = cy - (fwd / range) * r;
    return Math.hypot(px - cx, py - cy) > r - 5 ? null : [px, py];
  };

  world.gates.forEach((gate, i) => {
    const p = plot(gate.x, gate.z);
    if (!p) return;
    const colour =
      i < state.gate
        ? 'rgba(140,190,220,0.5)'
        : i === state.gate
          ? COLOURS.mint
          : i < 6
            ? COLOURS.cyan
            : COLOURS.violet;
    disc(ctx, p[0], p[1], i === state.gate ? 5 : 3.2, colour);
  });

  const stripMid = plot(world.strip.x, (world.strip.z0 + world.strip.z1) / 2);
  if (stripMid) {
    ctx.save();
    ctx.translate(stripMid[0], stripMid[1]);
    ctx.rotate(-state.heading);
    ctx.fillStyle = COLOURS.amber;
    ctx.fillRect(-2.4, -13, 4.8, 26);
    ctx.restore();
  }

  // Own-ship triangle.
  ctx.beginPath();
  ctx.moveTo(cx, cy - 8);
  ctx.lineTo(cx - 5.5, cy + 6);
  ctx.lineTo(cx + 5.5, cy + 6);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  text(ctx, 'N', cx, cy - r - 6, 11, COLOURS.mint, 'center', 850);
}

// -------------------------------------------------------------- tapes ---

function tape(ctx, x, y, h, value, step, title, colour, warnBelow = null) {
  glassPanel(ctx, x, y, 74, h, 12);
  text(ctx, title, x + 37, y + 18, 10, colour, 'center', 850);

  const midY = y + h / 2 + 8;
  const base = Math.round(value / step) * step;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 30, 68, h - 36, 8);
  ctx.clip();
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    if (v < 0) continue;
    const py = midY - (v - value) * (h / (step * 7));
    text(ctx, `${v}`, x + 37, py + 4, 12, 'rgba(205,238,255,0.75)', 'center', 700);
    ctx.fillStyle = 'rgba(160,220,255,0.5)';
    ctx.fillRect(x + 6, py, 9, 1.6);
    ctx.fillRect(x + 59, py, 9, 1.6);
  }
  ctx.restore();

  // Current-value window; red when under the warning threshold.
  ctx.beginPath();
  ctx.roundRect(x + 6, y + h / 2 - 6, 62, 28, 7);
  ctx.fillStyle =
    warnBelow !== null && value < warnBelow ? 'rgba(120,20,16,0.85)' : 'rgba(8,60,80,0.92)';
  ctx.fill();
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  text(ctx, `${Math.round(value)}`, x + 37, y + h / 2 + 13, 17, '#ffffff', 'center', 850);
}

function instrumentTapes(ctx, cam, state) {
  const x = cam.W - 104;
  tape(ctx, x, 196, 196, state.speed * 1.944, 20, 'KNOTS', COLOURS.cyan,
    state.mode === 'fly' ? 58 : null);
  tape(ctx, x, 408, 196, state.y * 3.281, 200, 'FEET', COLOURS.violet);

  const vs = Math.round(state.vy * 197);
  text(
    ctx, `VS ${vs >= 0 ? '+' : ''}${vs}`, x + 37, 402, 11,
    Math.abs(state.vy) > 7 ? COLOURS.red : 'rgba(205,238,255,0.9)', 'center', 800,
  );
}

// ----------------------------------------------------------- throttle ---

function levelBar(ctx, x, y, w, fraction, colour, caption) {
  text(ctx, caption, x, y - 5, 10, COLOURS.soft, 'left', 800);
  ctx.beginPath();
  ctx.roundRect(x, y, w, 10, 5);
  ctx.fillStyle = 'rgba(20,50,80,0.8)';
  ctx.fill();
  const filled = Math.max(8, w * Math.max(0, Math.min(1, fraction)));
  ctx.beginPath();
  ctx.roundRect(x, y, filled, 10, 5);
  ctx.fillStyle = fraction < 0.22 ? COLOURS.red : colour;
  ctx.fill();
}

function throttleCluster(ctx, cam, state) {
  const cx = 96;
  const cy = cam.H - 92;
  const r = 62;
  glassPanel(ctx, 16, cam.H - 188, 216, 172, 14);

  // Arc gauge sweeping from lower-left around to lower-right.
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * 2.22);
  ctx.strokeStyle = 'rgba(90,160,210,0.4)';
  ctx.lineWidth = 13;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * (0.78 + 1.44 * state.throttle));
  ctx.strokeStyle = state.throttle > 0.92 ? COLOURS.amber : COLOURS.mint;
  ctx.lineWidth = 13;
  ctx.stroke();

  text(ctx, `${Math.round(state.throttle * 100)}%`, cx, cy + 6, 24, '#ffffff', 'center', 850);
  text(ctx, 'THROTTLE', cx, cy + 26, 10, COLOURS.cyan, 'center', 850);

  levelBar(ctx, 158, cam.H - 158, 62, state.fuel, COLOURS.cyan, 'FUEL');
  levelBar(ctx, 158, cam.H - 118, 62, state.hull, COLOURS.mint, 'HULL');
  text(ctx, 'SHIFT+ CTRL−', 158, cam.H - 62, 10, 'rgba(170,215,245,0.75)', 'left', 700);
}

// -------------------------------------------------------------- lamps ---

function lamp(ctx, x, y, on, caption, colour) {
  ctx.beginPath();
  ctx.roundRect(x, y, 86, 30, 8);
  ctx.fillStyle = on ? 'rgba(10,80,60,0.9)' : 'rgba(16,38,62,0.75)';
  ctx.fill();
  ctx.strokeStyle = on ? colour : 'rgba(120,180,220,0.35)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  disc(ctx, x + 15, y + 15, 5, on ? colour : 'rgba(140,190,225,0.4)');
  text(ctx, caption, x + 27, y + 20, 12,
    on ? '#ffffff' : 'rgba(190,225,250,0.75)', 'left', 850);
}

function configLamps(ctx, cam, state) {
  const x = cam.W - 216;
  const y = cam.H - 66;
  lamp(ctx, x, y, state.gear, 'SKIS', COLOURS.mint);
  lamp(ctx, x + 96, y, state.flaps, 'FLAPS', COLOURS.cyan);
  lamp(ctx, x, y - 40, state.brake, 'BRAKE', COLOURS.amber);
  lamp(ctx, x + 96, y - 40, state.boost, 'BOOST', COLOURS.violet);
}

// ----------------------------------------------------- reticle/target ---

function reticleAndTarget(ctx, cam, state, world, t) {
  const cx = cam.W / 2;
  const cy = cam.H * 0.44;
  ctx.strokeStyle = 'rgba(200,245,255,0.85)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, 17, 0, 6.29);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy);
  ctx.lineTo(cx - 21, cy);
  ctx.moveTo(cx + 21, cy);
  ctx.lineTo(cx + 34, cy);
  ctx.moveTo(cx, cy - 30);
  ctx.lineTo(cx, cy - 21);
  ctx.stroke();
  disc(ctx, cx, cy, 2.4, COLOURS.mint);

  const target =
    state.phase === 'landing'
      ? { x: world.strip.x, y: 0, z: world.strip.z0 + 260, name: 'ICE STRIP' }
      : world.gates[state.gate];
  if (!target) return;

  const distance = Math.hypot(target.x - state.x, target.y - state.y, target.z - state.z);
  const projected = cam.project(target.x, target.y, target.z);
  let px;
  let py;
  let offscreen = false;
  if (
    projected &&
    projected.x > 50 && projected.x < cam.W - 50 &&
    projected.y > 70 && projected.y < cam.H - 70
  ) {
    px = projected.x;
    py = projected.y;
  } else {
    // Pin the diamond to the edge, pointing the way to turn/climb.
    offscreen = true;
    const bearing = Math.atan2(target.x - state.x, target.z - state.z);
    const rel = Math.atan2(Math.sin(bearing - state.heading), Math.cos(bearing - state.heading));
    px = cx + Math.max(-1, Math.min(1, rel / 1.1)) * (cam.W / 2 - 90);
    py = cy - Math.max(-1, Math.min(1, (target.y - state.y) / 500)) * 190;
  }

  const r = offscreen ? 13 : 16 + 2 * Math.sin(t * 5);
  ctx.beginPath();
  ctx.moveTo(px, py - r);
  ctx.lineTo(px + r, py);
  ctx.lineTo(px, py + r);
  ctx.lineTo(px - r, py);
  ctx.closePath();
  ctx.strokeStyle = COLOURS.mint;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  const rangeText =
    distance >= 1000 ? `${(distance / 1000).toFixed(1)} km` : `${Math.round(distance)} m`;
  text(ctx, `${target.name || target.label} · ${rangeText}`, px, py - r - 9, 12, '#dcfff2', 'center', 850);
}

// ------------------------------------------------------------ warnings ---

function warningStack(ctx, cam, state, t) {
  const warnings = [];
  if (state.stall) warnings.push(['STALL — NOSE DOWN', COLOURS.red]);
  if (state.phase === 'landing' && !state.gear && state.y < 260) {
    warnings.push(['LOWER SKIS — G', COLOURS.amber]);
  }
  if (state.fuel < 0.16) warnings.push(['FUEL LOW', COLOURS.amber]);
  if (state.scrape) warnings.push(['CANYON WALL — CLIMB', COLOURS.red]);
  if (state.y < 130 && state.vy < -6 && state.phase !== 'landing') {
    warnings.push(['PULL UP', COLOURS.red]);
  }

  warnings.forEach(([message, colour], i) => {
    if (colour === COLOURS.red && Math.floor(t * 2.4) % 2) return; // blink reds
    const y = cam.H * 0.6 + i * 34;
    ctx.beginPath();
    ctx.roundRect(cam.W / 2 - 150, y - 23, 300, 32, 9);
    ctx.fillStyle = 'rgba(70,12,10,0.72)';
    ctx.fill();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    text(ctx, message, cam.W / 2, y, 16, '#ffffff', 'center', 900);
  });
}

function scorePop(ctx, cam, state, t) {
  const age = t - state.popAt;
  ctx.globalAlpha = Math.max(0, 1 - age / 1.5);
  text(ctx, state.pop, cam.W / 2, cam.H * 0.3 - age * 34, 34, COLOURS.mint, 'center', 900);
  ctx.globalAlpha = 1;
}
