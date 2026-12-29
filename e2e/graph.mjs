// The graph view in headless Chrome: every edit is made with real mouse, key or
// touch input, then the stored config and native routing are checked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, CONFIG, MGMT_KEY, sleep, start } from './harness.mjs';

const set = (list) => [...new Set(list)].sort();
const lines = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);
const comments = (text) => text.split('\n').filter((l) => l.includes('#')).map((l) => l.slice(l.indexOf('#')));
const read = () => fs.readFileSync(CONFIG, 'utf8');

const LONG = 'antigravity-gemini-3-pro-preview-thinking-high-experimental-with-an-extremely-long-name';

/** A router whose only provider is off, inside router-main; optionally many more. */
function broken(config, extra = '') {
  return config
    .replace('        # parked until the quota resets\n', '        - name: router-offline\n          alias: router-main\n        - name: offline-model\n          alias: router-offline\n        # parked until the quota resets\n')
    .replace('        - name: retired-model\n          alias: router-codex\n', `$&${extra}`)
    .replace('\n# end of the demo file\n', `    - name: offline
      disabled: true
      base-url: http://127.0.0.1:1/v1
      keys:
        - api-key: demo-upstream-key
      models:
        - name: offline-demo
          alias: offline-model

# end of the demo file
`);
}

export async function graphChecks({ page, check, shots }) {
  const ui = `${BASE}/v0/resource/plugins/router-studio/ui`;
  let proxy = await start((c) => broken(c));
  const node = (name) => `.world .node[data-node="r:${name}"]`;
  const main = (name) => `${node(name)} .node-main`;
  const item = (name) => `#palette li[data-item="${name}"] .item-main`;
  const row = (name) => `#inspector li[data-member="${name}"]`;
  const has = (selector) => page.run(`!!document.querySelector(${JSON.stringify(selector)})`);
  const text = (selector) => page.run(`document.querySelector(${JSON.stringify(selector)})?.textContent || ''`);
  const classes = (selector) => page.run(`document.querySelector(${JSON.stringify(selector)})?.getAttribute('class') || ''`);
  const edge = (from, to) => page.run(`[...document.querySelectorAll('.world path.edge[data-edge]')]
    .filter(p => p.dataset.edge.startsWith('e:${from}|${to}|')).map(p => p.getAttribute('class')).join(';')`);
  const dialogOpen = () => page.until('document.getElementById("dialog").open', 'dialog');
  const login = async () => {
    await page.go('about:blank');
    await page.go(ui);
    await page.run(`document.getElementById('key').value = ${JSON.stringify(MGMT_KEY)}; document.querySelector('#login button').click()`);
    await page.until('!document.getElementById("app").hidden && document.querySelector(".studio, #routers")', 'app');
    await page.idle();
  };
  const setLang = async (lang) => { if (await page.run('document.documentElement.lang') !== lang) await page.click('#lang'); };
  const setTheme = (theme) => page.run(`document.documentElement.dataset.theme = '${theme}'`);
  /** Review the diff, confirm it and wait for the reload. */
  const apply = async () => {
    await page.tap('#review');
    await dialogOpen();
    const shown = await text('#dialog');
    await page.tap('#confirm');
    await page.until('!document.getElementById("review") && !document.body.hasAttribute("aria-busy")', 'save');
    await sleep(600);
    return shown;
  };
  const select = async (name) => {
    await page.tap(main(name));
    await page.until(`document.querySelector('#inspector h2')?.textContent === '${name}'`, `${name} selected`);
  };
  const refused = async (name) => (await proxy.chat(name))[0].startsWith('HTTP ');

  try {
    await page.size(1440, 900);
    await page.go(ui);
    await page.run('localStorage.clear(); sessionStorage.clear()');
    await login();
    await setLang('en');
    await setTheme('light');
    const original = read();
    const tabs = await page.run('[...document.querySelectorAll("#tabs [role=tab]")].map(t => t.id + ":" + t.getAttribute("aria-selected")).join()');
    check('graph: it is the default view and the list is a second tab', () => assert.equal(tabs, 'tab-graph:true,tab-list:false'));

    // A member router whose providers are all off is not "disabled".
    const dead = await classes(node('router-offline'));
    const deadMeta = await text(`${node('router-offline')} .node-meta`);
    const deadEdge = await edge('router-main', 'router-offline');
    await select('router-main');
    const said = await text(row('router-offline'));
    check('graph: a router that cannot answer says so and why, not "disabled"', () => {
      assert.match(dead, /state-dead/);
      assert.match(deadMeta, /cannot answer/);
      assert.match(deadEdge, /broken/);
      assert.match(said, /cannot answer/);
      assert.match(said, /accounts or providers are disabled/);
      assert.doesNotMatch(said.replace(/accounts or providers are disabled|Disable|Remove/g, ''), /disabled/);
    });
    await page.screen(path.join(shots, 'graph-broken-en-light.png'));
    await page.tap('#tab-list');
    const listed = await text('#routers li[data-member="router-offline"] > .row');
    const zero = await page.run('(() => { const b = document.querySelector(\'#routers [data-router="router-offline"] > summary .badge\'); return [b.className, b.textContent]; })()');
    check('list: the same member, and a router with nothing usable stands out', () => {
      assert.match(listed, /cannot answer.*accounts or providers are disabled/);
      assert.deepEqual(zero, ['badge no-usable', 'cannot answer']);
    });
    await page.tap('#tab-graph');
    await page.press('Escape');

    // Drag a router from the palette onto another.
    await page.drag(item('router-codex'), node('router-main'));
    await page.until('document.getElementById("review")', 'staged by drag');
    await page.idle();
    const pending = await edge('router-main', 'router-codex');
    check('graph: dropping a router on a router stages it and writes nothing', () => {
      assert.match(pending, /pending-added/);
      assert.equal(read(), original);
    });
    await page.screen(path.join(shots, 'graph-pending-en-light.png'));
    await page.tap('#review');
    await dialogOpen();
    await page.screen(path.join(shots, 'graph-diff-en-light.png'));
    await page.tap('#cancel');
    await page.idle();
    check('graph: cancelling the diff writes nothing', () => assert.equal(read(), original));
    const shown = await apply();
    const added = read();
    const routed = await proxy.chat('router-main', 9);
    check('graph: after confirming the diff, the config and native routing change', () => {
      assert.match(shown, /\+\s+- name: router-codex/);
      assert.match(added, /- name: router-codex\n\s+alias: router-main/);
      assert.deepEqual(comments(added), comments(original));
      assert.deepEqual(set(routed), ['claude-demo', 'codex-demo', 'gemini-demo']);
    });

    // Keyboard only: focus the node, move with arrows, add through the picker.
    await page.run(`document.querySelector('${main('router-main')}').focus()`);
    await page.press('ArrowRight');
    const right = await page.run('document.activeElement.closest(".node").dataset.node');
    await page.press('ArrowLeft');
    const back = await page.run('document.activeElement.closest(".node").dataset.node');
    await page.press('Enter');
    await page.until('document.querySelector("#inspector h2")?.textContent === "router-main"');
    const kept = await page.run('document.activeElement.closest(".node")?.dataset.node');
    await page.press('Tab');
    const plus = await page.run('document.activeElement.className');
    await page.press('Enter');
    await dialogOpen();
    await page.type('reserve');
    const offered = await page.run('[...document.querySelectorAll("#dialog .option")].map(o => o.dataset.name)');
    await page.press('Enter');
    await page.until('document.getElementById("review")', 'staged by keyboard');
    await page.idle();
    check('graph: arrows, Enter and Tab reach a node and add a member by searching', () => {
      assert.ok(right.startsWith('r:') || right.startsWith('m:'), right);
      assert.notEqual(right, 'r:router-main');
      assert.equal(back, 'r:router-main');
      assert.equal(kept, 'r:router-main');
      assert.equal(plus, 'node-add');
      assert.deepEqual(offered, ['fake-reserve']);
    });
    await apply();
    const reserve = await proxy.chat('router-main', 12);
    check('graph: the keyboard addition routes', () => assert.ok(reserve.includes('reserve-demo'), reserve.join()));

    // Disable, enable and remove a member from the details panel.
    await select('router-main');
    await page.tap(`${row('router-gemini')} .act-member-toggle`);
    await page.idle();
    const off = await edge('router-main', 'router-gemini');
    await apply();
    const without = await proxy.chat('router-main', 9);
    check('graph: disabling a member draws it off and stops its traffic', () => {
      assert.match(off, /\boff\b.*pending-changed/);
      assert.ok(!without.includes('gemini-demo'), without.join());
    });
    await page.tap(`${row('router-gemini')} .act-member-toggle`);
    await page.idle();
    await apply();
    const again = await proxy.chat('router-main', 9);
    check('graph: enabling it brings the traffic back', () => assert.ok(again.includes('gemini-demo'), again.join()));
    await page.tap(`${row('router-codex')} .act-member-remove`);
    await page.idle();
    const ghost = await edge('router-main', 'router-codex');
    const leaving = await has('#inspector li[data-leaving="router-codex"]');
    await page.screen(path.join(shots, 'graph-removal-en-light.png'));
    await apply();
    const removed = await proxy.chat('router-main', 9);
    check('graph: removing a member shows it until applied, then stops its traffic', () => {
      assert.match(ghost, /removed/);
      assert.ok(leaving);
      assert.ok(!removed.includes('codex-demo'), removed.join());
      assert.doesNotMatch(read(), /- name: router-codex\n\s+alias: router-main/);
    });

    // An edge can be picked on the canvas itself.
    await page.press('Escape');
    const spot = await page.run(`(() => {
      const hits = [...document.querySelectorAll('.edge-hit')].filter(p => p.dataset.hit.startsWith('e:router-main|router-claude|'));
      const path = hits[0];
      for (let i = 0.3; i < 0.8; i += 0.05) {
        const p = path.getPointAtLength(path.getTotalLength() * i);
        const s = new DOMPoint(p.x, p.y).matrixTransform(path.getScreenCTM());
        if (document.elementFromPoint(s.x, s.y) === path) return [s.x, s.y];
      }
    })()`);
    await page.clickAt(spot);
    const about = await text('#inspector h2');
    check('graph: clicking an edge shows that membership', () => assert.equal(about, 'router-main → router-claude'));

    // Create, rename, disable, enable and delete a router.
    const base = read();
    await page.press('Escape');
    await page.tap('#graph-new');
    await dialogOpen();
    const focused = await page.run('document.activeElement.id');
    await page.type('router-new');
    await page.tap('#dialog .option[data-name="router-claude"]');
    await page.tap('#confirm');
    await page.until('document.getElementById("review")', 'staged router');
    await page.idle();
    const fresh = await classes(node('router-new'));
    await apply();
    await page.drag(item('router-gemini'), node('router-new'));
    await page.idle();
    await apply();
    const created = await proxy.chat('router-new', 6);
    check('graph: a new router is created, filled by drag and answers', () => {
      assert.equal(focused, 'new-name');
      assert.match(fresh, /pending-added/);
      assert.deepEqual(set(created), ['claude-demo', 'gemini-demo']);
    });
    await page.tap('#graph-new');
    await dialogOpen();
    await page.type('router-main');
    await page.tap('#dialog .option[data-name="fake-reserve"]');
    const exists = await text('#missing');
    const blocked = await page.run('document.getElementById("confirm").disabled');
    await page.tap('#cancel');
    await page.idle();
    check('graph: "new router" does not silently extend an existing one', () => {
      assert.match(exists, /router-main is already the name/);
      assert.ok(blocked);
      assert.equal(read().match(/alias: router-main/g).length, base.match(/alias: router-main/g).length);
    });

    await select('router-new');
    await page.tap('#inspector .act-rename');
    await dialogOpen();
    await page.run('document.getElementById("rename-to").select()');
    await page.type('router-renamed');
    await page.press('Enter');
    await page.until('document.getElementById("review")', 'staged rename');
    await page.idle();
    await apply();
    const renamed = await proxy.chat('router-renamed', 6);
    const oldGone = await refused('router-new');
    check('graph: rename moves the router to the new name', () => {
      assert.deepEqual(set(renamed), ['claude-demo', 'gemini-demo']);
      assert.ok(oldGone);
    });
    await select('router-renamed');
    await page.tap('#inspector .act-toggle');
    await page.idle();
    const sleeping = await classes(node('router-renamed'));
    await apply();
    const disabled = await refused('router-renamed');
    await select('router-renamed');
    await page.tap('#inspector .act-toggle');
    await page.idle();
    await apply();
    const enabled = await proxy.chat('router-renamed', 4);
    check('graph: a router can be switched off and on again', () => {
      assert.match(sleeping, /state-off/);
      assert.ok(disabled);
      assert.deepEqual(set(enabled), ['claude-demo', 'gemini-demo']);
    });
    await select('router-renamed');
    await page.tap('#inspector .act-delete');
    await dialogOpen();
    await page.tap('#confirm');
    await page.idle();
    const doomed = await classes(node('router-renamed'));
    await apply();
    const deleted = await refused('router-renamed');
    check('graph: delete removes the router and nothing else', () => {
      assert.match(doomed, /state-removed/);
      assert.ok(deleted);
      assert.deepEqual(lines(read()), lines(base));
    });
    await page.tap('#undo');
    await dialogOpen();
    await page.tap('#confirm');
    await page.until('!document.getElementById("undo") && !document.body.hasAttribute("aria-busy")', 'undo');
    await sleep(600);
    const restored = await proxy.chat('router-renamed', 4);
    check('graph: undo brings the deleted router back', () => assert.deepEqual(set(restored), ['claude-demo', 'gemini-demo']));

    // Staged steps can be taken back one by one; a loop is shown before applying.
    const good = read();
    await page.press('Escape');
    await page.drag(item('router-codex'), node('router-main'));
    await page.idle();
    await page.drag(main('router-main'), node('router-claude'));
    await dialogOpen();
    const asked = await text('#loop-warning');
    await page.tap('#confirm');
    await page.until('document.querySelector(".world path.edge.loop")', 'loop edges');
    await page.idle();
    const loopNodes = [await classes(node('router-main')), await classes(node('router-claude'))];
    await page.screen(path.join(shots, 'graph-loop-pending-en-light.png'));
    await page.tap('#review');
    await dialogOpen();
    const warned = await text('#new-warnings');
    await page.tap('#cancel');
    await page.idle();
    await page.press('z', { ctrl: true });
    await page.idle();
    const after = await text('#bar span');
    const loopGone = !(await has('.world path.edge.loop'));
    await page.tap('#discard');
    await page.idle();
    check('graph: a loop is drawn and warned about; Ctrl+Z takes back one step', () => {
      for (const c of loopNodes) assert.match(c, /state-loop/);
      assert.match(warned, /loop/);
      assert.match(asked, /leads back to router-claude/);
      assert.match(after, /^1 /);
      assert.ok(loopGone);
      assert.equal(read(), good);
    });

    // Pan, zoom, search and isolate.
    const view = () => page.run('document.querySelector(".world").style.transform');
    await page.press('Escape');
    const start0 = await view();
    await page.wheel('#canvas', -300);
    const zoomed = await view();
    // A drag that starts on a card carries its name, so start on empty background.
    const corner = await page.run(`(() => {
      const r = document.getElementById("canvas").getBoundingClientRect();
      for (let y = r.bottom - 110; y > r.top + 150; y -= 15) {
        for (let x = r.right - 30; x > r.left + 200; x -= 15) {
          if (!document.elementFromPoint(x, y).closest('.node, .edge-hit, .tag, .from, .canvas-tools, .arrangement, .legend')) return [x, y];
        }
      }
    })()`);
    await page.drag(corner, [corner[0] - 120, corner[1] - 80]);
    const panned = await view();
    await page.run('document.getElementById("canvas").focus()');
    await page.press('ArrowRight');
    const arrowed = await view();
    await page.press('0');
    const fitted = await view();
    check('graph: wheel zooms, dragging and arrows pan, 0 fits', () => {
      assert.equal(new Set([start0, zoomed, panned, arrowed]).size, 4, [start0, zoomed, panned, arrowed].join(' | '));
      assert.notEqual(fitted, arrowed);
    });
    await page.run('document.getElementById("palette-search").focus()');
    await page.type('codex');
    const matches = await page.run('[...document.querySelectorAll(".world .node.match")].map(n => n.dataset.node.split("|")[0]).sort()');
    const listedItems = await page.run('[...document.querySelectorAll("#palette li")].map(l => l.dataset.item)');
    await page.press('Enter');
    const found = await text('#inspector h2');
    check('graph: the palette search filters, highlights and jumps to a node', () => {
      assert.ok(matches.includes('r:router-codex') && matches.every((m) => m.includes('codex')), matches.join());
      assert.ok(listedItems.length && listedItems.every((n) => n.includes('codex')), listedItems.join());
      assert.match(found, /codex/);
    });
    await page.run('(() => { const s = document.getElementById("palette-search"); s.value = ""; s.dispatchEvent(new Event("input")); })()');
    await select('router-codex');
    const all = await page.run('document.querySelectorAll(".world .node").length');
    await page.tap('#isolate');
    const only = await page.run('[...document.querySelectorAll(".world .node")].map(n => n.dataset.node.split("|")[0]).sort()');
    await page.tap('#isolate');
    check('graph: "only this" hides what is unrelated', () => {
      assert.ok(only.length < all && only.includes('r:router-codex') && !only.includes('r:router-claude'), only.join());
    });

    await setLang('es');
    await setTheme('dark');
    await select('router-main');
    const spanish = await text(row('router-offline'));
    check('graph: Spanish says it cannot answer too', () => {
      assert.match(spanish, /no puede responder/);
      assert.match(spanish, /cuentas o proveedores están desactivados/);
    });
    await page.screen(path.join(shots, 'graph-es-dark.png'));
    await page.press('Escape');
    await page.screen(path.join(shots, 'graph-overview-es-dark.png'));

    // A phone: sheets, tap targets and a touch drag by the handle.
    await setLang('en');
    await setTheme('light');
    await page.size(390, 844);
    await page.go('about:blank');
    await login();
    await page.screen(path.join(shots, 'graph-narrow-en-light.png'));
    const before = read();
    await page.tap('#show-palette');
    await page.until('document.querySelector(".studio[data-sheet=palette]")');
    await page.screen(path.join(shots, 'graph-narrow-palette-en-light.png'));
    await page.tap('#palette .sheet-close');
    await page.tap(main('router-main'));
    await page.until('document.querySelector(".studio[data-sheet=inspector]")', 'details sheet');
    await page.screen(path.join(shots, 'graph-narrow-details-en-light.png'));
    await page.tap('#inspector .act-add');
    await dialogOpen();
    await page.type('codex');
    await page.tap('#dialog .option[data-name="router-codex"]');
    await page.tap('#confirm');
    await page.until('document.getElementById("review")', 'staged on a phone');
    await page.idle();
    await page.screen(path.join(shots, 'graph-narrow-pending-en-light.png'));
    await apply();
    const phone = await proxy.chat('router-main', 12);
    check('graph: on a phone a member is added from the details sheet and routes', () => {
      assert.notEqual(read(), before);
      assert.ok(phone.includes('codex-demo'), phone.join());
    });
    await page.tap(main('router-main'));
    await page.tap(`${row('router-claude')} .act-member-toggle`);
    await page.until('document.getElementById("review")', 'staged from the sheet');
    await page.idle();
    const reachable = await page.run(`(() => {
      const b = document.getElementById('review'); const r = b.getBoundingClientRect();
      return [!!document.querySelector('.studio[data-sheet=inspector]'), document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b];
    })()`);
    await page.screen(path.join(shots, 'graph-narrow-sheet-pending-en-light.png'));
    await page.tap('#discard');
    await page.idle();
    check('graph: on a phone the review bar stays usable above an open sheet', () => assert.deepEqual(reachable, [true, true]));
    await page.go('about:blank');
    await login();
    await page.tap('#show-palette');
    await page.drag('#palette li[data-item="fake-reserve"] .grip', node('router-claude'), { touch: true });
    await page.until('document.getElementById("review")', 'staged by touch drag');
    await page.idle();
    const touched = await edge('router-claude', 'fake-reserve');
    await page.tap('#discard');
    await page.idle();
    check('graph: a touch drag by the handle stages the same change', () => assert.match(touched, /pending-added/));
    const pan0 = await view();
    const box = await page.centre(main('router-main'));
    await page.drag(box, [box[0] + 60, box[1] + 40], { touch: true });
    const pan1 = await view();
    const opened = await has('.studio[data-sheet]');
    check('graph: a finger pans, also when it starts on a node, without opening it', () => {
      assert.notEqual(pan0, pan1);
      assert.ok(!opened);
    });
    const scale = () => page.run('new DOMMatrix(document.querySelector(".world").style.transform).a');
    const small = await scale();
    await page.pinch('#canvas', 80, 200);
    const big = await scale();
    check('graph: two fingers pinch to zoom', () => assert.ok(big > small * 1.3, `${small} -> ${big}`));
    await page.tap('#zoom-fit');
    await setTheme('dark');
    await page.screen(path.join(shots, 'graph-narrow-en-dark.png'));

    // Dozens of routers, and names longer than any screen.
    await page.size(1440, 900);
    await page.go('about:blank');
    await proxy.stop();
    const many = Array.from({ length: 36 }, (_, i) => {
      const team = `team-${String(i).padStart(2, '0')}`;
      return `        - name: fake-claude\n          alias: ${team}\n        - name: fake-gemini\n          alias: ${team}\n${i % 6 === 0 ? `        - name: ${team}\n          alias: super-${i / 6}\n` : ''}`;
    }).join('') + `        - name: fake-claude\n          alias: ${LONG}\n        - name: ${LONG}\n          alias: router-main\n`;
    proxy = await start((c) => broken(c, many));
    await login();
    await setTheme('light');
    await page.tap('#zoom-fit');
    const overlap = await page.run(`(() => {
      const boxes = [...document.querySelectorAll('.world .node')].map(n => [n.dataset.node, n.getBoundingClientRect()]);
      return boxes.flatMap(([a, r], i) => boxes.slice(i + 1).filter(([, s]) => r.left < s.right - 0.5 && s.left < r.right - 0.5 && r.top < s.bottom - 0.5 && s.top < r.bottom - 0.5).map(([b]) => a + ' / ' + b)).slice(0, 3);
    })()`);
    const count = await page.run('document.querySelectorAll(".world .node.router").length');
    await page.screen(path.join(shots, 'graph-many-fit.png'));
    await page.run('(() => { const s = document.getElementById("palette-search"); s.focus(); s.value = "team-30"; s.dispatchEvent(new Event("input")); })()');
    await page.press('Enter');
    await page.screen(path.join(shots, 'graph-many-found.png'));
    const reached = await page.run(`(() => { const r = document.querySelector('${node('team-30')}').getBoundingClientRect(); const c = document.getElementById('canvas').getBoundingClientRect(); return [r.width, r.left >= c.left, r.right <= c.right, r.top >= c.top, r.bottom <= c.bottom]; })()`);
    check('graph: dozens of routers lay out without overlaps and search finds one', () => {
      assert.ok(count >= 45, String(count));
      assert.deepEqual(overlap, []);
      assert.ok(reached[0] > 120 && reached.slice(1).every(Boolean), reached.join());
    });

    await page.run('(() => { const s = document.getElementById("palette-search"); s.value = ""; s.dispatchEvent(new Event("input")); })()');
    const scrolled = await page.run('(() => { const l = document.querySelector("#palette .items"); l.scrollTop = 200; return l.scrollTop; })()');
    await page.run('document.querySelector(\'#palette li[data-item="team-10"] .item-main\').click()');
    await page.idle();
    const stayed = await page.run('document.querySelector("#palette .items").scrollTop');
    check('graph: picking a name keeps the palette where it was', () => {
      assert.ok(scrolled > 0);
      assert.equal(stayed, scrolled);
    });

    // The reported case: a router whose only login account is disabled.
    await page.go('about:blank');
    await proxy.stop();
    proxy = await start((c) => c.replace('        # - name: router-kimi\n        #   alias: router-main\n', '        - name: router-kimi\n          alias: router-main\n'));
    const switched = await proxy.api('/v0/management/auth-files/status', { method: 'PATCH', body: JSON.stringify({ name: 'kimi-demo.json', disabled: true }) });
    await login();
    await select('router-main');
    const account = await text(row('router-kimi'));
    const inside = await classes(node('router-kimi'));
    check('graph: a router whose login account is disabled cannot answer, and says why', () => {
      assert.equal(switched.status, 200);
      assert.match(inside, /state-dead/);
      assert.match(account, /cannot answer.*accounts or providers are disabled/);
    });
    await page.screen(path.join(shots, 'graph-login-disabled.png'));

    // Nothing may widen the page or touch its edge, in either view.
    await page.go('about:blank');
    await proxy.stop();
    proxy = await start((c) => broken(c, many));
    const margins = [];
    for (const width of [1440, 1180, 900, 700, 390, 320]) {
      await page.size(width, 800);
      await page.go('about:blank');
      await login();
      for (const tab of ['graph', 'list']) {
        await page.click(`#tab-${tab}`);
        await page.run('document.querySelectorAll("#app details").forEach(d => { d.open = true; })');
        if (tab === 'graph' && width >= 900) await page.click(main(LONG));
        const found = await page.run(`(() => {
          const w = document.documentElement.clientWidth;
          const boxes = [...document.querySelectorAll('header button, main > *, .card, .panel, .canvas, .form > *, .row > *')]
            .filter(e => !e.closest('.canvas .world') && e.getClientRects().length);
          const gap = Math.min(...boxes.map(e => w - e.getBoundingClientRect().right));
          return { gap: Math.floor(gap), wide: document.documentElement.scrollWidth - w, inner: [...document.querySelectorAll('.panel, .card')].filter(e => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1).map(e => e.className + ' ' + (e.scrollWidth - e.clientWidth)) };
        })()`);
        margins.push({ width, tab, ...found });
        if (width === 390 && tab === 'list') await page.shot(path.join(shots, 'list-narrow-long-names.png'));
        if (width === 1180 && tab === 'list') await page.screen(path.join(shots, 'list-margin-1180.png'));
      }
    }
    check('both views keep a right margin and never scroll sideways, 320 to 1440 px', () => {
      const bad = margins.filter((m) => m.gap < 12 || m.wide > 0 || m.inner.length);
      assert.deepEqual(bad, []);
    });

    // From nothing: the graph leads to a routing group, then to a first router.
    await page.click('#tab-graph');
    await page.size(1440, 900);
    await page.go('about:blank');
    await proxy.stop();
    proxy = await start((full) => {
      const head = full.slice(0, full.indexOf('oauth:'));
      const plugins = full.slice(full.indexOf('plugins:'), full.indexOf('api-keys:\n  openai'));
      const providers = full.slice(full.indexOf('    - name: fake-anthropic'));
      return `${head}oauth:\n  auth-dir: ${path.join(path.dirname(CONFIG), 'no-logins')}\n\n${plugins}api-keys:\n  openai-compatibility:\n${providers}`;
    });
    await login();
    await setTheme('light');
    await page.screen(path.join(shots, 'graph-empty.png'));
    await page.tap('#graph-new');
    await dialogOpen();
    await page.type('first');
    await page.tap('#dialog .option[data-name="fake-claude"]');
    await page.tap('#make-group');
    await page.tap('#confirm');
    await page.idle();
    await page.drag(item('fake-gemini'), node('first'));
    await page.idle();
    await apply();
    const first = await proxy.chat('first', 6);
    check('graph: from no routers at all, a group and a router are built', () => assert.deepEqual(set(first), ['claude-demo', 'gemini-demo']));
  } finally {
    await page.go('about:blank').catch(() => {});
    await proxy.stop();
  }
}
