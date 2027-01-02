// A member fails and the user does what comes naturally: puts the backup first, replaces
// the broken model, adds another, undoes. With the proxy's cooling on, what answers must
// be the healthy model, at once.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, CLIENT_KEY, CONFIG, DIR, MGMT_KEY, PORT, sleep, start } from './harness.mjs';

const entry = (name, alias) => `        - name: ${name}\n          alias: ${alias}\n`;
const group = (name, priority, entries) => `    - name: ${name}
${priority ? `      priority: ${priority}\n` : ''}      base-url: http://127.0.0.1:${PORT}/v1
      keys:
        - api-key: ${CLIENT_KEY}
      models:
${entries}`;

/** The proxy's own cooling, as it comes: the other checks switch it off. `side` has
    nothing to do with what is changed. */
function config(full) {
  const providers = full.slice(full.indexOf('    - name: fake-anthropic'));
  const head = full.slice(0, full.indexOf('api-keys:\n  openai')).replace(/  cooldown:\n    disable-cooling: true.*\n/, '');
  return `${head}api-keys:
  openai-compatibility:
${group('hub', 0, `        # daily\n${entry('fake-claude', 'resilient')}`)}${group('hub-fallback', -1, entry('fake-gemini', 'resilient'))}${group('tops', 0, entry('resilient', 'top'))}${group('apart', 0, entry('fake-codex', 'side'))}${providers}`;
}

