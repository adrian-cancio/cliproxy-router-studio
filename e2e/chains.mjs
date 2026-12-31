// Live traffic by top router: each lane counts only the calls that started at its router,
// although the nested routers are shared. Part of traffic.mjs; also runs on its own.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { BASE, CLIENT_KEY, DIR, MGMT_KEY, sleep, start } from './harness.mjs';
import { launch } from './browser.mjs';
import { INSPECT, clean } from './layout.mjs';
import { sharedMid } from './shapes.mjs';

const shots = path.resolve(process.env.RS_SHOTS || path.join(DIR, '..', 'shots'));
fs.mkdirSync(shots, { recursive: true });
let checks = 0;
const check = (name, fn) => { fn(); checks++; console.log(`ok chains ${checks} - ${name}`); };

// Every answer reports the same tokens, so nothing but the proxy's own link tells calls apart.
const usage = { prompt_tokens: 100, completion_tokens: 7, total_tokens: 107 };
const upstream = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', async () => {
    const { model, stream } = JSON.parse(body);
    if (model === 'hang-model') return;
    await sleep(40);
    if (model === 'flaky-model') {
      res.writeHead(500, { 'content-type': 'application/json' });
      return res.end('{"error":{"message":"fake failure"}}');
    }
    if (!stream) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ id: 'demo', object: 'chat.completion', created: 0, model, usage, choices: [{ index: 0, message: { role: 'assistant', content: 'a' }, finish_reason: 'stop' }] }));
    }
    const chunk = (rest) => `data: ${JSON.stringify({ id: 'demo', object: 'chat.completion.chunk', created: 0, model, ...rest })}\n\n`;
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(chunk({ choices: [{ index: 0, delta: { role: 'assistant', content: 'a' }, finish_reason: null }] }));
    await sleep(200);
    res.end(`${chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}${chunk({ choices: [], usage })}data: [DONE]\n\n`);
  });
});
await new Promise((r) => upstream.listen(0, '127.0.0.1', r));

const proxy = await start((full) => sharedMid(full, upstream.address().port)
  .replace('    router-studio:\n      enabled: true\n', '    router-studio:\n      enabled: true\n      traffic: true\n'));
let page;

const ask = async (model, { stream = false, giveUp = 20000 } = {}) => {
  try {
    const res = await proxy.api('/v1/chat/completions', { key: CLIENT_KEY, method: 'POST', signal: AbortSignal.timeout(giveUp), body: JSON.stringify({ model, stream, messages: [{ role: 'user', content: 'SECRET-PROMPT' }] }) });
    await res.text();
    return res.status;
  } catch (e) {
    return e.name;
  }
};
const report = async () => (await proxy.api('/v0/management/router-studio/traffic', { method: 'POST', body: '{}' })).json();
const total = (rows) => rows.reduce((n, r) => n + r.ok + r.failed, 0);
const settled = async (wanted) => {
  let last;
  for (let i = 0; i < 100; i++) {
    last = await report();
    if (total(last.rows) >= wanted) return last;
    await sleep(100);
  }
  throw new Error(`only ${JSON.stringify(last)}`);
};

