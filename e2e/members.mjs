// The reported case: a router that is one login alias, listed by two top routers. Its
// model is replaced, a second one is refused with a reason, the last one is removed
// and given back, and a name that nothing defines becomes a router.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { INSPECT, clean } from './layout.mjs';
import { BASE, CLIENT_KEY, CONFIG, DIR, MGMT_KEY, PORT, sleep, start } from './harness.mjs';

const entry = (name, alias) => `        - name: ${name}\n          alias: ${alias}\n`;

function config(full) {
  const settings = full.slice(full.indexOf('routing:'), full.indexOf('api-keys:\n  openai'));
  const providers = full.slice(full.indexOf('    - name: fake-anthropic'));
  return `${full.slice(0, full.indexOf('oauth:'))}oauth:
  auth-dir: ${path.join(DIR, 'auth')}
  model-alias:
    kimi:
      # the only one
      - name: kimi-k2.5
        alias: core-router-kimi
        fork: true
        force-mapping: true

${settings}api-keys:
  openai-compatibility:
    - name: hub
      base-url: http://127.0.0.1:${PORT}/v1
      keys:
        - api-key: ${CLIENT_KEY}
      models:
${entry('core-router-kimi', 'top-a')}${entry('fake-claude', 'top-a')}${entry('core-router-kimi', 'top-b')}${entry('nowhere', 'top-b')}${providers}`;
}

