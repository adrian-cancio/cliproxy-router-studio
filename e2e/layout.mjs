// Checks on the drawn graph itself: connections that never merge, text that stays in
// its card, and labels that sit on nothing else. Also creating and nesting routers.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BASE, CONFIG, MGMT_KEY, sleep, start } from './harness.mjs';
import { dense, twoTops } from './shapes.mjs';

/** Runs in the page: every defect found in the graph as drawn. */
export const INSPECT = `(() => {
  const world = document.querySelector('.world');
  const scale = new DOMMatrix(world.style.transform).a;
  const box = el => el.getBoundingClientRect();
  const meet = (a, b, by = 0.5) => a.left < b.right - by && b.left < a.right - by && a.top < b.bottom - by && b.top < a.bottom - by;
  const nodes = [...world.querySelectorAll('.node')];
  const out = { edges: 0, sharedEnds: [], overlapping: [], overflow: [], covered: [], cards: nodes.length };

  const paths = [...world.querySelectorAll('path.edge')].map(p => {
    const length = p.getTotalLength();
    const points = [];
    for (let d = 0; d <= length; d += 3) points.push(p.getPointAtLength(d));
    return { id: p.dataset.link, points, from: p.getPointAtLength(0), to: p.getPointAtLength(length) };
  });
  out.edges = paths.length;
  const ends = paths.flatMap(p => [[p.from, p.id], [p.to, p.id]]).sort((a, b) => a[0].x - b[0].x);
  ends.forEach(([x, a], i) => {
    for (let j = i + 1; j < ends.length && ends[j][0].x - x.x < 10; j++) {
      const [y, b] = ends[j];
      if (a !== b && Math.hypot(x.x - y.x, x.y - y.y) < 10) out.sharedEnds.push(a + ' / ' + b);
    }
  });
  // Crossing is a point; running on top of each other is a stretch.
  const grid = new Map();
  const cell = (x, y) => Math.floor(x / 3) + ':' + Math.floor(y / 3);
  paths.forEach((path, i) => path.points.forEach(p => {
    const key = cell(p.x, p.y);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push([i, p.x, p.y]);
  }));
  paths.forEach((a, i) => {
    let runs = new Map();
    const worst = new Map();
    for (const p of a.points) {
      const next = new Map();
      for (const dx of [-3, 0, 3]) for (const dy of [-3, 0, 3]) {
        for (const [j, x, y] of grid.get(cell(p.x + dx, p.y + dy)) || []) {
          if (j <= i || next.has(j) || Math.abs(p.x - x) >= 2.5 || Math.abs(p.y - y) >= 2.5) continue;
          next.set(j, (runs.get(j) || 0) + 1);
          worst.set(j, Math.max(worst.get(j) || 0, next.get(j)));
        }
      }
      runs = next;
    }
    for (const [j, n] of worst) if (n > 8) out.overlapping.push(a.id + ' / ' + paths[j].id + ' ' + n * 3 + 'px');
  });

  for (const n of nodes) {
    const card = box(n);
    const main = n.querySelector('.node-main');
    if (main.scrollHeight > main.clientHeight + 1 || main.scrollWidth > main.clientWidth + 1) out.overflow.push(n.dataset.node + ' card');
    const buttons = [...n.querySelectorAll('.node-add, .node-menu')].map(box);
    for (const part of n.querySelectorAll('.node-name, .node-meta, .node-meta > span:last-child, .node-users, .num')) {
      const r = box(part);
      const clipped = part.scrollWidth > part.clientWidth + 1 && part.clientWidth > 0;
      if (r.left < card.left - 0.5 || r.right > card.right + 0.5 || r.top < card.top + 0.5 || r.bottom > card.bottom - 0.5 || clipped) out.overflow.push(n.dataset.node + ' ' + part.className);
      if (buttons.some(b => meet(r, b))) out.overflow.push(n.dataset.node + ' ' + part.className + ' under a button');
    }
    // Only a name of absurd length may be cut; its tooltip has it whole.
    const name = n.querySelector('.node-name');
    if (name.textContent.length < 50 && name.scrollHeight > name.clientHeight + 1) out.overflow.push(n.dataset.node + ' name cut');
  }
  const marks = [...world.querySelectorAll('.tag, .from')].map(m => [m.dataset.of, box(m)]);
  marks.forEach(([id, r], i) => {
    if (nodes.some(n => meet(r, box(n), 1.5 * scale))) out.covered.push(id + ' over a card');
    marks.slice(i + 1).forEach(([other, s]) => { if (meet(r, s, 1.5 * scale)) out.covered.push(id + ' / ' + other); });
  });
  return out;
})()`;

