// Aurora Canyon — Polar Night Slalom.
//
// Pilot the NORDLYS-7 twin ski-plane through six canyon slalom gates
// and four aurora gates, then set her down on the lit ice strip of the
// frozen lake. Keyboard and mouse, fully offline, nothing to download:
// the world, renderer, HUD and sound all live in this folder.
//
//   A/D or mouse  bank and turn      W/S        climb / descend
//   SHIFT / CTRL  throttle           SPACE      boost
//   G skis   F flaps   B brake   P pause   R restart   M mute

import { PolarAudio } from './audio.js';
import { drawHud } from './hud.js';
import {
  drawAircraft,
  drawGates,
  drawGround,
  drawSky,
  drawSnow,
  makeCamera,
} from './render.js';
import { buildWorld, canyonHalf, wallHeight } from './world.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');

const query = new URLSearchParams(location.search);
const seed = Number(query.get('seed') || 11);
const shotMode = query.get('shot');
const world = buildWorld(seed);
const audio = new PolarAudio();

let viewW = 1280;
let viewH = 800;
let pixelRatio = 1;

function fitCanvas() {
  pixelRatio = Math.min(2, window.devicePixelRatio || 1);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = viewW * pixelRatio;
  canvas.height = viewH * pixelRatio;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// --------------------------------------------------------------- state ---

function openingState() {
  return {
    mode: 'title', // title | fly | pause | win | crash
    x: 0,
    y: 430,
    z: -250,
    heading: 0,
    bank: 0,
    pitch: 0,
    speed: 82,
    vy: 0,
    throttle: 0.62,
    gear: false,
    flaps: false,
    brake: false,
    boost: false,
    fuel: 1,
    hull: 1,
    stall: false,
    scrape: false,
    gate: 0,
    phase: 'slalom',
    combo: 0,
    lastGateAt: -99,
    score: 0,
    time: 0,
    pop: '',
    popAt: -99,
    targetBearing: 0,
    grade: '',
    gradeWord: '',
    touchSink: 0,
    message: '',
    warnAt: 0,
  };
}

let state = openingState();
const heldKeys = new Set();
let mouseSteer = null;

function launch() {
  state = openingState();
  state.mode = 'fly';
  audio.ensure();
  audio.click();
}

// --------------------------------------------------------------- input ---

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
    event.preventDefault();
  }
  heldKeys.add(key);
  if (event.repeat) return;
  audio.ensure();

  const onGroundScreen =
    state.mode === 'title' || state.mode === 'win' || state.mode === 'crash';
  if (key === 'enter' && onGroundScreen) launch();
  else if (key === 'r' && state.mode !== 'title') launch();
  else if (key === 'p' && (state.mode === 'fly' || state.mode === 'pause')) {
    state.mode = state.mode === 'fly' ? 'pause' : 'fly';
  } else if (key === 'g' && state.mode === 'fly') {
    state.gear = !state.gear;
    audio.click();
  } else if (key === 'f' && state.mode === 'fly') {
    state.flaps = !state.flaps;
    audio.click();
  } else if (key === 'b' && state.mode === 'fly') {
    state.brake = !state.brake;
    audio.click();
  } else if (key === 'm') {
    audio.muted = !audio.muted;
  }
});

window.addEventListener('keyup', (event) => {
  heldKeys.delete(event.key.toLowerCase());
});

canvas.addEventListener('pointermove', (event) => {
  mouseSteer = {
    x: (event.clientX / viewW - 0.5) * 2,
    y: (event.clientY / viewH - 0.5) * 2,
  };
});

canvas.addEventListener('pointerdown', () => {
  audio.ensure();
  if (state.mode === 'title' || state.mode === 'win' || state.mode === 'crash') {
    launch();
  }
});

// ------------------------------------------------------------ flight ---

function currentTarget() {
  const stripAim = { x: world.strip.x, y: 0, z: world.strip.z0 + 260 };
  if (state.phase === 'landing') return stripAim;
  return world.gates[state.gate] || stripAim;
}

