// Aurelia Drift — game loop, input, rules and HUD.
// Keyboard (WASD/arrows) thrusts the ship; a mouse click sets an autopilot
// course; Space scans; E surveys a world in range or docks at Helios Gate.
// Chart all seven worlds to win. Lose the hull to the rocks, or run dry far
// from home, and the survey ends.
import { buildWorld, WORLD_W, WORLD_H } from './world.js';
import { clamp, dist, fmtTime } from './random.js';
import { drawSector, drawStation, drawPlanet, drawAsteroid, drawShip, drawParticles, drawEffects, drawEdgeMarkers } from './render.js';
import { sfx, unlockAudio } from './audio.js';

const params = new URLSearchParams(location.search);
const SEED = Number(params.get('seed') || 7);
const SHOT = params.get('shot') || '';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);
const els = {
  fuelV: $('fuelV'), fuelBar: $('fuelBar'), hullV: $('hullV'), hullBar: $('hullBar'),
  aethV: $('aethV'), chartV: $('chartV'), objV: $('objV'), log: $('log'),
  toast: $('toast'), title: $('titleScreen'), end: $('endScreen'),
  endTitle: $('endTitle'), endSub: $('endSub'), endText: $('endText'),
  endCharted: $('endCharted'), endAeth: $('endAeth'), endTime: $('endTime'), endHull: $('endHull'),
  scanBtn: $('scanBtn'), surveyBtn: $('surveyBtn'), status: $('status'),
};

const world = buildWorld(SEED);
const SURVEY_RANGE = 90;      // extra px beyond a planet's radius
const SURVEY_TIME = 2.2;      // seconds to chart a world
const DOCK_RANGE = 150;
const SCAN_RADIUS = 560;

const ship = {
  x: world.station.x, y: world.station.y + 190,
  vx: 0, vy: 0, angle: -Math.PI / 2,
  fuel: 100, hull: 100, aetherium: 0,
  thrusting: false, invuln: 0, docked: false,
};
const cam = { x: 0, y: 0 };
const state = {
  mode: 'title',           // title | playing | won | lost
  time: 0, charted: 0,
  waypoint: null,
  survey: null,            // { planet, progress }
  scanCooldown: 0,
  pulses: [],
  particles: [],
  strandedTimer: 0,
  frozen: false,           // staged ?shot= states hold still for screenshots
  log: [],
};
const errors = [];
window.addEventListener('error', (e) => errors.push(String(e.message || e.error)));

const keys = new Set();
let mouse = { x: 0, y: 0 };

function resize() {
  canvas.width = Math.floor(innerWidth * devicePixelRatio);
  canvas.height = Math.floor(innerHeight * devicePixelRatio);
  canvas.style.width = innerWidth + 'px';
  canvas.style.height = innerHeight + 'px';
}
addEventListener('resize', resize);
resize();

// ---------- log / toast / HUD ----------

function log(text, cls) {
  const t = fmtTime(state.time);
  state.log.unshift({ t, text, cls: cls || '' });
  if (state.log.length > 8) state.log.pop();
  els.log.innerHTML = state.log.map((e) =>
    `<li><span class="t">${e.t}</span> <span class="${e.cls}">${e.text}</span></li>`).join('');
}

let toastTimer = 0;
function toast(text) {
  els.toast.textContent = text;
  els.toast.style.opacity = 1;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.style.opacity = 0; }, 2600);
}