export async function coolingChecks({ page, check, shots }) {
  const ui = `${BASE}/v0/resource/plugins/router-studio/ui`;
  const read = () => fs.readFileSync(CONFIG, 'utf8');
  const set = (list) => [...new Set(list)].sort();
  const trimmed = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);
  const node = (name) => `.world .node[data-node="r:${name}"]`;
  const text = (selector) => page.run(`document.querySelector(${JSON.stringify(selector)})?.textContent || ''`);
  const dialogOpen = () => page.until('document.getElementById("dialog").open', 'dialog');
  const planned = async () => {
    await page.until('document.getElementById("dialog").open && !/^(Working|Calculando)/.test(document.getElementById("missing")?.textContent || "")', 'plan');
    await sleep(60);
  };
  const login = async () => {
    await page.go('about:blank');
    await page.go(ui);
    await page.run('localStorage.clear(); sessionStorage.clear(); localStorage.setItem("rs-lang", "en"); localStorage.setItem("rs-theme", "light")');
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
  const pick = async (name) => {
    await page.run(`(() => { const s = document.querySelector('#dialog .picker-search'); s.value = ${JSON.stringify(name)}; s.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await page.tap(`#dialog .option[data-name="${name}"]`);
    await page.tap('#confirm');
  };
  const staged = async () => { await page.until('document.getElementById("review")', 'staged'); await page.idle(); };
  const saved = async () => {
    await page.until('!document.getElementById("review") && !document.body.hasAttribute("aria-busy")', 'save');
    await sleep(1000);
  };
  const apply = async (shot) => {
    await page.tap('#review');
    await dialogOpen();
    const shown = { note: await text('#cooling-note'), all: await text('#dialog') };
    if (shot) await page.screen(path.join(shots, shot));
    await page.tap('#confirm');
    await saved();
    return shown;
  };
  const replace = async (member, by) => {
    await select('resilient');
    await page.tap(`#inspector li[data-member="${member}"] .act-member-replace`);
    await dialogOpen();
    await pick(by);
    await staged();
    return apply();
  };
  /** Put the second level first. Returns what the editor's plan said. */
  const raise = async () => {
    await select('resilient');
    await page.tap('#inspector .act-levels');
    await planned();
    await page.tap('#dialog #levels > li:nth-child(2) .act-up');
    await planned();
    const plan = await text('#plan');
    await page.tap('#confirm');
    await staged();
    return plan;
  };

  let proxy;
  const fresh = async (custom = config) => {
    if (proxy) {
      await page.go('about:blank');
      await proxy.stop();
    }
    proxy = await start(custom);
    await login();
  };
  /** These upstreams fail from now on, and the proxy has seen it. */
  const breaks = async (status, ...models) => {
    for (const model of models.length ? models : ['claude-demo']) proxy.fake.answers.set(model, status);
    return [set(await proxy.chat('resilient', 2)), set(await proxy.chat('top', 2))];
  };
  /** The requests the proxy received to answer one for `model`. */
  const hops = async (model) => {
    const count = () => (fs.readFileSync(path.join(DIR, 'proxy.log'), 'utf8').match(/chat\/completions/g) || []).length;
    await sleep(500);
    const before = count();
    await proxy.chat(model);
    await sleep(500);
    return count() - before;
  };

  try {
    await page.size(1440, 900);
    for (const status of [403, 500]) {
      await fresh();
      const original = read();
      proxy.fake.answers.set('codex-demo', status);
      await proxy.chat('side', 2);
      const failing = await breaks(status);
      const plan = await raise();
      const review = await apply(status === 403 ? 'cooling-review-en-light.png' : null);
      const after = set(await proxy.chat('resilient', 4));
      const held = set(await proxy.chat('top', 4));
      const asked = proxy.fake.seen.filter((m) => m === 'claude-demo').length;
      const untouched = await hops('side');
      check(`after a ${status}, the backup put first answers at once`, () => {
        assert.deepEqual(failing, [['gemini-demo'], ['gemini-demo']]);
        assert.deepEqual(after, ['gemini-demo']);
        assert.deepEqual(held, ['gemini-demo'], 'the router that holds it');
        assert.equal(asked, 1, 'the provider keeps its own pause: it is not asked again');
        assert.equal(untouched, 1, 'a group that did not change still remembers its failure');
      });
      check(`after a ${status}, the dialogs say what is forgotten and nothing stays in the file`, () => {
        for (const shown of [plan, review.note]) assert.match(shown, /Apply saves twice.*the groups “hub”, “hub-fallback”, and “tops” \(disable-cooling: true\)/s);
        assert.ok(!review.all.includes(CLIENT_KEY), 'client key shown');
        assert.ok(read().includes('# daily'));
        assert.doesNotMatch(read(), /disable-cooling/);
      });

      // Undo while the model is still broken: the old order, and the backup answers.
      await page.tap('#undo');
      await dialogOpen();
      const note = await text('#cooling-note');
      await page.tap('#confirm');
      await page.until('!document.getElementById("undo") && !document.body.hasAttribute("aria-busy")', 'undo');
      await sleep(1000);
      const undone = set(await proxy.chat('resilient', 4));
      check(`after a ${status}, undo restores the file and requests are still answered`, () => {
        assert.match(note, /Restore saves twice.*“hub”, “hub-fallback”, and “tops”/);
        assert.deepEqual(undone, ['gemini-demo']);
        assert.deepEqual(trimmed(read()), trimmed(original));
      });
    }

    // Replace the broken first choice with a healthy model in the same place.
    await fresh();
    await breaks(403);
    await replace('fake-claude', 'fake-reserve');
    const reserve = [set(await proxy.chat('resilient', 4)), set(await proxy.chat('top', 4))];
    check('a replaced first choice is used at once, by the router and the one above it', () => {
      assert.deepEqual(reserve, [['reserve-demo'], ['reserve-demo']]);
    });

    // Everything failed, so the router above is paused too.
    await fresh();
    const none = await breaks(500, 'claude-demo', 'gemini-demo');
    await replace('fake-claude', 'fake-reserve');
    const revived = [set(await proxy.chat('top', 4)), set(await proxy.chat('resilient', 4))];
    check('after everything failed, a healthy replacement answers through the router above', () => {
      assert.doesNotMatch(none.join(), /demo/);
      assert.deepEqual(revived, [['reserve-demo'], ['reserve-demo']]);
    });

    // Remove the broken first choice, then give the router another one in its place.
    await fresh();
    await breaks(403);
    await select('resilient');
    await page.tap('#inspector li[data-member="fake-claude"] .act-member-remove');
    await staged();
    const removed = await apply();
    const alone = set(await proxy.chat('resilient', 4));
    await select('resilient');
    await page.tap('#inspector .act-add');
    await dialogOpen();
    await pick('fake-reserve');
    await staged();
    await apply();
    const beside = set(await proxy.chat('resilient', 4));
    // Then ahead of the backup, into the group that still remembers the failure.
    await select('resilient');
    await page.tap('#inspector .act-levels');
    await planned();
    await page.run(`(() => { const s = document.querySelector('#dialog li[data-member="fake-gemini"] select.place'); s.value = 'new'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await planned();
    await page.tap('#confirm');
    await staged();
    await apply();
    const first = set(await proxy.chat('resilient', 4));
    check('a removed first choice leaves the backup, and what takes its place answers', () => {
      assert.match(removed.note, /the group “tops” \(/, 'only the router above may have to forget');
      assert.deepEqual(alone, ['gemini-demo']);
      assert.deepEqual(beside, ['gemini-demo', 'reserve-demo']);
      assert.deepEqual(first, ['reserve-demo']);
    });

    // A group that chose to pause is given its line back.
    await fresh((full) => config(full).replace('    - name: hub\n', '    - name: hub\n      disable-cooling: false\n'));
    await breaks(403);
    await raise();
    await apply();
    const own = set(await proxy.chat('resilient', 4));
    check('a group set to pause forgets once and keeps its setting', () => {
      assert.deepEqual(own, ['gemini-demo']);
      assert.match(read(), /disable-cooling: false/);
      assert.doesNotMatch(read(), /disable-cooling: true/);
    });

    // The second save is lost: the change is in, and the page says what is left over.
    await fresh();
    await breaks(403);
    await raise();
    const loseSecondSave = () => page.run(`(() => { const real = window.fetch; let puts = 0; window.fetch = (url, options) => (options?.method === 'PUT' && ++puts === 2 ? Promise.reject(new TypeError('offline')) : real(url, options)); })()`);
    await loseSecondSave();
    await apply();
    const warned = await text('#message');
    check('a clean-up that fails is reported with the groups to tidy', () => {
      assert.match(warned, /second save failed: disable-cooling: true is still in the groups “hub”, “hub-fallback”, and “tops”.*press “Undo last apply”/);
      assert.match(read(), /disable-cooling: true/);
    });

    // The same while restoring: no Undo is left, so the message must not offer it.
    await page.tap('#undo');
    await dialogOpen();
    await loseSecondSave();
    await page.tap('#confirm');
    await page.until('/second save failed/.test(document.getElementById("message")?.textContent) && !document.body.hasAttribute("aria-busy")', 'failed restore');
    await sleep(1000);
    const restored = await text('#message');
    const offered = await page.run('Boolean(document.getElementById("undo"))');
    check('a failed clean-up after Restore does not point at a button that is gone', () => {
      assert.equal(offered, false);
      assert.doesNotMatch(restored, /Undo/);
    });
  } finally {
    await page.go('about:blank').catch(() => {});
    await proxy?.stop();
  }
}
