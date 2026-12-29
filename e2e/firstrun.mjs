// A first-time user: fake logins, no routers, no routing group, everything through the
// page. No chat requests are sent, so no provider is ever contacted.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, CONFIG, DIR, MGMT_KEY, sleep, start } from './harness.mjs';

/** Logins on three channels and nothing configured; outgoing requests go nowhere. */
function empty(full) {
  const dir = path.join(DIR, 'logins');
  fs.mkdirSync(dir, { recursive: true });
  for (const type of ['claude', 'codex', 'xai']) {
    fs.writeFileSync(path.join(dir, `${type}-demo.json`), JSON.stringify({
      type, email: `${type}@example.invalid`, access_token: 'demo-fake-token', refresh_token: 'demo-fake-token',
      base_url: 'http://127.0.0.1:1', expired: '2099-01-01T00:00:00Z',
    }));
  }
  const head = full.slice(0, full.indexOf('oauth:'));
  const plugins = full.slice(full.indexOf('plugins:'), full.indexOf('api-keys:\n  openai'));
  return `${head}oauth:\n  auth-dir: ${dir}\n\nrequests:\n  proxy-url: http://127.0.0.1:1\n\n${plugins}`;
}

export async function firstRunChecks({ page, check, shots }) {
  const ui = `${BASE}/v0/resource/plugins/router-studio/ui`;
  const read = () => fs.readFileSync(CONFIG, 'utf8');
  const proxy = await start(empty);
  const node = (name) => `.world .node[data-node="r:${name.toLowerCase()}"]`;
  const has = (selector) => page.run(`!!document.querySelector(${JSON.stringify(selector)})`);
  const dialogOpen = () => page.until('document.getElementById("dialog").open', 'dialog');
  const staged = async () => { await page.until('document.getElementById("review")', 'staged'); await page.idle(); };
  const pending = () => page.run('document.querySelector("#bar span")?.textContent || ""');
  /** What the open dialog offers and what it still lacks. */
  const form = () => page.run(`(() => {
    const d = document.getElementById('dialog');
    const need = d.querySelector('#need-group');
    return {
      off: d.querySelector('#confirm').disabled,
      missing: d.querySelector('#missing')?.textContent || '',
      where: [...d.querySelectorAll('#where')].map(s => s.selectedOptions[0]?.textContent || '').join(),
      group: need && !need.hidden ? need.textContent : '',
      name: d.querySelector('#new-name')?.value,
      member: d.querySelector('.option[aria-selected="true"]')?.dataset.name,
    };
  })()`);
  const search = async (name) => {
    await page.run(`(() => { const s = document.querySelector('#dialog .picker-search'); s.value = ${JSON.stringify(name)}; s.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await page.tap(`#dialog .option[data-name="${name}"]`);
  };
  const cancel = async () => { await page.tap('#cancel'); await page.idle(); };
  const newRouter = async () => { await page.tap('#graph-new'); await dialogOpen(); };
  const select = async (name) => {
    await page.press('Escape');
    await page.tap(`${node(name)} .node-main`);
    await page.until(`document.querySelector('#inspector h2')?.textContent === '${name}'`, `${name} selected`);
  };
  const apply = async () => {
    await page.tap('#review');
    await dialogOpen();
    await page.tap('#confirm');
    await page.until('!document.getElementById("review") && !document.body.hasAttribute("aria-busy")', 'save');
    await sleep(600);
  };

  try {
    await page.size(1440, 900);
    await page.go('about:blank');
    await page.go(ui);
    await page.run('localStorage.clear(); sessionStorage.clear(); localStorage.setItem("rs-lang", "en"); localStorage.setItem("rs-theme", "light")');
    await page.go('about:blank');
    await page.go(ui);
    await page.run(`document.getElementById('key').value = ${JSON.stringify(MGMT_KEY)}; document.querySelector('#login button').click()`);
    await page.until('document.querySelector(".studio")', 'graph');
    await page.idle();
    const models = await page.run('Object.fromEntries(["claude", "codex", "xai"].map(c => [c, inventory.catalogs[c][0]]))');

    // Three routers, each over one login alias.
    await newRouter();
    const blank = await form();
    await page.press('Enter');
    const stillOpen = await page.run('document.getElementById("dialog").open');
    await page.type('sub-claude');
    await search(models.claude);
    const filled = await form();
    await page.tap('#confirm');
    await staged();
    for (const channel of ['codex', 'xai']) {
      await newRouter();
      await page.type(`sub-${channel}`);
      await search(models[channel]);
      await page.tap('#confirm');
      await page.idle();
    }
    await apply();
    check('first run: "create" waits for a name, and three routers are built over logins', () => {
      assert.ok(blank.off && stillOpen);
      assert.match(blank.missing, /Still missing: a name/);
      assert.deepEqual([filled.off, filled.missing, filled.where, filled.group], [false, '', 'login alias: claude', '']);
      for (const channel of ['claude', 'codex', 'xai']) assert.match(read(), new RegExp(`alias: sub-${channel}`));
    });
    const three = read();

    // No routing group yet: a router of routers is explained and offered in the dialog.
    await newRouter();
    await page.type('sub-claude');
    const taken = await form();
    await page.run('document.getElementById("new-name").value = ""');
    await page.type('Hola');
    await search('sub-codex');
    const stuck = await form();
    await page.screen(path.join(shots, 'firstrun-need-group-en-light.png'));
    await page.tap('#make-group');
    const ready = await form();
    await page.screen(path.join(shots, 'firstrun-group-planned-en-light.png'));
    check('first run: a name in use and a missing group keep "create" off and say why', () => {
      assert.ok(taken.off);
      assert.match(taken.missing, /sub-claude is already the name of a router or a model/);
      assert.deepEqual([stuck.off, stuck.where, stuck.name, stuck.member], [true, '', 'Hola', 'sub-codex']);
      assert.match(stuck.group, /stored in a routing group.*this proxy calling itself.*create it once/);
      assert.match(stuck.missing, /Still missing: where to save it/);
    });
    check('first run: planning the group there keeps what was typed and picked', () => {
      assert.deepEqual([ready.off, ready.missing, ready.where, ready.name, ready.member], [false, '', 'group: routers · new', 'Hola', 'sub-codex']);
    });
    await page.tap('#confirm');
    await staged();
    const both = [await pending(), read() === three];
    await page.tap('#step-back');
    await page.idle();
    const undone = [await has('#review'), await has(node('Hola'))];
    check('first run: group and router are staged together, reviewable and taken back as one', () => {
      assert.deepEqual(both, ['2 staged changes', true]);
      assert.deepEqual(undone, [false, false]);
    });

    // The other dialogs of the same kind, still without a group.
    // Confirm, note what got staged, and take it back.
    const staging = async () => {
      await page.tap('#confirm');
      await staged();
      const said = await pending();
      await page.tap('#discard');
      await page.idle();
      return said;
    };
    const taken2 = [];
    await select('sub-claude');
    const reachable = await has('#inspector details[data-key="new-group"]');
    await page.tap('#inspector .act-existing');
    await dialogOpen();
    await search('sub-codex');
    const existing = await form();
    await page.tap('#make-group');
    const existingReady = await form();
    taken2.push(await staging());
    await select('sub-claude');
    await page.tap('#inspector .act-add');
    await dialogOpen();
    const offered = await page.run('[...document.querySelectorAll("#dialog .option")].map(o => o.dataset.name)');
    check('first run: no group is offered just to list a model a second time', () => {
      assert.ok(offered.length && !offered.includes(models.claude), offered.slice(0, 5).join());
    });
    await search('sub-codex');
    const adding = await form();
    await page.tap('#make-group');
    taken2.push(await staging());
    await select('sub-claude');
    await page.tap('#inspector .act-nested');
    await dialogOpen();
    const bare = await form();
    await page.type('nested');
    await search(models.xai);
    const nested = await form();
    await page.tap('#make-group');
    const nestedReady = await form();
    taken2.push(await staging());
    await page.press('Escape');
    await page.drag(`${node('sub-codex')} .node-main`, node('sub-claude'));
    await dialogOpen();
    const dropped = await form();
    await page.tap('#make-group');
    taken2.push(await staging());
    check('first run: add member, add existing, nested and drop offer the group in place', () => {
      for (const f of [existing, adding, nested, dropped]) {
        assert.ok(f.off && f.group, JSON.stringify(f));
        assert.match(f.missing, /where to save it/);
      }
      for (const f of [existingReady, nestedReady]) assert.deepEqual([f.off, f.missing], [false, '']);
      assert.match(bare.missing, /a name/);
      assert.ok(reachable, 'create routing group with a router selected');
      assert.equal(read(), three);
    });
    check('first run: each of them then stages the group together with what was asked', () => {
      assert.deepEqual(taken2, ['2 staged changes', '2 staged changes', '3 staged changes', '2 staged changes']);
    });

    // In Spanish too.
    await page.tap('#lang');
    await newRouter();
    await page.type('Hola');
    await search('sub-codex');
    const spanish = await form();
    await page.screen(path.join(shots, 'firstrun-need-group-es-light.png'));
    await cancel();
    // On a phone the same dialog stays inside the screen and its button can be reached.
    await page.size(390, 844);
    await page.go('about:blank');
    await page.go(ui);
    await page.run(`document.getElementById('key').value = ${JSON.stringify(MGMT_KEY)}; document.querySelector('#login button').click()`);
    await page.until('document.querySelector(".studio")', 'graph');
    await page.idle();
    await newRouter();
    await page.type('Hola');
    await search('sub-codex');
    await page.tap('#make-group');
    const phone = await page.run(`(() => {
      const d = document.getElementById('dialog');
      const b = document.getElementById('confirm');
      b.scrollIntoView({ block: 'nearest' });
      const r = d.getBoundingClientRect();
      const c = b.getBoundingClientRect();
      return [r.left >= 0 && r.right <= innerWidth, d.scrollWidth <= d.clientWidth, document.elementFromPoint(c.x + c.width / 2, c.y + c.height / 2) === b];
    })()`);
    await page.screen(path.join(shots, 'firstrun-group-planned-narrow-es-light.png'));
    await cancel();
    await page.size(1440, 900);
    await page.go('about:blank');
    await page.go(ui);
    await page.run(`document.getElementById('key').value = ${JSON.stringify(MGMT_KEY)}; document.querySelector('#login button').click()`);
    await page.until('document.querySelector(".studio")', 'graph');
    await page.idle();
    check('first run: on a phone the dialog fits and its button is reachable', () => assert.deepEqual(phone, [true, true, true]));
    await page.tap('#lang');
    check('first run: the explanation is in Spanish too', () => {
      assert.match(spanish.group, /grupo de enrutado.*este mismo proxy.*una sola vez/);
      assert.match(spanish.missing, /Falta: dónde guardarlo/);
    });

    // Two top routers over the three.
    await newRouter();
    await page.type('Hola');
    await search('sub-claude');
    await page.tap('#make-group');
    await page.tap('#confirm');
    await staged();
    for (const [router, members] of [['Hola', ['sub-codex']], ['Hola-fb', ['sub-claude', 'sub-codex', 'sub-xai']]]) {
      for (const member of members) {
        if (router === 'Hola-fb' && member === 'sub-claude') {
          await newRouter();
          await page.type(router);
        } else {
          await page.tap(`${node(router)} .node-add`);
          await dialogOpen();
        }
        await search(member);
        await page.tap('#confirm');
        await page.idle();
      }
    }
    await apply();
    const built = await page.run('Object.fromEntries(preview.view.routers.map(r => [r.name, [r.usable, r.members.map(m => m.name).sort().join()]]))');
    await page.press('Escape');
    await page.tap('#zoom-fit');
    await page.screen(path.join(shots, 'firstrun-built-en-light.png'));
    check('first run: two routers that combine the three are built only through the page', () => {
      assert.deepEqual(built.Hola, [2, 'sub-claude,sub-codex']);
      assert.deepEqual(built['Hola-fb'], [3, 'sub-claude,sub-codex,sub-xai']);
      assert.match(read(), /- name: routers\n\s+base-url: http:\/\/127\.0\.0\.1:\d+\/v1/);
    });

    // The group's rarely needed settings are folded away, and say what they do.
    const card = '#inspector [data-group="routers"]';
    const folded = () => page.run(`(() => {
      const c = document.querySelector('${card}');
      const d = c.querySelector('details.advanced');
      const seen = el => !!el && el.checkVisibility();
      return { open: d.open, priority: seen(c.querySelector('input')), toggle: seen(c.querySelector('.act-group-toggle')), badge: seen(c.querySelector('.badge.provider-disabled')), text: d.textContent };
    })()`);
    const closed = await folded();
    await page.tap(`${card} details.advanced > summary`);
    await page.until(`document.querySelector('${card} .group-effect')?.textContent`, 'effect');
    const opened = await folded();
    await page.screen(path.join(shots, 'group-advanced-en-light.png'));
    await page.tap(`${card} .act-group-toggle`);
    await staged();
    await page.tap(`${card} details.advanced > summary`);
    const disabled = await folded();
    await page.tap('#discard');
    await page.idle();
    await page.tap('#lang');
    await page.tap(`${card} details.advanced > summary`);
    await page.until(`document.querySelector('${card} .group-effect')?.textContent`, 'effect');
    const advanced = await folded();
    await page.screen(path.join(shots, 'group-advanced-es-light.png'));
    await page.tap('#lang');
    await page.tap('#tab-list');
    const listed = await page.run(`(() => {
      const c = document.querySelector('#groups [data-group="routers"]');
      c.querySelector('details.advanced').open = false;
      return [c.querySelector('input').checkVisibility(), c.querySelector('.act-group-toggle').checkVisibility()];
    })()`);
    await page.tap('#groups [data-group="routers"] details.advanced > summary');
    await page.until('document.querySelector("#groups .group-effect")?.textContent', 'effect in the list');
    const listedEffect = await page.run('document.querySelector("#groups .group-effect").textContent');
    await page.shot(path.join(shots, 'group-advanced-list-en-light.png'));
    await page.tap('#tab-graph');
    check('group card: the list view folds it the same way', () => {
      assert.deepEqual(listed, [false, false]);
      assert.match(listedEffect, /switches off: Hola, Hola-fb\./);
    });
    check('group card: priority and disable sit under a closed "Advanced" that names what would stop', () => {
      assert.deepEqual([closed.open, closed.priority, closed.toggle], [false, false, false]);
      assert.deepEqual([opened.priority, opened.toggle], [true, true]);
      assert.match(opened.text, /Priority only matters with two or more groups\. Disabling this group switches off: Hola, Hola-fb\./);
      assert.match(advanced.text, /Avanzado.*La prioridad solo importa con dos o más grupos\. Desactivar este grupo apaga: Hola, Hola-fb\./);
      assert.deepEqual([disabled.open, disabled.badge], [false, true]);
    });
  } finally {
    await page.go('about:blank').catch(() => {});
    await proxy.stop();
  }
}