/** Runs in the page: what each lane draws as inactive, and how faint it really is. */
const IDLE = `(() => {
  const short = id => id.split('|')[0];
  // Inactive is faded, or grey when the user switched it off. A card that fails for a
  // reason is neither: its text says why.
  const faint = el => Number(getComputedStyle(el).opacity) < 0.75 || el.classList.contains('switched-off');
  const fails = el => !el.classList.contains('switched-off') && ['state-dead', 'state-blocked', 'state-loop'].some(c => el.classList.contains(c));
  const world = document.querySelector('.world');
  const lane = key => (key.includes('/') ? Number(key.split('/')[0]) : 0);
  const out = [];
  const at = n => (out[n] ||= { nodes: [], edges: [] });
  const wrong = [];
  for (const el of world.querySelectorAll('.node')) {
    const idle = el.classList.contains('idle');
    const box = at(lane(el.dataset.box));
    if (idle) box.nodes.push(short(el.dataset.node));
    // Seen as well as named: fainter, and not by colour.
    if ((idle && !fails(el)) !== faint(el) || idle && getComputedStyle(el).borderTopStyle !== 'dashed') wrong.push(el.dataset.box);
  }
  for (const el of world.querySelectorAll('path.edge[data-edge]')) {
    const idle = el.classList.contains('idle');
    if (idle) at(Number(el.dataset.lane)).edges.push(el.dataset.edge.startsWith('s:')
      ? el.dataset.edge.slice(2).split('>').map(short).join('>')
      : 'r:' + el.dataset.edge.slice(2).split('|')[0] + '>' + el.dataset.edge.split('|')[1]);
    // Faint, and broken into dashes: a solid line reads as one in use.
    if (idle !== faint(el) || idle && getComputedStyle(el).strokeDasharray === 'none') wrong.push(el.dataset.edge);
  }
  return { lanes: out.map(l => ({ nodes: l.nodes.sort(), edges: l.edges.sort() })), wrong };
})()`;

/** Runs in the page: what each lane shows as switched off by hand, and whether it looks it. */
const OFF = `(() => {
  const short = id => id.split('|')[0];
  const world = document.querySelector('.world');
  const rgb = text => {
    const n = text.match(/[\\d.]+/g).map(Number);
    return text.startsWith('color(') ? n.slice(0, 3).map(v => v * 255) : n.slice(0, 3);
  };
  const light = c => [0.2126, 0.7152, 0.0722].reduce((s, k, i) => {
    const v = c[i] / 255;
    return s + k * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  }, 0);
  const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  const probe = document.body.appendChild(document.createElement('i'));
  probe.style.color = 'var(--muted)';
  const grey = getComputedStyle(probe).color;
  probe.remove();
  const out = [];
  const at = n => (out[n] ||= { nodes: [], edges: [] });
  const wrong = [];
  for (const el of world.querySelectorAll('.node')) {
    const off = el.classList.contains('switched-off');
    const lane = el.dataset.box.includes('/') ? Number(el.dataset.box.split('/')[0]) : 0;
    const box = at(lane);
    const main = el.querySelector('.node-main');
    const label = el.querySelector('.node-off');
    if (off !== !!label || off !== getComputedStyle(main).filter.includes('grayscale')) wrong.push(el.dataset.box + ' label or colour');
    if (!off) continue;
    box.nodes.push(short(el.dataset.node));
    const style = getComputedStyle(el);
    if (el.querySelector('.node-meta .dot')) wrong.push(el.dataset.box + ' dot');
    if (style.borderTopStyle !== 'dashed' || style.borderLeftColor !== grey || Number(style.opacity) !== 1) wrong.push(el.dataset.box + ' card ' + style.borderLeftColor + ' ' + style.opacity);
    for (const part of [el.querySelector('.node-name'), el.querySelector('.node-meta > span:last-child'), label]) {
      const ratio = contrast(rgb(getComputedStyle(part).color), rgb(style.backgroundColor));
      if (ratio < 4.5) wrong.push(el.dataset.box + ' contrast ' + ratio.toFixed(2));
    }
  }
  for (const el of world.querySelectorAll('path.edge[data-edge]')) {
    const box = at(Number(el.dataset.lane));
    if (!el.classList.contains('switched-off')) continue;
    const id = el.dataset.edge;
    box.edges.push(id.startsWith('s:') ? id.slice(2).split('>').map(short).join('>') : 'r:' + id.slice(2).split('|')[0] + '>' + id.split('|')[1]);
    if (getComputedStyle(el).stroke !== grey || getComputedStyle(el).strokeDasharray === 'none') wrong.push(id);
  }
  return { lanes: out.map(l => ({ nodes: l.nodes.sort(), edges: l.edges.sort() })), wrong, words: [...new Set([...world.querySelectorAll('.node-off')].map(e => e.textContent))] };
})()`;