function readControls() {
  let bankInput = 0;
  let pitchInput = 0;
  if (heldKeys.has('a') || heldKeys.has('arrowleft')) bankInput -= 1;
  if (heldKeys.has('d') || heldKeys.has('arrowright')) bankInput += 1;
  if (heldKeys.has('w') || heldKeys.has('arrowup')) pitchInput += 1;
  if (heldKeys.has('s') || heldKeys.has('arrowdown')) pitchInput -= 1;
  // Mouse steering only when the keyboard is idle and the pointer is
  // meaningfully off-centre, so the two never fight.
  if (mouseSteer && !bankInput && !pitchInput && Math.abs(mouseSteer.x) > 0.14) {
    bankInput = mouseSteer.x * 0.8;
    pitchInput = -mouseSteer.y * 0.55;
  }
  return { bankInput, pitchInput };
}

function stepFlight(dt, t) {
  if (state.mode !== 'fly') return;
  state.time += dt;

  const { bankInput, pitchInput } = readControls();
  state.bank += (bankInput * 0.95 - state.bank) * Math.min(1, dt * 3.4);
  state.pitch += (pitchInput * 0.38 - state.pitch) * Math.min(1, dt * 2.6);
  state.heading +=
    Math.sin(state.bank) * dt * 0.74 * (70 / Math.max(38, state.speed));

  if (heldKeys.has('shift') || heldKeys.has('+') || heldKeys.has('=')) {
    state.throttle = Math.min(1, state.throttle + dt * 0.55);
  }
  if (heldKeys.has('control') || heldKeys.has('-') || heldKeys.has('_')) {
    state.throttle = Math.max(0, state.throttle - dt * 0.55);
  }
  state.boost = heldKeys.has(' ') && state.fuel > 0.02;

  // Simple energy model: thrust against configuration drag, with the
  // pitch trading speed for height and back.
  const drag =
    0.16 + (state.gear ? 0.1 : 0) + (state.flaps ? 0.13 : 0) + (state.brake ? 0.35 : 0);
  const thrust = state.throttle * 34 + (state.boost ? 15 : 0);
  const gravityAlong = -Math.sin(state.pitch) * 42;
  state.speed += (thrust - drag * state.speed * 0.62 + gravityAlong * 0.35) * dt;
  state.speed = Math.max(16, Math.min(132, state.speed));

  state.stall = (state.speed < 34 && !state.flaps) || state.speed < 27;
  const lift = state.stall
    ? -13
    : Math.sin(state.pitch) * state.speed * 0.72 +
      (state.flaps ? 2.2 : 0) +
      (state.speed - 62) * 0.045;
  state.vy += (lift - state.vy) * Math.min(1, dt * 1.9);
  state.y += state.vy * dt;
  state.x += Math.sin(state.heading) * state.speed * dt;
  state.z += Math.cos(state.heading) * state.speed * dt;

  state.fuel = Math.max(
    0,
    state.fuel - dt * (0.0016 + state.throttle * 0.0038 + (state.boost ? 0.008 : 0)),
  );
  if (state.fuel <= 0) state.throttle = Math.max(0, state.throttle - dt * 0.4);

  const aim = currentTarget();
  state.targetBearing =
    ((Math.atan2(aim.x - state.x, aim.z - state.z) * 180) / Math.PI + 360) % 360;

  if (checkCanyonWalls(dt, t)) return;
  checkGate(t);
  if (checkGroundContact()) return;

  if (state.y > 1500) {
    state.y = 1500;
    state.vy = Math.min(state.vy, 0);
  }
  if ((state.stall || state.fuel < 0.16) && t - state.warnAt > 1.6) {
    audio.warn();
    state.warnAt = t;
  }
  audio.update(state.throttle, state.speed, true);
}

