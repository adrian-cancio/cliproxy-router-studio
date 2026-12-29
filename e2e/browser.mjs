// A minimal Chrome DevTools Protocol client, so the test needs no npm packages.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { sleep } from './harness.mjs';

export async function launch(dir) {
  const bin = process.env.CHROME_BIN || 'google-chrome';
  const profile = path.join(dir, 'chrome');
  const tmp = path.join(dir, 'tmp');
  const chrome = spawn(bin, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-gpu', '--disable-dev-shm-usage', '--disable-background-networking', 'about:blank',
  ], { env: { ...process.env, TMPDIR: tmp }, stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; !fs.existsSync(portFile) || !fs.readFileSync(portFile, 'utf8').includes('\n'); i++) {
    if (i > 100) { chrome.kill(); throw new Error('Chrome did not start'); }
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
    for (let i = 0; i < 150; i++) {
      if (await run(`Boolean(${expression})`)) return;
      await sleep(100);
    }
    throw new Error(`timed out waiting for ${what}; message: ${await run('document.getElementById("message")?.textContent')}`);
  };
  const idle = () => until('!document.body.hasAttribute("aria-busy")');
  return {
    errors,
    requests,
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
    },
    async shot(file) {
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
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
