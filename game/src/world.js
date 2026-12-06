// The Veil sector: seven chartable worlds, the Helios Gate home station, two
// asteroid belts and the nebulae that paint the sky. All positions come from
// the seeded RNG, so a fixed seed always builds the same sector.
import { mulberry32, range, pick } from './random.js';

export const WORLD_W = 4200;
export const WORLD_H = 3000;

const WORLD_DEFS = [
  {
    name: 'VEYR', kind: 'Desert world', hue: ['#d8a35a', '#8a5a28', '#f2d49a'],
    r: 96, yield: 14,
    blurb: 'Dune seas of glass sand. Old survey beacons blink under the dust — someone was here first.',
    find: 'Glass-dune ruins: a pre-gate beacon, still warm, still transmitting a dead language.',
  },
  {
    name: 'KESSHO', kind: 'Ice world', hue: ['#bfe6f5', '#5d8fb0', '#eaf7ff'],
    r: 82, yield: 11,
    blurb: 'A frozen ocean under a cracked sky. Something glows beneath the ice at the south pole.',
    find: 'Sub-glacial ocean venting aetherium vapour — the richest single source in the sector.',
  },
  {
    name: 'THALASSA', kind: 'Ocean world', hue: ['#3f8fd2', '#173f6e', '#7cc4f2'],
    r: 110, yield: 12,
    blurb: 'No land at all. Storms the size of moons roll across a single endless sea.',
    find: 'Floating reef-cities, abandoned but intact, their docks sized for ships far bigger than ours.',
  },
  {
    name: 'EMBERFALL', kind: 'Volcanic world', hue: ['#e0583a', '#5e1a10', '#ffb347'],
    r: 88, yield: 18,
    blurb: 'Lava rivers braid the night side. The ground itself is warm enough to charge a hull.',
    find: 'Aetherium crystallised in the lava tubes — raw, unstable, worth every credit.',
  },
  {
    name: 'NOSTOS', kind: 'Jungle world', hue: ['#4fae5e', '#1d4d2a', '#a8e6a1'],
    r: 92, yield: 10,
    blurb: 'Canopy from pole to pole. The trees sing at dusk — a chorus in radio, not sound.',
    find: 'The canopy sings in radio: a repeating prime-number pattern. It is not weather. It is a signal.',
  },
  {
    name: 'PYRRA', kind: 'Ringed giant', hue: ['#c9a86a', '#7a5a30', '#efe0b0'],
    r: 128, yield: 16,
    blurb: 'A gas giant wearing a ring of shattered moons. Its shepherd moons keep the lanes clear.',
    find: 'Ring-shepherd moons herd aetherium ice into harvestable lanes — a natural refinery.',
  },
  {
    name: 'THE PALE CHOIR', kind: 'Derelict station', hue: ['#9aa7bd', '#3c465c', '#dfe7f2'],
    r: 70, yield: 22,
    blurb: 'A station that should be dead, answering hails in a voice that is almost human.',
    find: 'The derelict answers in a voice almost human: it has waited forty years for a survey ship.',
  },
];

export function buildWorld(seed) {
  const rng = mulberry32(seed);
  // Hand-placed anchor spots spread across the sector, jittered by the seed
  // so every seed feels like the same charted sector, not a random scatter.
  const anchors = [
    [700, 620], [3300, 560], [3550, 2350], [900, 2450],
    [2050, 420], [3350, 1500], [1250, 1500],
  ];
  const planets = WORLD_DEFS.map((def, i) => {
    const [ax, ay] = anchors[i];
    return {
      ...def,
      x: ax + range(rng, -120, 120),
      y: ay + range(rng, -120, 120),
      charted: false,
      discovered: false,
      seed: Math.floor(rng() * 1e9),
      craters: Array.from({ length: 7 }, () => ({
        a: rng() * Math.PI * 2,
        d: range(rng, 0.15, 0.7),
        r: range(rng, 0.06, 0.16),
      })),
    };
  });

  const station = { name: 'HELIOS GATE', x: 2100, y: 1500, r: 64 };

  // Two asteroid belts: one between Veyr and Kessho, one circling the south.
  const asteroids = [];
  const belts = [
    { cx: 2000, cy: 600, rx: 620, ry: 150, n: 26 },
    { cx: 2100, cy: 2550, rx: 900, ry: 170, n: 30 },
  ];
  for (const b of belts) {
    for (let i = 0; i < b.n; i++) {
      const a = rng() * Math.PI * 2;
      const rr = 0.55 + rng() * 0.45;
      asteroids.push({
        x: b.cx + Math.cos(a) * b.rx * rr,
        y: b.cy + Math.sin(a) * b.ry * rr,
        r: range(rng, 10, 30),
        vx: range(rng, -14, 14),
        vy: range(rng, -10, 10),
        rot: rng() * Math.PI * 2,
        vr: range(rng, -0.4, 0.4),
        shade: range(rng, 0.35, 0.7),
      });
    }
  }

  // Nebula blobs for the backdrop, plus three parallax star layers.
  const nebulae = Array.from({ length: 9 }, () => ({
    x: rng() * WORLD_W, y: rng() * WORLD_H,
    r: range(rng, 260, 620),
    color: pick(rng, ['#274b8f', '#5a2a72', '#1d5a4a', '#7a3a2a', '#2a3a6e']),
    a: range(rng, 0.10, 0.2),
  }));
  const stars = [0.25, 0.5, 1].map((par) => {
    const n = par === 1 ? 260 : 150;
    return {
      par,
      pts: Array.from({ length: n }, () => ({
        x: rng() * WORLD_W, y: rng() * WORLD_H,
        r: range(rng, 0.6, par === 1 ? 2.1 : 1.4),
        tw: rng() * Math.PI * 2,
      })),
    };
  });

  return { seed, planets, station, asteroids, nebulae, stars };
}