function checkCanyonWalls(dt, t) {
  state.scrape = false;
  const insideCanyon = state.z < 7500;
  const beyondWall = Math.abs(state.x) > canyonHalf(state.z) - 24;
  if (!insideCanyon || !beyondWall || state.y >= wallHeight(state.z)) return false;

  state.scrape = true;
  state.hull -= dt * 0.16;
  state.x += (state.x > 0 ? -1 : 1) * dt * 46; // bounce back into the valley
  if (t - state.warnAt > 0.7) {
    audio.scrape();
    state.warnAt = t;
  }
  if (state.hull <= 0) {
    crashInto('The canyon wall tore the wing off.');
    return true;
  }
  return false;
}

function checkGate(t) {
  const gate = world.gates[state.gate];
  if (!gate) return;
  const distance = Math.hypot(gate.x - state.x, gate.y - state.y, gate.z - state.z);
  if (distance >= gate.r) return;

  state.combo = state.time - state.lastGateAt < 16 ? state.combo + 1 : 1;
  state.lastGateAt = state.time;
  const centred = Math.max(0, 1 - distance / gate.r);
  const points = Math.round((650 + centred * 650) * (1 + (state.combo - 1) * 0.25));
  state.score += points;
  state.pop = `${gate.label}  +${points.toLocaleString('en-US')}`;
  state.popAt = t;
  audio.gate(state.combo);

  state.gate += 1;
  if (state.gate === 6) {
    state.phase = 'aurora';
    audio.phase();
    state.pop = 'AURORA CLIMB — CLIMB!';
    state.popAt = t;
  } else if (state.gate >= world.gates.length) {
    state.phase = 'landing';
    audio.phase();
    state.pop = 'ALL GATES — LAND ON THE ICE STRIP';
    state.popAt = t;
  } else {
    state.phase = state.gate < 6 ? 'slalom' : 'aurora';
  }
}

function checkGroundContact() {
  if (state.y > 2) return false;
  state.y = 2;
  const { strip, lake } = world;
  const onStrip =
    Math.abs(state.x - strip.x) < strip.halfWidth &&
    state.z > strip.z0 - 30 &&
    state.z < strip.z1;
  const onLake =
    Math.abs(state.x) < lake.halfWidth && state.z > lake.z0 && state.z < lake.z1;

  if (state.phase === 'landing' && onStrip && state.gear && state.vy > -8.5 && state.speed < 92) {
    touchDown();
  } else if (onLake && state.gear && state.vy > -6 && state.speed < 80 && state.phase === 'landing') {
    crashInto('Down on the lake ice, but off the strip — the rescue sled is coming.');
  } else if (!state.gear && state.phase === 'landing' && onStrip) {
    crashInto('Belly landing on the ice — skis were still up. Press G next time.');
  } else {
    crashInto(
      state.phase === 'landing'
        ? 'Into the snow short of the strip.'
        : 'Into the canyon floor. The gates come first.',
    );
  }
  return true;
}

function touchDown() {
  const sink = Math.abs(state.vy);
  const offCentre = Math.abs(state.x - world.strip.x);
  state.touchSink = state.vy;

  let grade;
  let word;
  if (sink < 1.6 && offCentre < 14 && state.speed < 58) {
    grade = 'S';
    word = 'GLASS ICE — PERFECT';
  } else if (sink < 3.2 && offCentre < 26) {
    grade = 'A';
    word = 'SMOOTH AS AURORA';
  } else if (sink < 5.4) {
    grade = 'B';
    word = 'FIRM, SKIS SINGING';
  } else {
    grade = 'C';
    word = 'HEAVY — SHE HELD TOGETHER';
  }
  state.grade = grade;
  state.gradeWord = word;

  const gradeBonus = { S: 3000, A: 2200, B: 1400, C: 700 }[grade];
  const timeBonus = Math.max(0, Math.round(2400 - state.time * 9));
  state.score +=
    gradeBonus + timeBonus + Math.round(state.fuel * 600) + Math.round(state.hull * 500);

  state.mode = 'win';
  state.speed = 0;
  state.vy = 0;
  state.throttle = 0.12;
  state.bank = 0;
  state.pitch = 0;
  state.heading = 0;
  audio.touchdown(grade);
  audio.update(0, 0, false);
}

