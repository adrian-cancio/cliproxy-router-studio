// Live traffic end to end: off by default, switched on as a reviewed config change,
// real requests counted on the right connections, nothing secret, and no added delay.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { BASE, CLIENT_KEY, CONFIG, DIR, MGMT_KEY, PORT, sleep, start } from './harness.mjs';
import { launch } from './browser.mjs';
import { INSPECT, clean } from './layout.mjs';
import { dense, twoTops } from './shapes.mjs';

const shots = path.resolve(process.env.RS_SHOTS || path.join(DIR, '..', 'shots'));
fs.mkdirSync(shots, { recursive: true });
let checks = 0;
const check = (name, fn) => { fn(); checks++; console.log(`ok ${checks} - ${name}`); };
const read = () => fs.readFileSync(CONFIG, 'utf8');
const ui = `${BASE}/v0/resource/plugins/router-studio/ui`;

// An upstream of our own that streams: the shared fake one only answers whole.
const streamer = http.createServer((req, res) => {
  req.resume();
  req.on('end', async () => {
    const chunk = (delta, finish = null) => `data: ${JSON.stringify({ id: 'demo', object: 'chat.completion.chunk', created: 0, model: 'stream-demo', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(chunk({ role: 'assistant', content: 'a' }));
    await sleep(400);
    res.end(`${chunk({}, 'stop')}data: [DONE]\n\n`);
  });
});
await new Promise((r) => streamer.listen(0, '127.0.0.1', r));
// Beside it, a router inside one provider and a provider API key behind a router.
const extras = (full) => full
  .replace('api-keys:\n  openai-compatibility:\n', `api-keys:
  gemini:
    - base-url: http://127.0.0.1:${PORT + 1}
      keys:
        - api-key: demo-gemini-key
      models:
        - name: real-gemini
          alias: key-gemini
  openai-compatibility:
`)
  .replace('      models: []\n', '      models:\n        - name: key-gemini\n          alias: router-key\n');
let proxy = await start((full) => extras(full).replace('# end of the demo file', `    - name: fake-stream
      base-url: http://127.0.0.1:${streamer.address().port}/v1
      keys:
        - api-key: demo-upstream-key
      models:
        - name: stream-demo
          alias: fake-stream
    - name: fake-pool
      base-url: http://127.0.0.1:${PORT + 1}/v1
      keys:
        - api-key: demo-upstream-key
      models:
        - name: pool-a
          alias: fake-pool
        - name: pool-b
          alias: fake-pool
# end of the demo file`));
let page;

const report = async (body = {}) => {
  const res = await proxy.api('/v0/management/router-studio/traffic', { method: 'POST', body: JSON.stringify(body) });
  assert.equal(res.status, 200);
  return res.json();
};
const row = (r, provider, alias, model) => r.rows.find((x) => x.provider === `openai-compatible-${provider}` && x.alias === alias && x.model === model);
/** Records arrive after the answers; wait for the count to settle. */
const settled = async (wanted) => {
  let last;
  for (let i = 0; i < 100; i++) {
    last = await report();
    if (last.rows.reduce((n, r) => n + r.ok + r.failed, 0) >= wanted) return last;
    await sleep(100);
  }
  throw new Error(`only ${JSON.stringify(last)}`);
};
/** Status of one request, without retrying. */
const ask = async (model) => {
  const res = await proxy.api('/v1/chat/completions', { key: CLIENT_KEY, method: 'POST', body: JSON.stringify({ model, messages: [{ role: 'user', content: 'SECRET-PROMPT' }] }) });
  await res.text();
  return res.status;
};
const open = async (width = 1440, { lang = 'en', theme = 'light', view = 'graph', layout = null } = {}) => {
  await page.size(width, width < 600 ? 844 : 900);
  await page.go('about:blank');
  await page.go(ui);
  await page.run(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('rs-lang', '${lang}'); localStorage.setItem('rs-theme', '${theme}'); localStorage.setItem('rs-view', '${view}'); ${layout ? `localStorage.setItem('rs-layout', '${layout}');` : ''}`);
  await page.go('about:blank');
  await page.go(ui);
  await page.run(`document.getElementById('key').value = ${JSON.stringify(MGMT_KEY)}; document.querySelector('#login button').click()`);
  await page.until('!document.getElementById("app").hidden', 'app');
  await page.idle();
};
const text = (selector) => page.run(`document.querySelector(${JSON.stringify(selector)})?.textContent || ''`);
const hidden = (selector) => page.run(`document.querySelector(${JSON.stringify(selector)}).hidden`);
const apply = async () => {
  await page.tap('#review');
  await page.until('document.getElementById("dialog").open', 'diff');
  const diff = await page.run('[...document.querySelectorAll("pre.diff .add, pre.diff .del")].map(l => l.textContent.replace(/\\s+/g, " ").trim())');
  await page.tap('#confirm');
  await page.until('!document.getElementById("review") && !document.body.hasAttribute("aria-busy")', 'saved');
  return diff;
};
const switchOn = async () => {
  await page.tap('#traffic-ask');
  await page.until('document.getElementById("dialog").open', 'consent');
  await page.tap('#confirm');
  await page.until('document.getElementById("review")', 'staged');
  await page.idle();
};
/** What each connection says and how thick it is, keyed by "router>member". */
const drawn = () => page.run(`(() => {
  const out = {};
  for (const path of document.querySelectorAll('.world path.edge[data-edge]')) {
    const id = path.dataset.edge;
    const key = id.startsWith('e:') ? id.slice(2).split('|').slice(0, 2).join('>') : id.slice(2).split('>').map(s => s.split('|')[0]).join('>');
    const tag = document.querySelector('.world .tag.traffic[data-of="' + CSS.escape(id) + '"]');
    out[key] = { width: parseFloat(path.style.strokeWidth), calls: Number(path.dataset.calls || 0),
      text: tag ? [...tag.querySelectorAll('text')].map(t => t.textContent).join(' / ') : '', failing: !!tag?.classList.contains('failing') };
  }
  return out;
})()`);
const labelsFit = () => page.run(`[...document.querySelectorAll('.world .tag.traffic')].every(g => {
  const r = g.querySelector('rect').getBBox();
  return [...g.querySelectorAll('text')].every(t => { const b = t.getBBox(); return b.x >= r.x - 0.5 && b.x + b.width <= r.x + r.width + 0.5; });
})`);
const percentile = (list, p) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * p))];
/** The proxy process's memory (MB) and the CPU time it has used (ms). Linux only. */
const usage = () => {
  for (const pid of fs.readdirSync('/proc').filter((p) => /^\d+$/.test(p))) {
    try {
      if (fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').includes(CONFIG)) {
        const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
        const ticks = stat.slice(stat.lastIndexOf(')') + 2).split(' ').slice(11, 13).reduce((n, t) => n + Number(t), 0);
        return { rss: Number(fs.readFileSync(`/proc/${pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)/)[1]) / 1024, cpu: ticks * 10 };
      }
    } catch { /* gone */ }
  }
  return { rss: 0, cpu: 0 };
};

