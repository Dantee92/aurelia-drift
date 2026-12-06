// Aurelia Drift — headless play-test driver (Node 22 stdlib only).
// Launches the Playwright headless shell with a CDP port, drives the real
// game with keyboard/mouse events, asserts the full loop (launch, thrust,
// scan, survey, dock, win, restart), collects console errors, and captures
// the four staged screenshots as JPEGs into screenshots/.
// Usage: node playtest.mjs   (serves game/ itself on port 8080)
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const PORT = 8080;
const DEBUG_PORT = 9333;
const SHOTS = new URL('./screenshots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const failures = [];
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(name);
}

const server = spawn('node', ['serve.ts', String(PORT)], { cwd: new URL('.', import.meta.url).pathname, stdio: 'ignore' });
await sleep(1200);

const chrome = spawn(CHROME, [
  `--remote-debugging-port=${DEBUG_PORT}`,
  '--window-size=1280,720',
  '--no-sandbox',
  '--disable-gpu',
  'about:blank',
], { stdio: 'ignore' });

let ws;
async function connect() {
  for (let i = 0; i < 30; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
        ws.onmessage = (ev) => {
          const msg = JSON.parse(ev.data);
          if (msg.id && cdp.pending.has(msg.id)) {
            cdp.pending.get(msg.id)(msg);
            cdp.pending.delete(msg.id);
          } else if (msg.method === 'Runtime.exceptionThrown') {
            errors.push('EXCEPTION: ' + JSON.stringify(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'unknown'));
          } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
            errors.push('CONSOLE.ERROR: ' + msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
          }
        };
        return;
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error('could not connect to headless shell');
}
async function cdp(method, params = {}) {
  const id = ++cdp.seq;
  const p = new Promise((resolve, reject) => {
    cdp.pending.set(id, resolve);
    setTimeout(() => reject(new Error(`CDP timeout: ${method}`)), 20000);
  });
  ws.send(JSON.stringify({ id, method, params }));
  return p;
}
cdp.seq = 0;
cdp.pending = new Map();

async function evaluate(expr) {
  const r = await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(`eval failed: ${expr} — ${JSON.stringify(r.result.exceptionDetails.exception?.description ?? '')}`);
  return r.result?.result?.value;
}
async function nav(url) {
  await cdp('Page.navigate', { url });
  await sleep(1800);
}
async function keyDown(code, key, vk) { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', code, key, windowsVirtualKeyCode: vk }); }
async function keyUp(code, key, vk) { await cdp('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode: vk }); }
async function tapKey(code, key, vk, holdMs = 80) {
  await keyDown(code, key, vk); await sleep(holdMs); await keyUp(code, key, vk);
}
async function holdKey(code, key, vk, ms) {
  await keyDown(code, key, vk); await sleep(ms); await keyUp(code, key, vk);
}
async function click(x, y) {
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}
async function shot(name) {
  const r = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
  writeFileSync(SHOTS + name, Buffer.from(r.result.data, 'base64'));
  const { size } = await import('node:fs').then((fs) => fs.statSync(SHOTS + name));
  console.log(`SHOT  ${name} — ${size} bytes`);
  return size;
}

try {
  await connect();
  await cdp('Runtime.enable');
  await cdp('Page.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

  // ---- live game test (no shot param) ----
  await nav(`http://localhost:${PORT}/?seed=7`);
  check('title screen shown', (await evaluate(`document.getElementById('titleScreen').classList.contains('hidden')`)) === false);
  check('initial state is title', (await evaluate(`window.__aurelia.state`)) === 'title');
  check('7 planets in sector', (await evaluate(`window.__aurelia.planets().length`)) === 7);

  await evaluate(`document.getElementById('launchBtn').click()`);
  await sleep(300);
  check('launch starts play', (await evaluate(`window.__aurelia.state`)) === 'playing');
  check('launch logged', (await evaluate(`window.__aurelia.logCount`)) >= 1);

  // Keyboard thrust: hold W, ship must move and fuel must burn.
  const before = await evaluate(`window.__aurelia.ship`);
  const fuel0 = await evaluate(`window.__aurelia.fuel`);
  await holdKey('KeyW', 'w', 87, 1500);
  await sleep(300);
  const after = await evaluate(`window.__aurelia.ship`);
  const fuel1 = await evaluate(`window.__aurelia.fuel`);
  check('W thrust moves ship', Math.abs(after.y - before.y) > 20 || Math.abs(after.x - before.x) > 20, `(${before.x},${before.y}) -> (${after.x},${after.y})`);
  check('thrust burns fuel', fuel1 < fuel0, `${fuel0} -> ${fuel1}`);

  // Mouse: click to set a course, ship must steer toward it.
  const shipNow = await evaluate(`window.__aurelia.ship`);
  await click(1000, 200);
  await sleep(2500);
  const shipAfterClick = await evaluate(`window.__aurelia.ship`);
  check('mouse click steers ship', shipAfterClick.x > shipNow.x + 30 || shipAfterClick.y < shipNow.y - 30,
    `(${shipNow.x},${shipNow.y}) -> (${shipAfterClick.x},${shipAfterClick.y})`);

  // Scan + survey VEYR.
  const veyr = (await evaluate(`window.__aurelia.planets()`)).find((p) => p.name === 'VEYR');
  await evaluate(`window.__aurelia.teleport(${veyr.x - 120}, ${veyr.y})`);
  await sleep(400);
  const log0 = await evaluate(`window.__aurelia.logCount`);
  await tapKey('Space', ' ', 32);
  await sleep(400);
  check('scan reveals planet in log', (await evaluate(`window.__aurelia.logCount`)) > log0, `log ${log0} -> ${await evaluate(`window.__aurelia.logCount`)}`);
  await tapKey('KeyE', 'e', 69);
  await sleep(3000);
  check('survey charts VEYR', (await evaluate(`window.__aurelia.charted`)) === 1);
  check('survey pays aetherium', (await evaluate(`window.__aurelia.aetherium`)) > 0, `${await evaluate(`window.__aurelia.aetherium`)} units`);

  // Dock at Helios Gate: refuel.
  const st = await evaluate(`window.__aurelia.station()`);
  await evaluate(`window.__aurelia.teleport(${st.x}, ${st.y + 100})`);
  await sleep(300);
  const fuelBeforeDock = await evaluate(`window.__aurelia.fuel`);
  await tapKey('KeyE', 'e', 69);
  await sleep(2500);
  const fuelAfterDock = await evaluate(`window.__aurelia.fuel`);
  check('docking refuels', fuelAfterDock > fuelBeforeDock, `${fuelBeforeDock} -> ${fuelAfterDock}`);

  // Win path: survey the other six worlds.
  const planets = await evaluate(`window.__aurelia.planets()`);
  for (const p of planets.filter((pl) => !pl.charted)) {
    await evaluate(`window.__aurelia.teleport(${p.x - (p.r + 40)}, ${p.y})`);
    await sleep(300);
    await tapKey('KeyE', 'e', 69);
    await sleep(2800);
  }
  check('all 7 charted -> won', (await evaluate(`window.__aurelia.state`)) === 'won' && (await evaluate(`window.__aurelia.charted`)) === 7);
  check('end screen visible', (await evaluate(`document.getElementById('endScreen').classList.contains('hidden')`)) === false);
  check('end title is CHART COMPLETE', (await evaluate(`document.getElementById('endTitle').textContent`)) === 'CHART COMPLETE');

  // Restart with R.
  await tapKey('KeyR', 'r', 82);
  await sleep(400);
  check('R restarts to playing, 0 charted', (await evaluate(`window.__aurelia.state`)) === 'playing' && (await evaluate(`window.__aurelia.charted`)) === 0);

  // No console errors / page errors during the whole live run.
  check('no page errors (window.__aurelia.errors)', (await evaluate(`window.__aurelia.errors.length`)) === 0,
    JSON.stringify(await evaluate(`window.__aurelia.errors`)));
  check('no console errors / exceptions', errors.length === 0, errors.join(' | ').slice(0, 400));

  // ---- staged screenshots ----
  for (const [q, name] of [
    ['?shot=start&seed=7', '1-start.jpg'],
    ['?shot=play&seed=7', '2-play.jpg'],
    ['?shot=survey&seed=7', '3-survey.jpg'],
    ['?shot=end&seed=7', '4-end.jpg'],
  ]) {
    await nav(`http://localhost:${PORT}/${q}`);
    await sleep(600);
    await shot(name);
  }
  check('no console errors during shots', errors.length === 0, errors.join(' | ').slice(0, 400));
} catch (e) {
  console.log('DRIVER ERROR:', e.message);
  failures.push('driver: ' + e.message);
} finally {
  chrome.kill();
  server.kill();
  console.log(failures.length === 0 ? 'PLAYTEST: ALL PASS' : `PLAYTEST: ${failures.length} FAILURE(S): ${failures.join('; ')}`);
  console.log('console errors collected:', errors.length ? errors : 'none');
  process.exit(failures.length === 0 ? 0 : 1);
}
