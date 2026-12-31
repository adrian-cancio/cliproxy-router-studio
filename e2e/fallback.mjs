// Backup order: set from the graph and the list, reviewed, applied, and then checked
// with real requests: who answers when a level cannot.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { INSPECT, clean } from './layout.mjs';
import { BASE, CLIENT_KEY, CONFIG, DIR, MGMT_KEY, PORT, sleep, start } from './harness.mjs';

const entry = (name, alias) => `        - name: ${name}\n          alias: ${alias}\n`;

function config({ affinity = false } = {}) {
  return (full) => {
    const providers = full.slice(full.indexOf('    - name: fake-anthropic'));
    const head = full.slice(0, full.indexOf('api-keys:\n  openai'));
    return `${affinity ? head.replace('routing:\n', 'routing:\n  session-affinity: true\n  session-affinity-ttl: 30m\n') : head}api-keys:
  openai-compatibility:
    - name: hub
      base-url: http://127.0.0.1:${PORT}/v1
      keys:
        - api-key: ${CLIENT_KEY}
      models:
        # daily
${entry('fake-claude', 'resilient')}${entry('fake-gemini', 'resilient')}${entry('fake-claude', 'other')}${entry('fake-codex', 'other')}        # - name: fake-reserve
        #   alias: resilient
${providers}`;
  };
}

