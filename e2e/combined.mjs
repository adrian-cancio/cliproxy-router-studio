// Every feature at once, in one config: a backup order over a login that is cooling
// down, live traffic on, and the Test button. Fake logins and a fake upstream only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { BASE, CLIENT_KEY, CONFIG, DIR, MGMT_KEY, sleep, start } from './harness.mjs';
import { INSPECT, clean } from './layout.mjs';

/** Refuses the account whose token says so; answers anything else with the model. */
async function fakeProvider() {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const refused = (req.headers.authorization || '').includes('fake-403');
      let model = '';
      try { model = JSON.parse(body).model; } catch { /* not a chat request */ }
      res.writeHead(refused ? 403 : 200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(refused ? { error: { message: 'fake refusal' } } : {
        id: 'demo', object: 'chat.completion', created: 0, model,
        choices: [{ index: 0, message: { role: 'assistant', content: model }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, stop: () => { server.closeAllConnections(); server.close(); } };
}

/** One refused login first, a provider model behind it, and a second router that
    shares the routing group, so that reordering has to move entries. */
export function combinedConfig(upstream) {
  return (full) => {
    const dir = path.join(DIR, 'combined-auth');
    fs.mkdirSync(dir, { recursive: true });
    const account = (name, type, token, extra = {}) => fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({
      type, email: `${name}@example.invalid`, access_token: token, refresh_token: token, expired: '2099-01-01T00:00:00Z', ...extra,
    }));
    // Accounts that reach the fake upstream skip the dead proxy below.
    account('kimi-refused', 'kimi', 'fake-403', { base_url: `${upstream}/kimi`, proxy_url: 'direct' });
    // A login's own priority: the backup order reads it from the list live status reads.
    account('claude-demo', 'claude', 'fake-ok', { priority: 5 });
    const head = full.slice(0, full.indexOf('oauth:'));
    const plugins = full.slice(full.indexOf('plugins:'), full.indexOf('api-keys:\n  openai'))
      .replace('    router-studio:\n      enabled: true\n', '    router-studio:\n      enabled: true\n      traffic: true\n');
    const alias = (channel, name, as) => `    ${channel}:\n      - name: ${name}\n        alias: ${as}\n        fork: true\n`;
    const group = (name, base, key, members, extra = '') => `    - name: ${name}
${extra}      base-url: ${base}
      keys:
        - api-key: ${key}
          proxy-url: direct
      models:
${members.map(([n, a]) => `        - name: ${n}\n          alias: ${a}`).join('\n')}
`;
    return `${head}oauth:
  auth-dir: ${dir}
  model-alias:
${alias('kimi', 'kimi-k2.5', 'team-kimi')}${alias('claude', 'claude-sonnet-4-5-20250929', 'team-claude')}
requests:
  proxy-url: http://127.0.0.1:1

${plugins}api-keys:
  openai-compatibility:
${group('fake-openai', `${upstream}/compat`, 'demo-upstream-key', [['codex-demo', 'fake-codex'], ['fast-demo', 'fake-fast'], ['spare-demo', 'fake-spare']])}${group('hub', `${BASE}/v1`, CLIENT_KEY, [['team-kimi', 'team-all'], ['fake-codex', 'daily'], ['fake-fast', 'daily'], ['team-claude', 'daily']])}${group('hub-backup', `${BASE}/v1`, CLIENT_KEY, [['fake-codex', 'team-all']], '      priority: -1\n')}# end of the demo file
`;
  };
}

/** Runs in the page: controls and text that are cut, on top of each other or against
    the edge of the screen. Only what is in front: an open dialog, else the page. */
export const CONTROLS = `(() => {
  const out = { offscreen: [], clipped: [], overlapping: [], sideways: [], twice: [], under: [], seen: 0 };
  const shown = el => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && el.checkVisibility({ checkVisibilityCSS: true, contentVisibilityAuto: true });
  };
  const name = el => (el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + el.className) + ' "' + (el.getAttribute('aria-label') || el.textContent).trim().slice(0, 40) + '"';
  const dialog = document.querySelector('dialog[open]');
  const roots = dialog ? [dialog] : [...document.querySelectorAll('header, #message, #traffic, #bar, .canvas-tools, .arrangement, .legend, .studio > .panel, body:not(.graph-mode) #app')].filter(shown);
  // A sheet on a phone covers what is under it.
  const sheet = !dialog && innerWidth < 900 && roots.find(r => r.matches('.studio > .panel'));
  const front = sheet ? roots.filter(r => r === sheet || r.matches('header, #traffic, #bar')) : roots;
  const controls = [];
  for (const root of front) {
    const box = root.getBoundingClientRect();
    for (const el of root.querySelectorAll('button, select, input, summary, .badge, h1, h2, h3, p, li, label, .traffic-note, .live-state, span')) {
      if (!shown(el) || el.closest('pre, .world')) continue;
      const r = el.getBoundingClientRect();
      out.seen++;
      const edge = el.matches('button, select, input, summary') ? 4 : 1;
      if (r.left < edge - 0.5 || r.right > innerWidth - edge + 0.5 || r.left < box.left - 0.5 || r.right > box.right + 0.5) out.offscreen.push(name(el));
      const style = getComputedStyle(el);
      if (el.matches('button, summary, .badge') && el.scrollWidth > el.clientWidth + 1 && style.display !== 'inline') out.clipped.push(name(el));
      if (el.matches('button, select, input, summary')) controls.push(el);
    }
    if (root.scrollWidth > root.clientWidth + 1 && getComputedStyle(root).overflowX !== 'visible') out.sideways.push(name(root).slice(0, 80));
  }
  // Scrolled away is not on top of anything: compare only what is inside its scroller.
  const inView = el => {
    const r = el.getBoundingClientRect();
    for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
      const s = getComputedStyle(up);
      if (s.overflowY === 'visible') continue;
      const c = up.getBoundingClientRect();
      if (r.bottom <= c.top + 1 || r.top >= c.bottom - 1) return false;
    }
    return true;
  };
  const boxes = controls.filter(inView).map(el => [el, el.getBoundingClientRect()]);
  boxes.forEach(([a, r], i) => boxes.slice(i + 1).forEach(([b, s]) => {
    if (a.contains(b) || b.contains(a)) return;
    if (r.left < s.right - 1 && s.left < r.right - 1 && r.top < s.bottom - 1 && s.top < r.bottom - 1) out.overlapping.push(name(a) + ' / ' + name(b));
  }));
  // One button per action: the same words for the same thing only once.
  const actions = new Map();
  for (const el of controls.filter(c => c.matches('button'))) {
    const holder = el.closest('li[data-member], li[data-parent], li[data-item], li[data-account], details.router, .card, section, header, #traffic, #bar, .canvas-tools, form');
    const key = (el.getAttribute('aria-label') || el.textContent).trim();
    const seen = actions.get(holder) || new Set();
    if (seen.has(key)) out.twice.push(name(el));
    actions.set(holder, seen.add(key));
  }
  // The canvas tools float over the graph: they must not start on top of its headings.
  if (!dialog && !sheet) {
    for (const head of document.querySelectorAll('.world .column-head')) {
      const r = head.getBoundingClientRect();
      for (const tool of document.querySelectorAll('.canvas-tools button')) {
        const s = tool.getBoundingClientRect();
        if (shown(tool) && r.left < s.right - 1 && s.left < r.right - 1 && r.top < s.bottom - 1 && s.top < r.bottom - 1) out.under.push(head.textContent + ' under ' + name(tool));
      }
    }
  }
  if (document.documentElement.scrollWidth > innerWidth) out.sideways.push('page ' + document.documentElement.scrollWidth);
  return out;
})()`;

const tidy = (found, where) => {
  assert.ok(found.seen > 0, where);
  for (const kind of ['offscreen', 'clipped', 'overlapping', 'sideways', 'twice', 'under']) assert.deepEqual(found[kind].slice(0, 6), [], `${where}: ${kind}`);
};

export async function combinedChecks({ page, check, shots }) {
  const ui = `${BASE}/v0/resource/plugins/router-studio/ui`;
  const upstream = await fakeProvider();
  const proxy = await start(combinedConfig(upstream.url));
  const soFar = page.errors.length;
  const q = JSON.stringify;
  const text = (selector) => page.run(`[...document.querySelectorAll(${q(selector)})].map(e => e.textContent.replace(/\\s+/g, ' ').trim()).join(' | ')`);
  const open = async (width, { lang = 'en', theme = 'light', view = 'graph', counting = true } = {}) => {
    await page.size(width, width < 600 ? 844 : 900);
    await page.go('about:blank');
    await page.go(ui);
    await page.run(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('rs-lang', '${lang}'); localStorage.setItem('rs-theme', '${theme}'); localStorage.setItem('rs-view', '${view}')`);
    await page.go('about:blank');
    await page.go(ui);
    await page.run(`document.getElementById('key').value = ${q(MGMT_KEY)}; document.querySelector('#login button').click()`);
    await page.until('!document.getElementById("app").hidden', 'app');
    await page.idle();
    if (counting) await page.until('/calls|llamadas/.test(document.getElementById("traffic-state")?.textContent)', 'counts');
    await sleep(300);
  };
  /** What each router connection says, keyed by "router>member". */
  const drawn = () => page.run(`(() => {
    const out = {};
    for (const p of document.querySelectorAll('.world path.edge[data-edge^="e:"]')) {
      const id = p.dataset.edge;
      const tag = document.querySelector('.world .tag[data-of="' + CSS.escape(id) + '"]');
      out[id.slice(2).split('|').slice(0, 2).join('>')] = { calls: Number(p.dataset.calls || 0), backup: p.classList.contains('backup'),
        text: tag ? [...tag.querySelectorAll('text')].map(t => t.textContent).join(' / ') : '' };
    }
    return out;
  })()`);
  const counted = async () => {
    const report = await (await proxy.api('/v0/management/router-studio/traffic', { method: 'POST', body: '{}' })).json();
    return (alias, model) => report.rows.filter((r) => r.alias === alias && r.model === model).reduce((n, r) => n + r.ok + r.failed, 0);
  };
  const node = (id) => `.world .node[data-node="${id}"] .node-main`;
  const select = async (id) => {
    await page.click(node(id));
    await page.idle();
    await sleep(150);
  };
  const shot = (file) => page.screen(path.join(shots, file));
  const rest = () => page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
  const dialogOpen = () => page.until('document.getElementById("dialog").open', 'dialog');
  const closeDialog = async () => { await page.press('Escape'); await page.until('!document.getElementById("dialog").open', 'closed'); };
  const planned = async () => {
    await page.until('document.getElementById("dialog").open && !/^(Working|Calculando)/.test(document.getElementById("missing")?.textContent || "")', 'plan');
    await sleep(80);
  };

  const apply = async () => {
    await page.tap('#review');
    await dialogOpen();
    const shown = await text('#dialog');
    const fits = await page.run(CONTROLS);
    await page.tap('#confirm');
    await page.until('!document.getElementById("review") && !document.body.hasAttribute("aria-busy")', 'saved');
    await sleep(700);
    return { shown, fits };
  };

  try {
    const answers = await proxy.chat('team-all', 3);
    for (let i = 0; i < 100 && (await counted())('team-all', 'fake-codex') < 3; i++) await sleep(100);
    check('all on: the refused first choice hands every request to the backup', () => assert.deepEqual(answers, ['codex-demo', 'codex-demo', 'codex-demo']));

    await open(1440);
    await select('r:team-all');
    await page.click('#zoom-fit');
    await sleep(300);
    const levels = await text('#inspector .order .level');
    const card = await text('.world .node[data-node="p:login:kimi"] .node-live');
    const before = await drawn();
    check('all on: the graph shows the order, the cooling login and both attempts together', () => {
      assert.match(levels, /First choice\s*team-kimi.*Backup 1\s*fake-codex/);
      assert.match(card, /cooling/);
      assert.ok(before['team-all>team-kimi'].calls >= 1 && /failed/.test(before['team-all>team-kimi'].text), q(before['team-all>team-kimi']));
      assert.ok(before['team-all>fake-codex'].calls >= 3 && before['team-all>fake-codex'].backup, q(before['team-all>fake-codex']));
      assert.match(before['team-all>fake-codex'].text, /backup 1 · \d+% · \d+ calls/);
    });
    await rest();
    await shot('all-on-graph-en-light.png');
    const wide = { graph: await page.run(INSPECT), controls: await page.run(CONTROLS) };
    check('all on: desktop graph, top bar, strip and side panels have nothing cut or piled up', () => {
      clean(wide.graph, 'all on, 1440');
      tidy(wide.controls, 'all on, 1440');
    });

    // A test is a real request: live traffic counts it like any other.
    const were = (await counted())('team-all', 'fake-codex');
    await page.tap('#inspector .act-test');
    await dialogOpen();
    await page.tap('#probe-send');
    await page.until('["ok","fail"].includes(document.getElementById("probe-result").dataset.state)', 'outcome');
    const outcome = await page.run('document.getElementById("probe-result").dataset.state');
    const said = await page.run(CONTROLS);
    await closeDialog();
    for (let i = 0; i < 100 && (await counted())('team-all', 'fake-codex') <= were; i++) await sleep(100);
    const now = (await counted())('team-all', 'fake-codex');
    await page.until(`Number(document.querySelector('.world path.edge[data-edge^="e:team-all|fake-codex|"]')?.dataset.calls) > ${before['team-all>fake-codex'].calls}`, 'the test on the graph');
    check('all on: a Test request is answered by the backup and counted by live traffic', () => {
      assert.equal(outcome, 'ok');
      assert.equal(now, were + 1);
      tidy(said, 'test dialog, 1440');
    });

    // Swapping the levels moves entries between groups, since another router shares one.
    const running = await drawn();
    await page.tap('#inspector .act-levels');
    await planned();
    await page.tap('#dialog #levels > li[data-level="1"] .act-up');
    await planned();
    const editor = await page.run(CONTROLS);
    await shot('all-on-order-dialog-en-light.png');
    await page.tap('#confirm');
    await page.until('document.getElementById("review")', 'staged');
    await page.idle();
    await sleep(400);
    const staged = await drawn();
    const unplaced = await text('#traffic summary');
    check('all on: a staged backup order keeps the running counts on the connections it moves', () => {
      tidy(editor, 'backup order dialog, 1440');
      for (const edge of ['team-all>team-kimi', 'team-all>fake-codex']) assert.equal(staged[edge].calls, running[edge].calls, `${edge}: ${q(staged[edge])}`);
      assert.doesNotMatch(unplaced, /on no line/);
    });
    const piled = { graph: await page.run(INSPECT), controls: await page.run(CONTROLS) };
    await rest();
    await shot('all-on-staged-en-light.png');
    check('all on: with a change staged over live numbers the desktop page stays tidy', () => {
      clean(piled.graph, 'staged, 1440');
      tidy(piled.controls, 'staged, 1440');
    });
    // The same staged change on a phone, with the message, the strip and the bar.
    await page.size(390, 844);
    await sleep(500);
    const phone = { graph: await page.run(INSPECT), controls: await page.run(CONTROLS) };
    await shot('all-on-phone-staged-en-light.png');
    await page.size(1440, 900);
    await sleep(500);
    check('all on: the staged change fits a phone too', () => {
      clean(phone.graph, 'staged, 390');
      tidy(phone.controls, 'staged, 390');
    });

    // Test calls a name; moving a member between levels does not make it unsaved.
    await select('r:team-all');
    await page.click('#inspector .act-member-test[aria-label$="fake-codex"]');
    await dialogOpen();
    const sendable = await page.run('!!document.getElementById("probe-send")');
    const why = await text('#dialog');
    await closeDialog();
    check('all on: a member that a staged order only moves can still be tested', () => assert.ok(sendable, why));

    const found = [];
    const look = async (where, graph = false) => {
      found.push([where, await page.run(CONTROLS), graph ? await page.run(INSPECT) : null]);
    };
    // A narrow desktop window has the narrowest side panels.
    await open(960, { lang: 'es' });
    await select('r:team-all');
    await look('960 es graph', true);
    await shot('all-on-graph-960-es-light.png');
    await open(1440, { lang: 'es', view: 'list' });
    await page.run('document.querySelectorAll("#routers details.router").forEach(d => { d.open = true; })');
    await sleep(150);
    await look('1440 es list');
    const levelled = await text('#routers details.router[data-router="team-all"] > ul.members > li[data-member="fake-codex"] > .row .badge.backup');
    check('all on: the list names a member\'s backup level like the graph does', () => assert.match(levelled, /^Respaldo 1/));
    const ranked = await text('#routers li[data-member="claude-sonnet-4-5-20250929"] > .row');
    check('all on: a login\'s own priority is read alongside its live status', () => assert.match(ranked, /Prioridad 5/));
    const listed = await text('#live-status li[data-channel="kimi"]');
    check('all on: the list view shows the same live status as the graph', () => assert.match(listed, /kimi.*✓.*◷/));
    await page.shot(path.join(shots, 'all-on-list-es-light.png'));

    for (const [lang, theme] of [['es', 'dark'], ['en', 'light']]) {
      await open(390, { lang, theme });
      await look(`390 ${lang} graph`, true);
      await shot(`all-on-phone-graph-${lang}-${theme}.png`);
      await select('r:team-all');
      await look(`390 ${lang} details`);
      const seen = await page.run(`(() => {
        const card = document.querySelector('.world .node.selected').getBoundingClientRect();
        const tools = document.querySelector('.canvas-tools').getBoundingClientRect();
        const sheet = document.getElementById('inspector').getBoundingClientRect();
        return [Math.round(sheet.top - tools.bottom), Math.round(card.top - tools.bottom), Math.round(sheet.top - card.bottom)];
      })()`);
      check(`all on: with the details open on a phone the selection shows between the tools and the sheet (${lang})`, () => assert.ok(seen[1] >= -2 && seen[2] >= -2, `free, above, below: ${seen}`));
      await shot(`all-on-phone-details-${lang}-${theme}.png`);
      await page.click('#inspector .act-levels');
      await planned();
      await look(`390 ${lang} backup order`);
      await shot(`all-on-phone-order-${lang}-${theme}.png`);
      await closeDialog();
      await page.click('#inspector .act-test');
      await dialogOpen();
      await look(`390 ${lang} test`);
      await closeDialog();
      await page.click('#inspector .sheet-close');
      await page.idle();
      await look(`390 ${lang} graph with a selection`, true);
      await shot(`all-on-phone-selected-${lang}-${theme}.png`);
      await page.tap('.node.router[data-router="team-all"] .node-menu');
      await page.until('document.querySelector("#menu:popover-open")', 'menu');
      const menu = await page.run('[...document.querySelectorAll("#menu [data-action]")].map(b => b.dataset.action)');
      check(`all on: a router menu holds Test and Backup order (${lang})`, () => {
        assert.equal(menu.filter((a) => a === 'test').length, 1, menu.join());
        assert.equal(menu.filter((a) => a === 'levels').length, 1, menu.join());
      });
      await shot(`all-on-phone-menu-${lang}-${theme}.png`);
      await page.press('Escape');
      await open(390, { lang, theme, view: 'list' });
      await page.run('document.querySelectorAll("#routers details.router").forEach(d => { d.open = true; })');
      await sleep(150);
      await look(`390 ${lang} list`);
      await page.shot(path.join(shots, `all-on-phone-list-${lang}-${theme}.png`));
    }
    for (const [width, lang] of [[1440, 'en'], [390, 'es']]) {
      await open(width, { lang });
      await page.click('#arrange-combined');
      await sleep(300);
      await look(`${width} ${lang} combined layout`, true);
      await shot(`all-on-combined-${width}-${lang}.png`);
    }
    // The legend grew an entry per feature that draws something.
    for (const width of [1440, 960, 390]) {
      await open(width, { lang: 'es' });
      await page.click('.legend summary');
      await sleep(200);
      await look(`${width} es legend`);
      const [top, bottom] = await page.run(`(() => {
        const box = s => document.querySelector(s).getBoundingClientRect();
        return [Math.round(box('.legend').top - box('.canvas-tools').bottom), Math.round(box('#canvas').bottom - box('.legend').bottom)];
      })()`);
      check(`all on: the open legend stays inside the canvas, below the tools (${width})`, () => assert.ok(top >= -1 && bottom >= -1, `${top}, ${bottom}`));
      await shot(`all-on-legend-${width}.png`);
      await page.click('.legend summary');
    }
    check('all on: at phone and narrow widths nothing is cut, overlapping or against the edge', () => {
      const bad = found.flatMap(([where, controls, graph]) => [
        ...['offscreen', 'clipped', 'overlapping', 'sideways', 'twice', 'under'].flatMap((kind) => controls[kind].slice(0, 4).map((x) => `${where} ${kind}: ${x}`)),
        ...['sharedEnds', 'overlapping', 'overflow', 'covered'].flatMap((kind) => (graph?.[kind] || []).slice(0, 4).map((x) => `${where} graph ${kind}: ${x}`)),
      ]);
      assert.deepEqual(bad, []);
    });

    // Last, because it moves a member into the place that failed.
    await open(1440);
    await select('r:team-all');
    await page.tap('#inspector .act-levels');
    await planned();
    await page.tap('#dialog #levels > li[data-level="1"] .act-up');
    await planned();
    const warned = await text('#dialog .behaviour');
    check('all on: the order dialog says saving makes the proxy forget what failed', () => assert.match(warned, /Apply saves twice so that the proxy forgets the failure/));
    await page.tap('#confirm');
    await page.until('document.getElementById("review")', 'staged');
    await page.idle();
    const review = await apply();
    await page.until('/on no line/.test(document.querySelector("#traffic summary")?.textContent)', 'earlier calls');
    const moved = await drawn();
    check('all on: the applied order is reviewed in words and earlier calls leave the moved lines', () => {
      assert.match(review.shown, /Backup order of team-all.*First choice: fake-codex.*Backup 1: team-kimi/);
      tidy(review.fits, 'review, 1440');
      assert.equal(moved['team-all>fake-codex'].calls, 0, q(moved['team-all>fake-codex']));
    });
    const swapped = await proxy.chat('team-all', 2);
    check('all on: right after the change the new first choice answers from the place that failed', () => {
      assert.deepEqual(swapped, ['codex-demo', 'codex-demo']);
      assert.doesNotMatch(fs.readFileSync(CONFIG, 'utf8'), /disable-cooling/);
    });

    await page.tap('#traffic-off');
    await page.until('document.getElementById("review")', 'staged off');
    await page.idle();
    await apply();
    await page.until('!document.getElementById("traffic-ask").hidden', 'off');
    const off = await proxy.api('/v0/management/plugins');
    const usage = (await off.json()).plugins.find((p) => p.id === 'router-studio');
    check('all on: switching traffic off keeps the backup order and the other features', () => {
      assert.match(fs.readFileSync(CONFIG, 'utf8'), /traffic: false/);
      assert.ok(usage.registered, q(usage));
      assert.match(fs.readFileSync(CONFIG, 'utf8'), /hub-backup/);
    });
    // With traffic off the top bar carries its switch too.
    const bars = [];
    for (const [width, lang] of [[1440, 'es'], [960, 'es'], [390, 'es'], [390, 'en']]) {
      for (const view of ['graph', 'list']) {
        await open(width, { lang, view, counting: false });
        bars.push([`${width} ${lang} ${view}`, await page.run(CONTROLS)]);
        if (width === 390 && view === 'graph') await shot(`traffic-off-phone-${lang}.png`);
      }
    }
    check('all on: the top bar with the traffic switch fits every width', () => {
      for (const [where, controls] of bars) tidy(controls, where);
    });

    check('all on: no script errors with every feature running', () => {
      assert.deepEqual(page.errors.slice(soFar).filter((e) => !/favicon/.test(e)), []);
    });
  } finally {
    await page.go('about:blank');
    await proxy.stop();
    upstream.stop();
  }
}