function updateHUD() {
  els.fuelV.textContent = Math.max(0, Math.ceil(ship.fuel));
  els.fuelBar.style.width = clamp(ship.fuel, 0, 100) + '%';
  els.fuelBar.style.background = ship.fuel < 25 ? '#ff7a6b' : '#6be8d8';
  els.hullV.textContent = Math.max(0, Math.ceil(ship.hull));
  els.hullBar.style.width = clamp(ship.hull, 0, 100) + '%';
  els.hullBar.style.background = ship.hull < 30 ? '#ff7a6b' : '#7ee787';
  els.aethV.textContent = ship.aetherium;
  els.chartV.textContent = state.charted;
  const left = world.planets.filter((p) => !p.charted);
  els.objV.textContent = state.mode === 'won'
    ? 'Sector charted — the Veil is mapped'
    : left.length === 1
      ? `One world remains: ${left[0].name}`
      : `Survey all 7 worlds — ${left.length} to go`;
  const near = nearestSurveyable();
  els.surveyBtn.disabled = !(near || nearStation());
  els.surveyBtn.textContent = nearStation() ? 'DOCK (E)' : near ? `SURVEY ${near.name} (E)` : 'SURVEY (E)';
  els.status.textContent = `Fuel ${Math.ceil(ship.fuel)}, hull ${Math.ceil(ship.hull)}, ` +
    `${ship.aetherium} aetherium, ${state.charted} of 7 worlds charted.`;
}

// ---------- input ----------

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  unlockAudio();
  keys.add(e.key.toLowerCase());
  if (e.key === ' ') doScan();
  if (e.key.toLowerCase() === 'e') doInteract();
  if (e.key.toLowerCase() === 'r') restart();
  if (e.key.toLowerCase() === 'm') { const m = sfx.toggleMute(); toast(m ? 'Sound off' : 'Sound on'); }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

canvas.addEventListener('pointerdown', (e) => {
  unlockAudio();
  const rect = canvas.getBoundingClientRect();
  mouse = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  if (state.mode !== 'playing') return;
  const wx = mouse.x + cam.x, wy = mouse.y + cam.y;
  // Clicking a planet sets it as the course target; anywhere else, a waypoint.
  const p = world.planets.find((pl) => dist(wx, wy, pl.x, pl.y) < pl.r + 40);
  state.waypoint = { x: p ? p.x : wx, y: p ? p.y : wy, planet: p || null };
  state.survey = null;
  sfx.click();
  if (p) toast(p.charted ? `${p.name} — already charted` : `Course set: ${p.name}`);
});

$('launchBtn').addEventListener('click', () => {
  unlockAudio();
  startGame();
  sfx.click();
});
$('againBtn').addEventListener('click', () => { restart(); });
els.scanBtn.addEventListener('click', () => { unlockAudio(); doScan(); });
els.surveyBtn.addEventListener('click', () => { unlockAudio(); doInteract(); });

// ---------- actions ----------

function nearestSurveyable() {
  return world.planets.find((p) => !p.charted && dist(ship.x, ship.y, p.x, p.y) < p.r + SURVEY_RANGE) || null;
}
function nearStation() {
  return dist(ship.x, ship.y, world.station.x, world.station.y) < DOCK_RANGE;
}

function doScan() {
  if (state.mode !== 'playing' || state.scanCooldown > 0) return;
  if (ship.fuel < 3) { toast('Not enough fuel to scan'); return; }
  ship.fuel -= 3;
  state.scanCooldown = 1.5;
  state.pulses.push({ x: ship.x, y: ship.y, life: 0.9, max: 0.9 });
  let found = 0;
  for (const p of world.planets) {
    if (!p.discovered && dist(ship.x, ship.y, p.x, p.y) < SCAN_RADIUS) {
      p.discovered = true;
      found++;
      log(`Scan contact: <b>${p.name}</b> — ${p.kind}. ${p.blurb}`, 'good');
    }
  }
  sfx.scan();
  if (!found) toast('Scan pulse: nothing new in range');
}

function doInteract() {
  if (state.mode !== 'playing') return;
  if (nearStation()) {
    ship.docked = true;
    sfx.dock();
    toast('Docked at Helios Gate — refuelling and repairs');
    log('Docked at <b>Helios Gate</b>. Tanks and hull being serviced.', 'good');
    return;
  }
  const p = nearestSurveyable();
  if (p) {
    // Starting a survey holds position: cancel the autopilot course and
    // kill drift, or the ship would wander out of the survey ring.
    state.waypoint = null;
    ship.vx = 0; ship.vy = 0;
    state.survey = { planet: p, progress: 0 };
    toast(`Surveying ${p.name} — hold position…`);
  }
}

