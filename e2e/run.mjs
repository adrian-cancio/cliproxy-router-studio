// End to end: the real page in headless Chrome edits a throwaway proxy, and real
// requests to fake upstreams show what native routing does afterwards.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { launch } from './browser.mjs';
import { coolingChecks } from './cooling.mjs';
import { fallbackChecks } from './fallback.mjs';
import { firstRunChecks } from './firstrun.mjs';
import { graphChecks } from './graph.mjs';
import { layoutChecks } from './layout.mjs';
import { liveChecks } from './live.mjs';
import { memberChecks } from './members.mjs';
import { combinedChecks } from './combined.mjs';
import { probeChecks } from './probe.mjs';
import { BASE, CLIENT_KEY, CONFIG, DIR, MGMT_KEY, sleep, start } from './harness.mjs';

const shots = path.resolve(process.env.RS_SHOTS || path.join(DIR, '..', 'screenshots'));
fs.mkdirSync(shots, { recursive: true });
let checks = 0;
const check = (name, fn) => { fn(); checks++; console.log(`ok ${checks} - ${name}`); };
const read = () => fs.readFileSync(CONFIG, 'utf8');
const set = (list) => [...new Set(list)].sort();
const comments = (text) => text.split('\n').filter((l) => l.includes('#')).map((l) => l.slice(l.indexOf('#')));

