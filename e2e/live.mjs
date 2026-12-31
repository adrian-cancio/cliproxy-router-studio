// Live account status: what the proxy reports right now, shown apart from the config.
// Fake logins; cooldowns come from real requests to a fake upstream on this machine.
// Usage numbers cannot be produced that way (Claude and Codex logins only call their
// providers), so those checks answer the account list with a fixture in the host's shape.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './browser.mjs';
import { BASE, CLIENT_KEY, DIR, MGMT_KEY, sleep, start } from './harness.mjs';

/** Refuses or answers by the account's token: fake-403 or anything else. */
async function fakeProvider() {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const token = (req.headers.authorization || req.headers['x-api-key'] || '').replace('Bearer ', '');
      const status = Number(token.replace('fake-', '')) || 200;
      let model = '';
      try { model = JSON.parse(body).model; } catch { /* not a chat request */ }
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(status !== 200 ? { error: { message: `raw-upstream-body ${token}` } } : {
        id: 'demo', object: 'chat.completion', created: 0, model,
        choices: [{ index: 0, message: { role: 'assistant', content: model }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, stop: () => { server.closeAllConnections(); server.close(); } };
}

const email = (name) => `${name}@example.invalid`;

/** Its own logins, cooling switched on, and every other outgoing request refused. */
function config(upstream) {
  return (full) => {
    const dir = path.join(DIR, 'live-auth');
    fs.mkdirSync(dir, { recursive: true });
    const account = (name, type, token, extra = {}) => fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({
      type, email: email(name), access_token: token, refresh_token: token, expired: '2099-01-01T00:00:00Z', ...extra,
    }));
    // Fake-upstream accounts skip the dead proxy below.
    const local = { base_url: `${upstream}/kimi`, proxy_url: 'direct' };
    account('kimi-refused', 'kimi', 'fake-403', local);
    account('kimi-ready', 'kimi', 'fake-ok', local);
    account('xai-off', 'xai', 'fake-ok', { disabled: true });
    account('claude-demo', 'claude', 'fake-ok');
    account('codex-demo', 'codex', 'fake-ok');
    const plugins = full.slice(full.indexOf('plugins:'), full.indexOf('api-keys:\n  openai'));
    const head = full.slice(0, full.indexOf('oauth:'));
    const alias = (channel, name, as) => `    ${channel}:\n      - name: ${name}\n        alias: ${as}\n        fork: true\n`;
    return `${head}oauth:
  auth-dir: ${dir}
  model-alias:
${alias('kimi', 'kimi-k2.5', 'team-kimi')}${alias('claude', 'claude-sonnet-4-5-20250929', 'team-claude')}${alias('codex', 'gpt-6-luna', 'team-codex')}${alias('xai', 'grok-4.7', 'team-grok')}
requests:
  proxy-url: http://127.0.0.1:1

${plugins}api-keys:
  openai-compatibility:
    - name: fake-openai
      base-url: ${upstream}/compat
      keys:
        - api-key: fake-ok
      models:
        - name: codex-demo
          alias: fake-codex
    - name: hub
      base-url: ${BASE}/v1
      keys:
        - api-key: ${CLIENT_KEY}
      models:
        - name: team-kimi
          alias: team-all
        - name: fake-codex
          alias: team-all
`;
  };
}

/** The pure reading of an account list, run in the page. */
async function readingChecks({ page, check }) {
  const got = await page.run(`(() => {
    const now = Date.parse('2030-01-01T12:00:00Z');
    const at = m => new Date(now + m * 60000).toISOString();
    const epoch = m => String(Math.floor((now + m * 60000) / 1000));
    const base = { provider: 'claude', status: 'active', disabled: false, unavailable: false, cooldowns: [], quota: { signals: {} } };
    const claude = (signals, observed = -5) => ({ ...base, quota: { observed_at: at(observed), signals } });
    const files = [
      { ...base, name: 'secret.json', email: 'a@example.invalid', path: '/root/secret-path', id_token: { plan_type: 'secret-plan' }, account: 'sk-secret-account', note: 'secret-note', status_message: 'raw secret-body from upstream', access_token: 'secret-token', last_error: { message: 'secret-error' } },
      { ...base, name: 'off.json', disabled: true, status: 'disabled' },
      { ...base, name: 'whole.json', status: 'error', unavailable: true, next_retry_after: at(30), cooldowns: [{ scope: 'credential', reason: 'credential_quota', retry_at: at(30) }] },
      { ...base, name: 'one-model.json', cooldowns: [{ scope: 'model', model_key: 'claude-opus-4-6', reason: 'quota', retry_at: at(10) }] },
      { ...base, name: 'over.json', status: 'error', unavailable: true, next_retry_after: at(-1), cooldowns: [{ scope: 'credential', reason: 'unauthorized', retry_at: at(-1) }] },
      { ...base, name: 'signin.json', status: 'error', unavailable: true, status_message: 'unauthorized (refresh token invalid)' },
      { ...base, name: 'broken.json', status: 'error', unavailable: true },
      { ...base, name: 'odd.json', status: 'something-new' },
      { ...base, name: 'due.json', cooldowns: [{ scope: 'model', model_key: 'claude-opus-4-6', reason: 'quota', retry_at: at(-1) }] },
      { ...base, name: 'elsewhere.json', cooldowns: null },
      { ...base, name: 'longer.json', status: 'error', unavailable: true, next_retry_after: at(30), cooldowns: [{ scope: 'model', model_key: 'claude-opus-4-6', reason: 'quota', retry_at: at(10) }] },
      { ...base, name: 'expired.json', status: 'error', unavailable: true, status_message: 'token expired', next_retry_after: at(10), cooldowns: [{ scope: 'model', model_key: 'claude-opus-4-6', reason: 'quota', retry_at: at(10) }] },
      { ...base, name: 'summed.json', status: 'error', unavailable: true, next_retry_after: at(10), cooldowns: [{ scope: 'model', model_key: 'claude-opus-4-6', reason: 'quota', retry_at: at(10) }] },
      { ...claude({ 'Anthropic-Ratelimit-Unified-5h-Utilization': '0.42', 'Anthropic-Ratelimit-Unified-5h-Reset': epoch(60), 'Anthropic-Ratelimit-Unified-7d-Status': 'rejected' }), name: 'usage.json' },
      { ...claude({ 'Anthropic-Ratelimit-Unified-5h-Utilization': '', 'Anthropic-Ratelimit-Unified-5h-Reset': epoch(60), 'Anthropic-Ratelimit-Unified-7d-Utilization': '0.9', 'Anthropic-Ratelimit-Unified-7d-Reset': epoch(-1) }, -600), name: 'stale.json' },
      { ...base, provider: 'codex', name: 'codex.json', quota: { observed_at: at(-1), signals: { 'X-Codex-Primary-Used-Percent': '12', 'X-Codex-Primary-Window-Minutes': '300', 'X-Codex-Primary-Reset-After-Seconds': '900', 'X-Codex-Secondary-Used-Percent': '63', 'X-Codex-Secondary-Window-Minutes': '10080' } } },
      { ...base, provider: 'kimi', name: 'kimi.json', quota: { observed_at: at(-1), signals: { 'x-anything': '7' } } },
      { ...base, provider: 'devin', name: 'devin.json', quota: { observed_at: at(-1), signals: { daily_quota_remaining_percent: '80%', daily_quota_reset_at: at(60), weekly_quota_remaining_percent: '0%' } } },
    ];
    const read = Live.read({ observed_at: at(0), files });
    const by = Object.fromEntries(read.accounts.map(a => [a.name, a]));
    const state = (name, model, later = 0) => { const s = Live.state(by[name], now + later * 60000, model); return [s.kind, s.until ? (s.until - now) / 60000 : null, s.signIn || false]; };
    const windows = name => by[name].usage?.windows.map(w => [w.minutes, w.used, w.limit, Live.outdated(w, by[name].usage.observedAt, now)]) ?? null;
    return {
      kept: JSON.stringify(read),
      states: ['a@example.invalid', 'off.json', 'whole.json', 'one-model.json', 'over.json', 'signin.json', 'broken.json', 'odd.json'].map(n => state(n)),
      thatModel: state('one-model.json', 'claude-opus-4-6(high)'), otherModel: state('one-model.json', 'claude-sonnet-5'),
      passed: state('whole.json', undefined, 31),
      passedModel: [state('one-model.json', 'claude-opus-4-6', 11), state('due.json', 'claude-opus-4-6')],
      summed: [state('summed.json'), state('summed.json', 'claude-opus-4-6')],
      expired: state('expired.json'),
      longer: state('longer.json'),
      elsewhere: state('elsewhere.json'),
      usage: ['usage.json', 'stale.json', 'codex.json', 'kimi.json', 'off.json', 'devin.json'].map(windows),
      mixed: Live.summary([by['a@example.invalid'], by['broken.json']], now),
    };
  })()`);
  check('live: only allowlisted account fields are kept, never tokens, paths or raw messages', () => {
    assert.ok(!/secret/.test(got.kept), got.kept.match(/.{20}secret.{20}/)?.[0]);
  });
  check('live: each account is ready, cooling, off, in error or unknown as the proxy reports it', () => {
    assert.deepEqual(got.states, [['ready', null, false], ['off', null, false], ['cooling', 30, false], ['ready', null, false],
      ['unknown', null, false], ['error', null, true], ['error', null, false], ['unknown', null, false]]);
    assert.deepEqual(got.thatModel, ['cooling', 10, false]);
    assert.deepEqual(got.otherModel, ['ready', null, false]);
    assert.deepEqual(got.passed, ['unknown', null, false], 'a retry time that passed is not a promise of readiness');
    assert.deepEqual(got.passedModel, [['unknown', null, false], ['ready', null, false]], 'the same for one model, but not for a wait already over when it was read');
    assert.deepEqual(got.summed, [['ready', null, false], ['cooling', 10, false]], 'the Go host sums a model pause up to its account');
    assert.deepEqual(got.expired, ['error', null, false], 'a model pause never hides a failed sign-in');
    assert.deepEqual(got.longer, ['cooling', 30, false], 'nor a longer wait on the whole account');
    assert.deepEqual(got.elsewhere, ['unknown', null, false], 'a host that cannot tell its cooldowns says so with null');
  });
  check('live: usage appears only when reported, and an outdated or missing number is never zero', () => {
    assert.deepEqual(got.usage[0], [[300, 42, null, false], [10080, null, 'reached', false]]);
    assert.deepEqual(got.usage[1], [[300, null, null, false], [10080, 90, null, true]]);
    assert.deepEqual(got.usage[2], [[300, 12, null, false], [10080, 63, null, false]]);
    assert.equal(got.usage[3], null, 'no usage for providers the proxy does not observe');
    assert.equal(got.usage[4], null);
    assert.deepEqual(got.usage[5], [[1440, 20, null, false]], 'a window without a reset time was never really reported');
  });
  check('live: one failed account leaves a healthy provider ready', () => {
    assert.deepEqual([got.mixed.ready, got.mixed.error, got.mixed.lead], [1, 1, 'ready']);
  });
}

/** The account list the usage checks answer with, shaped as cliproxy-rs 0.4.8 sends it. */
const FIXTURE = `(() => {
  const now = Date.now();
  const at = m => new Date(now + m * 60000).toISOString();
  const epoch = m => String(Math.floor((now + m * 60000) / 1000));
  const quota = (five, week) => ({ observed_at: at(-4), signals: {
    'Anthropic-Ratelimit-Unified-5h-Utilization': five, 'Anthropic-Ratelimit-Unified-5h-Reset': epoch(95), 'Anthropic-Ratelimit-Unified-5h-Status': five === '1.0' ? 'rejected' : 'allowed',
    'Anthropic-Ratelimit-Unified-7d-Utilization': week, 'Anthropic-Ratelimit-Unified-7d-Reset': epoch(4000),
  } });
  const account = (name, provider, extra) => ({ name: name + '.json', email: name + '@example.invalid', provider, type: provider, status: 'active', status_message: '', disabled: false, unavailable: false, cooldowns: [], recent_requests: [{ time: '11:50-12:00', success: 12, failed: 1 }], quota: { signals: {} }, ...extra });
  return { observed_at: at(0), files: [
    account('claude-demo', 'claude', { quota: quota('0.42', '0.17'), model_quotas: { 'claude-sonnet-4-5-20250929': quota('0.42', '0.17') } }),
    account('claude-full', 'claude', { status: 'error', unavailable: true, next_retry_after: at(95), quota: quota('1.0', '0.55'), cooldowns: [{ scope: 'credential', reason: 'credential_quota', retry_at: at(95), remaining_seconds: 5700, http_status: 429 }] }),
    account('codex-demo', 'codex', { cooldowns: [{ scope: 'model', model_key: 'gpt-6-luna', reason: 'transient_error', retry_at: at(12), remaining_seconds: 720 }] }),
    account('kimi-ready', 'kimi', {}),
    account('xai-off', 'xai', { disabled: true, status: 'disabled' }),
  ] };
})()`;

export async function liveChecks({ page, check, shots }) {
  const ui = `${BASE}/v0/resource/plugins/router-studio/ui`;
  const upstream = await fakeProvider();
  const proxy = await start(config(upstream.url));
  const rust = (await proxy.api('/v0/management/config.yaml')).headers.get('x-cpa-version').startsWith('cliproxy-rs');
  const soFar = page.errors.length;
  const q = JSON.stringify;
  const card = (id) => `.world .node[data-node="p:${id}"]`;
  const text = (selector) => page.run(`[...document.querySelectorAll(${q(selector)})].map(e => e.innerText.replace(/\\s+/g, ' ').trim()).join(' | ')`);
  const open = async (preferences = 'localStorage.setItem("rs-lang", "en"); localStorage.setItem("rs-theme", "light")', faked = false) => {
    await page.go('about:blank');
    await page.go(ui);
    await page.run(`localStorage.clear(); sessionStorage.clear(); ${preferences}`);
    await page.go('about:blank');
    await page.go(ui);
    if (faked) await fixture();
    await page.run(`document.getElementById('key').value = ${q(MGMT_KEY)}; document.querySelector('#login button').click()`);
    await page.until('document.querySelector(".studio")', 'graph');
    await page.idle();
  };
  const select = async (id) => {
    await page.press('Escape');
    await page.click(`.world .node[data-node="${id}"] .node-main`);
    await page.idle();
  };
  const refresh = async () => { await page.click('#inspector .act-live-refresh'); await page.idle(); };
  const fixture = () => page.run(`(() => {
    const SERVES = { claude: ['claude-sonnet-4-5-20250929'], codex: ['gpt-6-luna'], kimi: ['kimi-k2.5'] };
    const real = window.realFetch || (window.realFetch = window.fetch);
    const reply = body => Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }));
    window.fetch = (url, options) => String(url).endsWith('/auth-files') ? reply(${FIXTURE}) : String(url).includes('/auth-files/models?') ? reply({ models: (SERVES[String(url).split('name=')[1].split('-')[0]] || []).map(id => ({ id })) }) : real(url, options);
  })()`);
  const account = (name) => `#inspector .live-account[data-account="${email(name)}"]`;
  /** Provider cards that cut their text, or split a word or a state symbol from its word. */
  const badCards = () => page.run(`(() => {
    const clipped = [...document.querySelectorAll('.node.provider .node-main')].filter(m => m.scrollHeight > m.clientHeight + 1 || m.scrollWidth > m.clientWidth + 1);
    // A no-break space joins each symbol to its word, so they count as one.
    const split = [...document.querySelectorAll('.node .live-state')].filter(el => [...el.textContent.matchAll(/[^ ]+/g)].some(word => {
      const range = document.createRange();
      range.setStart(el.firstChild, word.index);
      range.setEnd(el.firstChild, word.index + word[0].length);
      return new Set([...range.getClientRects()].map(r => Math.round(r.top))).size > 1;
    }));
    return [...clipped, ...split].map(e => e.textContent);
  })()`);

  try {
    // Real requests leave one login cooling down.
    const answers = await proxy.chat('team-kimi', 4);
    check('live: the fake provider answers one login and refuses the other', () => assert.deepEqual([...new Set(answers)], ['k2.5'], answers.join()));

    await page.size(1440, 900);
    await open();
    await readingChecks({ page, check });
    const several = await page.run(`(() => {
      const at = m => new Date(Date.now() + m * 60000).toISOString();
      const resting = (name, m) => ({ provider: 'claude', name, status: 'error', unavailable: true, cooldowns: [{ scope: 'credential', reason: 'credential_quota', retry_at: at(m) }] });
      Live.take({ observed_at: at(0), files: [resting('a', 5), resting('b', 50)] });
      return Live.card({ type: 'login', channel: 'claude' }).textContent.replace(/\\s+/g, ' ');
    })()`);
    check('live: several waits name the first one back, not one time for all', () => assert.match(several, /none of 2 ready.*2 cooling, first until/));
    await open();
    const kimi = await text(`${card('login:kimi')} .node-live`);
    check('live: a provider card sums up its accounts without hover or click', () => {
      assert.match(kimi, /2 of 2 ready [^|]*1 model cooling until .*?\d\d:\d\d/);
    });
    const others = [await text(`${card('login:xai')} .node-live`), await text(`${card('login:claude')} .node-live`), await text(`${card('fake-openai')} .node-live`)];
    check('live: off, ready and not-reported providers say so in words', () => {
      assert.match(others[0], /disabled/);
      assert.match(others[1], /✓ ready/);
      assert.match(others[2], /\? no status/);
    });
    const heading = await text('.world .column-head');
    const heights = await page.run(`Object.fromEntries([...document.querySelectorAll('.world .node.provider')].map(n => [n.dataset.node, n.offsetHeight]))`);
    check('live: the graph says once when it was read, and the cards stay small', () => {
      assert.match(heading, /served by · at \d\d:\d\d/i);
      assert.ok(heights['p:fake-openai'] <= 72 && heights['p:login:claude'] <= 72, JSON.stringify(heights));
    });
    const meta = await text(`${card('login:kimi')} .node-meta`);
    check('live: the configured state of the card is unchanged and separate', () => assert.match(meta, /^2 accounts( \| 2 accounts)*$/));

    await select('p:login:kimi');
    const refused = await text(account('kimi-refused'));
    const ready = await text(account('kimi-ready'));
    check('live: the inspector names each account with its state, reason, scope and retry time', () => {
      assert.match(refused, /kimi-k2\.5.*cooling until .*?\d\d:\d\d/);
      assert.match(refused, /refused for payment or plan/);
      assert.match(refused, /only this model/);
      assert.match(ready, /ready/);
      assert.match(ready, /does not report usage limits for this kind of account/);
      assert.ok(!/\b0%/.test(refused + ready), refused + ready);
    });
    await select('m:kimi-k2.5|login:kimi');
    const model = await text('#inspector .live');
    check('live: a model shows which of its accounts can serve it now', () => {
      assert.match(model, /kimi-refused@example\.invalid.*cooling until/);
      assert.match(model, /kimi-ready@example\.invalid.*ready/);
    });
    await select('p:fake-openai');
    const group = await text('#inspector .live');
    check('live: API keys and providers say plainly that nothing is reported', () => assert.match(group, /only reports live status for account logins/));

    await page.press('Escape');
    const overview = await text('#inspector .live');
    const seen = await page.run(`[document.body.innerText, JSON.stringify(localStorage), JSON.stringify(sessionStorage)]`);
    check('live: the overview lists every login and when it was checked', () => {
      for (const name of ['kimi', 'claude', 'codex', 'xai']) assert.ok(overview.includes(name), overview);
      assert.match(overview, /Checked at \d\d:\d\d:\d\d/);
    });
    check('live: no token, raw upstream text or account data reaches the screen or storage', () => {
      assert.ok(!/raw-upstream-body|fake-403/.test(seen[0]));
      assert.ok(!/example\.invalid|raw-upstream-body|fake-/.test(seen[1] + seen[2]));
    });

    const before = page.requests.length;
    await refresh();
    const asked = page.requests.slice(before).map((u) => u.replace(BASE, ''));
    check('live: the button asks for the account list once, and nothing else', () => assert.deepEqual(asked, ['/v0/management/auth-files']));
    await sleep(1500);
    check('live: nothing is polled', () => assert.equal(page.requests.length, before + 1));

    const config = fs.readFileSync(path.join(DIR, 'config.yaml'), 'utf8');
    await page.run('stage({ op: "set_router", router: "team-all", enabled: false })');
    await page.until('document.getElementById("review")', 'staged');
    await page.idle();
    await refresh();
    const staged = await page.run('[ops.length, !!document.getElementById("review")]');
    check('live: checking again keeps staged changes and writes nothing', () => {
      assert.deepEqual(staged, [1, true]);
      assert.equal(fs.readFileSync(path.join(DIR, 'config.yaml'), 'utf8'), config);
    });
    await page.click('#discard');
    await page.idle();

    await open(undefined, true);
    await select('p:login:claude');
    const usage = await text(account('claude-demo'));
    const full = await text(account('claude-full'));
    const claude = await text(`${card('login:claude')} .node-live`);
    check('live: 5-hour and weekly usage show with their reset and when they were seen', () => {
      assert.match(usage, /5-hour limit 42% used.*resets.*\d\d:\d\d/);
      assert.match(usage, /Weekly limit 17% used/);
      assert.match(usage, /Seen at \d\d:\d\d/);
      assert.match(usage, /Last 3 h 20 min: 12 answered, 1 failed/);
      assert.match(full, /cooling until .*?\d\d:\d\d.*whole account/);
      assert.match(full, /5-hour limit 100% used.*limit reached/);
      assert.match(claude, /1 of 2 ready/);
    });
    await select('p:login:codex');
    const codex = await text(account('codex-demo'));
    const codexCard = await text(`${card('login:codex')} .node-live`);
    check('live: a paused model does not mark its whole account or provider', () => {
      assert.match(codex, /ready.*gpt-6-luna.*cooling until/);
      assert.match(codexCard, /✓ ready .*1 model cooling until/);
    });
    await page.screen(path.join(shots, 'live-codex-en-light.png'));
    const cutEnglish = await badCards();
    check('live: provider cards fit their status', () => assert.deepEqual(cutEnglish, []));
    await select('p:login:claude');
    await page.screen(path.join(shots, 'live-claude-en-light.png'));
    await page.press('Escape');
    await page.screen(path.join(shots, 'live-overview-en-light.png'));

    // Spanish, dark and phone width.
    await open('localStorage.setItem("rs-lang", "es"); localStorage.setItem("rs-theme", "dark")', true);
    await select('p:login:claude');
    const es = await text(account('claude-full'));
    const esCard = await text(`${card('login:claude')} .node-live`);
    check('live: Spanish', () => {
      assert.match(es, /en pausa hasta .*toda la cuenta/);
      assert.match(es, /Límite de 5 horas 100 % usado/);
      assert.match(esCard, /1 de 2 lista .*1 en pausa hasta/);
    });
    await page.screen(path.join(shots, 'live-claude-es-dark.png'));
    const cutSpanish = await badCards();
    check('live: provider cards fit their status in Spanish', () => assert.deepEqual(cutSpanish, []));
    await page.size(390, 844);
    await page.go('about:blank');
    await open(undefined, true);
    await page.click('#show-inspector');
    const sheet = await page.run(`(() => { const p = document.getElementById('inspector'); return [p.scrollWidth - p.clientWidth, document.documentElement.scrollWidth - innerWidth, !!p.querySelector('.act-live-refresh').getClientRects().length]; })()`);
    check('live: on a phone the status and its button are in the details sheet and fit', () => assert.deepEqual(sheet, [0, 0, true]));
    await page.screen(path.join(shots, 'live-phone-overview.png'));
    await page.click('#inspector .sheet-close');
    const cutPhone = await badCards();
    check('live: provider cards fit their status on a phone', () => assert.deepEqual(cutPhone, []));
    check('live: no script errors', () => assert.deepEqual(page.errors.slice(soFar).filter((e) => !/favicon/.test(e)), []));
  } finally {
    await page.size(1440, 900);
    await page.go('about:blank');
    await proxy.stop();
    upstream.stop();
  }
}

// `node e2e/live.mjs` runs these checks alone.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const shots = path.resolve(process.env.RS_SHOTS || path.join(DIR, '..', 'screenshots'));
  fs.mkdirSync(shots, { recursive: true });
  let checks = 0;
  const check = (name, fn) => { fn(); checks++; console.log(`ok ${checks} - ${name}`); };
  fs.mkdirSync(DIR, { recursive: true });
  // The browser lives in the demo folder, which every proxy start wipes: start one first.
  await (await start()).stop();
  const browser = path.join(DIR, '..', 'live-browser');
  fs.rmSync(browser, { recursive: true, force: true });
  fs.mkdirSync(path.join(browser, 'tmp'), { recursive: true });
  const page = await launch(browser);
  try {
    await liveChecks({ page, check, shots });
    console.log(`\n${checks} checks passed. Screenshots in ${shots}`);
  } finally {
    await page.close();
  }
}