function completeSurvey(p) {
  p.charted = true;
  state.charted++;
  ship.aetherium += p.yield;
  state.survey = null;
  sfx.surveyDone();
  burst(p.x, p.y, '#ffc46b', 26);
  log(`<b>${p.name}</b> charted (+${p.yield}⬡). ${p.find}`, 'good');
  toast(`${p.name} charted! +${p.yield} aetherium`);
  if (state.charted === world.planets.length) winGame();
}

function winGame() {
  state.mode = 'won';
  sfx.win();
  showEnd(true, 'CHART COMPLETE', 'THE VEIL IS MAPPED',
    `All seven worlds charted and the survey log is full. The Aurelia turns for home with ` +
    `${ship.aetherium} units of aetherium and a sector no one has ever mapped before.`);
}

function loseGame(reason, text) {
  if (state.mode !== 'playing') return;
  state.mode = 'lost';
  sfx.lose();
  showEnd(false, reason, 'SURVEY ENDED', text);
}

function showEnd(won, title, sub, text) {
  els.endTitle.textContent = title;
  els.endTitle.style.color = won ? '#6be8d8' : '#ff7a6b';
  els.endSub.textContent = sub;
  els.endText.textContent = text;
  els.endCharted.textContent = `${state.charted} / 7`;
  els.endAeth.textContent = ship.aetherium;
  els.endTime.textContent = fmtTime(state.time);
  els.endHull.textContent = Math.max(0, Math.ceil(ship.hull)) + '%';
  els.end.classList.remove('hidden');
}

function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 40 + Math.random() * 160;
    state.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      r: 1.5 + Math.random() * 2.5, life: 0.7, max: 0.7, color,
    });
  }
}

function startGame() {
  state.mode = 'playing';
  els.title.classList.add('hidden');
  els.end.classList.add('hidden');
  log('Launched from <b>Helios Gate</b>. The Veil is open — seven worlds to chart.', 'good');
}

function restart() {
  const keepLog = state.log.length > 0;
  Object.assign(ship, {
    x: world.station.x, y: world.station.y + 190, vx: 0, vy: 0,
    angle: -Math.PI / 2, fuel: 100, hull: 100, aetherium: 0,
    thrusting: false, invuln: 0, docked: false,
  });
  state.mode = 'playing';
  state.time = 0; state.charted = 0;
  state.waypoint = null; state.survey = null;
  state.pulses = []; state.particles = []; state.strandedTimer = 0;
  state.scanCooldown = 0;
  for (const p of world.planets) { p.charted = false; p.discovered = false; }
  els.title.classList.add('hidden');
  els.end.classList.add('hidden');
  if (keepLog) log('New survey run. Helios Gate behind us, seven worlds ahead.', 'good');
}

// ---------- update ----------