let proxy = await start();
let page;
try {
  page = await launch(DIR);
  const ui = `${BASE}/v0/resource/plugins/router-studio/ui`;

  const list = await (await proxy.api('/v0/management/plugins')).json();
  const mine = list.plugins.find((p) => p.id === 'router-studio');
  check('plugin is loaded, registered and enabled', () => {
    assert.ok(mine?.registered && mine.effective_enabled, JSON.stringify(list));
  });

  const assets = [];
  for (const name of ['ui', 'app.js', 'layout.js', 'manage.js', 'fallback.js', 'probe.js', 'live.js', 'traffic.js', 'graph.js', 'style.css', 'traffic.css']) assets.push(await (await fetch(`${BASE}/v0/resource/plugins/router-studio/${name}`)).text());
  const noKey = await fetch(`${BASE}/v0/management/router-studio/preview`, { method: 'POST', body: '{}' });
  check('public assets hold no config data and preview needs the key', () => {
    for (const secret of [MGMT_KEY, CLIENT_KEY, 'demo-upstream-key', 'router-main', 'fake-anthropic']) {
      assert.ok(!assets.join('').includes(secret), secret);
    }
    assert.ok([401, 403].includes(noKey.status), String(noKey.status));
  });

  // The Go original re-indents the file and moves comments to column 0 on every save.
  const host = (await proxy.api('/v0/management/config.yaml')).headers.get('x-cpa-version');
  const rust = host.startsWith('cliproxy-rs');
  console.log(`# host ${host}`);
  const lines = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);
  const unchanged = (a, b) => (rust ? assert.equal(a, b) : assert.deepEqual(lines(a), lines(b)));
  // Startup has already replaced the management key with its hash.
  const original = read();
  const before = await proxy.chat('router-main', 6);
  check('native baseline: router-main rotates claude and gemini', () => assert.deepEqual(set(before), ['claude-demo', 'gemini-demo']));

  const login = async () => {
    await page.go(ui);
    await page.run(`document.getElementById('key').value = ${JSON.stringify(MGMT_KEY)}; document.querySelector('#login button').click()`);
    await page.until('!document.getElementById("app").hidden', 'app');
    await page.idle();
    // The graph is the default; these checks drive the list.
    await page.click('#tab-list');
    await page.until('document.querySelector("#routers .router")', 'router tree');
  };
  const top = (name) => `#routers > .card > details.router[data-router="${name}"]`;
  const member = (router, name) => `${top(router)} > ul.members > li[data-member="${name}"] > .row`;
  const expand = (name) => page.run(`document.querySelector('${top(name)}').open = true`);
  const add = async (router, model, where) => {
    await page.run(`(() => {
      const form = document.querySelector('details.router[data-router="${router}"] > details.add > form');
      const where = form.querySelector('.where');
      const option = [...where.options].find(o => o.textContent === ${JSON.stringify(where)});
      where.value = option.value; where.dispatchEvent(new Event('change'));
      form.querySelector('.model').value = ${JSON.stringify(model)};
      form.requestSubmit();
    })()`);
    await page.idle();
  };
  const apply = async (shot) => {
    await page.click('#review');
    await page.until('document.getElementById("dialog").open', 'diff dialog');
    const shown = await page.run('document.getElementById("dialog").textContent');
    if (shot) await page.shot(shot);
    await page.click('#confirm');
    await page.until('!document.getElementById("review") && !document.body.hasAttribute("aria-busy")', 'save');
    await sleep(600);
    return shown;
  };

  await page.size(1100, 900);
  await login();
  const prefs = await page.run('JSON.stringify([localStorage, sessionStorage, document.cookie])');
  check('the key is not persisted unless asked', () => assert.ok(!prefs.includes(MGMT_KEY), prefs));
  const setLang = async (lang) => { if (await page.run('document.documentElement.lang') !== lang) await page.click('#lang'); };
  const setTheme = (theme) => page.run(`document.documentElement.dataset.theme = '${theme}'`);
  await setLang('en');
  await setTheme('light');
  await expand('router-main');
  await expand('router-codex');
  const warnings = await page.run('[...document.querySelectorAll("#warnings li")].map(li => li.textContent)');
  check('warnings name the dead, disabled and single members', () => {
    const all = warnings.join('\n');
    assert.match(all, /router-codex → retired-model: no enabled provider/);
    assert.match(all, /router-main → router-kimi: disabled/);
    assert.match(all, /router-claude: only one usable member/);
  });
  await page.shot(path.join(shots, '1-tree-en-light.png'));

  await add('router-main', 'router-codex', 'group: hub');
  check('a staged change does not touch the file', () => assert.equal(read(), original));
  const shown = await apply(path.join(shots, '2-diff-en-light.png'));
  check('the diff names the change and hides keys', () => {
    assert.match(shown, /\+\s+- name: router-codex/);
    assert.ok(!shown.includes(CLIENT_KEY) && !shown.includes(MGMT_KEY));
  });
  const added = read();
  check('every comment survived the save, in order and count', () => assert.deepEqual(comments(added), comments(original)));
  const after = await proxy.chat('router-main', 8);
  check('native routing changed: codex now answers too', () => assert.deepEqual(set(after), ['claude-demo', 'codex-demo', 'gemini-demo']));

  await page.click('#undo');
  await page.until('document.getElementById("dialog").open', 'undo dialog');
  await page.click('#confirm');
  await page.until('!document.getElementById("undo") && !document.body.hasAttribute("aria-busy")', 'undo');
  await sleep(600);
  check(rust ? 'undo restores the file byte for byte' : 'undo restores every line (host re-indents)', () => unchanged(read(), original));
  const undone = await proxy.chat('router-main', 6);
  check('native routing is back after undo', () => assert.deepEqual(set(undone), ['claude-demo', 'gemini-demo']));

  await setLang('es');
  await setTheme('dark');
  await expand('router-main');
  const banner = await page.run('document.getElementById("message").textContent');
  check('messages follow the language toggle', () => assert.match(banner, /configuración anterior/));
  await page.shot(path.join(shots, '3-tree-es-dark.png'));
  await page.click(`${member('router-main', 'router-gemini')} .act-member-toggle`);
  await page.idle();
  await apply();
  const off = await proxy.chat('router-main', 6);
  check('a disabled member gets no traffic', () => assert.deepEqual(set(off), ['claude-demo']));

  await page.click('#logout');
  await page.run('localStorage.clear(); sessionStorage.clear()');
  await login();
  await setLang('en');
  await expand('router-main');
  await page.click(`${member('router-main', 'router-gemini')} .act-member-toggle`);
  await page.idle();
  await apply();
  const on = await proxy.chat('router-main', 6);
  check('a fresh browser can enable it again', () => {
    assert.deepEqual(set(on), ['claude-demo', 'gemini-demo']);
    unchanged(read(), original);
  });

  await expand('router-main');
  await add('router-main', 'fake-reserve', 'group: hub-fallback');
  await apply();
  const calm = await proxy.chat('router-main', 4);
  check('the fallback tier is idle while the first tier works', () => assert.ok(!calm.includes('reserve-demo'), calm.join()));
  proxy.fake.failing.add('claude-demo').add('gemini-demo');
  const failed = await proxy.chat('router-main', 3);
  proxy.fake.failing.clear();
  check('native priority tiers fall back when the first tier fails', () => assert.ok(failed.includes('reserve-demo'), failed.join()));

  const good = read();
  await expand('router-main');
  await add('router-main', 'router-codex', 'group: hub');
  const outside = `${good.trimEnd()}\n# edited by someone else\n`;
  fs.writeFileSync(CONFIG, outside);
  await page.click('#review');
  await page.until('document.getElementById("message").classList.contains("error")', 'conflict message');
  await page.idle();
  check('a config changed elsewhere is never overwritten', () => assert.equal(read(), outside));
  await sleep(600);

  await expand('router-codex');
  await add('router-codex', 'router-main', 'group: hub');
  await add('router-main', 'router-codex', 'group: hub');
  const askedLoop = await page.run('document.getElementById("loop-warning")?.textContent');
  await page.click('#confirm');
  await page.idle();
  await page.click('#review');
  await page.until('document.getElementById("dialog").open', 'cycle dialog');
  const loop = await page.run('document.getElementById("new-warnings")?.textContent');
  await page.shot(path.join(shots, '4-cycle-warning.png'));
  await page.click('#cancel');
  await page.idle();
  await page.click('#discard');
  await page.idle();
  check('a new loop is warned about when staged and again before applying', () => {
    assert.match(askedLoop || '', /leads back/);
    assert.match(loop || '', /loop/);
  });

  // Create, rename and delete a router from the page.
  const refused = async (name) => (await proxy.chat(name))[0].startsWith('HTTP ');
  const base = read();
  await page.run(`(() => {
    const form = document.querySelector('#new-router');
    form.querySelector('.router-name').value = 'router-new';
    const where = form.querySelector('.where');
    where.value = [...where.options].find(o => o.textContent === 'group: hub').value;
    where.dispatchEvent(new Event('change'));
    form.querySelector('.model').value = 'router-claude';
    form.requestSubmit();
  })()`);
  await page.idle();
  await add('router-new', 'router-gemini', 'group: hub');
  await apply();
  const created = await proxy.chat('router-new', 6);
  check('a new router answers', () => assert.deepEqual(set(created), ['claude-demo', 'gemini-demo']));
  await page.click(`${top('router-new')} .act-rename`);
  await page.until('document.getElementById("rename-to")');
  await page.run('document.getElementById("rename-to").value = "router-renamed"');
  await page.click('#confirm');
  await page.idle();
  await apply();
  const renamed = await proxy.chat('router-renamed', 6);
  const oldGone = await refused('router-new');
  check('rename moves the router to the new name', () => {
    assert.deepEqual(set(renamed), ['claude-demo', 'gemini-demo']);
    assert.ok(oldGone);
  });
  await page.click(`${top('router-renamed')} .act-delete`);
  await page.click('#confirm');
  await page.idle();
  await apply();
  const deleted = await refused('router-renamed');
  check('delete removes the router and nothing else', () => {
    assert.ok(deleted);
    assert.deepEqual(lines(read()), lines(base));
  });

  await page.size(390, 844);
  await setLang('es');
  await setTheme('light');
  await expand('router-main');
  const widths = await page.run('[document.documentElement.scrollWidth, innerWidth]');
  await page.shot(path.join(shots, '5-narrow-es-light.png'));
  await setTheme('dark');
  await page.shot(path.join(shots, '6-narrow-es-dark.png'));
  check('no horizontal scrolling on a narrow screen', () => assert.ok(widths[0] <= widths[1], widths.join()));
  check('no script errors, CSP violations or outside requests', () => {
    // The stale-write case answers 4xx by design; anything else is a fault.
    const bad = page.errors.filter((e) => !/status of 412/.test(e) && !/favicon/.test(e));
    assert.deepEqual(bad, []);
    assert.deepEqual(page.requests.filter((u) => !u.startsWith(BASE) && !u.startsWith('about:') && !u.startsWith('data:')), []);
  });
  // A config with providers but no router and no self-pointing group.
  const scripts = page.errors.length;
  await page.size(1100, 900);
  await page.go('about:blank').catch(() => {});
  await proxy.stop();
  proxy = await start((full) => {
    const head = full.slice(0, full.indexOf('oauth:'));
    const plugins = full.slice(full.indexOf('plugins:'), full.indexOf('api-keys:\n  openai'));
    const providers = full.slice(full.indexOf('    - name: fake-anthropic'));
    return `${head}oauth:\n  auth-dir: ${path.join(DIR, 'no-logins')}\n\n${plugins}api-keys:\n  openai-compatibility:\n${providers}`;
  });
  await page.run('localStorage.clear(); sessionStorage.clear()').catch(() => {});
  await page.go(ui);
  await page.run(`document.getElementById('key').value = ${JSON.stringify(MGMT_KEY)}; document.querySelector('#login button').click()`);
  await page.until('!document.getElementById("app").hidden', 'empty page');
  await page.idle();
  await page.click('#tab-list');
  await setLang('en');
  const none = await page.run('document.querySelectorAll("#routers .router").length');
  await page.run('document.querySelector("#new-group").requestSubmit()');
  await page.idle();
  await page.run(`(() => {
    const form = document.querySelector('#new-router');
    form.querySelector('.router-name').value = 'first';
    form.querySelector('.model').value = 'fake-claude';
    form.requestSubmit();
  })()`);
  await page.idle();
  await add('first', 'fake-gemini', 'group: routers');
  await apply();
  const first = await proxy.chat('first', 6);
  check('from no routers at all, a group and a router can be built', () => {
    assert.equal(none, 0);
    assert.deepEqual(set(first), ['claude-demo', 'gemini-demo']);
  });
  check('still no script errors', () => {
    assert.deepEqual(page.errors.slice(scripts).filter((e) => !/favicon/.test(e)), []);
  });
  // Uninstall: same config, library deleted, plugin section removed.
  const edited = read();
  await page.go('about:blank');
  await proxy.stop();
  proxy = await start(() => edited.replace(/\n\s*configs:\s*\n\s*router-studio:\s*\n\s*enabled: true/, ''), { plugin: false });
  const gone = await (await proxy.api('/v0/management/plugins')).json();
  const still = await proxy.chat('first', 6);
  check('routers keep working after uninstalling the plugin', () => {
    assert.ok(!gone.plugins.some((p) => p.registered), JSON.stringify(gone));
    assert.deepEqual(set(still), ['claude-demo', 'gemini-demo']);
  });
  await page.go('about:blank');
  await proxy.stop();
  const soFar = page.errors.length;
  const asked = page.requests.length;
  await graphChecks({ page, check, shots });
  await layoutChecks({ page, check, shots });
  await firstRunChecks({ page, check, shots });
  await memberChecks({ page, check, shots });
  await fallbackChecks({ page, check, shots });
  await coolingChecks({ page, check, shots });
  await liveChecks({ page, check, shots });
  await combinedChecks({ page, check, shots });
  check('graph: no script errors, CSP violations or outside requests', () => {
    assert.deepEqual(page.errors.slice(soFar).filter((e) => !/favicon/.test(e)), []);
    assert.deepEqual(page.requests.slice(asked).filter((u) => !u.startsWith(BASE) && !u.startsWith('about:') && !u.startsWith('data:')), []);
  });
  // Last: it provokes HTTP errors on purpose, and checks its own console and requests.
  await probeChecks({ page, check, shots });
  console.log(`\n${checks} checks passed. Screenshots in ${shots}`);
} finally {
  await page?.close();
  await proxy.stop();
}
