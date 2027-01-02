// The Test button: one short request per click, to this proxy only, and nothing else
// changes. Runs as part of run.mjs, or alone: `node e2e/probe.mjs`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from './browser.mjs';
import { BASE, CLIENT_KEY, CONFIG, DIR, MGMT_KEY, PORT, sleep, start } from './harness.mjs';

const CHAT = `${BASE}/v1/chat/completions`;
const SPARE_KEY = 'spare-client-key';

/** The demo config plus a second client key, a pool of two provider models (one of
    which another provider offers under that very name) and two routers on a loop. */
const config = (full) => full
  .replace(`    - ${CLIENT_KEY}\n`, (at) => `${at}    - ${SPARE_KEY}\n`)
  .replace('        - name: retired-model\n          alias: router-codex\n', (at) => `${at}        - name: ping\n          alias: pong\n        - name: pong\n          alias: ping\n`)
  .replace('# end of the demo file', `    - name: pooled
      base-url: http://127.0.0.1:${PORT + 1}/v1
      keys:
        - api-key: demo-upstream-key
      models:
        - name: up-one
          alias: pool
        - name: up-two
          alias: pool
    - name: elsewhere
      base-url: http://127.0.0.1:${PORT + 1}/v1
      keys:
        - api-key: demo-upstream-key
      models:
        - name: other-up
          alias: up-two
# end of the demo file`);