function update(dt) {
  if (state.mode !== 'playing' || state.frozen) return;
  state.time += dt;
  state.scanCooldown = Math.max(0, state.scanCooldown - dt);
  if (ship.invuln > 0) ship.invuln -= dt;

  // Keyboard thrust.
  let ax = 0, ay = 0;
  if (keys.has('w') || keys.has('arrowup')) ay -= 1;
  if (keys.has('s') || keys.has('arrowdown')) ay += 1;
  if (keys.has('a') || keys.has('arrowleft')) ax -= 1;
  if (keys.has('d') || keys.has('arrowright')) ax += 1;

  // Autopilot: steer toward the waypoint when no key is held.
  if (ax === 0 && ay === 0 && state.waypoint) {
    const d = dist(ship.x, ship.y, state.waypoint.x, state.waypoint.y);
    const stopAt = state.waypoint.planet ? state.waypoint.planet.r + 60 : 26;
    if (d > stopAt) {
      ax = (state.waypoint.x - ship.x) / d;
      ay = (state.waypoint.y - ship.y) / d;
    } else {
      state.waypoint = null;
    }
  }

  ship.thrusting = false;
  if ((ax !== 0 || ay !== 0) && ship.fuel > 0 && !ship.docked) {
    const len = Math.hypot(ax, ay);
    const THRUST = 300;
    ship.vx += (ax / len) * THRUST * dt;
    ship.vy += (ay / len) * THRUST * dt;
    ship.angle = Math.atan2(ay, ax);
    ship.fuel = Math.max(0, ship.fuel - 1.4 * dt);
    ship.thrusting = true;
    if (Math.random() < dt * 30) {
      state.particles.push({
        x: ship.x - Math.cos(ship.angle) * 14, y: ship.y - Math.sin(ship.angle) * 14,
        vx: -Math.cos(ship.angle) * 60 + (Math.random() - 0.5) * 40,
        vy: -Math.sin(ship.angle) * 60 + (Math.random() - 0.5) * 40,
        r: 1.5 + Math.random() * 2, life: 0.4, max: 0.4, color: '#ffb450',
      });
    }
  }
  // Drag + speed cap.
  const drag = Math.exp(-0.55 * dt);
  ship.vx *= drag; ship.vy *= drag;
  const sp = Math.hypot(ship.vx, ship.vy);
  if (sp > 430) { ship.vx *= 430 / sp; ship.vy *= 430 / sp; }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  ship.x = clamp(ship.x, 40, WORLD_W - 40);
  ship.y = clamp(ship.y, 40, WORLD_H - 40);

  // Docked: refuel + repair, undock on thrust.
  if (ship.docked) {
    if (nearStation()) {
      ship.fuel = Math.min(100, ship.fuel + 22 * dt);
      ship.hull = Math.min(100, ship.hull + 10 * dt);
      if (ship.fuel >= 100 && ship.hull >= 100) {
        ship.docked = false;
        toast('Tanks full, hull patched — Helios Gate wishes you clear skies');
      }
    } else ship.docked = false;
  }
  if (ship.thrusting) ship.docked = false;

  // Survey in progress.
  if (state.survey) {
    const p = state.survey.planet;
    if (dist(ship.x, ship.y, p.x, p.y) > p.r + SURVEY_RANGE) {
      state.survey = null;
      toast('Survey interrupted — hold position inside the survey ring');
    } else {
      state.survey.progress += dt / SURVEY_TIME;
      if (state.survey.progress >= 1) completeSurvey(p);
    }
  }

  // Asteroids drift + collide.
  for (const a of world.asteroids) {
    a.x += a.vx * dt; a.y += a.vy * dt; a.rot += a.vr * dt;
    if (a.x < 0) a.x += WORLD_W; if (a.x > WORLD_W) a.x -= WORLD_W;
    if (a.y < 0) a.y += WORLD_H; if (a.y > WORLD_H) a.y -= WORLD_H;
    if (ship.invuln <= 0 && dist(ship.x, ship.y, a.x, a.y) < a.r + 13) {
      ship.hull -= 12;
      ship.invuln = 1.2;
      const d = Math.max(1, dist(ship.x, ship.y, a.x, a.y));
      ship.vx += ((ship.x - a.x) / d) * 180;
      ship.vy += ((ship.y - a.y) / d) * 180;
      sfx.thud();
      burst(ship.x, ship.y, '#ff7a6b', 18);
      log('Asteroid strike! Hull −12. The belts here do not forgive.', 'bad');
      if (ship.hull <= 0) {
        burst(ship.x, ship.y, '#ffb450', 60);
        loseGame('HULL LOST', `The Aurelia came apart in the belt with ${state.charted} of 7 worlds ` +
          `charted and ${ship.aetherium} aetherium aboard. The log survives. The ship does not.`);
      }
    }
  }

  // Stranded: out of fuel far from home.
  if (ship.fuel <= 0 && !nearStation()) {
    state.strandedTimer += dt;
    if (state.strandedTimer > 4) {
      loseGame('STRANDED', `Fuel dry, ${Math.round(dist(ship.x, ship.y, world.station.x, world.station.y))} units ` +
        `from Helios Gate. The Aurelia drifts with ${state.charted} of 7 worlds charted.`);
    }
  } else state.strandedTimer = 0;

  // Pulses + particles age.
  for (const p of state.pulses) p.life -= dt;
  state.pulses = state.pulses.filter((p) => p.life > 0);
  for (const p of state.particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  state.particles = state.particles.filter((p) => p.life > 0);

  // Camera follows the ship.
  const vw = canvas.width / devicePixelRatio, vh = canvas.height / devicePixelRatio;
  const tx = clamp(ship.x - vw / 2, 0, Math.max(0, WORLD_W - vw));
  const ty = clamp(ship.y - vh / 2, 0, Math.max(0, WORLD_H - vh));
  cam.x += (tx - cam.x) * Math.min(1, dt * 5);
  cam.y += (ty - cam.y) * Math.min(1, dt * 5);
}

// ---------- render ----------

function render(time) {
  const vw = canvas.width / devicePixelRatio, vh = canvas.height / devicePixelRatio;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  const view = { camX: cam.x, camY: cam.y, w: vw, h: vh };
  drawSector(ctx, view, world, time);
  drawStation(ctx, view, world.station, time);
  for (const p of world.planets) {
    // Survey range ring for the targeted planet.
    if (state.survey && state.survey.planet === p) {
      ctx.strokeStyle = 'rgba(255, 196, 107, 0.5)';
      ctx.setLineDash([6, 8]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x - cam.x, p.y - cam.y, p.r + SURVEY_RANGE, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    drawPlanet(ctx, view, p, time);
  }
  for (const a of world.asteroids) drawAsteroid(ctx, view, a);
  drawParticles(ctx, view, state.particles);
  if (state.mode !== 'title') drawShip(ctx, view, ship, time);
  drawEffects(ctx, view, {
    pulses: state.pulses,
    beam: state.survey ? {
      sx: ship.x, sy: ship.y,
      tx: state.survey.planet.x, ty: state.survey.planet.y,
      progress: state.survey.progress,
    } : null,
    waypoint: state.waypoint,
    time,
  });
  drawEdgeMarkers(ctx, view, world.planets.map((p) => ({ x: p.x, y: p.y, name: p.name, charted: p.charted })));
}

// ---------- shot modes (deterministic staged states for screenshots) ----------

function applyShot() {
  if (!SHOT) return;
  const byName = (n) => world.planets.find((p) => p.name === n);
  if (SHOT === 'start') {
    state.mode = 'title';
    return;
  }
  els.title.classList.add('hidden');
  state.mode = 'playing';
  state.frozen = true; // staged states hold still so screenshots are exact
  if (SHOT === 'play') {
    for (const n of ['VEYR', 'KESSHO', 'THALASSA']) {
      const p = byName(n);
      p.charted = true; p.discovered = true;
      state.charted++;
      ship.aetherium += p.yield;
    }
    const target = byName('PYRRA');
    target.discovered = true;
    // Ship down-right of the planet so PYRRA sits fully in frame, clear of
    // the survey-log panel, with the ship centre-screen.
    ship.x = target.x + 250; ship.y = target.y + 180;
    ship.angle = Math.atan2(target.y - ship.y, target.x - ship.x);
    ship.fuel = 71; ship.hull = 88;
    state.waypoint = { x: target.x, y: target.y, planet: target };
    state.pulses.push({ x: ship.x, y: ship.y, life: 0.7, max: 0.9 });
    log('<b>THALASSA</b> charted (+12⬡). Floating reef-cities, abandoned but intact, their docks sized for ships far bigger than ours.', 'good');
    log('<b>KESSHO</b> charted (+11⬡). Sub-glacial ocean venting aetherium vapour — the richest single source in the sector.', 'good');
    log('<b>VEYR</b> charted (+14⬡). Glass-dune ruins: a pre-gate beacon, still warm, still transmitting a dead language.', 'good');
    log('Scan contact: <b>PYRRA</b> — Ringed giant. A gas giant wearing a ring of shattered moons.', 'good');
  } else if (SHOT === 'survey') {
    for (const n of ['VEYR', 'KESSHO']) {
      const p = byName(n);
      p.charted = true; p.discovered = true;
      state.charted++;
      ship.aetherium += p.yield;
    }
    const target = byName('EMBERFALL');
    target.discovered = true;
    ship.x = target.x - (target.r + 70); ship.y = target.y + 60;
    ship.angle = Math.atan2(target.y - ship.y, target.x - ship.x);
    ship.fuel = 64; ship.hull = 92;
    state.survey = { planet: target, progress: 0.62 };
    log('<b>KESSHO</b> charted (+11⬡). Sub-glacial ocean venting aetherium vapour.', 'good');
    log('<b>VEYR</b> charted (+14⬡). Glass-dune ruins under the dust.', 'good');
    log('Scan contact: <b>EMBERFALL</b> — Volcanic world. Lava rivers braid the night side.', 'good');
  } else if (SHOT === 'end') {
    for (const p of world.planets) { p.charted = true; p.discovered = true; }
    state.charted = 7;
    ship.aetherium = 103;
    ship.fuel = 41; ship.hull = 76;
    ship.x = world.station.x - 120; ship.y = world.station.y + 220;
    log('<b>THE PALE CHOIR</b> charted (+22⬡). The derelict answers in a voice almost human.', 'good');
    log('<b>PYRRA</b> charted (+16⬡). Ring-shepherd moons herd aetherium ice into harvestable lanes.', 'good');
    log('<b>NOSTOS</b> charted (+10⬡). The canopy sings in radio: a repeating prime-number pattern.', 'good');
    state.time = 742;
    state.mode = 'won';
    showEnd(true, 'CHART COMPLETE', 'THE VEIL IS MAPPED',
      'All seven worlds charted and the survey log is full. The Aurelia turns for home with 103 units of aetherium and a sector no one has ever mapped before.');
  }
  // Centre the camera on the ship immediately for staged shots.
  const vw = canvas.width / devicePixelRatio, vh = canvas.height / devicePixelRatio;
  cam.x = clamp(ship.x - vw / 2, 0, Math.max(0, WORLD_W - vw));
  cam.y = clamp(ship.y - vh / 2, 0, Math.max(0, WORLD_H - vh));
  updateHUD();
}
applyShot();

// ---------- main loop ----------

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  render(now / 1000);
  updateHUD();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Debug hook for the play-test driver (read-only state snapshot).
window.__aurelia = {
  get state() { return state.mode; },
  get charted() { return state.charted; },
  get fuel() { return Math.round(ship.fuel); },
  get hull() { return Math.round(ship.hull); },
  get aetherium() { return ship.aetherium; },
  get logCount() { return state.log.length; },
  get ship() { return { x: Math.round(ship.x), y: Math.round(ship.y) }; },
  get errors() { return errors; },
  planets: () => world.planets.map((p) => ({ name: p.name, x: Math.round(p.x), y: Math.round(p.y), r: p.r, charted: p.charted })),
  station: () => ({ x: world.station.x, y: world.station.y }),
  teleport: (x, y) => { ship.x = x; ship.y = y; ship.vx = 0; ship.vy = 0; },
  start: () => { if (state.mode === 'title') startGame(); },
};
