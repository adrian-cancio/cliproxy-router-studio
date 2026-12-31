// A minimal Chrome DevTools Protocol client, so the test needs no npm packages.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { sleep } from './harness.mjs';

export async function launch(dir) {
  const bin = process.env.CHROME_BIN || 'google-chrome';
  const profile = path.join(dir, 'chrome');
  const tmp = path.join(dir, 'tmp');
  const portFile = path.join(profile, 'DevToolsActivePort');
  // Left by an earlier browser, it would send us to a port nothing listens on.
  fs.rmSync(portFile, { force: true });
  const chrome = spawn(bin, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-gpu', '--disable-dev-shm-usage', '--disable-background-networking', 'about:blank',
  ], { env: { ...process.env, TMPDIR: tmp }, stdio: 'ignore' });
  for (let i = 0; !fs.existsSync(portFile) || !fs.readFileSync(portFile, 'utf8').includes('\n'); i++) {
    if (i > 600) { chrome.kill(); throw new Error('Chrome did not start'); }
    await sleep(100);
  }
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  const [target] = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });

  let id = 0;
  const waiting = new Map();
  const errors = [];
  const requests = [];
  const listeners = new Map();
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) {
      const { resolve, reject } = waiting.get(m.id);
      waiting.delete(m.id);
      return m.error ? reject(new Error(m.error.message)) : resolve(m.result);
    }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(JSON.stringify(m.params.args));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(`${m.params.entry.text} ${m.params.entry.url || ''}`);
    if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
    listeners.get(m.method)?.(m.params);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    waiting.set(++id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  for (const domain of ['Page', 'Runtime', 'Log', 'Network']) await send(`${domain}.enable`);

  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.exception?.description} in ${expression}`);
    return r.result.value;
  };
  const until = async (expression, what = expression) => {
    for (let i = 0; i < 450; i++) {
      if (await run(`Boolean(${expression})`)) return;
      await sleep(100);
    }
    throw new Error(`timed out waiting for ${what}; message: ${await run('document.getElementById("message")?.textContent')}`);
  };
  const idle = () => until('!document.body.hasAttribute("aria-busy")');
  const centre = async (selector) => {
    await until(`document.querySelector(${JSON.stringify(selector)})`, selector);
    return run(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = el.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    })()`);
  };
  const mouse = (type, [x, y], extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });
  const KEYS = { Enter: [13, '\r'], Escape: [27], Tab: [9], ArrowLeft: [37], ArrowUp: [38], ArrowRight: [39], ArrowDown: [40], z: [90], '0': [48, '0'], '-': [189, '-'] };

  return {
    centre,
    /** A real click at the middle of the element. */
    async tap(selector) {
      const at = await centre(selector);
      await mouse('mousePressed', at);
      await mouse('mouseReleased', at);
      await sleep(80);
    },
    async clickAt(at) {
      await mouse('mousePressed', at);
      await mouse('mouseReleased', at);
      await sleep(80);
    },
    /** Press on `from`, move in steps, release on `to` (a selector or a point). */
    async drag(from, to, { touch = false, steps = 12 } = {}) {
      const a = Array.isArray(from) ? from : await centre(from);
      const point = async (kind, p) => (touch
        ? send('Input.dispatchTouchEvent', { type: { press: 'touchStart', move: 'touchMove', release: 'touchEnd' }[kind], touchPoints: kind === 'release' ? [] : [{ x: p[0], y: p[1] }] })
        : mouse({ press: 'mousePressed', move: 'mouseMoved', release: 'mouseReleased' }[kind], p));
      await point('press', a);
      // Where to drop may only be uncovered once the drag has started.
      await point('move', [a[0] + 12, a[1] + 12]);
      const b = Array.isArray(to) ? to : await centre(to);
      for (let i = 1; i <= steps; i++) await point('move', [a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps]);
      await point('release', b);
      await sleep(100);
    },
    /** Two fingers moving apart (or together) around the middle of the element. */
    async pinch(selector, from, to) {
      const [x, y] = await centre(selector);
      const points = (d) => [{ x: x - d / 2, y, id: 1 }, { x: x + d / 2, y, id: 2 }];
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(from) });
      for (let i = 1; i <= 8; i++) await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(from + ((to - from) * i) / 8) });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(100);
    },
    async wheel(selector, deltaY) {
      const at = await centre(selector);
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: at[0], y: at[1], deltaX: 0, deltaY });
      await sleep(80);
    },
    async press(key, { ctrl = false } = {}) {
      const [code, text] = KEYS[key];
      const event = { key, windowsVirtualKeyCode: code, modifiers: ctrl ? 2 : 0 };
      await send('Input.dispatchKeyEvent', { type: text && !ctrl ? 'keyDown' : 'rawKeyDown', ...event, ...(text && !ctrl ? { text } : {}) });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
      await sleep(60);
    },
    async type(text) {
      await send('Input.insertText', { text });
      await sleep(60);
    },
    errors,
    requests,
    /** Hear a DevTools event; one listener each, `null` to stop. */
    on: (method, listener) => (listener ? listeners.set(method, listener) : listeners.delete(method)),
    run,
    until,
    idle,
    send,
    async go(url) {
      await send('Page.navigate', { url });
      await until(url === 'about:blank' ? 'location.href === "about:blank"' : 'document.readyState === "complete" && document.getElementById("login")');
    },
    async click(selector) {
      await until(`document.querySelector(${JSON.stringify(selector)})`, selector);
      await run(`document.querySelector(${JSON.stringify(selector)}).click()`);
      await sleep(50);
    },
    async size(width, height) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
      // A phone also has a coarse pointer, which changes the control sizes.
      await send('Emulation.setTouchEmulationEnabled', { enabled: width < 600 });
    },
    /** The visible window only, as a person would see it. */
    async screen(file) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
    },
    /** The whole page. */
    async shot(file) {
      // With a scrollbar in the layout, Chrome cuts its width off the right of the image.
      await send('Emulation.setScrollbarsHidden', { hidden: true });
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
      await send('Emulation.setScrollbarsHidden', { hidden: false });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
    },
    async close() {
      ws.close();
      const gone = new Promise((r) => chrome.once('exit', r));
      chrome.kill();
      await gone;
    },
  };
}
