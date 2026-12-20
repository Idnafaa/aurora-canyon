// Aurora Canyon — world layout.
//
// The course runs south to north (rising z). Six gates slalom low
// through a snow canyon, four more climb into the aurora, and the run
// finishes on a lit ice strip ploughed across a frozen lake. Everything
// decorative — peaks, pines, stars, cabin windows — comes from one
// seeded generator, so a given seed always builds the same valley.

/** Tiny xorshift generator: deterministic scenery from a single seed. */
export function seeded(seed) {
  let state = (seed * 2654435761) >>> 0 || 1;
  return function next() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

// The lake basin and the strip on it. The strip sits a good way past
// the last aurora gate so the descent from climb altitude is flyable.
export const LAKE = { x: 0, z0: 8800, z1: 10650, halfWidth: 680 };
export const STRIP = { x: 0, z0: 9350, z1: 10300, halfWidth: 56, heading: 0 };

function slalomGates() {
  // Alternating offsets force S-turns low over the frozen river.
  const offsets = [-170, 185, -205, 150, -140, 175];
  return offsets.map((x, i) => ({
    x,
    y: 360 + (i % 3) * 55,
    z: 650 + i * 590,
    r: 95,
    phase: 'slalom',
    label: `SLALOM ${i + 1}`,
  }));
}

function auroraGates() {
  // Wider, higher rings under the ribbons; the last one lines the
  // aircraft up roughly with the lake.
  const spots = [
    [-260, 640],
    [240, 730],
    [-180, 820],
    [60, 760],
  ];
  return spots.map(([x, y], i) => ({
    x,
    y,
    z: 4350 + i * 620,
    r: 120,
    phase: 'aurora',
    label: `AURORA ${i + 1}`,
  }));
}

function scatterPeaks(rnd) {
  const peaks = [];
  for (let z = -700; z < 9600; z += 260 + rnd() * 240) {
    for (const side of [-1, 1]) {
      peaks.push({
        x: side * (560 + rnd() * 950),
        z: z + rnd() * 220,
        h: 520 + rnd() * 640,
        w: 420 + rnd() * 520,
        shade: rnd(),
      });
      // A second, taller rank behind the first, about half the time.
      if (rnd() < 0.55) {
        peaks.push({
          x: side * (1500 + rnd() * 1100),
          z: z + rnd() * 300,
          h: 800 + rnd() * 700,
          w: 700 + rnd() * 700,
          shade: rnd(),
        });
      }
    }
  }
  return peaks;
}

function scatterPines(rnd) {
  const pines = [];
  const plant = (count, xBase, xSpread, zBase, zSpread, hBase, hSpread) => {
    for (let i = 0; i < count; i++) {
      const side = rnd() < 0.5 ? -1 : 1;
      pines.push({
        x: side * (xBase + rnd() * xSpread),
        z: zBase + rnd() * zSpread,
        h: hBase + rnd() * hSpread,
        lean: rnd() * 0.14 - 0.07,
      });
    }
  };
  plant(900, 235, 300, -400, 7000, 26, 34); // canyon walls
  plant(260, 720, 420, 8550, 2400, 24, 30); // sparse lake shore
  return pines;
}

function scatterStars(rnd) {
  return Array.from({ length: 420 }, () => ({
    az: rnd() * Math.PI * 2,
    el: 0.06 + rnd() * 1.25,
    mag: 0.35 + rnd() * 0.65,
    tw: rnd() * 6.28,
  }));
}

function scatterCabins(rnd) {
  return Array.from({ length: 26 }, () => {
    const side = rnd() < 0.5 ? -1 : 1;
    return {
      x: side * (300 + rnd() * 180),
      z: 300 + rnd() * 5900,
      warm: 0.6 + rnd() * 0.4,
    };
  });
}

export function buildWorld(seed = 11) {
  const rnd = seeded(seed);
  return {
    gates: [...slalomGates(), ...auroraGates()],
    peaks: scatterPeaks(rnd),
    pines: scatterPines(rnd),
    stars: scatterStars(rnd),
    cabins: scatterCabins(rnd),
    lake: LAKE,
    strip: STRIP,
  };
}

// Canyon profile along the course: pinched through the slalom, then
// opening out over the lake basin. The flight model uses these for
// wall-scrape checks; the renderer draws the walls from the same curves.
export function canyonHalf(z) {
  if (z < 3900) return 430;
  if (z < 6500) return 430 + ((z - 3900) / 2600) * 520;
  return 1400;
}

export function wallHeight(z) {
  if (z < 3900) return 300;
  if (z < 6500) return 300 - ((z - 3900) / 2600) * 160;
  return 90;
}

// Centre line of the frozen river meandering down the canyon floor.
export function riverX(z) {
  return Math.sin(z / 900) * 120 + Math.sin(z / 370) * 45;
}