export async function memberChecks({ page, check, shots }) {
  const ui = `${BASE}/v0/resource/plugins/router-studio/ui`;
  const read = () => fs.readFileSync(CONFIG, 'utf8');
  const set = (list) => [...new Set(list)].sort();
  const proxy = await start(config);
  const host = (await proxy.api('/v8/management/config.yaml')).headers.get('x-cpa-version') || '';
  const node = (name) => `.world .node[data-node="r:${name}"]`;
  const has = (selector) => page.run(`!!document.querySelector(${JSON.stringify(selector)})`);
  const text = (selector) => page.run(`document.querySelector(${JSON.stringify(selector)})?.textContent || ''`);
  const dialogOpen = () => page.until('document.getElementById("dialog").open', 'dialog');
  const staged = async () => { await page.until('document.getElementById("review")', 'staged'); await page.idle(); };
  const pending = () => text('#bar span');
  const chosen = () => page.run('document.querySelector("#where")?.selectedOptions[0]?.textContent');
  const row = (name) => `#inspector li[data-member="${name}"]`;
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
    await page.tap(`${node(name)} .node-main`);
    await page.until(`document.querySelector('#inspector h2')?.textContent === '${name}'`, `${name} selected`);
  };
  const pick = async (name) => {
    await page.run(`(() => { const s = document.querySelector('#dialog .picker-search'); s.value = ${JSON.stringify(name)}; s.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await page.tap(`#dialog .option[data-name="${name}"]`);
  };
  const apply = async (shot) => {
    await page.tap('#review');
    await dialogOpen();
    const shown = await text('#dialog');
    if (shot) await page.screen(path.join(shots, shot));
    await page.tap('#confirm');
    await page.until('!document.getElementById("review") && !document.body.hasAttribute("aria-busy")', 'save');
    await sleep(600);
    return shown;
  };

  try {
    const drawn = [];
    const reached = [];
    for (const width of [390, 1440]) {
      await page.size(width, width < 600 ? 844 : 900);
      await login();
      drawn.push([width, await page.run(INSPECT)]);
      // The fitted view brings the whole column, and the button, within reach.
      await page.tap('#zoom-fit');
      await sleep(400);
      reached.push(await page.run(`(() => {
        const b = document.querySelector('.world .node[data-node^="m:nowhere|"] .node-add');
        const r = b.getBoundingClientRect();
        return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      })()`));
      await page.screen(path.join(shots, `undefined-name-${width}-en-light.png`));
    }
    check('a name nothing serves offers to add members without covering its text', () => {
      for (const [width, found] of drawn) clean(found, String(width));
      assert.deepEqual(reached, [true, true]);
    });

    // The same from the list's inline form and from the model's side.
    await page.tap('#tab-list');
    await page.run('document.querySelectorAll("#routers details.router, #routers details.add").forEach(d => { d.open = true; })');
    await page.run(`(() => {
      const form = document.querySelector('#routers details[data-router="core-router-kimi"] > details.add form');
      const choose = (select, label) => { select.value = [...select.options].find(o => o.textContent === label).value; select.dispatchEvent(new Event('change')); };
      choose(form.querySelector('.where'), 'login alias: kimi');
      choose(form.querySelector('.model'), 'kimi-k2.6');
      form.requestSubmit();
    })()`);
    await dialogOpen();
    const fromList = await text('#channel-taken');
    await page.tap('#cancel');
    await page.idle();
    await page.tap('#tab-graph');
    await page.press('Escape');
    await page.tap('#palette li[data-item="kimi-k2.6"] .item-add');
    await dialogOpen();
    await pick('core-router-kimi');
    await page.tap('#confirm');
    await page.until('document.querySelector("#dialog[open] #channel-taken:not([hidden])")', 'offer');
    const fromModel = await text('#channel-taken');
    await page.tap('#cancel');
    await page.idle();
    check('the list form and adding from the model offer to replace too', () => {
      for (const offer of [fromList, fromModel]) assert.match(offer, /Replace kimi-k2\.5 instead/);
      assert.equal(read().includes('kimi-k2.6'), false);
    });

    // A second model from the same login: say why, offer to replace.
    await select('core-router-kimi');
    await page.tap('#inspector .act-add');
    await dialogOpen();
    await pick('kimi-k2.6');
    const why = await text('#channel-taken');
    await page.screen(path.join(shots, 'channel-taken-en-light.png'));
    await page.tap('#replace-instead');
    await page.until('document.querySelector("#dialog h2")?.textContent.startsWith("Replace ")', 'replace dialog');
    const preset = [await page.run('document.querySelector("#dialog .option[aria-selected=true]")?.dataset.name'), await chosen()];
    const visible = await page.run(`(() => {
      const row = document.querySelector('#dialog .option[aria-selected=true]');
      const r = row.getBoundingClientRect();
      const b = row.parentElement.getBoundingClientRect();
      return r.top >= b.top - 1 && r.bottom <= b.bottom + 1;
    })()`);
    await page.screen(path.join(shots, 'replace-en-light.png'));
    await page.tap('#confirm');
    await staged();
    const one = await pending();
    const diff = await apply('replace-diff-en-light.png');
    const swapped = [set(await proxy.chat('core-router-kimi', 4)), set(await proxy.chat('top-b', 4))];
    check('a second model from the same login says why and replaces in one step', () => {
      assert.match(why, /kimi-k2\.5 from the kimi login.*one model per login/);
      assert.deepEqual(preset, ['kimi-k2.6', 'login alias: kimi']);
      assert.ok(visible, 'the preset choice is scrolled out of sight');
      assert.equal(one, '1 staged change');
      assert.match(diff, /- .*- name: kimi-k2\.5/);
      assert.match(diff, /\+ .*- name: kimi-k2\.6/);
      assert.deepEqual(swapped[0], ['k2.6']);
      assert.ok(swapped[1].includes('k2.6') && !swapped[1].includes('k2.5'), swapped[1].join());
      assert.match(read(), /# the only one\n\s+- name: kimi-k2\.6\n\s+alias: core-router-kimi/);
    });

    // Switched off stays switched off, from the list view.
    await select('core-router-kimi');
    await page.tap(`${row('kimi-k2.6')} .act-member-toggle`);
    await staged();
    await apply();
    await page.tap('#tab-list');
    await page.run('document.querySelectorAll("#routers details.router").forEach(d => { d.open = true; })');
    await page.click('#routers > .card > details[data-router="top-a"] details[data-router="core-router-kimi"] li[data-member="kimi-k2.6"] .act-member-replace');
    await dialogOpen();
    await pick('kimi-k2.5');
    await page.tap('#confirm');
    await staged();
    const listed = await pending();
    await apply();
    const parked = read();
    await page.tap('#tab-graph');
    await select('core-router-kimi');
    await page.tap(`${row('kimi-k2.5')} .act-member-toggle`);
    await staged();
    await apply();
    const restored = set(await proxy.chat('core-router-kimi', 4));
    check('replacing a switched-off member from the list keeps it off', () => {
      assert.equal(listed, '1 staged change');
      assert.match(parked, /# - name: kimi-k2\.5\n\s+#\s+alias: core-router-kimi/);
      assert.doesNotMatch(parked, /kimi-k2\.6/);
      assert.deepEqual(restored, ['k2.5']);
    });

    // Across providers.
    await select('core-router-kimi');
    await page.tap(`${row('kimi-k2.5')} .act-member-replace`);
    await dialogOpen();
    await pick('fake-gemini');
    const across = await chosen();
    await page.tap('#confirm');
    await staged();
    const moved = await pending();
    await apply();
    const elsewhere = set(await proxy.chat('core-router-kimi', 4));
    await page.tap('#undo');
    await dialogOpen();
    await page.tap('#confirm');
    await page.until('!document.getElementById("undo") && !document.body.hasAttribute("aria-busy")', 'undo');
    await sleep(600);
    const back = set(await proxy.chat('core-router-kimi', 4));
    check('a member is replaced by one from another provider, and undone', () => {
      assert.match(across, /^group: hub/);
      assert.equal(moved, '1 staged change');
      assert.deepEqual(elsewhere, ['gemini-demo']);
      assert.deepEqual(back, ['k2.5']);
    });

    // The last member goes: the router stays, empty.
    await select('core-router-kimi');
    await page.tap(`${row('kimi-k2.5')} .act-member-remove`);
    await staged();
    const before = [await text(`${node('core-router-kimi')} .node-meta`), await has('.world .node[data-node^="m:core-router-kimi"]')];
    const warned = await apply('empty-diff-en-light.png');
    await login();
    const after = [await text(`${node('core-router-kimi')} .node-meta`), await has('.world .node[data-node^="m:core-router-kimi"]')];
    await page.screen(path.join(shots, 'empty-en-light.png'));
    const answers = [await proxy.chat('core-router-kimi', 1), set(await proxy.chat('top-a', 4))];
    await page.tap('#tab-list');
    const badge = await text('#routers details[data-router="core-router-kimi"] > summary .badge');
    await page.tap('#tab-graph');
    check('removing the last member leaves an empty router, before and after reloading', () => {
      for (const [meta, asModel] of [before, after]) {
        assert.match(meta, /empty · cannot answer/);
        assert.ok(!asModel, 'drawn as a model');
      }
      assert.match(warned, /\+ .*# router-studio empty router: core-router-kimi/);
      // Only the Go host deletes a login channel with nothing switched on.
      assert.equal(/deletes what is parked there/.test(warned), !host.startsWith('cliproxy-rs'), host);
      assert.match(warned, /empty, so requests for it fail until you add a member\. A comment in the config keeps its name\./);
      assert.match(answers[0][0], /^HTTP /);
      assert.deepEqual(answers[1], ['claude-demo']);
      assert.equal(badge, 'empty · cannot answer');
    });
    await login('es', 'dark');
    await page.screen(path.join(shots, 'empty-es-dark.png'));
    await login();
    await page.tap(`${node('core-router-kimi')} .node-add`);
    await dialogOpen();
    await pick('kimi-k2.6');
    const home = await chosen();
    await page.tap('#confirm');
    await staged();
    await apply();
    const filled = [set(await proxy.chat('core-router-kimi', 4)), set(await proxy.chat('top-b', 4))];
    check('the empty router takes a member again, in the list it was in', () => {
      assert.equal(home, 'login alias: kimi');
      assert.deepEqual(filled[0], ['k2.6']);
      assert.ok(filled[1].includes('k2.6'), filled[1].join());
      assert.doesNotMatch(read(), /empty router/);
    });

    // Listed by a router, defined nowhere.
    const lost = '.world .node[data-node^="m:nowhere|"]';
    const dead = await text(`${lost} .node-meta`);
    await page.tap('#tab-list');
    const offered = await has('#routers details[data-router="top-b"] li[data-member="nowhere"] .act-define');
    await page.tap('#tab-graph');
    await page.press('Escape');
    await page.tap(`${lost} .node-add`);
    await dialogOpen();
    await pick('fake-gemini');
    await page.tap('#confirm');
    await staged();
    await apply();
    const defined = set(await proxy.chat('top-b', 6));
    check('a name nothing defines can be given members and becomes a router', () => {
      assert.match(dead, /nothing serves it/);
      assert.ok(offered);
      assert.ok(defined.includes('gemini-demo'), defined.join());
    });
    const isRouter = await has(node('nowhere'));
    check('and it is then drawn as a router', () => assert.ok(isRouter));
  } finally {
    await page.go('about:blank').catch(() => {});
    await proxy.stop();
  }
}
