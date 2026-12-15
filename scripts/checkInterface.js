// Exercise the real page in an isolated headless Chromium without opening a desktop window.
import { createServer } from 'node:http';
import { readFile, mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve, join, extname, sep } from 'node:path';
import assert from 'node:assert/strict';

const executable = process.argv.find((arg) => arg.startsWith('--browser='))?.slice(10);
if (!executable) throw new Error('Pass --browser with the path to a headless Chromium executable');
const root = resolve('.'); const profile = await mkdtemp(join(tmpdir(), 'sand-interface-'));
const screenshotDir = process.argv.find((arg) => arg.startsWith('--screenshots='))?.slice(14) || profile;
await mkdir(screenshotDir, { recursive: true });
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };
const server = createServer(async (request, response) => {
  try {
    const path = resolve(root, '.' + decodeURIComponent(new URL(request.url, 'http://localhost').pathname === '/' ? '/index.html' : new URL(request.url, 'http://localhost').pathname));
    if (!path.startsWith(root + sep)) { response.writeHead(403).end(); return; }
    response.setHeader('Content-Type', mime[extname(path)] || 'application/octet-stream'); response.end(await readFile(path));
  } catch { response.writeHead(404).end(); }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const url = `http://127.0.0.1:${server.address().port}`;
const browser = spawn(executable, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-crash-reporter', '--disable-breakpad', '--noerrdialogs', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--disable-background-networking', 'about:blank'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
let socket;
try {
  const endpoint = await new Promise((resolveEndpoint, reject) => {
    let buffer = ''; const timeout = setTimeout(() => reject(new Error(`Browser startup timed out: ${buffer}`)), 15000);
    browser.once('error', reject); browser.stderr.on('data', (chunk) => { buffer += chunk; const match = buffer.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timeout); resolveEndpoint(match[1]); } });
    browser.stdout.on('data', (chunk) => { buffer += chunk; });
    browser.once('exit', (code) => { clearTimeout(timeout); reject(new Error(`Browser exited ${code}: ${buffer}`)); });
  });
  const port = new URL(endpoint).port;
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done) => socket.addEventListener('open', done, { once: true }));
  let id = 0; const pending = new Map(); const exceptions = [];
  socket.addEventListener('message', (message) => {
    const data = JSON.parse(message.data);
    if (data.id) { const task = pending.get(data.id); pending.delete(data.id); if (data.error) task.reject(data.error); else task.resolve(data.result); }
    if (data.method === 'Runtime.exceptionThrown') exceptions.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text);
  });
  const cdp = (method, params = {}) => new Promise((resolveCall, reject) => { const call = ++id; pending.set(call, { resolve: resolveCall, reject }); socket.send(JSON.stringify({ id: call, method, params })); });
  const evaluate = async (expression) => {
    const result = await cdp('Runtime.evaluate', { expression: typeof expression === 'function' ? `(${expression})()` : expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const until = async (expression) => { const end = Date.now() + 15000; while (Date.now() < end) { if (await evaluate(expression)) return; await new Promise((done) => setTimeout(done, 50)); } throw new Error(`Timeout waiting for ${expression}`); };
  await cdp('Runtime.enable'); await cdp('Page.enable');
  const rows = [];
  const capture = async (name) => {
    const screenshot = await cdp('Page.captureScreenshot', { format: 'png' }); await writeFile(join(screenshotDir, `${name}.png`), Buffer.from(screenshot.data, 'base64'));
  };
  for (const [width, height] of [[1440, 900], [390, 844], [344, 740], [320, 568], [844, 390], [667, 375]]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 900 });
    await cdp('Page.navigate', { url }); await until('Boolean(window.__warTableApp)');
    await evaluate(() => { const app = window.__warTableApp; app.settings.guideDone = false; document.querySelector('[data-go="campaign"]').click(); document.querySelector('#campaign-board > .simple-primary').click(); document.getElementById('btn-brief-enter').click(); });
    assert.ok(await evaluate(() => document.getElementById('first-guide').open));
    await evaluate(() => { const guide = document.getElementById('first-guide'); for (let i = 0; i < 3; i++) guide.querySelector('.simple-primary').click(); });
    assert.ok(await evaluate(() => !document.getElementById('first-guide').open && window.__warTableApp.settings.guideDone));
    await evaluate(() => document.getElementById('btn-to-deploy').click());
    assert.ok(await evaluate(() => !document.getElementById('btn-start-battle').disabled && window.__warTableApp.hanDeployments.length > 0));
    await evaluate(() => {
      const app = window.__warTableApp; const picker = document.querySelector('#panel-deployment .formation-picker'); picker.open = true;
      picker.querySelector('[data-formation="CRANE"]').click();
      const point = document.querySelector('#panel-deployment .formation-picker summary'); point.focus();
      point.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    assert.ok(await evaluate(() => window.__warTableApp.formation === 'CRANE' && !document.querySelector('#panel-deployment .formation-picker').open));
    await evaluate(() => { const app = window.__warTableApp; app._leaveWar('menu'); document.querySelector('[data-go="custom"]').click(); });
    await until('window.__warTableApp.customPreview?.hanDeployments?.length > 0');
    const custom = await evaluate(() => {
      const app = window.__warTableApp;
      const map = document.getElementById('board-stage').getBoundingClientRect();
      const fight = document.getElementById('btn-custom-launch').getBoundingClientRect();
      const closed = [...document.querySelectorAll('.custom-sheet details')].every((node) => !node.open);
      const roster = document.querySelector('.simple-custom select:last-child');
      const select = app.simpleSetup.army.select; select.value = 'HORSE'; select.dispatchEvent(new Event('change'));
      return { mapHeight: map.height, mapWidth: map.width, fightVisible: fight.top >= 0 && fight.bottom <= innerHeight + 1, closed, preset: app.customCfg.armyPreset, troops: app.customPreview.hanDeployments.length };
    });
    assert.ok(custom.closed && custom.fightVisible && custom.troops > 0, JSON.stringify(custom));
    assert.equal(custom.preset, 'HORSE');
    await capture(`custom-${width}-${height}`);
    if (width < 761 && height > width) assert.ok(custom.mapHeight >= height * .6 - 2, `Custom map too small: ${JSON.stringify(custom)}`);
    if (height < 501 && width > height) assert.ok(custom.mapWidth >= width * .6 - 2, 'Landscape map too small');
    await evaluate(() => document.getElementById('btn-custom-launch').click());
    await until('Boolean(window.__warTableApp.engine)');
    const battle = await evaluate(() => {
      const app = window.__warTableApp; app.battlePaused = true; app._updateBattleUI();
      return { state: app.state, mapHeight: app.boardStage.getBoundingClientRect().height, visibleSkills: [...document.querySelectorAll('#stratagem-list button')].filter((node) => node.getClientRects().length).length, orderHidden: document.getElementById('order-bar').classList.contains('hidden') };
    });
    assert.equal(battle.state, 'BATTLE'); assert.equal(battle.visibleSkills, 5); assert.ok(battle.orderHidden);
    if (width < 761 && height > width) assert.ok(battle.mapHeight >= height * .6 - 2, 'Battle map too small');
    await evaluate(() => { const app = window.__warTableApp; app._leaveWar('menu'); document.querySelector('[data-go="watch"]').click(); });
    await until('window.__warTableApp.watchSetup && window.__warTableApp.customPreview');
    const watch = await evaluate(() => {
      const app = window.__warTableApp; const han = app.simpleSetup.watchSides.HAN;
      han.commander.select.value = 'AGGRESSIVE'; han.commander.select.dispatchEvent(new Event('change'));
      han.army.select.value = 'SPEARS'; han.army.select.dispatchEvent(new Event('change'));
      han.formation.select.value = 'WEDGE'; han.formation.select.dispatchEvent(new Event('change'));
      const code = document.getElementById('custom-share-code').value;
      return { sides: document.querySelectorAll('.watch-column').length, both: app.customPreview.hanDeployments.length > 0 && app.customPreview.chuDeployments.length > 0, formation: app.customCfg.hanFormation, code: code.startsWith('SS2-') };
    });
    assert.equal(watch.sides, 2); assert.ok(watch.both && watch.code); assert.equal(watch.formation, 'WEDGE');
    const pad = await evaluate(() => {
      const app = window.__warTableApp; const select = app.simpleSetup.watchSides.HAN.formation.select; select.focus();
      const original = Object.getOwnPropertyDescriptor(navigator, 'getGamepads');
      const buttons = Array.from({ length: 16 }, () => ({ pressed: false })); buttons[13].pressed = true;
      Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [{ axes: [0, 0], buttons }] });
      app.padReady = 0; app._pollGamepad(performance.now()); const changed = select.value !== 'WEDGE';
      buttons[13].pressed = false; buttons[0].pressed = true;
      app.padReady = 0; app._pollGamepad(performance.now()); const advanced = document.activeElement !== select;
      if (original) Object.defineProperty(navigator, 'getGamepads', original); else delete navigator.getGamepads;
      return changed && advanced;
    });
    assert.ok(pad, 'Gamepad must be able to choose an option and move to the next choice');
    await capture(`setup-${width}-${height}`);
    await evaluate(() => document.getElementById('btn-custom-launch').click()); await until('Boolean(window.__warTableApp.engine?.commanders)');
    await evaluate(() => { window.__warTableApp.battlePaused = true; window.__warTableApp._updateBattleUI(); });
    assert.deepEqual(exceptions, []);
    await capture(`watch-${width}-${height}`);
    rows.push({ width, height, custom, battle, watch }); console.log(`Passed ${width} x ${height}`);
  }
  console.log(JSON.stringify({ screenshots: screenshotDir, rows }, null, 2));
} finally {
  socket?.close(); browser.kill(); server.close();
}