export async function probeChecks({ page, check, shots }) {
  let proxy = await start(config);
  const sent = [];
  page.on('Network.requestWillBeSent', ({ request }) => sent.push(request));
  const chats = () => sent.filter((r) => r.url === CHAT);
  const errorsBefore = page.errors.length;
  const ui = `${BASE}/v0/resource/plugins/router-studio/ui`;
  const read = () => fs.readFileSync(CONFIG, 'utf8');

  const open = async (width, { lang = 'en', theme = 'light', view = 'list' } = {}) => {
    await page.go('about:blank');
    await page.size(width, width < 600 ? 844 : 900);
    await page.go(ui);
    await page.run(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('rs-lang', '${lang}'); localStorage.setItem('rs-theme', '${theme}'); localStorage.setItem('rs-view', '${view}')`);
    await page.go('about:blank');
    await page.go(ui);
    await page.run(`document.getElementById('key').value = ${JSON.stringify(MGMT_KEY)}; document.querySelector('#login button').click()`);
    await page.until('!document.getElementById("app").hidden', 'app');
    await page.idle();
  };
  // A router inside another one is drawn inside it, so look anywhere in the list.
  const top = (router) => `#routers details.router[data-router="${router}"]`;
  const routerTest = (router) => `${top(router)} > .row > .act-test`;
  const memberTest = (router, member) => `${top(router)} > ul.members > li[data-member="${member}"] > .row > .act-member-test`;
  const text = () => page.run('document.getElementById("dialog").textContent');
  const show = async (selector) => {
    await page.click(selector);
    await page.until('document.getElementById("dialog").open', 'test dialog');
    return text();
  };
  const close = async () => {
    await page.click('#probe-close');
    await page.until('!document.getElementById("dialog").open', 'closed dialog');
  };
  const result = async () => {
    await page.until('["ok", "fail"].includes(document.getElementById("probe-result")?.dataset.state)', 'test result');
    return page.run('[document.getElementById("probe-result").dataset.state, document.getElementById("probe-result").textContent]');
  };
  /** Open, send, read, close: what was shown, and what the page asked the proxy. */
  const test = async (selector) => {
    const before = chats().length;
    const said = await show(selector);
    await page.click('#probe-send');
    const [state, outcome] = await result();
    await close();
    const asked = chats().slice(before);
    return { said, state, outcome, asked, body: asked[0] && JSON.parse(asked[0].postData) };
  };

  try {
    // Startup has already replaced the management key with its hash.
    const original = read();

    await open(1100);
    const counts = await page.run(`[
      document.querySelectorAll('#routers > .card > details.router > .row > .act-test').length, document.querySelectorAll('#routers > .card').length,
      document.querySelectorAll('#routers li details.router > .row > .act-test').length,
      document.querySelectorAll('#routers li[data-member] > .row > .act-member-test').length, document.querySelectorAll('#routers li[data-member]').length]`);
    check('test: the list has one Test button on every router and on every member, never two for one name', () => {
      assert.ok(counts[1] > 0 && counts[4] > 0, counts.join());
      assert.equal(counts[0], counts[1]);
      // A router drawn inside another is tested from its member row, right above it.
      assert.equal(counts[2], 0);
      assert.equal(counts[3], counts[4]);
    });
    const opening = await show(routerTest('router-main'));
    await sleep(500);
    check('test: loading and opening the dialog send nothing; it says what it calls and that it uses quota', () => {
      assert.equal(chats().length, 0);
      assert.equal(proxy.fake.seen.length, 0);
      assert.match(opening, /Calls router-main by name/);
      assert.match(opening, /backup/);
      assert.match(opening, /at most 16 output tokens; some providers ignore that/);
      assert.match(opening, /uses quota/);
    });
    await close();

    const fields = await page.run('Object.keys(preview).sort()');
    check('test: the plugin\'s reply carries no key field of its own', () => {
      // `clear` is a config body like `upload` and `yaml`, which the page already holds.
      assert.deepEqual(fields, ['changed', 'clear', 'cooling', 'diff', 'upload', 'view', 'yaml']);
    });

    // [config, what the page reads from it]: a key, '' for none, null when it cannot be sure.
    const shapes = [
      ['access:\n  api-keys:\n    - one\n    - two\n', 'one'],
      ['# top\naccess: # who may call\n\n  api-keys: # keys\n  # first\n  - "o#ne" # main\n', 'o#ne'],
      ['access:\r\n  other: 1\r\n  api-keys:\r\n    - \'it\'\'s\'\r\n', "it's"],
      ['access:\n  api-keys: [ "a,b", c ] # inline\n', 'a,b'],
      ['access:\n  api-keys:\n    - \'\'\n    - second\n', 'second'],
      ['access :\n  api-keys : # c\n    - spaced\n', 'spaced'],
      ['"access":\n  \'api-keys\':\n    - quoted\n', 'quoted'],
      ['config-version: 8\n', ''],
      ['access:\n  api-keys: []\n', ''],
      ['access:\n  api-keys:\nserver:\n  port: 1\n', ''],
      ['access:\n  other:\n    api-keys:\n      - nested\n', ''],
      ['api-keys:\n  claude:\n    - api-key: upstream\n', ''],
      ['access: {api-keys: [a]}\n', null],
      ['access:\n  api-keys:\n    - &k anchored\n', null],
      ['access:\n  api-keys: *shared\n', null],
      ['access:\n  api-keys:\n    - |\n      block\n', null],
      ['access:\n  api-keys:\n    - folded\n      onto two lines\n', null],
      ['access:\n  api-keys:\n    - "unfinished\n', null],
    ];
    const keys = await page.run(`${JSON.stringify(shapes.map(([yaml]) => yaml))}.map(clientKey)`);
    check('test: the client key is read from the saved YAML, or not at all', () => {
      shapes.forEach(([yaml, want], i) => assert.equal(keys[i], want, JSON.stringify(yaml)));
    });

    const good = await test(routerTest('router-main'));
    check('test: a router test is one small non-stream request with the client key, and reports success and time', () => {
      assert.equal(good.state, 'ok', good.outcome);
      assert.match(good.outcome, /Success · \d+([.,]\d+)? m?s/);
      assert.equal(good.asked.length, 1);
      assert.equal(good.asked[0].method, 'POST');
      // The key is read from the config the page already had: no request asks for it.
      assert.deepEqual(sent.filter((r) => r.url.includes('/api-keys')), []);
      assert.equal(good.asked[0].headers.Authorization, `Bearer ${CLIENT_KEY}`);
      assert.equal(good.body.model, 'router-main');
      assert.equal(good.body.stream, false);
      assert.ok(good.body.max_tokens > 0 && good.body.max_tokens <= 16, String(good.body.max_tokens));
      assert.equal(proxy.fake.seen.length, 1);
      assert.ok(proxy.fake.bodies[0].max_tokens <= 16, JSON.stringify(proxy.fake.bodies[0]));
    });

    proxy.fake.failing.add('claude-demo');
    // Rotation may start on either member; whichever it is, another one answers.
    const fallback = [await test(routerTest('router-main')), await test(routerTest('router-main'))];
    const direct = await test(memberTest('router-main', 'router-claude'));
    proxy.fake.failing.clear();
    check('test: a router may answer through another member; a member is called by its own name and can fail', () => {
      assert.deepEqual(fallback.map((r) => r.state), ['ok', 'ok'], fallback.map((r) => r.outcome).join());
      assert.equal(direct.body.model, 'router-claude');
      assert.match(direct.said, /Calls router-claude by name/);
      assert.match(direct.said, /is a router/);
      assert.match(direct.said, /backup/);
      assert.match(direct.said, /does not prove/);
      assert.equal(direct.state, 'fail');
      assert.match(direct.outcome, /HTTP 500 · proxy or provider error/);
      assert.ok(!direct.outcome.includes('fake failure'), direct.outcome);
      assert.equal(direct.asked.length, 1, 'no retries');
    });

    proxy.fake.failing.add('claude-demo');
    proxy.fake.said.failure = `upstream said no: api_key=sk-live-1234567890abcdef Bearer abc.def.ghi owner@example.com demo-upstream-key ${CLIENT_KEY} ${SPARE_KEY} <img src=x> ${'and so on '.repeat(60)}`;
    const plain = await show(memberTest('router-claude', 'fake-claude'));
    await page.click('#probe-send');
    const [, long] = await result();
    const images = await page.run('document.querySelectorAll("#dialog img").length');
    await page.screen(path.join(shots, 'probe-failure-en-light.png'));
    await close();
    proxy.fake.failing.clear();
    proxy.fake.said.failure = 'fake failure';
    check('test: a failure shows its status, category and time, and none of the upstream\'s text', () => {
      assert.match(plain, /chooses which account or provider/);
      assert.match(plain, /does not prove/);
      assert.match(long, /^✕ Failed · \d+([.,]\d+)? m?sHTTP 500 · proxy or provider error$/);
      assert.equal(images, 0);
    });

    // Every status the page names, each with a body that must not reach the screen.
    const answers = [
      [400, { code: 'model_not_found' }, 'the proxy does not know this model name'],
      [400, {}, 'request refused'], [401, {}, 'authentication refused'], [403, {}, 'access denied'],
      [404, {}, 'not found'], [408, {}, 'timed out'], [429, {}, 'rate limit or quota'],
      [503, { code: 'LEAK-code' }, 'proxy or provider error'], [418, { type: 'LEAK-type' }, 'unexpected status'],
      [200, {}, 'the reply is not a chat answer'],
    ];
    const shown = [];
    for (const [status, extra] of answers) {
      page.on('Fetch.requestPaused', ({ requestId }) => page.send('Fetch.fulfillRequest', {
        requestId, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        body: Buffer.from(JSON.stringify({ error: { message: 'LEAK-message sk-LEAK', ...extra }, message: 'LEAK-top' })).toString('base64'),
      }));
      await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/v1/chat/completions' }] });
      shown.push(await test(routerTest('router-main')));
      await page.send('Fetch.disable');
    }
    page.on('Fetch.requestPaused', null);
    check('test: each status maps to a fixed category', () => {
      answers.forEach(([status, , category], i) => {
        assert.ok(shown[i].outcome.endsWith(`HTTP ${status} · ${category}`), shown[i].outcome);
        assert.ok(!shown[i].outcome.includes('LEAK'), shown[i].outcome);
        assert.equal(shown[i].state, 'fail');
      });
    });

    // One request however often it is clicked, or the dialog reopened, meanwhile.
    const limit = await page.run('PROBE.timeout');
    await page.run('PROBE.timeout = 5000');
    proxy.fake.hanging.add('codex-demo');
    const held = chats().length;
    await show(routerTest('router-codex'));
    await page.run('const b = document.getElementById("probe-send"); b.click(); b.click(); b.click()');
    await sleep(500);
    const busy = await page.run('[document.getElementById("probe-send").disabled, document.getElementById("probe-result").dataset.state]');
    await close();
    await show(routerTest('router-codex'));
    const again = await page.run('[document.getElementById("probe-send").disabled, document.getElementById("probe-result").dataset.state]');
    await page.run('document.getElementById("probe-send").click()');
    await close();
    // As after an Apply or a reload that found another config.
    const etag = await page.run('loaded.etag');
    await page.run(`loaded.etag = 'another'`);
    await show(routerTest('router-codex'));
    const renewed = await page.run('document.getElementById("probe-result").dataset.state');
    await close();
    await page.run(`loaded.etag = ${JSON.stringify(etag)}`);
    await show(routerTest('router-codex'));
    const [slow, gaveUp] = await result();
    const after = await page.run('document.getElementById("probe-send").disabled');
    await close();
    proxy.fake.hanging.clear();
    await page.run(`PROBE.timeout = ${limit}`);
    check('test: repeated clicks make one request, and it gives up after a bounded wait', () => {
      assert.equal(limit, 30000);
      assert.deepEqual(busy, [true, 'running']);
      assert.deepEqual(again, [true, 'running']);
      assert.equal(renewed, 'idle', 'a test of another config is not shown as one of this');
      assert.equal(chats().length - held, 1);
      assert.equal(slow, 'fail');
      assert.match(gaveUp, /No answer within 5 s/);
      assert.equal(after, false);
    });

    const off = await test(memberTest('router-main', 'router-kimi'));
    check('test: a switched-off member says so, is called by name, and stays switched off', () => {
      assert.match(off.said, /switched off in router-main/);
      assert.equal(off.body.model, 'router-kimi');
      assert.equal(off.state, 'ok', off.outcome);
      assert.equal(read(), original);
    });

    const own = await show(memberTest('pool', 'up-one'));
    const ownSend = await page.run('!!document.getElementById("probe-send")');
    await close();
    // Whichever of the two is drawn outside the other.
    const looping = await show('#routers > .card > details.router[data-router$="ng"] > .row > .act-test');
    const loopSend = await page.run('!!document.getElementById("probe-send")');
    await close();
    const elsewhere = await test(memberTest('pool', 'up-two'));
    check('test: a provider\'s model name that the proxy also offers is called by that name', () => {
      assert.match(elsewhere.said, /does not prove/);
      assert.equal(elsewhere.body.model, 'up-two');
      assert.equal(elsewhere.state, 'ok', elsewhere.outcome);
    });
    const alias = await show(memberTest('router-kimi', 'kimi-k2.5'));
    await close();
    check('test: a login alias member warns that its original name may be hidden', () => {
      assert.match(alias, /login alias hides this original name/);
      assert.match(alias, /does not prove/);
    });
    await page.run(`loaded.base.warnings.push({ code: 'shadows-model', router: 'pool', member: '' })`);
    const shadowed = await show(routerTest('pool'));
    await close();
    await page.run('loaded.base.warnings.pop()');
    check('test: a router whose name a provider also offers says who may answer', () => {
      assert.match(shadowed, /provider also offers a model called pool/);
    });
    const flip = (on) => page.run(`loaded.base.routers.find(r => r.name === 'router-claude').enabled = ${on}`);
    await flip(false);
    const inside = await show(memberTest('router-main', 'router-claude'));
    await close();
    await flip(true);
    check('test: the row of a nested router says when that router is switched off', () => {
      assert.match(inside, /This router is switched off/);
    });
    check('test: nothing is sent for a name the proxy does not offer, or into a loop', () => {
      assert.match(own, /cannot be tested on its own/);
      assert.equal(ownSend, false);
      assert.match(looping, /loop/);
      assert.equal(loopSend, false);
    });

    await page.run(`stage({ op: 'add_member', list: { kind: 'compat', group: 0 }, router: 'brand-new', model: 'router-claude' })`);
    await page.idle();
    const unsaved = await show(routerTest('brand-new'));
    const unsavedSend = await page.run('!!document.getElementById("probe-send")');
    await close();
    const unsavedMember = await show(memberTest('brand-new', 'router-claude'));
    const unsavedMemberSend = await page.run('!!document.getElementById("probe-send")');
    await close();
    const pending = await show(routerTest('router-main'));
    await close();
    await page.click('#discard');
    await page.idle();
    check('test: staged changes are never presented as tested', () => {
      assert.match(unsaved, /not in the saved config/);
      assert.equal(unsavedSend, false);
      assert.match(unsavedMember, /not in the saved config/);
      assert.equal(unsavedMemberSend, false);
      assert.match(pending, /saved config, without them/);
    });

    // While the config is being read again, what is on screen is not settled yet.
    const faults = page.errors.length;
    const paused = [];
    let holding = true;
    const release = (requestId) => page.send('Fetch.continueRequest', { requestId });
    page.on('Fetch.requestPaused', ({ requestId }) => (holding ? paused.push(requestId) : release(requestId)));
    await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/router-studio/preview' }] });
    await page.click('#reload');
    for (let i = 0; !paused.length && i < 100; i++) await sleep(100);
    await page.click(routerTest('router-main'));
    const meanwhile = await page.run('document.getElementById("dialog").open');
    holding = false;
    await Promise.all(paused.map(release));
    await page.idle();
    await page.send('Fetch.disable');
    page.on('Fetch.requestPaused', null);
    check('test: nothing opens while the page is reading the config', () => {
      assert.equal(meanwhile, false);
      assert.deepEqual(page.errors.slice(faults), []);
    });

    // Someone else changes the config after the page read it.
    const tag = await page.run('loaded.etag');
    await page.run(`loaded.etag = 'an older one'`);
    const stale = await test(routerTest('router-main'));
    await page.run(`loaded.etag = ${JSON.stringify(tag)}`);
    check('test: nothing is sent once the config has changed elsewhere', () => {
      assert.equal(stale.asked.length, 0);
      assert.equal(stale.state, 'fail');
      assert.match(stale.outcome, /Not sent.*config changed since this page read it.*Reload/);
    });

    // A key the proxy refuses, as after the keys were changed somewhere else.
    const savedYaml = await page.run('loaded.yaml');
    await page.run(`loaded.yaml = loaded.yaml.replace('- ${CLIENT_KEY}', '- wrong-dummy-key')`);
    const wrong = await test(routerTest('router-main'));
    await page.run(`loaded.yaml = ${JSON.stringify(savedYaml)}`);
    const stillIn = await page.run('!document.getElementById("app").hidden');
    check('test: a refused client key is reported as HTTP 401, without showing it or logging out', () => {
      assert.equal(wrong.state, 'fail');
      assert.match(wrong.outcome, /HTTP 401 · authentication refused/);
      assert.ok(!wrong.outcome.includes('wrong-dummy-key'), wrong.outcome);
      assert.equal(stillIn, true);
    });

    // A redirect is refused, so the key goes no further than the address it was sent to.
    page.on('Fetch.requestPaused', ({ requestId }) => page.send('Fetch.fulfillRequest', {
      requestId, responseCode: 307, responseHeaders: [{ name: 'Location', value: `${BASE}/v1/elsewhere` }],
    }));
    await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/v1/chat/completions' }] });
    const bounced = await test(routerTest('router-main'));
    await page.send('Fetch.disable');
    page.on('Fetch.requestPaused', null);
    check('test: a redirect is not followed', () => {
      assert.equal(bounced.state, 'fail');
      assert.match(bounced.outcome, /did not get through/);
      assert.equal(sent.filter((r) => r.url.endsWith('/v1/elsewhere')).length, 0);
    });

    // The graph has the same two buttons, in the details and the menus.
    await open(1280, { view: 'graph' });
    await page.click('.node[data-node="r:router-main"] .node-main');
    const graph = await page.run(`[document.querySelectorAll('#inspector .act-test').length,
      document.querySelectorAll('#inspector li[data-member] .act-member-test').length, document.querySelectorAll('#inspector li[data-member]').length]`);
    await page.screen(path.join(shots, 'probe-graph-en-light.png'));
    const fromDetails = await test('#inspector .act-test');
    const fromMember = await test('#inspector li[data-member="router-gemini"] .act-member-test');
    await page.click('.node[data-node="r:router-claude"] .node-menu');
    await page.click('#menu [data-action="test"]');
    await page.until('document.getElementById("dialog").open', 'dialog from the card menu');
    const fromMenu = await text();
    await close();
    await page.click('#palette li[data-model="fake-claude"] .item-menu');
    await page.click('#menu [data-action="test"]');
    await page.until('document.getElementById("dialog").open', 'dialog from a member menu');
    const fromRow = await text();
    await close();
    check('test: the graph offers the same tests in the details and the menus', () => {
      assert.equal(graph[0], 1);
      assert.ok(graph[2] > 0);
      assert.equal(graph[1], graph[2]);
      assert.equal(fromDetails.state, 'ok', fromDetails.outcome);
      assert.equal(fromDetails.body.model, 'router-main');
      assert.equal(fromMember.body.model, 'router-gemini');
      assert.match(fromMenu, /Calls router-claude by name/);
      assert.match(fromRow, /Calls fake-claude by name/);
    });

    const persisted = await page.run('JSON.stringify([localStorage, sessionStorage, document.cookie, location.href])');
    const drawn = await page.run('document.documentElement.outerHTML');
    const writes = [...new Set(sent.filter((r) => r.method !== 'GET').map((r) => r.url.slice(BASE.length)))].sort();
    check('test: nothing is written or kept: same config, no key in storage or on the page', () => {
      assert.equal(read(), original);
      assert.ok(!persisted.includes(CLIENT_KEY) && !/Success|HTTP \d/.test(persisted), persisted);
      assert.ok(!drawn.includes(CLIENT_KEY));
      assert.deepEqual(writes, ['/v0/management/router-studio/preview', '/v1/chat/completions']);
      assert.ok(sent.every((r) => r.url.startsWith(BASE) || r.url.startsWith('about:') || r.url.startsWith('data:')));
    });

    for (const [width, lang, theme, name] of [[1100, 'es', 'dark', 'probe-success-es-dark'], [390, 'es', 'light', 'probe-phone-es-light'], [390, 'en', 'dark', 'probe-phone-en-dark']]) {
      await open(width, { lang, theme });
      if (width < 600) await page.run(`document.querySelector('${top('router-main')}').open = true`);
      if (width < 600) await page.run(`document.querySelector('${top('router-main')}').scrollIntoView()`);
      if (width < 600) await page.screen(path.join(shots, `probe-list-${lang}-${theme}-390.png`));
      await show(memberTest('router-main', 'router-gemini'));
      await page.click('#probe-send');
      const [state, outcome] = await result();
      const fits = await page.run('[document.documentElement.scrollWidth <= innerWidth, document.getElementById("dialog").scrollWidth <= document.getElementById("dialog").clientWidth]');
      await page.screen(path.join(shots, `${name}.png`));
      await close();
      check(`test: readable at ${width} px in ${lang}, ${theme}`, () => {
        assert.equal(state, 'ok', outcome);
        if (lang === 'es') assert.match(outcome, /Correcto/);
        assert.deepEqual(fits, [true, true]);
      });
    }
    await open(390, { lang: 'es', theme: 'dark', view: 'graph' });
    await page.click('.node[data-node="r:router-main"] .node-main');
    await page.screen(path.join(shots, 'probe-graph-phone-es-dark.png'));

    // No client key at all.
    await page.go('about:blank');
    await proxy.stop();
    proxy = await start((full) => config(full).replace(`access:\n  api-keys:\n    - ${CLIENT_KEY}\n    - ${SPARE_KEY}\n`, ''));
    await open(1100);
    const asked = chats().length;
    const bare = await show(routerTest('router-main'));
    const offered = await page.run('!!document.getElementById("probe-send")');
    await page.screen(path.join(shots, 'probe-no-key-en-light.png'));
    await close();
    check('test: without a client key it says so in one sentence and offers nothing to send', () => {
      assert.match(bare, /This proxy has no client API key \(access\.api-keys\), so no test can be sent\./);
      assert.equal(offered, false);
      assert.equal(chats().length, asked);
      assert.equal(proxy.fake.seen.length, 0);
    });

    check('test: no script errors', () => {
      // The failing cases above answer 4xx and 5xx by design.
      const bad = page.errors.slice(errorsBefore).filter((e) => !/Failed to load resource|favicon/.test(e));
      assert.deepEqual(bad, []);
    });
  } finally {
    page.on('Network.requestWillBeSent', null);
    await page.go('about:blank').catch(() => {});
    await proxy.stop();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const shots = path.resolve(process.env.RS_SHOTS || path.join(DIR, '..', 'screenshots'));
  fs.mkdirSync(shots, { recursive: true });
  let checks = 0;
  const check = (name, fn) => {
    try { fn(); } catch (e) { console.log(`not ok ${checks + 1} - ${name}`); throw e; }
    checks++;
    console.log(`ok ${checks} - ${name}`);
  };
  // The first start only lays out the folder the browser keeps its profile in.
  await (await start()).stop();
  const page = await launch(DIR);
  try {
    await probeChecks({ page, check, shots });
    console.log(`\n${checks} checks passed. Screenshots in ${shots}`);
  } finally {
    await page.close();
  }
}