const open = async (width, { lang = 'en', theme = 'light', view = 'graph', layout = 'grouped' } = {}) => {
  await page.size(width, width < 600 ? 844 : 1000);
  await page.go('about:blank');
  await page.go(`${BASE}/v0/resource/plugins/router-studio/ui`);
  await page.run(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('rs-lang', '${lang}'); localStorage.setItem('rs-theme', '${theme}'); localStorage.setItem('rs-view', '${view}'); localStorage.setItem('rs-layout', '${layout}');`);
  await page.go('about:blank');
  await page.go(`${BASE}/v0/resource/plugins/router-studio/ui`);
  await page.run(`document.getElementById('key').value = ${JSON.stringify(MGMT_KEY)}; document.querySelector('#login button').click()`);
  await page.until('!document.getElementById("app").hidden', 'app');
  await page.idle();
  await page.until('document.querySelector(".tag.traffic")', 'numbers');
  await sleep(600);
};
/** Calls and failures on every drawn member line, by lane: { lane: { "router>member": [calls, text] } }. */
const lanes = () => page.run(`(() => {
  const roots = [...document.querySelectorAll('.world .lane')].map(l => l.dataset.lane.slice(2));
  const out = Object.fromEntries((roots.length ? roots : ['all']).map(r => [r, {}]));
  for (const path of document.querySelectorAll('.world path.edge[data-edge^="e:"]')) {
    const key = path.dataset.edge.slice(2).split('|').slice(0, 2).join('>');
    const tag = document.querySelector('.world .tag.traffic[data-of="' + CSS.escape(path.dataset.edge) + '"][data-lane="' + path.dataset.lane + '"]');
    out[roots[Number(path.dataset.lane)] || 'all'][key] = [Number(path.dataset.calls || 0), tag ? [...tag.querySelectorAll('text')].map(t => t.textContent).join(' / ') : ''];
  }
  return out;
})()`);
const calls = (lane) => Object.fromEntries(Object.entries(lane).map(([k, [n]]) => [k, n]));
const note = () => page.run('document.getElementById("traffic-lanes")?.textContent || ""');
/** What a chain from a top router puts on each line. */
const chain = (top, n) => ({
  [`${top}>claude-mid`]: n, 'claude-mid>flaky-leaf': n, 'claude-mid>claude-leaf': n,
  'flaky-leaf>flaky-model': n, 'claude-leaf>good-model': n,
});

try {
  for (let i = 0; i < 3; i++) assert.equal(await ask('core-router', { stream: i === 1 }), 200);
  for (let i = 0; i < 2; i++) assert.equal(await ask('core-router-fb', { stream: i === 1 }), 200);
  // Identical calls at the same time through the same nested routers.
  const both = Array.from({ length: 12 }, (_, i) => ask(i % 2 ? 'core-router-fb' : 'core-router', { stream: i % 4 > 1 }));
  assert.deepEqual([...new Set(await Promise.all(both))], [200]);
  // Each chain is five records: the failed level and its backup stay in it.
  await settled((9 + 8) * 5);

  page = await launch(DIR);
  await open(1440);
  const first = await lanes();
  check('a shared nested router shows in each lane only the calls of that top router', () => {
    assert.deepEqual(calls(first['core-router']), chain('core-router', 9), JSON.stringify(first));
    assert.deepEqual(calls(first['core-router-fb']), chain('core-router-fb', 8), JSON.stringify(first));
    assert.match(first['core-router']['claude-mid>flaky-leaf'][1], /50% · 9 calls \/ 9 failed/);
  });

  // Straight to the nested router, and one call given up before any answer.
  for (let i = 0; i < 2; i++) assert.equal(await ask('claude-mid', { stream: i === 1 }), 200);
  assert.equal(await ask('core-router-hang', { giveUp: 800 }), 'TimeoutError');
  const all = await settled((9 + 8) * 5 + 2 * 4 + 2);
  check('the plugin accounts for every call once, by where it started', () => {
    assert.equal(total(all.chains), total(all.rows), JSON.stringify(all));
    assert.deepEqual(Object.keys(all.chains[0]).sort(), ['alias', 'failed', 'last_status', 'latency_ms', 'model', 'oauth', 'ok', 'provider', 'settled', 'start', 'sure']);
    const raw = JSON.stringify(all);
    for (const secret of ['SECRET', CLIENT_KEY, 'dummy-upstream-key', MGMT_KEY, '127.0.0.1', 'derived:', 'config-inline']) assert.ok(!raw.includes(secret), secret);
    assert.doesNotMatch(raw, /[0-9a-f]{8}-[0-9a-f]{4}-/, 'no request id leaves the plugin');
  });
  await page.until('/being matched/.test(document.getElementById("traffic-lanes")?.textContent || "")', 'calls not yet placed');
  const early = await lanes();
  check('until it is known whether a call came through a top router, no lane takes it and the page says so', () => {
    assert.deepEqual(Object.keys(early).sort(), ['core-router', 'core-router-fb', 'core-router-hang'], JSON.stringify(early));
    assert.deepEqual(calls(early['core-router']), chain('core-router', 9));
    assert.equal(early['core-router-hang']['core-router-hang>hang-leaf'][0], 1);
    assert.equal(early['core-router-hang']['hang-leaf>hang-model'][0], 0);
  });

  await page.until('document.querySelector(\'.world .lane[data-lane="r:claude-mid"]\') && /attributed/.test(document.getElementById("traffic-lanes").textContent)', 'settled');
  await sleep(600);
  const later = await lanes();
  const said = await note();
  const found = await page.run(INSPECT);
  await page.screen(path.join(shots, 'chains-by-router-en-light.png'));
  check('calls sent straight to a nested router get a lane that starts there', () => {
    const { ['x>claude-mid']: _, ...direct } = chain('x', 2);
    assert.deepEqual(calls(later['claude-mid']), direct, JSON.stringify(later));
    assert.deepEqual(calls(later['core-router']), chain('core-router', 9));
    assert.deepEqual(calls(later['core-router-fb']), chain('core-router-fb', 8));
    assert.match(said, /claude-mid/);
  });
  check('a call that cannot be traced to one chain is in no lane, and the page says so', () => {
    assert.equal(later['core-router-hang']['hang-leaf>hang-model'][0], 0, JSON.stringify(later));
    // The two levels under the router it was sent to; nothing came back to name them.
    assert.match(said, /2 calls could not be attributed/);
  });
  check('with a lane added the graph still has no overlaps or covered text', () => clean(found, 'chains'));
  // hang-leaf is under one top router only. Say it was also called directly.
  await page.run(`(() => { const real = window.fetch; window.fetch = async (url, options) => {
    const res = await real(url, options);
    if (!String(url).includes('router-studio/traffic')) return res;
    const body = await res.json();
    body.chains.push({ start: 'hang-leaf', provider: 'openai-compatible-fake-anthropic', oauth: false, alias: 'hang-model', model: 'hang-model', ok: 1, failed: 0, latency_ms: 5, last_status: 0, settled: true, sure: true });
    return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  }; })()`);
  await page.until('document.querySelector(\'.world .lane[data-lane="r:hang-leaf"]\')', 'a lane for hang-leaf');
  const hang = await page.run('[...document.querySelectorAll(".world .node")].filter(n => n.querySelector(".node-name").textContent.startsWith("hang-")).map(n => n.textContent)');
  check('a lane for direct calls marks nothing as shared that was not', () => {
    assert.ok(hang.length === 4 && hang.every((text) => !text.includes('shared')), JSON.stringify(hang));
  });

  await open(1440, { layout: 'combined' });
  const combined = await lanes();
  await page.screen(path.join(shots, 'chains-combined-en-light.png'));
  check('Combined keeps the totals', () => {
    assert.equal(combined.all['claude-mid>claude-leaf'][0], 19, JSON.stringify(combined));
    assert.equal(combined.all['claude-mid>flaky-leaf'][0], 19);
    assert.equal(combined.all['core-router>claude-mid'][0], 9);
    assert.equal(combined.all['hang-leaf>hang-model'][0], 1);
  });
  for (const [width, lang, theme] of [[1000, 'es', 'dark'], [390, 'es', 'light'], [390, 'en', 'dark']]) {
    await open(width, { lang, theme });
    const at = await page.run(INSPECT);
    const sideways = await page.run('document.documentElement.scrollWidth <= innerWidth');
    await page.screen(path.join(shots, `chains-by-router-${width}-${lang}-${theme}.png`));
    check(`${width}px ${lang} ${theme}: lanes with their own numbers fit`, () => {
      clean(at, `chains ${width}`);
      assert.ok(sideways);
    });
  }
  // A host whose replies do not name the request they made: each level then looks like
  // a chain of its own, and none of the nested ones may pass for a direct call.
  const unnamed = await page.run(`(() => {
    const row = (provider, alias, model, more) => ({ provider: 'openai-compatible-' + provider, oauth: false, alias, model, ok: 1, failed: 0, latency_ms: 5, last_status: 0, ...more });
    const rows = [row('hub', 'core-router', 'claude-mid', { unlinked: 1 }), row('hub-backup', 'claude-mid', 'claude-leaf', { unlinked: 1 })];
    const chains = rows.map(r => ({ ...r, unlinked: 0, start: r.alias, settled: true, sure: true }));
    const out = placeLanes(graphModel(), rows, chains);
    return { lanes: [...out.byLane.keys()], unknown: out.rest.unknown };
  })()`);
  check('without that link a nested level is in no lane rather than taken for a direct call', () => assert.deepEqual(unnamed, { lanes: ['r:core-router'], unknown: 1 }));
  check('no script errors', () => assert.deepEqual(page.errors, []));
  console.log(`# ${checks} chain checks passed`);
} finally {
  await page?.close();
  await proxy.stop();
  upstream.closeAllConnections();
  upstream.close();
}