export async function fallbackChecks({ page, check, shots }) {
  const ui = `${BASE}/v0/resource/plugins/router-studio/ui`;
  const read = () => fs.readFileSync(CONFIG, 'utf8');
  const set = (list) => [...new Set(list)].sort();
  const node = (name) => `.world .node[data-node="r:${name}"]`;
  const text = (selector) => page.run(`document.querySelector(${JSON.stringify(selector)})?.textContent || ''`);
  const count = (selector) => page.run(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
  const row = (name) => `#dialog li[data-member="${name}"]`;
  const dialogOpen = () => page.until('document.getElementById("dialog").open', 'dialog');
  /** The plan under the levels has been worked out. */
  const planned = async () => {
    await page.until('document.getElementById("dialog").open && !/^(Working|Calculando)/.test(document.getElementById("missing")?.textContent || "")', 'plan');
    await sleep(60);
  };
  const choose = async (selector, value) => {
    await page.run(`(() => { const s = document.querySelector(${JSON.stringify(selector)}); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await planned();
  };
  const levels = () => page.run(`[...document.querySelectorAll('#dialog #levels > li')].map(l => [...l.querySelectorAll('li[data-member]')].map(m => m.dataset.member))`);
  const disabled = () => page.run('document.getElementById("confirm").disabled');
  const login = async (lang = 'en', theme = 'light') => {
    await page.go('about:blank');
    await page.go(ui);
    await page.run(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem("rs-lang", "${lang}"); localStorage.setItem("rs-theme", "${theme}")`);
    await page.go('about:blank');
    await page.go(ui);
    await page.run(`document.getElementById('key').value = ${JSON.stringify(MGMT_KEY)}; document.querySelector('#login button').click()`);
    await page.until('document.querySelector(".studio")', 'graph');
    await page.idle();
  };
  const select = async (name) => {
    await page.press('Escape');
    await page.tap('#zoom-fit');
    await sleep(400);
    await page.tap(`${node(name)} .node-main`);
    await page.until(`document.querySelector('#inspector h2')?.textContent === '${name}'`, `${name} selected`);
  };
  const order = async (name) => {
    await select(name);
    await page.tap('#inspector .act-levels');
    await planned();
  };
  /** The pointer off the cards, so that none is highlighted in a picture. */
  const rest = () => page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
  const stageOrder = async () => {
    await page.tap('#confirm');
    await page.until('document.getElementById("review")', 'staged');
    await page.idle();
  };
  const apply = async (shot) => {
    await page.tap('#review');
    await dialogOpen();
    const shown = await text('#dialog');
    if (shot) await page.screen(path.join(shots, shot));
    await page.tap('#confirm');
    await page.until('!document.getElementById("review") && !document.body.hasAttribute("aria-busy")', 'save');
    await sleep(700);
    return shown;
  };

  let proxy = await start(config());
  const failing = async (answers, model, n = 2) => {
    for (const [name, status] of Object.entries(answers)) proxy.fake.answers.set(name, status);
    const got = await proxy.chat(model, n);
    proxy.fake.answers.clear();
    return got;
  };
  try {
    await page.size(1440, 900);
    await login();
    const host = (await proxy.api('/v8/management/config.yaml')).headers.get('x-cpa-version') || '';
    const original = read();

    await select('resilient');
    const flat = await text('#inspector .order');
    await page.screen(path.join(shots, 'order-none-en-light.png'));
    await page.tap(`${node('resilient')} .node-menu`);
    await page.until('document.querySelector("#menu:popover-open")', 'menu');
    const inMenu = await text('#menu [data-action="levels"]');
    await page.press('Escape');
    check('a router shows its backup order, and offers it from its card', () => {
      assert.match(flat, /Backup order.*No backup: all members take turns\..*Add a backup…/s);
      assert.equal(inMenu, 'Backup order…');
    });

    await order('resilient');
    const start0 = { levels: await levels(), off: await disabled(), why: await text('#missing') };
    await choose(`${row('fake-gemini')} select.place`, 'new');
    const two = { levels: await levels(), off: await disabled(), plan: await text('#plan'), when: await text('#dialog .behaviour'), affinity: await count('#affinity-note') };
    await page.screen(path.join(shots, 'order-dialog-en-light.png'));
    check('the editor lists the levels and cannot be confirmed until something changes', () => {
      assert.deepEqual(start0, { levels: [['fake-claude', 'fake-gemini']], off: true, why: 'Nothing to change yet: move a member or add a backup.' });
      assert.deepEqual(two.levels, [['fake-claude'], ['fake-gemini']]);
      assert.equal(two.off, false);
    });
    check('it says in plain words what will be created and when the backup takes over', () => {
      assert.match(two.plan, /New routing group “routers-backup” \(priority -1\): a provider entry that is this proxy calling itself/);
      assert.match(two.plan, /fake-gemini moves from group: hub to group: routers-backup\./);
      assert.match(two.when, /429.*5xx.*disabled account.*400, 413, 422.*No backup is tried/s);
      assert.equal(two.affinity, 0);
    });

    await stageOrder();
    const staged = {
      file: read() === original,
      meta: await text(`${node('resilient')} .node-meta`),
      tags: await page.run('[...document.querySelectorAll(".world .tag")].map(t => t.textContent)'),
      removed: await count('.world .pending-removed, .world path.edge.removed'),
      drawn: await page.run(INSPECT),
    };
    await rest();
    await sleep(300);
    await page.screen(path.join(shots, 'order-staged-en-light.png'));
    check('staged: nothing saved, the card says it has a backup and the line says which', () => {
      assert.ok(staged.file);
      assert.match(staged.meta, /1 backup/);
      assert.ok(staged.tags.some((t) => /backup 1/i.test(t)), staged.tags.join());
      assert.equal(staged.removed, 0, 'a moved member is not drawn as removed');
      clean(staged.drawn, 'staged order');
    });

    const review = await apply('order-review-en-light.png');
    const saved = read();
    check('the review says the order in words above the diff, without keys', () => {
      assert.match(review, /First choice: fake-claude.*Backup 1: fake-gemini/s);
      assert.match(review, /New routing group “routers-backup”/);
      assert.ok(!review.includes(CLIENT_KEY), 'client key shown');
      for (const comment of ['# daily', '# - name: fake-reserve', '#   alias: resilient']) assert.ok(saved.includes(comment), comment);
    });

    const calm = await proxy.chat('resilient', 4);
    const shared = set(await proxy.chat('other', 6));
    check('real requests: the first choice answers, and the other router in the group is untouched', () => {
      assert.deepEqual(set(calm), ['claude-demo']);
      assert.deepEqual(shared, ['codex-demo', 'claude-demo'].sort());
    });
    const moved = {};
    for (const status of [429, 500, 503, 401, 402, 403, 404]) moved[status] = set(await failing({ 'claude-demo': status }, 'resilient'));
    const bad = {};
    for (const status of [400, 413, 422]) bad[status] = set(await failing({ 'claude-demo': status }, 'resilient', 1));
    check('real requests: a rate limit, server error or refused account goes to the backup', () => {
      for (const [status, got] of Object.entries(moved)) assert.deepEqual(got, ['gemini-demo'], status);
    });
    check('real requests: a bad request does not', () => {
      for (const [status, got] of Object.entries(bad)) assert.deepEqual(got, [`HTTP ${status}`], status);
    });

    // A third level, then reordered by touch on a phone.
    await page.size(390, 844);
    await login('es', 'dark');
    await page.tap('#tab-list');
    await page.tap('#routers details[data-router="resilient"] > summary');
    const badge = await text('#routers details[data-router="resilient"] > summary');
    await page.tap('#routers details[data-router="resilient"] .act-levels');
    await planned();
    const before = await levels();
    await choose('#add-backup', 'fake-codex');
    await page.tap('#add-level');
    await planned();
    const three = await levels();
    await page.tap('#dialog #levels > li:nth-child(3) .act-up');
    await planned();
    const raised = await levels();
    const fits = await page.run(`(() => { const d = document.getElementById('dialog'); return [d.scrollWidth <= d.clientWidth + 1, document.documentElement.scrollWidth <= innerWidth + 1]; })()`);
    const small = await page.run(`[...document.querySelectorAll('#dialog #levels button, #dialog #levels select')].filter(b => !b.hidden && b.getBoundingClientRect().height < 34).map(b => b.className)`);
    await page.screen(path.join(shots, 'order-phone-es-dark.png'));
    const spanish = await text('#dialog');
    check('list view, phone, Spanish: a backup is added and raised with buttons', () => {
      assert.match(badge, /1 respaldo/);
      assert.deepEqual(before, [['fake-claude'], ['fake-gemini']]);
      assert.deepEqual(three, [['fake-claude'], ['fake-gemini'], ['fake-codex']]);
      assert.deepEqual(raised, [['fake-claude'], ['fake-codex'], ['fake-gemini']]);
      assert.match(spanish, /Primera opción.*Respaldo 1.*Respaldo 2.*Qué va a cambiar/s);
      assert.deepEqual(fits, [true, true]);
      assert.deepEqual(small, []);
    });
    await stageOrder();
    await apply();
    const second = set(await failing({ 'claude-demo': 500 }, 'resilient'));
    const third = set(await failing({ 'claude-demo': 500, 'codex-demo': 500 }, 'resilient'));
    check('real requests: the new order is followed level by level', () => {
      assert.deepEqual(second, ['codex-demo']);
      assert.deepEqual(third, ['gemini-demo']);
    });

    // Back to no backup, from the graph.
    await page.size(1440, 900);
    await login();
    await order('resilient');
    await page.tap('#no-backup');
    await planned();
    const flattened = await levels();
    await stageOrder();
    await apply();
    const all = set(await proxy.chat('resilient', 9));
    const meta = await text(`${node('resilient')} .node-meta`);
    check('no backup again: everyone takes turns, comments kept', () => {
      assert.equal(flattened.length, 1);
      assert.deepEqual(all, ['claude-demo', 'codex-demo', 'gemini-demo']);
      assert.doesNotMatch(meta, /backup/);
      for (const comment of ['# daily', '# - name: fake-reserve']) assert.ok(read().includes(comment), comment);
    });

    // A router that is one login model gets a backup without being touched.
    await order('router-kimi');
    await choose('#add-backup', 'fake-gemini');
    await page.tap('#add-level');
    await planned();
    await stageOrder();
    await apply();
    const own = set(await proxy.chat('router-kimi', 3));
    const limited = set(await failing({ 'k2.5': 429 }, 'router-kimi'));
    const files = (await (await proxy.api('/v0/management/auth-files')).json()).files;
    const toggle = (off) => proxy.api('/v0/management/auth-files/status', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: files[0].name, disabled: off }) });
    await toggle(true);
    await sleep(1200);
    const off = set(await proxy.chat('router-kimi', 3));
    await toggle(false);
    check('real requests: a login first choice, its backup on a rate limit or a disabled account', () => {
      assert.match(read(), /# the login's own router name\n\s*- name: kimi-k2\.5\n\s*alias: router-kimi/);
      assert.deepEqual(own, ['k2.5']);
      assert.deepEqual(limited, ['gemini-demo']);
      assert.deepEqual(off, ['gemini-demo']);
    });

    // Renamed and reordered in one batch: the review still says what moves.
    await login();
    await select('other');
    await page.tap('#inspector .act-rename');
    await dialogOpen();
    await page.run(`(() => { const i = document.getElementById('rename-to'); i.value = 'second'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await page.tap('#confirm');
    await page.until('document.getElementById("review")', 'staged');
    await page.idle();
    await order('second');
    await choose(`${row('fake-codex')} select.place`, 'new');
    await stageOrder();
    await page.tap('#review');
    await dialogOpen();
    const renamed = await text('#order-review');
    await page.tap('#cancel');
    await page.tap('#discard');
    await page.idle();
    check('the review of a renamed router says what moves, not that everything is new', () => {
      assert.match(renamed, /Backup order of second/);
      assert.match(renamed, /fake-codex moves from group: hub to /);
      assert.doesNotMatch(renamed, /is added/);
    });

    // A backup that leads back to the router is announced before it is staged.
    await login();
    await order('resilient');
    await choose('#add-backup', 'other');
    await page.tap('#add-level');
    await planned();
    const nested = await count('#dialog #loop-warning');
    await page.tap('#cancel');
    check('a backup without a loop is not announced as one', () => assert.equal(nested, 0));
  } finally {
    await page.go('about:blank').catch(() => {});
    await proxy.stop();
  }

  // Session affinity, and a config that already had priority tiers.
  proxy = await start((full) => config({ affinity: true })(full)
    .replace(entry('fake-gemini', 'resilient'), '')
    .replace('    - name: fake-anthropic', `    - name: spare
      priority: -3 # last resort
      base-url: http://127.0.0.1:${PORT}/v1
      keys:
        - api-key: ${CLIENT_KEY}
      models:
${entry('fake-gemini', 'resilient')}${entry('resilient', 'loops-back')}    - name: fake-anthropic`));
  try {
    await page.size(1440, 900);
    await login();
    await order('resilient');
    const found = await levels();
    const untouched = await disabled();
    const note = await text('#affinity-note');
    await choose('#add-backup', 'loops-back');
    await page.tap('#add-level');
    await planned();
    const warned = await text('#dialog #loop-warning');
    await page.screen(path.join(shots, 'order-affinity-loop-en-light.png'));
    await page.tap('#cancel');
    check('existing priority tiers are read as levels, affinity is explained and a loop announced', () => {
      assert.deepEqual(found, [['fake-claude'], ['fake-gemini']]);
      assert.equal(untouched, true);
      assert.match(note, /stays there after the first choice recovers, until it has been idle for 30m/);
      assert.match(warned, /loops-back already leads back to resilient/);
    });

    const ask = async (session) => {
      const res = await proxy.api('/v1/chat/completions', { key: CLIENT_KEY, method: 'POST', headers: { 'x-session-id': session }, body: JSON.stringify({ model: 'resilient', messages: [{ role: 'user', content: session }] }) });
      return (await res.json()).choices?.[0]?.message.content || `HTTP ${res.status}`;
    };
    proxy.fake.answers.set('claude-demo', 500);
    const failed = await ask('one');
    proxy.fake.answers.clear();
    const stays = [await ask('one'), await ask('one')];
    const fresh = await ask('two');
    check('real requests with affinity: the conversation stays on the backup, a new one does not', () => {
      assert.equal(failed, 'gemini-demo');
      assert.deepEqual(stays, ['gemini-demo', 'gemini-demo']);
      assert.equal(fresh, 'claude-demo');
    });
  } finally {
    await page.go('about:blank').catch(() => {});
    await proxy.stop();
  }
}