/** A router under core-router that is inactive: its card, its model, their links; and who serves. */
const under = (name, model, provider) => ({
  nodes: [`r:${name}`, `m:${model}`, ...(provider ? [`p:${provider}`] : [])],
  edges: [`r:${name}>${model}`, ...(provider ? [`m:${model}>p:${provider}`] : [])],
});
/** Links that are off or cannot answer are inactive themselves. */
const links = (...edges) => ({ nodes: [], edges });
const both = (...parts) => ({ nodes: parts.flatMap(p => p.nodes).sort(), edges: parts.flatMap(p => p.edges).sort() });

export const clean = (found, where) => {
  assert.ok(found.edges > 0 && found.cards > 0, where);
  for (const kind of ['sharedEnds', 'overlapping', 'overflow', 'covered']) assert.deepEqual(found[kind].slice(0, 6), [], `${where}: ${kind}`);
};

export async function layoutChecks({ page, check, shots }) {
  const ui = `${BASE}/v0/resource/plugins/router-studio/ui`;
  const read = () => fs.readFileSync(CONFIG, 'utf8');
  const set = (list) => [...new Set(list)].sort();
  let proxy;
  const open = async (width, { lang = 'en', theme = 'light', layout = null } = {}) => {
    await page.size(width, width < 600 ? 844 : 900);
    await page.go('about:blank');
    await page.go(ui);
    await page.run(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('rs-lang', '${lang}'); localStorage.setItem('rs-theme', '${theme}'); ${layout ? `localStorage.setItem('rs-layout', '${layout}');` : ''}`);
    await page.go('about:blank');
    await page.go(ui);
    await page.run(`document.getElementById('key').value = ${JSON.stringify(MGMT_KEY)}; document.querySelector('#login button').click()`);
    await page.until('document.querySelector(".studio")', 'graph');
    await page.idle();
    await sleep(200);
  };
  const dialogOpen = () => page.until('document.getElementById("dialog").open', 'dialog');
  const staged = async () => { await page.until('document.getElementById("review")', 'staged'); await page.idle(); };
  const apply = async () => {
    await page.tap('#review');
    await dialogOpen();
    await page.tap('#confirm');
    await page.until('!document.getElementById("review") && !document.body.hasAttribute("aria-busy")', 'save');
    await sleep(600);
  };
  const menu = async (opener, action) => {
    await page.tap(opener);
    await page.until('document.querySelector("#menu:popover-open")', 'menu');
    await page.tap(`#menu [data-action="${action}"]`);
  };
  const row = (name, parent) => `#palette li[data-item="${name}"]${parent ? `[data-parent="${parent}"]` : ':not([data-parent])'} .item-menu`;
  const has = (selector) => page.run(`!!document.querySelector(${JSON.stringify(selector)})`);

  try {
    for (const [shape, label] of [[twoTops, 'two'], [dense, 'dense']]) {
      await proxy?.stop();
      proxy = await start(shape);
      const found = [];
      for (const layout of ['grouped', 'combined']) {
        for (const [width, lang, theme] of [[1440, 'es', 'dark'], [1440, 'en', 'light'], [1000, 'es', 'light'], [390, 'es', 'dark']]) {
          await open(width, { lang, theme, layout });
          found.push([`${label} ${layout} ${width} ${lang}`, await page.run(INSPECT)]);
          await page.screen(path.join(shots, `layout-${label}-${layout}-${width}-${lang}-${theme}.png`));
          if (width === 1440) {
            await page.tap('#zoom-fit');
            await page.screen(path.join(shots, `layout-${label}-${layout}-${width}-${lang}-${theme}-fit.png`));
          }
        }
      }
      check(`layout (${label}): no shared endpoints or overlapping connections, no text outside its card, no label on anything`, () => {
        for (const [where, out] of found) clean(out, where);
      });
    }

    // The shape of the reported screenshot.
    await proxy.stop();
    proxy = await start(twoTops);
    await open(1440);
    const lanes = await page.run('[...document.querySelectorAll(".lane")].map(l => l.dataset.lane)');
    const colours = await page.run(`[...document.querySelectorAll('.world path.edge[data-edge^="e:"]:not(.switched-off)')].map(p => [p.dataset.edge.split('|')[0].slice(2), getComputedStyle(p).stroke])`);
    const cards = await page.run(`Object.fromEntries([...document.querySelectorAll('.node.router')].map(n => [n.dataset.router, [getComputedStyle(n).borderLeftColor, n.querySelector('.num.tile').textContent]]))`);
    const shared = await page.run('[...document.querySelectorAll(\'.node[data-node="r:core-router-claude"]\')].map(n => n.querySelector(".node-users").textContent)');
    check('each top router has its own lane; shared nodes are repeated and say who uses them', () => {
      assert.deepEqual(lanes, ['r:core-router', 'r:core-router-fb']);
      assert.equal(shared.length, 2);
      for (const text of shared) assert.match(text, /shared12/);
    });
    check('every connection has the colour of the router it leaves, and routers differ in colour and number', () => {
      for (const [router, stroke] of colours) assert.equal(stroke, cards[router][0], router);
      assert.equal(new Set(Object.values(cards).map(c => c[0])).size, 5);
      assert.deepEqual(Object.values(cards).map(c => c[1]).sort(), ['1', '2', '3', '4', '5']);
    });

    // The graph offers one way to start a router, on a wide screen and on a phone.
    const starters = () => page.run(`[...document.querySelectorAll('button')].filter(b => b.getClientRects().length && /^(New router|Router|Nuevo router)$/.test(b.textContent.trim())).map(b => b.id)`);
    const wideStarters = await starters();
    check('the graph has a single "new router" button', () => assert.deepEqual(wideStarters, ['graph-new']));

    // Hover lights one path and dims the rest; so does keyboard focus.
    const lit = () => page.run(`(() => {
      const world = document.querySelector('.world');
      return { spot: world.classList.contains('spot'), lanes: [...new Set([...world.querySelectorAll('.node.lit')].map(n => n.dataset.box.split('/')[0]))], lit: [...new Set([...world.querySelectorAll('.node.lit')].map(n => n.dataset.node.split('|')[0]))].sort() };
    })()`);
    const at = await page.centre('.node[data-node="r:core-router"] .node-main');
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at[0], y: at[1] });
    await sleep(250);
    const hover = await lit();
    await page.screen(path.join(shots, 'layout-hover.png'));
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
    const calm = await lit();
    check('hovering a router highlights its whole path and nothing else', () => {
      assert.ok(hover.spot && !calm.spot);
      assert.deepEqual(hover.lanes, ['0']);
      assert.ok(hover.lit.includes('r:core-router-codex') && !hover.lit.includes('r:core-router-fb') && !hover.lit.some((n) => n.startsWith('m:grok')), hover.lit.join());
    });

    // A branch behind a link that carries nothing is inactive in that lane only.
    const gemini = under('core-router-gemini', 'gemini-4-neon-xhigh', 'fake-google');
    const codexOff = under('core-router-codex', 'gpt-6-codex-xhigh', 'fake-openai');
    const offMain = links('r:core-router>core-router-gemini', 'r:core-router>core-router-codex');
    const brokenFb = links('r:core-router-fb>core-router-gemini');
    // Opacity fades; measure once the hover above has worn off.
    await sleep(300);
    const lanesIdle = await page.run(IDLE);
    await page.screen(path.join(shots, 'idle-grouped-en-light.png'));
    check('by router: what only switched-off or unanswerable links reach is faded, per lane', () => {
      assert.deepEqual(lanesIdle.lanes, [both(gemini, codexOff, offMain), both(gemini, brokenFb)]);
      assert.deepEqual(lanesIdle.wrong, []);
    });
    // Switched off by hand reads as off at first sight; "cannot answer" stays red.
    const offMainOnly = links('r:core-router>core-router-gemini', 'r:core-router>core-router-codex');
    const byLane = await page.run(OFF);
    const redHere = await page.run(`[...document.querySelectorAll('.node[data-node="r:core-router-gemini"]')].map(n => [n.dataset.box.split('/')[0], getComputedStyle(n).backgroundColor, getComputedStyle(n.querySelector('.node-meta')).color])`);
    check('by router: what the user switched off is grey and says off, per lane, and is not the red of cannot answer', () => {
      assert.deepEqual(byLane.lanes, [both(gemini, codexOff, offMainOnly), { nodes: [], edges: [] }]);
      assert.deepEqual(byLane.wrong, []);
      assert.deepEqual(byLane.words, ['off']);
      assert.equal(redHere.length, 2);
      assert.notEqual(redHere[0][2], redHere[1][2]);
    });
    await open(1440, { lang: 'es', theme: 'dark' });
    await sleep(300);
    const darkOff = await page.run(OFF);
    await page.screen(path.join(shots, 'off-grouped-es-dark.png'));
    await page.tap('#arrange-combined');
    await sleep(300);
    await page.screen(path.join(shots, 'off-combined-es-dark.png'));
    const reasons = () => page.run(`(() => {
      const rgb = text => { const n = text.match(/[\\d.]+/g).map(Number); return text.startsWith('color(') ? n.slice(0, 3).map(v => v * 255) : n.slice(0, 3); };
      const light = c => [0.2126, 0.7152, 0.0722].reduce((s, k, i) => { const v = c[i] / 255; return s + k * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
      const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
      const cards = [...document.querySelectorAll('.world .node.idle:not(.switched-off):not(.state-ok)')];
      const probe = document.body.appendChild(document.createElement('i'));
      probe.style.color = 'var(--muted)';
      const grey = getComputedStyle(probe).color;
      probe.remove();
      const tiles = [...document.querySelectorAll('#palette li[data-item]')].filter(li => li.querySelector('.num')).map(li => [li.classList.contains('off'), getComputedStyle(li.querySelector('.num')).backgroundColor === grey]);
      return {
        cards: cards.length,
        weak: cards.flatMap(el => [el.querySelector('.node-name'), el.querySelector('.node-meta > span:last-child')]
          .map(part => [el.dataset.box, Number(getComputedStyle(el).opacity) * (contrast(rgb(getComputedStyle(part).color), rgb(getComputedStyle(el).backgroundColor)) >= 4.5 ? 1 : 0)])
          .filter(([, ok]) => ok !== 1).map(([box]) => box)),
        tiles: [tiles.filter(t => t[0]).length, tiles.every(t => t[0] === t[1])],
      };
    })()`);
    const darkReasons = await reasons();
    await open(1440);
    await sleep(300);
    const lightReasons = await reasons();
    await page.screen(path.join(shots, 'off-grouped-en-light.png'));
    check('cards that cannot answer keep readable text, and switched-off routers have a grey number in the tree', () => {
      for (const found of [darkReasons, lightReasons]) {
        assert.ok(found.cards >= 2, String(found.cards));
        assert.deepEqual(found.weak, []);
        assert.ok(found.tiles[0] >= 2 && found.tiles[1], JSON.stringify(found.tiles));
      }
    });
    check('switched off stays legible in dark, and says so in Spanish', () => {
      assert.deepEqual(darkOff.lanes, byLane.lanes);
      assert.deepEqual(darkOff.wrong, []);
      assert.deepEqual(darkOff.words, ['apagado']);
    });
    await page.tap('#arrange-combined');
    await sleep(300);
    const together = await page.run(OFF);
    await page.screen(path.join(shots, 'off-combined-en-light.png'));
    check('combined: a card a live path shares is not greyed, only the switched-off link and its label', () => {
      assert.deepEqual(together.lanes, [both(offMainOnly)]);
      assert.deepEqual(together.wrong, []);
    });
    await page.tap('#arrange-grouped');
    await page.tap('#arrange-combined');
    await sleep(250);
    const oneIdle = await page.run(IDLE);
    await page.screen(path.join(shots, 'idle-combined-en-light.png'));
    check('combined: faded only when no router reaches it by a live path', () => {
      assert.deepEqual(oneIdle.lanes, [both(gemini, offMain, brokenFb)]);
      assert.deepEqual(oneIdle.wrong, []);
    });
    await page.tap('#arrange-grouped');

    // Highlighting works on top: the lit path stays apart, its inactive part still fainter.
    const shades = () => page.run(`(async () => {
      // Under load a fade can still be running after the pause; read where it ends.
      await Promise.all(document.getAnimations().map(a => a.finished.catch(() => {})));
      const of = q => [...new Set([...document.querySelectorAll(q)].map(e => Number(getComputedStyle(e).opacity)))];
      const node = '.world .node', edge = '.world path.edge[data-edge]';
      return { live: of(node + '.lit:not(.idle)'), idle: of(node + '.lit.idle'), rest: of(node + ':not(.lit)'),
        liveEdge: of(edge + '.lit:not(.idle):not(.off)'), idleEdge: of(edge + '.lit.idle'), restEdge: of(edge + ':not(.lit)') };
    })()`);
    const told = (s) => {
      assert.deepEqual([s.live, s.liveEdge], [[1], [1]]);
      for (const [idle, rest] of [[s.idle, s.rest], [s.idleEdge, s.restEdge]]) {
        assert.ok(idle.length && Math.max(...idle) <= 0.75 && Math.min(...idle) > Math.max(...rest), JSON.stringify(s));
      }
    };
    const top = await page.centre('.node[data-node="r:core-router"] .node-main');
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: top[0], y: top[1] });
    await sleep(300);
    const hovered = await shades();
    await page.screen(path.join(shots, 'idle-hover-en-light.png'));
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
    await page.run('document.getElementById("canvas").focus()');
    await page.run('document.querySelector(\'.node[data-node="r:core-router"] .node-main\').focus({ focusVisible: true })');
    await sleep(300);
    const focusedOn = await shades();
    await page.run('document.activeElement.blur()');
    check('hover and focus still light the whole path, keeping its inactive part apart', () => {
      told(hovered);
      told(focusedOn);
    });

    // A live path to the same card keeps it, and who serves it, live in that lane.
    await menu('.node[data-node="r:core-router"] .node-menu', 'add');
    await dialogOpen();
    await page.type('gpt-6-codex');
    await page.tap('#dialog .option[data-name="gpt-6-codex-xhigh"]');
    await page.tap('#confirm');
    await staged();
    await sleep(250);
    const rejoined = await page.run(IDLE);
    await page.tap('#step-back');
    await page.idle();
    check('a card that a live path also reaches stays live', () => {
      assert.deepEqual(rejoined.lanes[0], both(gemini, offMain, { nodes: ['r:core-router-codex'], edges: ['r:core-router-codex>gpt-6-codex-xhigh'] }));
    });

    // Switched off by every parent, a router is still on and answers to its own name: in
    // Combined it stays live, and only the links that are off fade.
    await page.tap('.node[data-node="r:core-router-fb"] .node-main');
    await page.idle();
    await page.tap('#inspector li[data-member="core-router-codex"] .act-member-toggle');
    await staged();
    await page.press('Escape');
    await page.tap('#arrange-combined');
    await sleep(300);
    const nowhere = await page.run(IDLE);
    await page.tap('#arrange-grouped');
    await page.tap('#step-back');
    await page.idle();
    check('combined keeps an enabled router live even when every parent switched it off', () => {
      assert.deepEqual(nowhere.lanes, [both(gemini, offMain, brokenFb, links('r:core-router-fb>core-router-codex'))]);
      assert.deepEqual(nowhere.wrong, []);
    });

    // Direct model members have rows in the panel, with their own actions.
    const rows = await page.run('[...document.querySelectorAll("#palette li[data-model]")].map(l => l.dataset.parent + ">" + l.dataset.model)');
    check('the routers panel lists direct model members under their router', () => {
      assert.deepEqual(rows, ['core-router-claude>claude-opus-5-thinking-max', 'core-router-gemini>gemini-4-neon-xhigh',
        'core-router-codex>gpt-6-codex-xhigh', 'core-router-fb>grok-4.7']);
    });
    const grok = '#palette li[data-model="grok-4.7"][data-parent="core-router-fb"]';
    const count = () => page.run('document.querySelector(\'#palette li[data-item="core-router-fb"]\').textContent');
    const untouched = read();
    await menu(`${grok} .item-menu`, 'toggle');
    await staged();
    const parked = [await page.run(`document.querySelector('${grok}').className + ' ' + document.querySelector('${grok}').textContent`), await count(), read() === untouched];
    await apply();
    const silent = await proxy.chat('core-router-fb', 6);
    await menu(`${grok} .item-menu`, 'toggle');
    await staged();
    await apply();
    check('a model member is disabled and enabled from its row, through the staged flow', () => {
      assert.match(parked[0], /off.*grok-4\.7.*off/);
      assert.match(parked[1], /2 of 4/);
      assert.ok(parked[2]);
      assert.ok(!silent.includes('grok-4.7'), silent.join());
      assert.equal(read(), untouched);
    });
    await page.screen(path.join(shots, 'panel-members-en-light.png'));
    await menu(`${grok} .item-menu`, 'remove');
    await staged();
    const gone = !(await has(grok)) && read() === untouched;
    await page.tap('#review');
    await dialogOpen();
    const diff = await page.run('document.getElementById("dialog").textContent');
    await page.tap('#confirm');
    await page.until('!document.getElementById("review") && !document.body.hasAttribute("aria-busy")', 'save');
    await sleep(600);
    const removed = await proxy.chat('core-router-fb', 6);
    await page.tap('#undo');
    await dialogOpen();
    await page.tap('#confirm');
    await page.until('!document.getElementById("undo") && !document.body.hasAttribute("aria-busy")', 'undo');
    await sleep(600);
    const restored = await has(grok);
    check('a model member is removed from its row and brought back by undo', () => {
      assert.ok(gone && restored);
      assert.match(diff, /-\s+- name: grok-4\.7/);
      assert.ok(!removed.includes('grok-4.7'), removed.join());
      assert.equal(read(), untouched);
    });
    await page.tap(`${grok} .item-main`);
    await page.idle();
    const picked = await page.run('document.querySelector("#inspector h2").textContent');
    check('a member row opens that membership', () => assert.equal(picked, 'core-router-fb → grok-4.7'));
    await page.press('Escape');
    // Going to a member moved the canvas; put it back.
    await open(1440);

    // The panel lists routers inside their parents and every one has its actions.
    const tree = await page.run('[...document.querySelectorAll("#palette li[data-item] .item-menu")].map(b => (b.closest("li").dataset.parent || "") + ">" + b.closest("li").dataset.item)');
    check('the routers panel shows top-level and nested routers, each with its menu', () => {
      assert.deepEqual(tree.slice(0, 4), ['>core-router', 'core-router>core-router-claude', 'core-router>core-router-gemini', 'core-router>core-router-codex']);
      assert.equal(tree[4], '>core-router-fb');
      assert.equal(tree.length, 8);
    });

    // One step: a new router inside core-router, made from the card's menu.
    const original = read();
    await menu('.node[data-node="r:core-router"] .node-menu', 'nested');
    await dialogOpen();
    await page.type('core-router-grok');
    await page.tap('#dialog .option[data-name="grok-4.7"]');
    await page.screen(path.join(shots, 'nested-dialog.png'));
    await page.tap('#confirm');
    await staged();
    const pending = await page.run('document.querySelector("#bar span").textContent');
    check('"new nested router inside" stages both entries and writes nothing', () => {
      assert.match(pending, /^2 /);
      assert.equal(read(), original);
    });
    await page.tap('#step-back');
    await page.idle();
    const undone = [await has('#review'), await has('.node[data-node="r:core-router-grok"]')];
    check('one undo step takes back both', () => assert.deepEqual(undone, [false, false]));
    await menu(row('core-router'), 'nested');
    await dialogOpen();
    await page.type('core-router-grok');
    await page.tap('#dialog .option[data-name="grok-4.7"]');
    await page.tap('#confirm');
    await staged();
    await page.screen(path.join(shots, 'nested-staged.png'));
    await apply();
    const nested = await proxy.chat('core-router-grok', 2);
    const through = await proxy.chat('core-router', 8);
    check('the nested router answers, and so does its parent through it', () => {
      assert.deepEqual(set(nested), ['grok-4.7']);
      assert.deepEqual(set(through), ['claude-opus-5-thinking-max', 'grok-4.7']);
    });

    // Add an existing router: loops and repeats are offered but cannot be chosen.
    await menu(row('core-router-grok', 'core-router'), 'existing');
    await dialogOpen();
    const offered = await page.run('Object.fromEntries([...document.querySelectorAll("#dialog .option")].map(o => [o.dataset.name, o.getAttribute("aria-disabled") + " " + o.querySelector(".muted").textContent]))');
    await page.tap('#dialog .option[data-name="core-router"]');
    const chosen = await page.run('document.querySelector("#dialog .option[aria-selected=true]")?.dataset.name');
    await page.tap('#cancel');
    await page.idle();
    check('"add existing router inside" refuses a choice that would loop', () => {
      assert.equal(offered['core-router'], 'true would create a loop');
      assert.equal(offered['core-router-claude'], 'null ');
      assert.notEqual(chosen, 'core-router');
    });
    await page.tap('.node[data-node="r:core-router-grok"] .node-main');
    await page.idle();
    await page.tap('#inspector .act-existing');
    await dialogOpen();
    await page.tap('#dialog .option[data-name="core-router-codex"]');
    await page.tap('#confirm');
    await staged();
    await apply();
    const codex = await proxy.chat('core-router-grok', 4);
    check('an existing router is nested from the details panel and answers', () => assert.deepEqual(set(codex), ['gpt-6-codex-xhigh', 'grok-4.7']));

    // "Put inside another" through a path that would loop asks first.
    const before = read();
    await menu(row('core-router'), 'into');
    await dialogOpen();
    await page.tap('#dialog .option[data-name="core-router-grok"]');
    await page.tap('#confirm');
    await page.until('document.getElementById("loop-warning")', 'loop warning');
    await page.screen(path.join(shots, 'loop-confirm.png'));
    await page.tap('#cancel');
    await page.idle();
    const nothing = !(await has('#review')) && read() === before;
    check('a loop by any other route is warned about before it is even staged', () => assert.ok(nothing));

    // Leave a parent, rename, delete: the menu drives the ordinary staged flow.
    await menu(row('core-router-grok', 'core-router'), 'leave');
    await staged();
    await apply();
    const left = await proxy.chat('core-router', 6);
    check('a router can be taken out of its parent from the panel', () => assert.deepEqual(set(left), ['claude-opus-5-thinking-max']));
    await menu(row('core-router-grok'), 'rename');
    await dialogOpen();
    await page.run('document.getElementById("rename-to").select()');
    await page.type('grok-pool');
    await page.press('Enter');
    await staged();
    await apply();
    await menu(row('grok-pool'), 'toggle');
    await staged();
    await apply();
    const off = await proxy.chat('grok-pool');
    await menu(row('grok-pool'), 'delete');
    await dialogOpen();
    await page.tap('#confirm');
    await staged();
    await apply();
    check('rename, disable and delete from the menu', () => {
      assert.ok(off[0].startsWith('HTTP '), off.join());
      assert.ok(!read().includes('grok-pool'));
    });

    // Keyboard only: open the menu, move with arrows, close with Escape.
    await page.run('document.querySelector(\'.node[data-node="r:core-router"] .node-main\').focus()');
    await page.press('Tab');
    await page.press('Tab');
    const onMenu = await page.run('document.activeElement.className');
    await page.press('Enter');
    await page.until('document.querySelector("#menu:popover-open")', 'menu');
    await page.press('ArrowDown');
    const second = await page.run('document.activeElement.dataset.action');
    await page.press('Escape');
    const back = await page.run('[document.activeElement.className, !!document.getElementById("menu")]');
    check('the actions menu works from the keyboard and gives focus back', () => {
      assert.equal(onMenu, 'node-menu');
      assert.equal(second, 'nested');
      assert.deepEqual(back, ['node-menu', false]);
    });

    // The layout can be switched, and the choice is remembered.
    await page.tap('#arrange-combined');
    const combined = await page.run('[document.querySelectorAll(".lane").length, document.querySelectorAll(\'.node[data-node="r:core-router-claude"]\').length, localStorage.getItem("rs-layout")]');
    await page.tap('#arrange-grouped');
    const groupedAgain = await page.run('document.querySelectorAll(".lane").length');
    check('lanes and combined layouts can be switched', () => {
      assert.deepEqual(combined, [0, 1, 'combined']);
      assert.equal(groupedAgain, 2);
    });

    // A phone reaches the same actions.
    await open(390, { lang: 'es', theme: 'dark' });
    await page.screen(path.join(shots, 'idle-narrow-es-dark.png'));
    await page.tap('#show-palette');
    await page.screen(path.join(shots, 'narrow-routers-panel.png'));
    const phoneStarters = await starters();
    check('on a phone too, also with the routers panel open', () => assert.deepEqual(phoneStarters, ['graph-new']));
    await menu(row('core-router'), 'nested');
    await dialogOpen();
    await page.screen(path.join(shots, 'narrow-nested-dialog.png'));
    const fits = await page.run('(() => { const r = document.getElementById("dialog").getBoundingClientRect(); return [r.left >= 0, r.right <= innerWidth, document.documentElement.scrollWidth <= innerWidth]; })()');
    await page.tap('#cancel');
    check('on a phone the routers panel and nested dialog fit the screen', () => assert.deepEqual(fits, [true, true, true]));
  } finally {
    await page.go('about:blank').catch(() => {});
    await proxy?.stop();
  }
}