function crashInto(message) {
  state.mode = 'crash';
  state.message = message;
  state.speed = 0;
  state.vy = 0;
  audio.crash();
  audio.update(0, 0, false);
}

// ------------------------------------------------- screenshot staging ---
// ?shot=title|slalom|landing|win&seed=11 freezes a representative moment
// for the entry screenshots. Normal play never takes this path.

function stageScreenshot() {
  if (!shotMode) return;
  state = openingState();

  if (shotMode === 'title') {
    Object.assign(state, {
      mode: 'title', x: -40, y: 445, z: 60, heading: 0.1, bank: -0.18, score: 0,
    });
  } else if (shotMode === 'slalom') {
    Object.assign(state, {
      mode: 'fly', x: 95, y: 430, z: 1650, heading: -0.34, bank: -0.62,
      speed: 96, throttle: 0.8, gate: 3, phase: 'slalom', combo: 3,
      score: 4120, time: 47, fuel: 0.86,
      pop: 'SLALOM 3  +1,180', popAt: performance.now() / 1000 - 0.35,
    });
  } else if (shotMode === 'landing') {
    Object.assign(state, {
      mode: 'fly', x: 14, y: 92, z: 8980, heading: -0.03, bank: 0.1,
      speed: 52, vy: -2.9, pitch: -0.06, throttle: 0.34,
      gate: 10, phase: 'landing', gear: true, flaps: true,
      score: 11840, time: 118, fuel: 0.58, hull: 0.94,
    });
  } else if (shotMode === 'win') {
    Object.assign(state, {
      mode: 'win', x: 6, y: 16, z: 9580, heading: 0.02, bank: 0,
      speed: 0, throttle: 0.12, gate: 10, phase: 'landing',
      gear: true, flaps: true, score: 16420, time: 132,
      fuel: 0.52, hull: 0.94, grade: 'S', gradeWord: 'GLASS ICE — PERFECT',
      touchSink: -1.1,
    });
  }

  const aim = currentTarget();
  state.targetBearing =
    ((Math.atan2(aim.x - state.x, aim.z - state.z) * 180) / Math.PI + 360) % 360;
}
stageScreenshot();

// ------------------------------------------------------------- screens ---

function panel(x, y, w, h) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 18);
  ctx.fillStyle = 'rgba(5,22,42,0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,220,255,0.55)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function write(str, x, y, size, colour = '#eef8ff', align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}

function pulsingPrompt(str, x, y, t) {
  ctx.globalAlpha = 0.75 + 0.25 * Math.sin(t * 3.4);
  write(str, x, y, 21, '#ffd678', 'left', 900);
  ctx.globalAlpha = 1;
}

function drawTitle(t) {
  const x = 44;
  const y = viewH * 0.2;
  panel(x, y, 560, 392);

  write('AURORA CANYON', x + 34, y + 74, 54, '#f4fbff', 'left', 900);
  write('POLAR NIGHT SLALOM', x + 36, y + 108, 20, '#3dffb0', 'left', 850);

  const briefing = [
    'Thread 6 slalom gates through the canyon,',
    'climb through 4 aurora gates, then land the',
    'NORDLYS-7 on the frozen lake ice strip.',
  ];
  briefing.forEach((line, i) =>
    write(line, x + 36, y + 148 + i * 27, 18, 'rgba(215,240,255,0.92)', 'left', 600),
  );

  const controls = [
    'A / D or mouse — bank & turn      W / S — climb / descend',
    'SHIFT / CTRL — throttle               SPACE — boost',
    'G — skis     F — flaps     B — brake     P — pause     R — restart',
  ];
  controls.forEach((line, i) =>
    write(line, x + 36, y + 252 + i * 26, 15.5, 'rgba(170,220,250,0.9)', 'left', 600),
  );

  pulsingPrompt('PRESS ENTER OR CLICK TO FLY', x + 36, y + 356, t);
}