try {
  const capabilities = async () => (await (await proxy.api('/v0/management/plugins')).json()).plugins.find((p) => p.id === 'router-studio');
  const mine = await capabilities();
  check('the plugin offers a traffic setting', () => assert.equal(mine.metadata?.config_fields?.[0]?.name, 'traffic', JSON.stringify(mine)));
  await ask('router-main');
  await sleep(400);
  const before = await report();
  check('off by default: nothing is counted', () => assert.deepEqual([before.enabled, before.rows], [false, []]));

  page = await launch(DIR);
  await open();
  const offButton = await text('#traffic-ask');
  const stripHidden = await hidden('#traffic');
  const plain = await page.run('document.querySelectorAll(".tag.traffic, path.edge[data-calls]").length');
  check('off: one button says so, and the graph shows no numbers', () => {
    assert.equal(offButton, 'Traffic: off');
    assert.equal(stripHidden, true);
    assert.equal(plain, 0);
  });
  await page.tap('#traffic-ask');
  await page.until('document.getElementById("dialog").open', 'consent');
  const consent = await text('#dialog');
  await page.screen(path.join(shots, 'traffic-consent-en.png'));
  await page.tap('#cancel');
  const untouched = read();
  check('the dialog says what is read, what is kept and that nothing happens before applying', () => {
    for (const words of ['keys, account names and error text', 'no prompts, answers, keys or emails', 'lost when the proxy restarts', 'answers do not wait', 'some CPU', 'review and apply']) assert.ok(consent.includes(words), words);
    assert.doesNotMatch(untouched, /^\s*traffic:/m);
  });
  await switchOn();
  const pending = await text('#traffic');
  const askHidden = await hidden('#traffic-ask');
  const diff = await apply();
  check('switching on is a staged, reviewable one-line change', () => {
    assert.ok(pending.includes('Starts when you apply'), pending);
    assert.equal(askHidden, true);
    // The Go host rewrites the file on save; the reviewed diff is what was asked for.
    assert.deepEqual(diff, ['+ traffic: true']);
    assert.match(read(), /router-studio:\n\s+enabled: true\n\s+traffic: true/);
  });
  await page.until('document.getElementById("traffic-clear")', 'counting');
  const empty = await text('#traffic-state');
  check('once applied the page says it is counting and that there is nothing yet', () => assert.match(empty, /No calls in the last 15 min/));

  await report({ clear: true });
  for (let i = 0; i < 12; i++) await ask('router-main');
  proxy.fake.failing.add('codex-demo');
  for (let i = 0; i < 4; i++) await ask('router-codex');
  proxy.fake.failing.clear();
  await ask('fake-reserve');
  // Nested requests make three records each, direct ones two.
  const counted = await settled(12 * 3 + 4 * 2);
  check('each level of a nested request is counted on its own connection', () => {
    const top = [row(counted, 'hub', 'router-main', 'router-claude'), row(counted, 'hub', 'router-main', 'router-gemini')];
    assert.deepEqual(top.map((r) => r.ok), [6, 6], JSON.stringify(counted.rows));
    assert.equal(row(counted, 'hub', 'router-claude', 'fake-claude').ok, 6);
    assert.equal(row(counted, 'fake-anthropic', 'fake-claude', 'claude-demo').ok, 6);
    assert.ok(row(counted, 'fake-openai', 'fake-codex', 'codex-demo').failed > 0);
    assert.equal(row(counted, 'fake-openai', 'fake-codex', 'codex-demo').last_status, 500);
  });
  const raw = JSON.stringify(counted);
  check('the counts hold no key, prompt, address or session', () => {
    for (const secret of ['SECRET-PROMPT', CLIENT_KEY, 'demo-upstream-key', MGMT_KEY, '127.0.0.1', 'derived:', 'config-inline']) assert.ok(!raw.includes(secret), secret);
    const fields = ['alias', 'failed', 'last_status', 'latency_ms', 'model', 'oauth', 'ok', 'provider'];
    for (const r of counted.rows) assert.deepEqual(Object.keys(r).filter((k) => k !== 'unlinked').sort(), fields);
    for (const c of counted.chains) assert.deepEqual(Object.keys(c).sort(), [...fields, 'settled', 'start', 'sure'].sort());
  });
  await page.until('document.querySelector(".tag.traffic.failing")', 'numbers on the graph');
  await sleep(3500);
  const graph = await drawn();
  const state = await text('#traffic-state');
  check('the graph puts share, calls, time and failures on the connections', () => {
    assert.match(graph['router-main>router-claude'].text, /^50% · 6 calls \/ \d+ ms$/, JSON.stringify(graph));
    assert.match(graph['router-main>router-gemini'].text, /^50% · 6 calls \/ /);
    assert.match(graph['router-claude>fake-claude'].text, /^6 calls \/ /);
    assert.match(graph['m:fake-claude>p:fake-anthropic'].text, /^6 calls \/ /, JSON.stringify(graph));
    assert.ok(graph['router-codex>fake-codex'].failing, JSON.stringify(graph['router-codex>fake-codex']));
    assert.match(graph['router-codex>fake-codex'].text, /failed/);
    assert.match(state, /calls · \d+ failed/);
  });
  check('a busier connection is thicker, and one without calls is a hairline', () => {
    assert.ok(graph['router-main>router-claude'].width > graph['router-codex>fake-codex'].width, JSON.stringify(graph));
    assert.equal(graph['router-main>router-kimi'].width, 1);
    assert.equal(graph['router-main>router-kimi'].text, '');
  });
  await page.click('.legend summary');
  const legend = await text('.legend');
  await page.click('.traffic-about summary');
  const about = await text('.traffic-about');
  await page.screen(path.join(shots, 'traffic-graph-wide-en-light.png'));
  await page.click('.traffic-about summary');
  await page.click('.legend summary');
  check('the legend and the notes say what the drawing means and what cannot be known', () => {
    for (const words of ['thicker: more calls', 'hairline: no calls', 'some calls failed']) assert.ok(legend.includes(words), words);
    for (const words of ['one attempt', 'attributed to no lane', 'added together']) assert.ok(about.includes(words), words);
  });
  const found = await page.run(INSPECT);
  check('with numbers on it the graph still has no overlaps or covered text', () => clean(found, 'traffic wide'));

  await page.tap('.tag.traffic[data-of^="e:router-codex|fake-codex"]');
  const details = await text('#inspector');
  check('a connection says its numbers in its details, with the last status', () => assert.match(details, /average|failed \(last: HTTP 500\)/));

  // Windows, clearing and a refresh that does not disturb a dialog.
  await page.tap('[data-minutes="5"]');
  await page.until('document.querySelector("[data-minutes=\'5\']").getAttribute("aria-pressed") === "true"', 'window');
  await page.tap('#graph-new');
  await page.until('document.getElementById("dialog").open', 'new router');
  await page.run('window.__marker = document.querySelector(".world")');
  await ask('router-main');
  await sleep(4500);
  const kept = await page.run('[document.getElementById("dialog").open, window.__marker === document.querySelector(".world")]');
  await page.press('Escape');
  await page.until('!document.getElementById("dialog").open', 'closed');
  check('an open dialog is left alone while counts change', () => assert.deepEqual(kept, [true, true]));
  await page.tap('#traffic-clear');
  await page.until('/No calls/.test(document.getElementById("traffic-state").textContent)', 'cleared');
  const cleared = await report();
  check('clearing forgets every count', () => assert.deepEqual(cleared.rows, []));

  const res = await proxy.api('/v1/chat/completions', { key: CLIENT_KEY, method: 'POST', body: JSON.stringify({ model: 'fake-stream', stream: true, messages: [{ role: 'user', content: 'SECRET-PROMPT' }] }) });
  const during = await report();
  const answer = await res.text();
  const streamed = row(await settled(1), 'fake-stream', 'fake-stream', 'stream-demo');
  check('a streamed answer is counted once, when it ends, with its whole duration', () => {
    assert.ok(res.status === 200 && answer.includes('[DONE]'), `${res.status} ${answer}`);
    assert.deepEqual(during.rows, []);
    assert.deepEqual([streamed.ok, streamed.failed], [1, 0]);
    assert.ok(streamed.latency_ms >= 400, String(streamed.latency_ms));
  });

  // A login alias and a provider API key are told apart by other fields.
  for (let i = 0; i < 2; i++) { await ask('router-kimi'); await ask('router-key'); }
  await page.until('Number(document.querySelector(\'path.edge[data-edge^="e:router-key|key-gemini"]\')?.dataset.calls) === 2', 'login and key numbers');
  await sleep(500);
  const other = await drawn();
  check('a login alias and a provider API key are counted on their connections', () => {
    for (const key of ['router-kimi>kimi-k2.5', 'm:kimi-k2.5>p:login:kimi', 'router-key>key-gemini', 'm:key-gemini>p:key:gemini']) assert.equal(other[key]?.calls, 2, `${key} ${JSON.stringify(other)}`);
  });

  // A router inside one provider: its records carry the router's name, not the member's.
  for (let i = 0; i < 4; i++) await ask('fake-pool');
  await page.until('Number(document.querySelector(\'path.edge[data-edge^="e:fake-pool|pool-a"]\')?.dataset.calls) === 2', 'pool numbers');
  await sleep(500);
  const pooled = await drawn();
  check('a router of one provider is counted on its members and on who serves them', () => {
    for (const key of ['fake-pool>pool-a', 'fake-pool>pool-b', 'm:pool-a>p:fake-pool', 'm:pool-b>p:fake-pool']) assert.equal(pooled[key]?.calls, 2, `${key} ${JSON.stringify(pooled)}`);
    assert.match(pooled['fake-pool>pool-a'].text, /^50% · 2 calls/);
  });

  // Traffic on a shared, busier config, at the widths and languages of the layout checks.
  for (const [width, lang, theme] of [[1440, 'en', 'light'], [1440, 'es', 'dark'], [1000, 'en', 'light'], [390, 'es', 'dark'], [390, 'en', 'light']]) {
    for (let i = 0; i < 8; i++) await ask('router-main');
    await ask('router-codex');
    await open(width, { lang, theme });
    await page.until('document.querySelector(".tag.traffic")', `numbers at ${width}`);
    await sleep(600);
    const at = await page.run(INSPECT);
    const sideways = await page.run('document.documentElement.scrollWidth <= innerWidth');
    const inside = await labelsFit();
    await page.screen(path.join(shots, `traffic-graph-${width}-${lang}-${theme}.png`));
    check(`${width}px ${lang} ${theme}: numbers fit, nothing overlaps and the page does not scroll sideways`, () => {
      clean(at, `traffic ${width}`);
      assert.ok(sideways);
      assert.ok(inside, 'a label is narrower than its text');
    });
  }
  await open(1440, { view: 'list' });
  await page.until('document.getElementById("traffic-clear")', 'list counting');
  await page.run('document.querySelectorAll("details.router").forEach(d => d.open = true)');
  for (let i = 0; i < 4; i++) await ask('router-main');
  await page.until('[...document.querySelectorAll(".traffic-note")].some(n => /calls/.test(n.textContent))', 'list numbers');
  const listed = await page.run('[...document.querySelector(\'details[data-router="router-main"] ul.members\').children].map(li => li.querySelector(".traffic-note").textContent)');
  await page.screen(path.join(shots, 'traffic-list-en-light.png'));
  check('the list view shows the same numbers', () => {
    assert.match(listed[0], /\d+ calls · \d+% of this router · average/, JSON.stringify(listed));
    assert.match(listed[2], /No calls in the last/);
  });
  await page.run('document.getElementById("traffic-clear").focus()');
  const shown = await text('#traffic-state');
  for (let i = 0; i < 4; i++) await ask('router-main');
  await page.until(`document.getElementById("traffic-state").textContent !== ${JSON.stringify(shown)}`, 'strip refreshed');
  const focused = await page.run('document.activeElement.id');
  check('a refresh keeps the keyboard on the button it was on', () => assert.equal(focused, 'traffic-clear'));
  // Reading the logins can take a while; the next refresh falls in the middle of it.
  await page.run(`(() => { const real = window.fetch; window.fetch = async (url, options) => {
    if (String(url).includes('auth-files')) await new Promise(r => setTimeout(r, 4000));
    return real(url, options);
  }; })()`);
  await page.click('#reload');
  await page.idle();
  await ask('router-main');
  const before_ = await text('#traffic-state');
  await page.until(`document.getElementById("traffic-state")?.textContent !== ${JSON.stringify(before_)}`, 'counting after a slow reload');
  check('a slow reload does not break the counting', () => assert.deepEqual(page.errors, []));
  check('no script errors', () => assert.deepEqual(page.errors, []));
  check('the page talks to nothing but the proxy', () => assert.deepEqual(page.requests.filter((u) => !u.startsWith(BASE) && !u.startsWith('about:') && !u.startsWith('data:')), []));

  await page.tap('#traffic-off');
  await page.until('document.getElementById("review")', 'staged off');
  await page.idle();
  await apply();
  await sleep(600);
  await ask('router-main');
  await sleep(400);
  const gone = await report();
  const offAgain = await text('#traffic-ask');
  check('switching off deletes the counts and stops counting', () => {
    assert.deepEqual([gone.enabled, gone.rows], [false, []]);
    assert.equal(offAgain, 'Traffic: off');
    assert.match(read(), /traffic: false/);
  });
  await page.close();
  page = null;

  // The busier shape, with a shared router, under load.
  await proxy.stop();
  proxy = await start((full) => twoTops(full).replace('    router-studio:\n      enabled: true\n', '    router-studio:\n      enabled: true\n      traffic: true\n'));
  const restarted = await report();
  check('a restart starts from zero, still on', () => assert.deepEqual([restarted.enabled, restarted.rows], [true, []]));

  // The drawing with numbers on the shapes the layout checks use: shared routers,
  // several failures, a loop and very long names.
  page = await launch(DIR);
  const on = '    router-studio:\n      enabled: true\n      traffic: true\n';
  for (const [label, shape, models] of [
    ['two', twoTops, ['core-router', 'core-router-fb', 'core-router-claude', 'core-router-codex']],
    ['dense', dense, ['team-00', 'team-01', 'team-07', 'org-0', 'org-3', 'pool-claude']],
  ]) {
    await proxy.stop();
    proxy = await start((full) => shape(full).replace('    router-studio:\n      enabled: true\n', on));
    proxy.fake.failing.add('gpt-6-codex-xhigh');
    proxy.fake.failing.add('fake-codex');
    for (let i = 0; i < 6; i++) for (const model of models) await ask(model);
    await settled(models.length * 6);
    const found = [];
    for (const layout of ['grouped', 'combined']) {
      for (const [width, lang] of [[1440, 'es'], [390, 'en']]) {
        await open(width, { lang, layout });
        await page.until('document.querySelector(".tag.traffic")', `numbers on ${label}`);
        await sleep(600);
        found.push([`${label} ${layout} ${width}`, await page.run(INSPECT)]);
        assert.ok(await labelsFit(), `${label} ${layout} ${width}: a label is narrower than its text`);
        await page.screen(path.join(shots, `traffic-${label}-${layout}-${width}.png`));
      }
    }
    check(`${label} shape with numbers: no shared endpoints or overlaps, no text outside its card, no label on anything`, () => {
      for (const [where, out] of found) clean(out, where);
    });
  }
  await page.close();
  page = null;
  await proxy.stop();

  // Delay and memory: the same requests with counting off and on, several rounds.
  const measure = async (on) => {
    proxy = await start((full) => (on ? full.replace('    router-studio:\n      enabled: true\n', '    router-studio:\n      enabled: true\n      traffic: true\n') : full));
    const one = async () => { const t = performance.now(); assert.equal(await ask('router-main'), 200); return performance.now() - t; };
    for (let i = 0; i < 50; i++) await one();
    const times = [];
    for (let i = 0; i < 400; i++) times.push(await one());
    const start_ = performance.now();
    for (let i = 0; i < 100; i++) await Promise.all(Array.from({ length: 20 }, one));
    const burst = performance.now() - start_;
    const early = usage();
    for (let i = 0; i < 150; i++) await Promise.all(Array.from({ length: 20 }, one));
    // Records are delivered after the answers, on a queue: wait for them all.
    const total = (r) => r.rows.reduce((n, x) => n + x.ok + x.failed, 0);
    let got = await report();
    for (let i = 0; i < 300 && on && total(got) < (50 + 400 + 2000 + 3000) * 3; i++) { await sleep(100); got = await report(); }
    await sleep(500);
    const late = usage();
    await proxy.stop();
    return { p50: percentile(times, 0.5), p95: percentile(times, 0.95), perSecond: 2000 / (burst / 1000), early: early.rss, late: late.rss, cpu: (late.cpu - early.cpu) / 3000, counted: got.rows.reduce((n, r) => n + r.ok + r.failed, 0), rows: got.rows.length };
  };
  const rounds = { off: [], on: [] };
  for (let i = 0; i < 2; i++) {
    rounds.off.push(await measure(false));
    rounds.on.push(await measure(true));
  }
  for (const [name, list] of Object.entries(rounds)) {
    for (const m of list) console.log(`# traffic ${name}: p50 ${m.p50.toFixed(2)} ms, p95 ${m.p95.toFixed(2)} ms, ${m.perSecond.toFixed(0)} req/s at 20 parallel, proxy CPU ${m.cpu.toFixed(2)} ms/request, RSS ${m.early.toFixed(0)} -> ${m.late.toFixed(0)} MB, ${m.counted} records in ${m.rows} rows`);
  }
  const best = (list, key) => Math.min(...list.map((m) => m[key]));
  check('counting adds no meaningful delay, and the table stays one row per connection under load', () => {
    assert.ok(best(rounds.on, 'p50') < best(rounds.off, 'p50') * 1.25 + 1, JSON.stringify(rounds));
    // 5450 requests of three records each, over six connections.
    for (const m of rounds.on) assert.deepEqual([m.counted, m.rows], [(50 + 400 + 2000 + 3000) * 3, 6]);
    for (const m of rounds.off) assert.equal(m.counted, 0);
  });
  console.log(`# ${checks} checks passed; screenshots in ${shots}`);
} finally {
  await page?.close();
  await proxy?.stop();
  streamer.closeAllConnections();
  streamer.close();
}

// Shared nested routers: each lane counts only its own chains.
await import('./chains.mjs');