function drawEndScreen(t) {
  const won = state.mode === 'win';
  const w = 520;
  const h = won ? 360 : 300;
  const x = viewW - w - 150;
  const y = viewH * 0.22;
  panel(x, y, w, h);

  if (won) {
    write('TOUCHDOWN ON THE ICE', x + 34, y + 62, 33, '#f4fbff', 'left', 900);
    write(`GRADE ${state.grade} — ${state.gradeWord}`, x + 34, y + 104, 21, '#3dffb0', 'left', 850);
    const mins = Math.floor(state.time / 60);
    const secs = Math.floor(state.time % 60);
    const rows = [
      ['Final score', state.score.toLocaleString('en-US')],
      ['Flight time', `${mins}:${String(secs).padStart(2, '0')}`],
      ['Touchdown sink', `${Math.abs(state.touchSink).toFixed(1)} m/s`],
      ['Fuel remaining', `${Math.round(state.fuel * 100)}%`],
      ['Hull', `${Math.round(state.hull * 100)}%`],
    ];
    rows.forEach(([caption, value], i) => {
      write(caption, x + 34, y + 152 + i * 34, 17, 'rgba(190,230,255,0.9)', 'left', 600);
      write(value, x + w - 34, y + 152 + i * 34, 18, '#ffffff', 'right', 850);
    });
  } else {
    write('DOWN IN THE SNOW', x + 34, y + 62, 34, '#ffb3ab', 'left', 900);
    let line = '';
    let ly = y + 112;
    for (const word of state.message.split(' ')) {
      if ((line + word).length > 42) {
        write(line, x + 34, ly, 18, 'rgba(230,245,255,0.95)', 'left', 600);
        ly += 28;
        line = '';
      }
      line += `${word} `;
    }
    if (line) write(line, x + 34, ly, 18, 'rgba(230,245,255,0.95)', 'left', 600);
    write(`Gates cleared: ${state.gate} / 10`, x + 34, ly + 48, 18, '#ffd678', 'left', 800);
    write(`Score: ${state.score.toLocaleString('en-US')}`, x + 34, ly + 80, 18, '#ffd678', 'left', 800);
  }

  ctx.globalAlpha = 0.75 + 0.25 * Math.sin(t * 3.4);
  write('ENTER / R — FLY AGAIN', x + 34, y + h - 30, 19, '#ffd678', 'left', 900);
  ctx.globalAlpha = 1;
}

function drawPause() {
  ctx.fillStyle = 'rgba(3,12,26,0.55)';
  ctx.fillRect(0, 0, viewW, viewH);
  write('PAUSED', viewW / 2, viewH / 2 - 8, 52, '#f4fbff', 'center', 900);
  write('P — resume · R — restart', viewW / 2, viewH / 2 + 36, 19, 'rgba(200,235,255,0.9)', 'center', 650);
}

// ---------------------------------------------------------------- loop ---

let previousFrame = performance.now();

function frame(now) {
  const t = now / 1000;
  const dt = Math.min(0.05, (now - previousFrame) / 1000);
  previousFrame = now;

  if (!shotMode) {
    stepFlight(dt, t);
  } else if (state.mode === 'title') {
    // A gentle drift behind the title panel keeps the scene alive.
    state.heading = 0.1 + Math.sin(t * 0.24) * 0.05;
    state.bank = -0.18 + Math.sin(t * 0.4) * 0.05;
  }

  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  const cam = makeCamera(state, viewW, viewH);
  drawSky(ctx, cam, state, world, t);
  drawGround(ctx, cam, state, world, t);
  drawGates(ctx, cam, state, world, t);
  drawAircraft(ctx, cam, state, t);
  if (state.mode === 'fly' || state.mode === 'pause') drawSnow(ctx, cam, state, t);
  drawHud(ctx, cam, state, world, t);
  if (state.mode === 'title') drawTitle(t);
  if (state.mode === 'win' || state.mode === 'crash') drawEndScreen(t);
  if (state.mode === 'pause') drawPause();

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Handle for automated verification (play smoke tests, full-loop sim).
window.__aurora = {
  get state() {
    return state;
  },
  world,
  start: launch,
  teleport(patch) {
    Object.assign(state, patch);
  },
};
